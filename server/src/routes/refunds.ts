import { notify, flushEmails, notifyNow } from '../notify';
import { Router } from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { env } from '../env';
import { audit, q, q1, tx } from '../db';
import { requireRole, validate } from '../middleware';
import { HttpError, wrap } from '../util';
import { KIND_LABEL, notifyRefundMessage, refundMessage } from '../refunds';

/**
 * Refund Team desk. A refund moves  pending -> approved -> processing -> processed  (or rejected).
 * "processed" is only reachable after the team confirms the payout in the actual bank/wallet statement - the patient is never told
 * a refund was paid before that.
 */
const msgLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: env.isProd ? 30 : 2000, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many messages. Please wait a few minutes.' } });
export const refundsRouter = Router();
refundsRouter.use(requireRole('refund_team', 'founder', 'admin', 'accountant'));
refundsRouter.use(async (req,res,next) => {
  if(req.user!.role==='accountant'){
    const allowed=req.method==='GET' ? /^\/refunds(?:\/\d+)?$/ : req.method==='POST' ? /^\/refunds\/\d+\/action$/ : null;
    if(!allowed?.test(req.path) || !await q1('SELECT 1 FROM users WHERE id=$1 AND refund_authorized',[req.user!.id]))
      throw new HttpError(403,'Refund permission required');
  }
  next();
});

const asRole = (role: string): 'refund_team' | 'founder' => (role === 'founder' || role === 'admin' ? 'founder' : 'refund_team');

const LIST = `
  SELECT r.id, r.reason, r.refund_percent AS "refundPercent", r.cause_note AS "causeNote", r.original_amount AS "originalAmount", r.refund_amount AS "refundAmount",
         r.status, r.due_by AS "dueBy", (r.status IN ('pending','approved','processing') AND r.due_by < now()) AS overdue, r.created_at AS "createdAt",
         r.approved_at AS "approvedAt", r.payout_started_at AS "payoutStartedAt", r.processed_at AS "processedAt", r.refund_reference AS "refundReference",
         r.payout_method AS "payoutMethod", r.payout_account AS "payoutAccount", r.payout_title AS "payoutTitle", r.note,
         pu.full_name AS "patientName", p.patient_code AS "patientCode", pu.email AS "patientEmail", p.phone AS "patientPhone",
         a.id AS "appointmentId", a.appt_date::text AS date, to_char(a.slot_time,'HH24:MI') AS time, a.booking_code AS "bookingCode", a.status AS "appointmentStatus",
         du.full_name AS "doctorName", h.name AS "hospitalName", t.token_number AS "tokenNumber",
         (SELECT string_agg(pay.reference, ', ' ORDER BY pay.id) FROM payments pay WHERE pay.appointment_id=a.id) AS "transactionRefs",
         (SELECT COUNT(*)::int FROM payments pay WHERE pay.appointment_id=a.id AND pay.status='pending') AS "pendingPayments",
         (SELECT COUNT(*)::int FROM refund_messages m WHERE m.refund_id=r.id AND m.sender_role='patient') AS "patientMessages",
         (SELECT MAX(m.created_at) FROM refund_messages m WHERE m.refund_id=r.id) AS "lastMessageAt"
  FROM refunds r JOIN patients p ON p.user_id=r.patient_id JOIN users pu ON pu.id=p.user_id JOIN appointments a ON a.id=r.appointment_id
  JOIN users du ON du.id=a.doctor_id JOIN hospitals h ON h.id=a.hospital_id LEFT JOIN tokens t ON t.appointment_id=a.id`;

refundsRouter.get('/summary', wrap(async (_req, res) => {
  const rows = await q<any>(`SELECT status, COUNT(*)::int AS n, COALESCE(SUM(refund_amount),0)::int AS amount FROM refunds GROUP BY status`);
  const overdue = await q1<{ n: number }>(`SELECT COUNT(*)::int AS n FROM refunds WHERE status IN ('pending','approved','processing') AND due_by < now()`);
  const complaints = await q1<{ n: number }>(`SELECT COUNT(*)::int AS n FROM complaints WHERE status<>'resolved'`);
  res.json({ byStatus: Object.fromEntries(rows.map((r) => [r.status, { count: r.n, amount: r.amount }])), overdue: overdue?.n ?? 0, openComplaints: complaints?.n ?? 0 });
}));

refundsRouter.get('/refunds', wrap(async (req, res) => {
  const status = ['pending', 'approved', 'processing', 'processed', 'rejected'].includes(String(req.query.status)) ? String(req.query.status) : null;
  const kind = ['expired', 'cancelled', 'doctor_cancelled', 'doctor_absent', 'hospital_cancelled'].includes(String(req.query.kind)) ? String(req.query.kind) : null;
  const search = String(req.query.search || '').trim().toLowerCase();
  const rows = await q<any>(
    `${LIST} WHERE ($1::text IS NULL OR r.status=$1) AND ($2::text IS NULL OR r.reason=$2)
       AND ($3='' OR lower(pu.full_name) LIKE '%'||$3||'%' OR lower(p.patient_code) LIKE '%'||$3||'%' OR lower(COALESCE(a.booking_code,'')) LIKE '%'||$3||'%'
            OR lower(COALESCE(t.token_number,'')) LIKE '%'||$3||'%' OR EXISTS (SELECT 1 FROM payments pay WHERE pay.appointment_id=a.id AND lower(pay.reference) LIKE '%'||$3||'%'))
     ORDER BY (r.status IN ('processed','rejected')), r.due_by ASC, r.id DESC LIMIT 300`,
    [status, kind, search]
  );
  res.json({ refunds: rows.map((r) => ({ ...r, kindLabel: KIND_LABEL[r.reason] || r.reason })) });
}));

refundsRouter.get('/refunds/:id', wrap(async (req, res) => {
  const r = await q1<any>(`${LIST} WHERE r.id=$1`, [req.params.id]);
  if (!r) throw new HttpError(404, 'Refund not found');
  const [payments, messages, events] = await Promise.all([
    q(`SELECT p.id, p.amount, p.reference, p.status, p.payer_account AS "payerAccount", p.paid_at AS "paidAt", p.created_at AS "submittedAt", p.reviewed_at AS "reviewedAt", p.receipt_no AS "receiptNo",
              p.received_amount AS "receivedAmount", p.verified_in_provider AS "verifiedInProvider", pm.name AS method, ru.full_name AS "reviewedBy"
       FROM payments p LEFT JOIN payment_methods pm ON pm.id=p.method_id LEFT JOIN users ru ON ru.id=p.reviewed_by WHERE p.appointment_id=$1 ORDER BY p.id`, [r.appointmentId]),
    q(`SELECT m.id, m.sender_role AS "senderRole", m.body, m.internal, m.created_at AS "at", u.full_name AS "senderName" FROM refund_messages m LEFT JOIN users u ON u.id=m.sender_id WHERE m.refund_id=$1 ORDER BY m.id`, [r.id]),
    q(`SELECT event, detail, created_at AS "at" FROM appointment_events WHERE appointment_id=$1 ORDER BY id`, [r.appointmentId]),
  ]);
  res.json({ refund: { ...r, kindLabel: KIND_LABEL[r.reason] || r.reason }, payments, messages, events });
}));

const actionSchema = z.object({
  action: z.enum(['approve', 'start_processing', 'mark_processed', 'reject']),
  note: z.string().trim().max(500).optional().default(''),
  payoutMethod: z.enum(['jazzcash', 'easypaisa', 'nayapay', 'sadapay', 'raast', 'bank']).optional(),
  payoutAccount: z.string().trim().min(6).max(40).optional(),
  payoutTitle: z.string().trim().min(2).max(100).optional(),
  payoutReference: z.string().trim().min(4).max(80).optional(),
  payoutVerified: z.boolean().optional(),
});

refundsRouter.post('/refunds/:id/action', wrap(async (req, res) => {
  const d = validate(actionSchema, req.body);
  const role = asRole(req.user!.role);
  const out = await tx(async (c) => {
    if(req.user!.role==='accountant' && !(await c.query("SELECT id FROM users WHERE id=$1 AND role='accountant' AND is_active AND refund_authorized FOR SHARE",[req.user!.id])).rowCount)
      throw new HttpError(403,'Refund permission required');
    const cur = await c.query(`SELECT * FROM refunds WHERE id=$1 FOR UPDATE`, [req.params.id]);
    const r = cur.rows[0];
    if (!r) throw new HttpError(404, 'Refund not found');
    const need = (from: string[], label: string) => { if (!from.includes(r.status)) throw new HttpError(409, `Cannot ${label}: this refund is ${r.status}.`); };
    const id = r.id as number;
    let patientNotice = '';

    if (d.action === 'approve') {
      need(['pending'], 'approve');
      const pay = (await c.query(`SELECT COALESCE(SUM(amount) FILTER (WHERE status='approved'),0)::int AS ok, COUNT(*) FILTER (WHERE status='pending')::int AS pending FROM payments WHERE appointment_id=$1`, [r.appointment_id])).rows[0];
      if (pay.pending > 0) throw new HttpError(409, 'A payment for this booking is still unverified. Ask the accountant to verify (or reject) it first - a refund is only approved for money that was actually received.');
      if (pay.ok <= 0) throw new HttpError(409, 'No verified payment exists for this booking, so there is nothing to refund. Reject this request with a reason.');
      const amount = Math.floor((pay.ok * r.refund_percent) / 100);
      await c.query(`UPDATE refunds SET status='approved', original_amount=$2, refund_amount=$3, approved_by=$4, approved_at=now() WHERE id=$1`, [id, pay.ok, amount, req.user!.id]);
      patientNotice = `Your refund of Rs ${amount} (${r.refund_percent}% of Rs ${pay.ok}) has been APPROVED. It has not been sent yet.${r.payout_account ? '' : ' Please add your JazzCash / EasyPaisa / bank account details on this page so we can send it.'}`;
    } else if (d.action === 'start_processing') {
      need(['approved'], 'start the payout');
      const method = d.payoutMethod ?? r.payout_method, account = d.payoutAccount ?? r.payout_account, title = d.payoutTitle ?? r.payout_title;
      if (!method || !account || !title) throw new HttpError(409, "The patient's payout account is missing. Ask them to add it (or enter it here) before starting the payout.");
      if (!d.payoutReference) throw new HttpError(400, 'Enter the transaction reference of the transfer you sent');
      await c.query(
        `UPDATE refunds SET status='processing', payout_method=$2, payout_account=$3, payout_title=$4, refund_reference=$5, payout_started_at=now(), processed_by=$6, note=COALESCE(NULLIF($7,''), note) WHERE id=$1`,
        [id, method, account, title, d.payoutReference, req.user!.id, d.note]
      );
      patientNotice = `Your refund of Rs ${r.refund_amount} has been SENT for payout to ${method} ${account} (reference ${d.payoutReference}). It is not final yet: we mark it as processed only after we have confirmed the transfer in our statement. Please do not expect it as completed until you see "Processed" here.`;
    } else if (d.action === 'mark_processed') {
      need(['processing'], 'mark as processed');
      if (!d.payoutVerified) throw new HttpError(400, 'Confirm that you checked the transfer in the sending account/statement. A refund is never marked processed without this check.');
      await c.query(`UPDATE refunds SET status='processed', payout_verified=TRUE, processed_by=$2, processed_at=now(), note=COALESCE(NULLIF($3,''), note) WHERE id=$1`, [id, req.user!.id, d.note]);
      patientNotice = `Your refund of Rs ${r.refund_amount} is PROCESSED. The transfer (reference ${r.refund_reference}) was confirmed by the Refund Team. If it has not reached your account within 24 hours, write to us here.`;
    } else {
      need(['pending', 'approved'], 'reject');
      if (d.note.length < 5) throw new HttpError(400, 'A clear reason is required to reject a refund');
      await c.query(`UPDATE refunds SET status='rejected', note=$2, processed_by=$3, processed_at=now() WHERE id=$1`, [id, d.note, req.user!.id]);
      patientNotice = `Your refund request was NOT approved. Reason: ${d.note}. If you disagree, reply here or open a complaint under Contact us and the team will look again.`;
    }
    await refundMessage(c, id, 'system', null, patientNotice);
    await notify(c, { userId: r.patient_id, kind: 'refund', refundId: id, appointmentId: r.appointment_id, dedupeKey: `refund:${id}:${d.action}`, email: true,
      title: { approve: 'Refund approved', start_processing: 'Refund payout sent', mark_processed: 'Refund processed', reject: 'Refund not approved' }[d.action as string] ?? 'Refund update',
      body: patientNotice });
    await refundMessage(c, id, role, req.user!.id, `[${d.action.replace('_', ' ')}] ${d.note || 'no note'}`, true);
    return { patientId: r.patient_id as number, patientNotice };
  });
  await audit(req.user!.id, `refund_${d.action}`, `refund ${req.params.id}`);
  await flushEmails();
  // e-mail is sent by flushEmails() from the notification row
  res.json({ ok: true });
}));

refundsRouter.post('/refunds/:id/messages', msgLimiter, wrap(async (req, res) => {
  const d = validate(z.object({ body: z.string().trim().min(2).max(1500), internal: z.boolean().optional().default(false) }), req.body);
  const r = await q1<any>('SELECT patient_id FROM refunds WHERE id=$1', [req.params.id]);
  if (!r) throw new HttpError(404, 'Refund not found');
  await tx(async (c) => {
    await refundMessage(c, Number(req.params.id), asRole(req.user!.role), req.user!.id, d.body, d.internal);
    if (!d.internal) await notify(c, { userId: r.patient_id, kind: 'refund', refundId: Number(req.params.id), email: true, title: 'Message from the Refund Team', body: d.body });
  });
  await flushEmails();
  res.status(201).json({ ok: true });
}));

// ---------- Complaints ----------
refundsRouter.get('/complaints', wrap(async (req, res) => {
  const status = ['open', 'in_progress', 'resolved'].includes(String(req.query.status)) ? String(req.query.status) : null;
  const rows = await q(
    `SELECT c.id, c.ticket_code AS "ticketCode", c.category, c.subject, c.status, c.created_at AS "createdAt", c.updated_at AS "updatedAt", c.refund_id AS "refundId", c.appointment_id AS "appointmentId",
            pu.full_name AS "patientName", p.patient_code AS "patientCode", pu.email AS "patientEmail",
            (SELECT sender_role FROM complaint_messages m WHERE m.complaint_id=c.id ORDER BY m.id DESC LIMIT 1) AS "lastSender"
     FROM complaints c JOIN patients p ON p.user_id=c.patient_id JOIN users pu ON pu.id=p.user_id
     WHERE ($1::text IS NULL OR c.status=$1) ORDER BY (c.status='resolved'), c.updated_at DESC LIMIT 300`, [status]);
  res.json({ complaints: rows });
}));

refundsRouter.get('/complaints/:id', wrap(async (req, res) => {
  const c = await q1(
    `SELECT c.id, c.ticket_code AS "ticketCode", c.category, c.subject, c.status, c.created_at AS "createdAt", c.refund_id AS "refundId", c.appointment_id AS "appointmentId",
            pu.full_name AS "patientName", p.patient_code AS "patientCode", pu.email AS "patientEmail", p.phone AS "patientPhone"
     FROM complaints c JOIN patients p ON p.user_id=c.patient_id JOIN users pu ON pu.id=p.user_id WHERE c.id=$1`, [req.params.id]);
  if (!c) throw new HttpError(404, 'Complaint not found');
  const messages = await q(`SELECT m.id, m.sender_role AS "senderRole", m.body, m.created_at AS "at", u.full_name AS "senderName" FROM complaint_messages m LEFT JOIN users u ON u.id=m.sender_id WHERE m.complaint_id=$1 ORDER BY m.id`, [req.params.id]);
  res.json({ complaint: c, messages });
}));

refundsRouter.post('/complaints/:id/messages', msgLimiter, wrap(async (req, res) => {
  const d = validate(z.object({ body: z.string().trim().min(2).max(3000), status: z.enum(['in_progress', 'resolved']).optional() }), req.body);
  const c = await q1<any>('SELECT patient_id FROM complaints WHERE id=$1', [req.params.id]);
  if (!c) throw new HttpError(404, 'Complaint not found');
  await tx(async (t) => {
    await t.query(`INSERT INTO complaint_messages (complaint_id, sender_id, sender_role, body) VALUES ($1,$2,$3,$4)`, [req.params.id, req.user!.id, asRole(req.user!.role), d.body]);
    await t.query(`UPDATE complaints SET status=$2, updated_at=now() WHERE id=$1`, [req.params.id, d.status ?? 'in_progress']);
  });
  await notifyNow({ userId: c.patient_id, kind: 'system', email: true, title: 'Reply to your complaint', body: d.body });
  res.status(201).json({ ok: true });
}));
