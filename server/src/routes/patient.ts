import { Router } from 'express';
import { z } from 'zod';
import { q, q1, tx, audit } from '../db';
import { imageUpload, requireRole, uploadedPath, validate } from '../middleware';
import { HttpError, isUniqueViolation, wrap } from '../util';
import { computeAvailability } from './public';
import { issueToken, tokenForAppointment } from '../tokens';

export const patientRouter = Router();
patientRouter.use(requireRole('patient'));

const profileUpload = imageUpload('profiles');
const paymentUpload = imageUpload('payments');

// ---------- Profile ----------
patientRouter.get('/profile', wrap(async (req, res) => {
  const p = await q1<any>(
    `SELECT u.id, u.full_name AS "fullName", u.email, u.profile_picture AS "profilePicture", p.patient_code AS "patientCode", p.age
     FROM users u JOIN patients p ON p.user_id=u.id WHERE u.id=$1`,
    [req.user!.id]
  );
  const sub = await activeSubscription(req.user!.id);
  res.json({ profile: p, subscription: sub });
}));

patientRouter.put('/profile', profileUpload.single('profilePicture'), wrap(async (req, res) => {
  const d = validate(z.object({ fullName: z.string().trim().min(2).max(100), age: z.coerce.number().int().min(0).max(130) }), req.body);
  await tx(async (c) => {
    await c.query('UPDATE users SET full_name=$1, profile_picture = COALESCE($2, profile_picture) WHERE id=$3', [d.fullName, uploadedPath('profiles', req.file), req.user!.id]);
    await c.query('UPDATE patients SET age=$1 WHERE user_id=$2', [d.age, req.user!.id]);
  });
  res.json({ ok: true });
}));

export async function activeSubscription(patientId: number) {
  return q1<any>(
    `SELECT s.id, sp.name AS plan, sp.discount_percent AS "discountPercent", s.starts_at AS "startsAt", s.ends_at AS "endsAt"
     FROM subscriptions s JOIN subscription_plans sp ON sp.id=s.plan_id
     WHERE s.patient_id=$1 AND s.status='active' AND s.ends_at > now()
     ORDER BY sp.discount_percent DESC LIMIT 1`,
    [patientId]
  );
}

// ---------- Payment methods (visible to logged-in patients only) ----------
patientRouter.get('/payment-methods', wrap(async (_req, res) => {
  res.json({
    methods: await q(`SELECT id, name, kind, account_title AS "accountTitle", account_number AS "accountNumber", instructions FROM payment_methods WHERE is_active ORDER BY id`),
  });
}));

// ---------- Booking ----------
const bookSchema = z.object({
  doctorId: z.coerce.number().int().positive(),
  hospitalId: z.coerce.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
});

patientRouter.post('/appointments', wrap(async (req, res) => {
  const d = validate(bookSchema, req.body);
  const today = (await q1<{ t: string; max: string }>(
    `SELECT (now() AT TIME ZONE 'Asia/Karachi')::date::text AS t, ((now() AT TIME ZONE 'Asia/Karachi')::date + 30)::text AS max`
  ))!;
  if (d.date < today.t) throw new HttpError(400, 'You cannot book a date in the past');
  if (d.date > today.max) throw new HttpError(400, 'Appointments can be booked up to 30 days ahead');

  const avail = await computeAvailability(d.doctorId, d.hospitalId, d.date);
  const slot = avail.slots.find((s) => s.time === d.time);
  if (!slot) throw new HttpError(400, 'This time is not part of the doctor\'s schedule');
  if (!slot.available) throw new HttpError(409, 'Sorry, this slot has just been taken or has already passed. Please pick another.');

  const doc = (await q1<any>('SELECT consultation_fee FROM doctors WHERE user_id=$1', [d.doctorId]))!;
  const sub = await activeSubscription(req.user!.id);
  const fee: number = doc.consultation_fee;
  const discount = sub ? Math.round((fee * sub.discountPercent) / 100) : 0;
  const due = fee - discount;

  try {
    const apptId = await tx(async (c) => {
      const holdMin = Number((await q1<any>(`SELECT value FROM settings WHERE key='unpaid_hold_minutes'`))?.value || 30);
      const r = await c.query(
        `INSERT INTO appointments (patient_id, doctor_id, hospital_id, schedule_id, appt_date, slot_time, fee, discount, amount_due, hold_until)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now() + ($10 || ' minutes')::interval) RETURNING id`,
        [req.user!.id, d.doctorId, d.hospitalId, slot.scheduleId, d.date, d.time, fee, discount, due, String(holdMin)]
      );
      const id: number = r.rows[0].id;
      if (due === 0) {
        // Fully discounted: nothing to pay, issue the token straight away.
        await issueToken(c, id);
      }
      return id;
    });
    res.status(201).json({ appointmentId: apptId, amountDue: due, requiresPayment: due > 0 });
  } catch (e) {
    if (isUniqueViolation(e, 'uq_slot_active')) throw new HttpError(409, 'Sorry, this slot has just been taken. Please pick another.');
    if (isUniqueViolation(e, 'uq_patient_time_active')) throw new HttpError(409, 'You already have an appointment at this date and time.');
    throw e;
  }
}));

const APPT_SELECT = `
  SELECT a.id, a.appt_date::text AS date, to_char(a.slot_time,'HH24:MI') AS time, a.status, a.fee, a.discount, a.amount_due AS "amountDue",
         a.hold_until AS "holdUntil", a.doctor_accepted AS "doctorAccepted",
         du.full_name AS "doctorName", d.specialization, h.name AS "hospitalName", h.location AS "hospitalLocation",
         t.token_number AS "tokenNumber", t.status AS "tokenStatus", t.expires_at AS "expiresAt",
         (SELECT status FROM payments WHERE appointment_id=a.id ORDER BY id DESC LIMIT 1) AS "paymentStatus",
         r.status AS "refundStatus"
  FROM appointments a
  JOIN doctors d ON d.user_id=a.doctor_id JOIN users du ON du.id=d.user_id
  JOIN hospitals h ON h.id=a.hospital_id
  LEFT JOIN tokens t ON t.appointment_id=a.id
  LEFT JOIN refunds r ON r.appointment_id=a.id`;

patientRouter.get('/appointments', wrap(async (req, res) => {
  const rows = await q(`${APPT_SELECT} WHERE a.patient_id=$1 ORDER BY a.appt_date DESC, a.slot_time DESC`, [req.user!.id]);
  res.json({ appointments: rows });
}));

patientRouter.get('/appointments/:id', wrap(async (req, res) => {
  const a = await q1<any>(`${APPT_SELECT} WHERE a.id=$1 AND a.patient_id=$2`, [req.params.id, req.user!.id]);
  if (!a) throw new HttpError(404, 'Appointment not found');
  res.json({ appointment: a });
}));

patientRouter.get('/appointments/:id/token', wrap(async (req, res) => {
  const own = await q1('SELECT 1 FROM appointments WHERE id=$1 AND patient_id=$2', [req.params.id, req.user!.id]);
  if (!own) throw new HttpError(404, 'Appointment not found');
  const t = await tokenForAppointment(Number(req.params.id));
  if (!t) throw new HttpError(404, 'No token has been issued for this appointment yet. It is created after your payment is verified.');
  res.json({ token: t });
}));

patientRouter.post('/appointments/:id/cancel', wrap(async (req, res) => {
  const r = await q(
    `UPDATE appointments SET status='cancelled' WHERE id=$1 AND patient_id=$2 AND status='awaiting_payment' RETURNING id`,
    [req.params.id, req.user!.id]
  );
  if (!r[0]) throw new HttpError(409, 'Only unpaid bookings can be cancelled. Paid tokens follow the refund policy.');
  res.json({ ok: true });
}));

// ---------- Payment submission ----------
patientRouter.post('/appointments/:id/pay', paymentUpload.single('screenshot'), wrap(async (req, res) => {
  const d = validate(z.object({ methodId: z.coerce.number().int().positive(), reference: z.string().trim().min(4).max(60) }), req.body);
  if (!req.file) throw new HttpError(400, 'Please upload a screenshot of your payment');
  const method = await q1('SELECT id FROM payment_methods WHERE id=$1 AND is_active', [d.methodId]);
  if (!method) throw new HttpError(400, 'Selected payment method is not available');
  try {
    await tx(async (c) => {
      const a = await c.query(`SELECT id, amount_due, status FROM appointments WHERE id=$1 AND patient_id=$2 FOR UPDATE`, [req.params.id, req.user!.id]);
      if (!a.rows[0]) throw new HttpError(404, 'Appointment not found');
      if (a.rows[0].status !== 'awaiting_payment') throw new HttpError(409, 'This appointment is not waiting for payment');
      await c.query(
        `INSERT INTO payments (appointment_id, patient_id, method_id, amount, reference, screenshot) VALUES ($1,$2,$3,$4,$5,$6)`,
        [a.rows[0].id, req.user!.id, d.methodId, a.rows[0].amount_due, d.reference, req.file!.filename]
      );
      await c.query(`UPDATE appointments SET status='pending_verification', hold_until=NULL WHERE id=$1`, [a.rows[0].id]);
    });
  } catch (e) {
    if (isUniqueViolation(e, 'uq_payment_ref')) throw new HttpError(409, 'This transaction ID has already been used. Please check the reference number.');
    throw e;
  }
  res.status(201).json({ ok: true, message: 'Payment submitted. Our accountant will verify it shortly and your token will appear in your dashboard.' });
}));

patientRouter.get('/payments', wrap(async (req, res) => {
  const rows = await q(
    `SELECT p.id, p.amount, p.reference, p.status, p.review_note AS "reviewNote", p.created_at AS "createdAt", p.reviewed_at AS "reviewedAt",
            pm.name AS "method", a.id AS "appointmentId", a.appt_date::text AS "date", du.full_name AS "doctorName"
     FROM payments p JOIN appointments a ON a.id=p.appointment_id JOIN users du ON du.id=a.doctor_id
     LEFT JOIN payment_methods pm ON pm.id=p.method_id
     WHERE p.patient_id=$1 ORDER BY p.id DESC`,
    [req.user!.id]
  );
  const subs = await q(
    `SELECT s.id, sp.name AS plan, s.amount, s.status, s.reference, s.created_at AS "createdAt", s.starts_at AS "startsAt", s.ends_at AS "endsAt"
     FROM subscriptions s JOIN subscription_plans sp ON sp.id=s.plan_id WHERE s.patient_id=$1 ORDER BY s.id DESC`,
    [req.user!.id]
  );
  res.json({ payments: rows, subscriptionPayments: subs });
}));

// ---------- Refunds ----------
patientRouter.get('/refunds', wrap(async (req, res) => {
  const rows = await q(
    `SELECT r.id, r.original_amount AS "originalAmount", r.refund_amount AS "refundAmount", r.status, r.due_by AS "dueBy",
            r.processed_at AS "processedAt", r.refund_reference AS "refundReference", r.note, r.created_at AS "createdAt",
            a.appt_date::text AS date, du.full_name AS "doctorName", t.token_number AS "tokenNumber"
     FROM refunds r JOIN appointments a ON a.id=r.appointment_id JOIN users du ON du.id=a.doctor_id
     LEFT JOIN tokens t ON t.appointment_id=a.id
     WHERE r.patient_id=$1 ORDER BY r.id DESC`,
    [req.user!.id]
  );
  res.json({ refunds: rows });
}));

// ---------- Prescriptions ----------
const RX = `
  SELECT pr.id, pr.created_at AS "createdAt", pr.diagnosis_notes AS notes, du.full_name AS "doctorName", d.specialization,
         COALESCE((SELECT json_agg(json_build_object('medicine',i.medicine,'dosage',i.dosage,'instructions',i.instructions,'duration',i.duration) ORDER BY i.id)
                   FROM prescription_items i WHERE i.prescription_id=pr.id),'[]'::json) AS items
  FROM prescriptions pr JOIN doctors d ON d.user_id=pr.doctor_id JOIN users du ON du.id=d.user_id`;

patientRouter.get('/prescriptions', wrap(async (req, res) => {
  res.json({ prescriptions: await q(`${RX} WHERE pr.patient_id=$1 ORDER BY pr.id DESC`, [req.user!.id]) });
}));

export function prescriptionText(rx: any, patient: { name: string; code: string }): string {
  const line = '='.repeat(56);
  const out = [
    line, '                    SEHATSLOT PRESCRIPTION', line,
    `Prescription No : RX-${String(rx.id).padStart(6, '0')}`,
    `Date            : ${new Date(rx.createdAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi' })}`,
    `Patient         : ${patient.name} (${patient.code})`,
    `Doctor          : ${rx.doctorName} - ${rx.specialization}`,
    '', 'MEDICINES', '-'.repeat(56),
  ];
  rx.items.forEach((it: any, i: number) => {
    out.push(`${i + 1}. ${it.medicine}`, `   Dosage      : ${it.dosage}`, `   Duration    : ${it.duration}`);
    if (it.instructions) out.push(`   Instructions: ${it.instructions}`);
    out.push('');
  });
  if (rx.notes) out.push('NOTES', '-'.repeat(56), rx.notes, '');
  out.push(line, 'Follow your doctor\'s advice. This document was issued digitally through SehatSlot.', line);
  return out.join('\n');
}

patientRouter.get('/prescriptions/:id/download', wrap(async (req, res) => {
  const rx = await q1<any>(`${RX} WHERE pr.id=$1 AND pr.patient_id=$2`, [req.params.id, req.user!.id]);
  if (!rx) throw new HttpError(404, 'Prescription not found');
  const p = (await q1<any>('SELECT u.full_name, p.patient_code FROM users u JOIN patients p ON p.user_id=u.id WHERE u.id=$1', [req.user!.id]))!;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="prescription-RX-${String(rx.id).padStart(6, '0')}.txt"`);
  res.send(prescriptionText(rx, { name: p.full_name, code: p.patient_code }));
}));

// ---------- Subscriptions ----------
patientRouter.get('/subscriptions', wrap(async (req, res) => {
  const rows = await q(
    `SELECT s.id, sp.name AS plan, sp.discount_percent AS "discountPercent", s.amount, s.status, s.starts_at AS "startsAt", s.ends_at AS "endsAt", s.created_at AS "createdAt"
     FROM subscriptions s JOIN subscription_plans sp ON sp.id=s.plan_id WHERE s.patient_id=$1 ORDER BY s.id DESC`,
    [req.user!.id]
  );
  res.json({ subscriptions: rows, active: await activeSubscription(req.user!.id) });
}));

patientRouter.post('/subscriptions', paymentUpload.single('screenshot'), wrap(async (req, res) => {
  const d = validate(
    z.object({ planId: z.coerce.number().int().positive(), methodId: z.coerce.number().int().positive(), reference: z.string().trim().min(4).max(60) }),
    req.body
  );
  if (!req.file) throw new HttpError(400, 'Please upload a screenshot of your payment');
  const plan = await q1<any>('SELECT id, price FROM subscription_plans WHERE id=$1 AND is_active', [d.planId]);
  if (!plan) throw new HttpError(404, 'Plan not found');
  const pm = await q1('SELECT id FROM payment_methods WHERE id=$1 AND is_active', [d.methodId]);
  if (!pm) throw new HttpError(400, 'Selected payment method is not available');
  const pending = await q1(`SELECT 1 FROM subscriptions WHERE patient_id=$1 AND status='pending'`, [req.user!.id]);
  if (pending) throw new HttpError(409, 'You already have a subscription payment waiting for verification');
  await q(
    `INSERT INTO subscriptions (patient_id, plan_id, amount, payment_method_id, screenshot, reference) VALUES ($1,$2,$3,$4,$5,$6)`,
    [req.user!.id, plan.id, plan.price, d.methodId, req.file.filename, d.reference]
  );
  await audit(req.user!.id, 'subscription_requested', `plan ${plan.id}`);
  res.status(201).json({ ok: true });
}));
