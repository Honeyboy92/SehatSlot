import { Router } from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { env } from '../env';
import { q, q1, tx } from '../db';
import { requireRole, validate } from '../middleware';
import { HttpError, newPublicId, wrap } from '../util';
import { refundMessage } from '../refunds';

/** Patient side of refunds (status, payout details, conversation) and complaints / follow-ups. */
const patientMsgLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: env.isProd ? 30 : 2000, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many messages. Please wait a few minutes.' } });
const complaintLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: env.isProd ? 10 : 2000, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many complaints submitted. Please wait.' } });
export const supportRouter = Router();
supportRouter.use(requireRole('patient'));

export const REFUND_SELECT = `
  SELECT r.id, r.appointment_id AS "appointmentId", r.reason, r.refund_percent AS "refundPercent", r.cause_note AS "causeNote",
         r.original_amount AS "originalAmount", r.refund_amount AS "refundAmount", r.status, r.due_by AS "dueBy", r.created_at AS "createdAt",
         r.approved_at AS "approvedAt", r.payout_started_at AS "payoutStartedAt", r.processed_at AS "processedAt",
         CASE WHEN r.status IN ('processing','processed') THEN r.refund_reference END AS "refundReference",
         r.payout_method AS "payoutMethod", r.payout_account AS "payoutAccount", r.payout_title AS "payoutTitle",
         CASE WHEN r.status='rejected' THEN r.note END AS "rejectReason",
         a.appt_date::text AS date, to_char(a.slot_time,'HH24:MI') AS time, a.booking_code AS "bookingCode", du.full_name AS "doctorName", h.name AS "hospitalName",
         t.token_number AS "tokenNumber"
  FROM refunds r JOIN appointments a ON a.id=r.appointment_id JOIN users du ON du.id=a.doctor_id JOIN hospitals h ON h.id=a.hospital_id
  LEFT JOIN tokens t ON t.appointment_id=a.id`;

supportRouter.get('/refunds', wrap(async (req, res) => {
  const rows = await q(`${REFUND_SELECT} WHERE r.patient_id=$1 ORDER BY r.id DESC`, [req.user!.id]);
  res.json({ refunds: rows });
}));

supportRouter.get('/refunds/:id', wrap(async (req, res) => {
  const r = await q1(`${REFUND_SELECT} WHERE r.id=$1 AND r.patient_id=$2`, [req.params.id, req.user!.id]);
  if (!r) throw new HttpError(404, 'Refund not found');
  const messages = await q(`SELECT id, sender_role AS "senderRole", body, created_at AS "at" FROM refund_messages WHERE refund_id=$1 AND NOT internal ORDER BY id`, [req.params.id]);
  res.json({ refund: r, messages });
}));

supportRouter.post('/refunds/:id/messages', patientMsgLimiter, wrap(async (req, res) => {
  const { body } = validate(z.object({ body: z.string().trim().min(2).max(1500) }), req.body);
  const own = await q1('SELECT status FROM refunds WHERE id=$1 AND patient_id=$2', [req.params.id, req.user!.id]);
  if (!own) throw new HttpError(404, 'Refund not found');
  await tx((c) => refundMessage(c, Number(req.params.id), 'patient', req.user!.id, body));
  res.status(201).json({ ok: true });
}));

supportRouter.post('/refunds/:id/payout-details', wrap(async (req, res) => {
  const d = validate(z.object({
    method: z.enum(['jazzcash', 'easypaisa', 'nayapay', 'sadapay', 'raast', 'bank']),
    account: z.string().trim().min(6).max(40), title: z.string().trim().min(2).max(100),
  }), req.body);
  const r = await q(
    `UPDATE refunds SET payout_method=$3, payout_account=$4, payout_title=$5 WHERE id=$1 AND patient_id=$2 AND status IN ('pending','approved') RETURNING id`,
    [req.params.id, req.user!.id, d.method, d.account, d.title]
  );
  if (!r[0]) throw new HttpError(409, 'Payout details can only be changed before the payout starts. Write to the Refund Team below if something is wrong.');
  await tx((c) => refundMessage(c, Number(req.params.id), 'patient', req.user!.id, `Payout details saved: ${d.method} ${d.account} (${d.title}).`));
  res.json({ ok: true });
}));

// ---------- Complaints & follow-ups ----------
const CATEGORIES = ['refund', 'payment', 'appointment', 'doctor', 'hospital', 'other'] as const;

supportRouter.get('/complaints', wrap(async (req, res) => {
  const rows = await q(
    `SELECT c.id, c.ticket_code AS "ticketCode", c.category, c.subject, c.status, c.created_at AS "createdAt", c.updated_at AS "updatedAt", c.refund_id AS "refundId", c.appointment_id AS "appointmentId",
            (SELECT COUNT(*)::int FROM complaint_messages m WHERE m.complaint_id=c.id) AS "messages"
     FROM complaints c WHERE c.patient_id=$1 ORDER BY c.updated_at DESC LIMIT 200`, [req.user!.id]);
  res.json({ complaints: rows });
}));

supportRouter.post('/complaints', complaintLimiter, wrap(async (req, res) => {
  const d = validate(z.object({
    category: z.enum(CATEGORIES), subject: z.string().trim().min(4).max(120), message: z.string().trim().min(10).max(3000),
    appointmentId: z.coerce.number().int().positive().optional().nullable(), refundId: z.coerce.number().int().positive().optional().nullable(),
  }), req.body);
  const open = await q1<{ n: number }>(`SELECT COUNT(*)::int AS n FROM complaints WHERE patient_id=$1 AND status<>'resolved'`, [req.user!.id]);
  if ((open?.n ?? 0) >= 10) throw new HttpError(429, 'You already have several open complaints. Please wait for a reply or add to an existing one.');
  if (d.appointmentId && !(await q1('SELECT 1 FROM appointments WHERE id=$1 AND patient_id=$2', [d.appointmentId, req.user!.id]))) throw new HttpError(400, 'That booking is not yours');
  if (d.refundId && !(await q1('SELECT 1 FROM refunds WHERE id=$1 AND patient_id=$2', [d.refundId, req.user!.id]))) throw new HttpError(400, 'That refund is not yours');
  const id = await tx(async (c) => {
    const r = await c.query(
      `INSERT INTO complaints (ticket_code, patient_id, category, subject, appointment_id, refund_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [newPublicId('CMP'), req.user!.id, d.category, d.subject, d.appointmentId ?? null, d.refundId ?? null]
    );
    await c.query(`INSERT INTO complaint_messages (complaint_id, sender_id, sender_role, body) VALUES ($1,$2,'patient',$3)`, [r.rows[0].id, req.user!.id, d.message]);
    return r.rows[0].id as number;
  });
  res.status(201).json({ id });
}));

supportRouter.get('/complaints/:id', wrap(async (req, res) => {
  const c = await q1(`SELECT id, ticket_code AS "ticketCode", category, subject, status, created_at AS "createdAt", refund_id AS "refundId", appointment_id AS "appointmentId" FROM complaints WHERE id=$1 AND patient_id=$2`, [req.params.id, req.user!.id]);
  if (!c) throw new HttpError(404, 'Complaint not found');
  const messages = await q(`SELECT id, sender_role AS "senderRole", body, created_at AS "at" FROM complaint_messages WHERE complaint_id=$1 ORDER BY id`, [req.params.id]);
  res.json({ complaint: c, messages });
}));

supportRouter.post('/complaints/:id/messages', patientMsgLimiter, wrap(async (req, res) => {
  const { body } = validate(z.object({ body: z.string().trim().min(2).max(3000) }), req.body);
  await tx(async (c) => {
    const r = await c.query(`SELECT status FROM complaints WHERE id=$1 AND patient_id=$2 FOR UPDATE`, [req.params.id, req.user!.id]);
    if (!r.rows[0]) throw new HttpError(404, 'Complaint not found');
    await c.query(`INSERT INTO complaint_messages (complaint_id, sender_id, sender_role, body) VALUES ($1,$2,'patient',$3)`, [req.params.id, req.user!.id, body]);
    await c.query(`UPDATE complaints SET status='open', updated_at=now() WHERE id=$1`, [req.params.id]); // a follow-up re-opens a resolved ticket
  });
  res.status(201).json({ ok: true });
}));
