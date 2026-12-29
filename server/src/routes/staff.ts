import { notify, flushEmails } from '../notify';
import { Router } from 'express';
import path from 'path';
import { z } from 'zod';
import { audit, q, q1, tx } from '../db';
import { env } from '../env';
import { requireAuth, requireRole, validate } from '../middleware';
import { HttpError, isUniqueViolation, newVerificationCode, normalizeCode, wrap } from '../util';
import { checkIn } from '../checkin';
import { refundMessage } from '../refunds';
import { issueToken, logEvent, TOKEN_FROM, TOKEN_SELECT } from '../tokens';
import { getPolicy } from '../settings';
import { karachiDay, loadQueues, stretchLiveTokens } from '../queue';
import { runExpiryJob } from '../jobs';

/** Accountant tools. The founder has access to everything an accountant can do. */
export const staffRouter = Router();
staffRouter.use(requireRole('accountant', 'founder'));

// ---------- Appointment payments ----------
staffRouter.get('/payments', wrap(async (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(String(req.query.status)) ? String(req.query.status) : 'pending';
  const rows = await q(
    `SELECT p.id, p.amount, p.reference, p.status, p.payer_account AS "payerAccount", p.paid_at AS "paidAt", p.receipt_no AS "receiptNo", p.received_amount AS "receivedAmount", p.verified_in_provider AS "verifiedInProvider",
            a.status AS "appointmentStatus", pm.account_number AS "methodAccount", pm.bank_name AS "bankName", p.created_at AS "createdAt", p.review_note AS "reviewNote", p.reviewed_at AS "reviewedAt",
            pm.name AS "method", pu.full_name AS "patientName", pt.patient_code AS "patientCode",
            a.id AS "appointmentId", a.booking_code AS "bookingCode", a.appt_date::text AS date, to_char(a.slot_time,'HH24:MI') AS time, a.amount_due AS "amountDue",
            du.full_name AS "doctorName", h.name AS "hospitalName"
     FROM payments p JOIN appointments a ON a.id=p.appointment_id JOIN patients pt ON pt.user_id=p.patient_id JOIN users pu ON pu.id=pt.user_id
     JOIN users du ON du.id=a.doctor_id JOIN hospitals h ON h.id=a.hospital_id LEFT JOIN payment_methods pm ON pm.id=p.method_id
     WHERE p.status=$1 ORDER BY p.created_at ${status === 'pending' ? 'ASC' : 'DESC'} LIMIT 300`,
    [status]
  );
  res.json({ payments: rows });
}));

staffRouter.post('/payments/:id/decision', wrap(async (req, res) => {
  const d = validate(z.object({
    decision: z.enum(['approve', 'reject']), note: z.string().trim().max(300).optional().default(''),
    receivedAmount: z.coerce.number().int().min(0).max(10000000).optional(), verifiedInProvider: z.boolean().optional(),
  }), req.body);
  if (d.decision === 'reject' && d.note.length < 3) throw new HttpError(400, 'Please give a short reason so the patient can fix the problem');
  await tx(async (c) => {
    const cur = await c.query(`SELECT p.id, p.patient_id, p.amount, p.status, p.appointment_id, a.status AS appt_status FROM payments p JOIN appointments a ON a.id=p.appointment_id WHERE p.id=$1 FOR UPDATE OF a,p`, [req.params.id]);
    const p0 = cur.rows[0];
    if (!p0) throw new HttpError(404, 'Payment not found');
    if (p0.status !== 'pending') throw new HttpError(409, 'This payment has already been reviewed');
    if (d.decision === 'approve') {
      // A screenshot proves nothing by itself: the accountant must have seen the money in the provider account / bank statement.
      if (!d.verifiedInProvider) throw new HttpError(400, 'Confirm that you checked this transaction ID in the JazzCash / EasyPaisa / bank account before approving. A screenshot alone is not proof of payment.');
      if (d.receivedAmount == null) throw new HttpError(400, 'Enter the amount you actually received');
      if (d.receivedAmount !== p0.amount) throw new HttpError(409, `Amount received (Rs ${d.receivedAmount}) does not match the amount due (Rs ${p0.amount}). Reject the payment with a reason instead of approving it.`);
    }
    const p = await c.query(
      `UPDATE payments SET status=$2, reviewed_by=$3, reviewed_at=now(), review_note=$4, received_amount=$5, verified_in_provider=$6,
              receipt_no = CASE WHEN $2='approved' THEN 'PR-' || lpad(id::text, 7, '0') END
       WHERE id=$1 AND status='pending' RETURNING appointment_id`,
      [req.params.id, d.decision === 'approve' ? 'approved' : 'rejected', req.user!.id, d.note || null, d.decision === 'approve' ? d.receivedAmount : null, d.decision === 'approve']
    );
    if (!p.rows[0]) throw new HttpError(409, 'This payment has already been reviewed');
    const apptId = p.rows[0].appointment_id;
    if (p0.appt_status === 'cancelled') {
      // The booking was cancelled by the doctor/hospital while this payment was unverified: the verified result decides the refund.
      const rf = await c.query(`SELECT id, status, refund_percent FROM refunds WHERE appointment_id=$1 FOR UPDATE`, [apptId]);
      if (rf.rows[0]) {
        if (d.decision === 'approve') {
          await refundMessage(c, rf.rows[0].id, 'system', null, `Your payment of Rs ${p0.amount} has now been verified by our accountant. The Refund Team can now review your refund.`);
        } else {
          const left = await c.query(`SELECT COALESCE(SUM(amount),0)::int AS amt FROM payments WHERE appointment_id=$1 AND status IN ('approved','pending')`, [apptId]);
          if (left.rows[0].amt === 0 && rf.rows[0].status === 'pending') {
            await c.query(`UPDATE refunds SET status='rejected', note=$2, processed_at=now() WHERE id=$1`, [rf.rows[0].id, `Payment could not be verified: ${d.note}`]);
            await refundMessage(c, rf.rows[0].id, 'system', null, `No refund is due because the payment could not be verified (${d.note}). If you believe you paid, please write to us here with your transaction ID.`);
          }
        }
      }
      await logEvent(c, apptId, d.decision === 'approve' ? 'payment_verified_after_cancel' : 'payment_rejected', { note: d.note });
      return;
    }
    if (d.decision === 'approve') {
      await issueToken(c, apptId);
    } else {
      // Give the patient another chance to submit a correct payment.
      const hold = (await getPolicy()).holdMinutes;
      await c.query(`UPDATE appointments SET status='awaiting_payment', hold_until = now() + ($2 || ' minutes')::interval WHERE id=$1 AND status='pending_verification'`, [apptId, String(hold)]);
      await logEvent(c, apptId, 'payment_rejected', { note: d.note });
      await notify(c, { userId: p0.patient_id, kind: 'payment', appointmentId: apptId, email: true, dedupeKey: `payrej:${req.params.id}`,
        title: 'Payment could not be verified', body: `Your payment of Rs ${p0.amount} could not be verified: ${d.note}. Your slot is held for a short time - please submit the correct payment details.` });
    }
  });
  await flushEmails();
  await audit(req.user!.id, `payment_${d.decision}`, `payment ${req.params.id}`);
  res.json({ ok: true });
}));

// ---------- Subscription payments ----------
staffRouter.get('/subscriptions', wrap(async (req, res) => {
  const status = ['pending', 'active', 'rejected', 'expired'].includes(String(req.query.status)) ? String(req.query.status) : 'pending';
  const rows = await q(
    `SELECT s.id, s.amount, s.reference, s.status, s.created_at AS "createdAt", sp.name AS plan, sp.duration_days AS "durationDays",
            pu.full_name AS "patientName", p.patient_code AS "patientCode", pm.name AS method
     FROM subscriptions s JOIN subscription_plans sp ON sp.id=s.plan_id JOIN patients p ON p.user_id=s.patient_id JOIN users pu ON pu.id=p.user_id
     LEFT JOIN payment_methods pm ON pm.id=s.payment_method_id WHERE s.status=$1 ORDER BY s.created_at DESC LIMIT 300`,
    [status]
  );
  res.json({ subscriptions: rows });
}));

staffRouter.post('/subscriptions/:id/decision', wrap(async (req, res) => {
  const d = validate(z.object({ decision: z.enum(['approve', 'reject']),verifiedAmount:z.number().int().positive().optional() }), req.body);
  if (d.decision==='approve' && !d.verifiedAmount) throw new HttpError(400,'Verify the received amount in the provider statement');
  await tx(async (c) => {
    const s = await c.query(
      `UPDATE subscriptions s SET status=$2, reviewed_by=$3,reviewed_at=now(),verified_amount=$4,
              starts_at = CASE WHEN $2='active' THEN now() END,
              ends_at   = CASE WHEN $2='active' THEN now() + (sp.duration_days || ' days')::interval END
       FROM subscription_plans sp WHERE s.id=$1 AND s.status='pending' AND sp.id=s.plan_id AND ($2='rejected' OR s.amount=$4) RETURNING s.patient_id`,
      [req.params.id, d.decision === 'approve' ? 'active' : 'rejected',req.user!.id,d.decision==='approve'?d.verifiedAmount:null]
    );
    if (!s.rows[0]) throw new HttpError(409, 'Already reviewed or received amount does not match');
    if (d.decision === 'approve') {
      // A new plan replaces the patient's previous active one.
      await c.query(`UPDATE subscriptions SET status='expired' WHERE patient_id=$1 AND status='active' AND id<>$2`, [s.rows[0].patient_id, req.params.id]);
    }
  });
  await audit(req.user!.id, `subscription_${d.decision}`, `subscription ${req.params.id}`);
  res.json({ ok: true });
}));

// ---------- Token verification (QR scan result or manually typed code) ----------
const STATE = `CASE WHEN t.status='active' AND t.expires_at < now() THEN 'expired' ELSE t.status END`;

staffRouter.get('/verify/lookup', wrap(async (req, res) => {
  const { code } = validate(z.object({ code: z.string().trim().min(5).max(40) }), req.query);
  const t = await q1<any>(`SELECT ${TOKEN_SELECT}, ${STATE} AS state ${TOKEN_FROM} WHERE t.verification_code=$1`, [normalizeCode(code)]);
  if (!t) throw new HttpError(404, 'No token found for this code');
  res.json({ token: t });
}));

staffRouter.post('/verify/decision', wrap(async (req, res) => {
  const d = validate(z.object({ code: z.string().trim().min(5).max(40), decision: z.enum(['approve', 'reject']), note: z.string().trim().max(300).optional().default('') }), req.body);
  const code = normalizeCode(d.code);
  if (d.decision === 'reject' && d.note.length < 3) throw new HttpError(400, 'Please give a reason for rejecting this token');
  if (d.decision === 'approve') {
    // Approving only checks the patient in (same rules as the receptionist desk); the visit itself is completed by the doctor.
    await checkIn({ code, by: req.user!.id, method: 'staff' });
  } else {
    await tx(async (c) => {
      const upd = await c.query(
        `UPDATE tokens SET status='rejected', verified_by=$2, verified_at=now() WHERE verification_code=$1 AND status='active' AND expires_at > now() RETURNING appointment_id`,
        [code, req.user!.id]
      );
      if (!upd.rows[0]) {
        const t = await c.query(`SELECT t.status, t.verified_at FROM tokens t WHERE verification_code=$1`, [code]);
        const row = t.rows[0];
        if (!row) throw new HttpError(404, 'No token found for this code');
        if (row.status === 'used') throw new HttpError(409, `Already used - this token was verified at ${new Date(row.verified_at).toLocaleString('en-GB', { timeZone: 'Asia/Karachi' })}.`);
        if (row.status === 'rejected') throw new HttpError(409, 'This token was already rejected.');
        if (row.status === 'cancelled') throw new HttpError(409, 'This booking was cancelled. The token is no longer valid.');
        throw new HttpError(409, 'This token has expired and can no longer be used.');
      }
      await c.query(`UPDATE appointments SET status='rejected' WHERE id=$1`, [upd.rows[0].appointment_id]);
      await logEvent(c, upd.rows[0].appointment_id, 'token_rejected', { note: d.note });
    });
  }
  await audit(req.user!.id, `token_${d.decision}`);
  res.json({ ok: true });
}));

// ---------- Token management ----------
staffRouter.get('/tokens', wrap(async (req, res) => {
  const today = await karachiDay();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date)) ? String(req.query.date) : today;
  const status = ['active', 'used', 'expired', 'cancelled', 'rejected'].includes(String(req.query.status)) ? String(req.query.status) : null;
  const search = String(req.query.search || '').trim().toLowerCase();
  const rows = await q<any>(
    `SELECT ${TOKEN_SELECT}, ${STATE} AS state, a.arrived_at AS "arrivedAt", a.arrival_method AS "arrivalMethod", a.source,
            a.queue_status AS "queueStatus", t.extended_minutes AS "extendedMinutes"
     ${TOKEN_FROM}
     WHERE a.appt_date=$1 AND ($2::text IS NULL OR (${STATE})=$2)
       AND ($3='' OR lower(t.token_number) LIKE '%'||$3||'%' OR lower(t.verification_code) LIKE '%'||$3||'%' OR lower(pu.full_name) LIKE '%'||$3||'%' OR lower(p.patient_code) LIKE '%'||$3||'%' OR lower(COALESCE(a.booking_code,'')) LIKE '%'||$3||'%')
     ORDER BY a.slot_time, a.id LIMIT 500`,
    [date, status, search]
  );
  const counts: Record<string, number> = { active: 0, used: 0, expired: 0, cancelled: 0, rejected: 0 };
  for (const r of rows) counts[r.state] = (counts[r.state] ?? 0) + 1;
  res.json({ date, today, tokens: rows, counts });
}));

/** Extends an ACTIVE token's validity, never beyond 120 minutes after the slot starts (the platform maximum). */
staffRouter.post('/tokens/:id/extend', wrap(async (req, res) => {
  const d = validate(z.object({ minutes: z.coerce.number().int().min(5).max(60), reason: z.string().trim().min(3, 'Please give a reason').max(160) }), req.body);
  const out = await tx(async (c) => {
    const r = await c.query(
      `SELECT t.id, t.status, t.expires_at, a.id AS appt_id, a.status AS appt_status,
              ((a.appt_date + a.slot_time) AT TIME ZONE 'Asia/Karachi') + interval '120 minutes' AS cap
       FROM tokens t JOIN appointments a ON a.id=t.appointment_id WHERE t.id=$1 FOR UPDATE OF t`,
      [req.params.id]
    );
    const t = r.rows[0];
    if (!t) throw new HttpError(404, 'Token not found');
    if (t.status !== 'active' || t.appt_status !== 'confirmed') throw new HttpError(409, `Only an active token can be extended (this one is ${t.status}).`);
    const u = await c.query(
      `UPDATE tokens SET expires_at = LEAST(expires_at + ($2 || ' minutes')::interval, $3::timestamptz), extended_minutes = extended_minutes + $2::int WHERE id=$1 RETURNING expires_at`,
      [t.id, String(d.minutes), t.cap]
    );
    if (new Date(u.rows[0].expires_at).getTime() <= new Date(t.expires_at).getTime()) throw new HttpError(409, 'This token is already at the maximum validity (120 minutes after the slot start).');
    await logEvent(c, t.appt_id, 'token_extended', { minutes: d.minutes, reason: d.reason, by: req.user!.id });
    return { expiresAt: u.rows[0].expires_at };
  });
  await audit(req.user!.id, 'token_extended', `token ${req.params.id} +${d.minutes}m`);
  res.json({ ok: true, ...out });
}));

/** Issues a fresh verification code (e.g. the patient lost the QR). The old code stops working immediately. */
staffRouter.post('/tokens/:id/reissue', wrap(async (req, res) => {
  const out = await tx(async (c) => {
    const r = await c.query(`SELECT t.id, t.status, t.expires_at, a.id AS appt_id FROM tokens t JOIN appointments a ON a.id=t.appointment_id WHERE t.id=$1 FOR UPDATE OF t`, [req.params.id]);
    const t = r.rows[0];
    if (!t) throw new HttpError(404, 'Token not found');
    if (t.status !== 'active' || new Date(t.expires_at) < new Date()) throw new HttpError(409, 'Only an active, unexpired token can be re-issued.');
    for (let i = 0; i < 8; i++) {
      const code = newVerificationCode();
      try {
        await c.query('SAVEPOINT rc');
        await c.query(`UPDATE tokens SET verification_code=$2 WHERE id=$1`, [t.id, code]);
        await c.query('RELEASE SAVEPOINT rc');
        await logEvent(c, t.appt_id, 'token_reissued', { by: req.user!.id });
        return { verificationCode: code };
      } catch (e) {
        await c.query('ROLLBACK TO SAVEPOINT rc');
        if (!isUniqueViolation(e)) throw e;
      }
    }
    throw new HttpError(500, 'Could not generate a code, please retry');
  });
  await audit(req.user!.id, 'token_reissued', `token ${req.params.id}`);
  res.json({ ok: true, ...out });
}));

// ---------- Refunds ----------
staffRouter.get('/refunds', wrap(async (req, res) => {
  const status = ['pending', 'approved', 'processing', 'processed', 'rejected'].includes(String(req.query.status)) ? String(req.query.status) : 'pending';
  const rows = await q(
    `SELECT r.id, r.reason, r.refund_percent AS "refundPercent", r.original_amount AS "originalAmount", r.refund_amount AS "refundAmount", r.status, r.due_by AS "dueBy", r.created_at AS "createdAt",
            (r.status='pending' AND r.due_by < now()) AS overdue, r.refund_reference AS "refundReference", r.note, r.processed_at AS "processedAt",
            pu.full_name AS "patientName", p.patient_code AS "patientCode", t.token_number AS "tokenNumber", a.appt_date::text AS date
     FROM refunds r JOIN patients p ON p.user_id=r.patient_id JOIN users pu ON pu.id=p.user_id JOIN appointments a ON a.id=r.appointment_id
     LEFT JOIN tokens t ON t.appointment_id=a.id WHERE r.status=$1 ORDER BY r.due_by ASC LIMIT 300`,
    [status]
  );
  res.json({ refunds: rows });
}));

// Refunds are approved, paid and verified by the Refund Team (see routes/refunds.ts); the accountant has a read-only view.

// ---------- Financial reports ----------
staffRouter.get('/reports', wrap(async (req, res) => {
  const { from, to } = validate(
    z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }),
    req.query
  );
  const f = from || '2000-01-01';
  const t = to || '2999-12-31';
  const summary = await q1<any>(
    `SELECT
       COALESCE((SELECT SUM(amount) FROM payments WHERE status='approved' AND reviewed_at::date BETWEEN $1 AND $2),0)::int AS "appointmentRevenue",
       COALESCE((SELECT SUM(amount) FROM subscriptions WHERE status IN ('active','expired') AND starts_at::date BETWEEN $1 AND $2),0)::int AS "subscriptionRevenue",
       COALESCE((SELECT SUM(refund_amount) FROM refunds WHERE status='processed' AND processed_at::date BETWEEN $1 AND $2),0)::int AS "refundsPaid",
       COALESCE((SELECT SUM(refund_amount) FROM refunds WHERE status='pending'),0)::int AS "refundsPending",
       (SELECT COUNT(*)::int FROM payments WHERE status='pending') AS "paymentsPending"`,
    [f, t]
  );
  const transactions = await q(
    `SELECT * FROM (
       SELECT 'payment' AS type, p.id, p.reviewed_at AS at, p.amount, p.status, pu.full_name AS "patientName", p.reference
         FROM payments p JOIN users pu ON pu.id=p.patient_id WHERE p.status <> 'pending'
       UNION ALL
       SELECT 'subscription', s.id, COALESCE(s.starts_at, s.created_at), s.amount, s.status, pu.full_name, s.reference
         FROM subscriptions s JOIN users pu ON pu.id=s.patient_id WHERE s.status <> 'pending'
       UNION ALL
       SELECT 'refund', r.id, COALESCE(r.processed_at, r.created_at), -r.refund_amount, r.status, pu.full_name, r.refund_reference
         FROM refunds r JOIN users pu ON pu.id=r.patient_id
     ) x WHERE at::date BETWEEN $1 AND $2 ORDER BY at DESC LIMIT 500`,
    [f, t]
  );
  res.json({ summary, transactions });
}));

staffRouter.post('/run-expiry', wrap(async (_req, res) => {
  await runExpiryJob();
  res.json({ ok: true });
}));

// ---------- Private payment screenshots (owner patient, accountant or founder only) ----------
export const filesRouter = Router();
filesRouter.use(requireAuth);

async function sendScreenshot(table: 'payments' | 'subscriptions', req: any, res: any) {
  const row = await q1<any>(`SELECT screenshot, patient_id FROM ${table} WHERE id=$1`, [req.params.id]);
  if (!row?.screenshot) throw new HttpError(404, 'Screenshot not found');
  const staff = req.user.role === 'accountant' || req.user.role === 'founder';
  if (!staff && !(req.user.role === 'patient' && row.patient_id === req.user.id)) throw new HttpError(403, 'Not allowed');
  if (!/^[0-9a-f-]{36}$/.test(row.screenshot)) throw new HttpError(404, 'Screenshot not found');
  const f = await q1<any>(`SELECT mime, data FROM files WHERE id=$1 AND folder='payments'`, [row.screenshot]);
  if (!f) throw new HttpError(404, 'Screenshot not found');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', f.mime);
  await audit(req.user.id,'payment_evidence_read',table+' '+Number(req.params.id));
  res.send(f.data);
}
filesRouter.get('/payments/:id/screenshot', wrap((req, res) => sendScreenshot('payments', req, res)));
filesRouter.get('/subscriptions/:id/screenshot', wrap((req, res) => sendScreenshot('subscriptions', req, res)));

// ---------- Live queues across all hospitals (hospital-side view of the same data patients see) ----------
staffRouter.get('/queues', wrap(async (_req, res) => {
  const date = await karachiDay();
  await stretchLiveTokens();
  const all = await loadQueues({ date });
  const queues = [...all.values()].map(({ summary, entries }) => ({
    ...summary,
    upNext: entries.filter((e) => e.queueStatus === 'waiting').slice(0, 3).map((e) => ({ tokenNumber: e.tokenNumber, time: e.time, waitMinutes: e.waitMinutes })),
  })).sort((a, b) => a.hospitalName.localeCompare(b.hospitalName) || a.doctorName.localeCompare(b.doctorName));
  res.json({ date, queues });
}));
