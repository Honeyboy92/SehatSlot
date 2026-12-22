import { departureFor, routingConfigured } from '../travel';
import { notify, flushEmails } from '../notify';
import { Router } from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { env } from '../env';
import { PoolClient } from 'pg';
import QRCode from 'qrcode';
import { pool, q, q1, tx, audit } from '../db';
import { imageUpload, requireRole, uploadedPath, validate } from '../middleware';
import { HttpError, isUniqueViolation, wrap } from '../util';
import { computeAvailability, addDays } from '../slots';
import { issueToken, logEvent, tokenForAppointment } from '../tokens';
import { getPolicy } from '../settings';
import { karachiDay, stretchLiveTokens, trackerFor } from '../queue';
import { assertBookable, bookingFlags, conflictFrom, karachiToday, paidAmount, releaseExpiredHolds, SLOT_MESSAGES, sessionCount } from '../booking';
import { REFUND_WINDOW_HOURS } from '../jobs';

const bookingLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: env.isProd ? 20 : 2000, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many booking attempts. Please wait a few minutes.' } });
const paymentLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: env.isProd ? 15 : 2000, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many payment submissions. Please wait a few minutes.' } });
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
    methods: await q(`SELECT id, name, kind, account_title AS "accountTitle", account_number AS "accountNumber", bank_name AS "bankName", instructions FROM payment_methods WHERE is_active ORDER BY id`),
  });
}));

// ---------- Booking ----------
const bookSchema = z.object({
  doctorId: z.coerce.number().int().positive(),
  hospitalId: z.coerce.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
});

patientRouter.post('/appointments', bookingLimiter, wrap(async (req, res) => {
  const d = validate(bookSchema, req.body);
  const policy = await getPolicy();
  const fee = await assertBookable(d.doctorId, d.hospitalId, policy);
  const today = await karachiToday();
  if (d.date < today) throw new HttpError(400, 'You cannot book a date in the past');
  if (d.date > addDays(today, policy.bookingWindowDays)) throw new HttpError(400, `Appointments can be booked up to ${policy.bookingWindowDays} days ahead`);

  // Free any timed-out holds first so they never block this booking.
  await releaseExpiredHolds(pool, { patientId: req.user!.id, doctorId: d.doctorId });

  const day = await computeAvailability(policy, d.doctorId, d.hospitalId, d.date);
  const slot = day.slots.find((x) => x.time === d.time);
  if (!slot) throw new HttpError(400, "This time is not part of the doctor's schedule");
  if (!slot.available) throw new HttpError(409, SLOT_MESSAGES[slot.state] || 'This slot is not available.');

  const sub = await activeSubscription(req.user!.id);
  const discount = sub ? Math.round((fee * sub.discountPercent) / 100) : 0;
  const due = fee - discount;

  try {
    const apptId = await tx(async (c) => {
      // Serialise bookings for this session so the daily capacity can never be exceeded by concurrent requests.
      const sch = await c.query('SELECT slot_minutes, max_tokens, is_active FROM schedules WHERE id=$1 FOR UPDATE', [slot.scheduleId]);
      if (!sch.rows[0]?.is_active || sch.rows[0].slot_minutes !== slot.durationMinutes) throw new HttpError(409, "The doctor's schedule just changed. Please reload and pick a slot again.");
      if ((await sessionCount(c, slot.scheduleId, d.date)) >= sch.rows[0].max_tokens) throw new HttpError(409, SLOT_MESSAGES.full);
      const r = await c.query(
        `INSERT INTO appointments (patient_id, doctor_id, hospital_id, schedule_id, appt_date, slot_time, duration_minutes, fee, discount, amount_due, hold_until)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now() + ($11 || ' minutes')::interval) RETURNING id`,
        [req.user!.id, d.doctorId, d.hospitalId, slot.scheduleId, d.date, d.time, slot.durationMinutes, fee, discount, due, String(policy.holdMinutes)]
      );
      const id: number = r.rows[0].id;
      await logEvent(c, id, 'slot_reserved', { holdMinutes: policy.holdMinutes, date: d.date, time: d.time });
      if (due === 0) await issueToken(c, id); // fully discounted: nothing to pay, confirm straight away
      return id;
    });
    res.status(201).json({ appointmentId: apptId, amountDue: due, requiresPayment: due > 0, holdMinutes: policy.holdMinutes });
  } catch (e) {
    const c = conflictFrom(e);
    if (c) throw c;
    throw e;
  }
}));

const APPT_SELECT = `
  SELECT a.id, a.booking_code AS "bookingCode", a.appt_date::text AS date, to_char(a.slot_time,'HH24:MI') AS time,
         to_char(a.slot_time + make_interval(mins => a.duration_minutes),'HH24:MI') AS "endTime", a.duration_minutes AS "durationMinutes",
         a.status, a.queue_status AS "queueStatus", a.fee, a.discount, a.amount_due AS "amountDue", a.hold_until AS "holdUntil", a.doctor_accepted AS "doctorAccepted",
         a.reschedule_count AS "rescheduleCount", a.cancelled_at AS "cancelledAt", a.cancel_reason AS "cancelReason", a.confirmed_at AS "confirmedAt",
         a.doctor_id AS "doctorId", a.hospital_id AS "hospitalId",
         EXTRACT(EPOCH FROM (((a.appt_date + a.slot_time) AT TIME ZONE 'Asia/Karachi') - now()))/3600 AS "hoursToStart",
         du.full_name AS "doctorName", d.specialization, h.name AS "hospitalName", h.location AS "hospitalLocation", h.code AS "hospitalCode",
         t.token_number AS "tokenNumber", t.status AS "tokenStatus", t.expires_at AS "expiresAt",
         (SELECT status FROM payments WHERE appointment_id=a.id ORDER BY id DESC LIMIT 1) AS "paymentStatus",
         r.status AS "refundStatus", r.refund_amount AS "refundAmount"
  FROM appointments a
  JOIN doctors d ON d.user_id=a.doctor_id JOIN users du ON du.id=d.user_id
  JOIN hospitals h ON h.id=a.hospital_id
  LEFT JOIN tokens t ON t.appointment_id=a.id
  LEFT JOIN refunds r ON r.appointment_id=a.id`;

patientRouter.get('/appointments', wrap(async (req, res) => {
  await releaseExpiredHolds(pool, { patientId: req.user!.id });
  const policy = await getPolicy();
  const rows = await q<any>(`${APPT_SELECT} WHERE a.patient_id=$1 ORDER BY a.appt_date DESC, a.slot_time DESC LIMIT 500`, [req.user!.id]);
  res.json({
    appointments: rows.map((a) => {
      const f = bookingFlags(a, policy, a.status === 'confirmed' ? a.amountDue : 0);
      return { ...a, canCancel: f.canCancel, canReschedule: f.canReschedule };
    }),
  });
}));

patientRouter.get('/appointments/:id', wrap(async (req, res) => {
  await releaseExpiredHolds(pool, { patientId: req.user!.id });
  const policy = await getPolicy();
  const a = await q1<any>(`${APPT_SELECT} WHERE a.id=$1 AND a.patient_id=$2`, [req.params.id, req.user!.id]);
  if (!a) throw new HttpError(404, 'Appointment not found');
  const paid = await paidAmount(a.id);
  const events = await q(`SELECT event, detail, created_at AS "at" FROM appointment_events WHERE appointment_id=$1 ORDER BY id`, [a.id]);
  res.json({ appointment: { ...a, paidAmount: paid }, flags: bookingFlags(a, policy, paid), events, policy });
}));

patientRouter.get('/appointments/:id/token', wrap(async (req, res) => {
  const own = await q1('SELECT 1 FROM appointments WHERE id=$1 AND patient_id=$2', [req.params.id, req.user!.id]);
  if (!own) throw new HttpError(404, 'Appointment not found');
  const t = await tokenForAppointment(Number(req.params.id));
  if (!t) throw new HttpError(404, 'No token has been issued for this appointment yet. It is created after your payment is verified.');
  res.json({ token: t });
}));

/** Digital receipt - only exists once a booking was really confirmed (payment verified or fully covered by a plan). */
patientRouter.get('/appointments/:id/receipt', wrap(async (req, res) => {
  const a = await q1<any>(
    `SELECT a.id, a.booking_code, a.status, a.appt_date::text AS date, to_char(a.slot_time,'HH24:MI') AS time,
            to_char(a.slot_time + make_interval(mins => a.duration_minutes),'HH24:MI') AS end_time, a.duration_minutes,
            a.fee, a.discount, a.amount_due, a.confirmed_at, a.reschedule_count,
            pu.full_name AS patient_name, p.patient_code, du.full_name AS doctor_name, d.specialization,
            h.name AS hospital_name, h.address AS hospital_address, h.location AS hospital_location, h.phone AS hospital_phone, h.code AS hospital_code,
            t.token_number, t.verification_code, t.status AS token_status, t.expires_at
     FROM appointments a JOIN patients p ON p.user_id=a.patient_id JOIN users pu ON pu.id=p.user_id
     JOIN doctors d ON d.user_id=a.doctor_id JOIN users du ON du.id=d.user_id JOIN hospitals h ON h.id=a.hospital_id
     LEFT JOIN tokens t ON t.appointment_id=a.id
     WHERE a.id=$1 AND a.patient_id=$2`,
    [req.params.id, req.user!.id]
  );
  if (!a) throw new HttpError(404, 'Appointment not found');
  if (!a.booking_code) throw new HttpError(409, 'A receipt is issued only after your payment has been verified and the booking is confirmed.');
  const pay = await q1<any>(
    `SELECT p.amount, p.reference, p.reviewed_at, p.receipt_no, p.created_at AS submitted_at, pm.name AS method FROM payments p LEFT JOIN payment_methods pm ON pm.id=p.method_id
     WHERE p.appointment_id=$1 AND p.status='approved' ORDER BY p.id DESC LIMIT 1`,
    [a.id]
  );
  const policy = await getPolicy();
  const qr = a.verification_code ? await QRCode.toDataURL(`SEHATSLOT:${a.verification_code}`, { margin: 1, width: 240, errorCorrectionLevel: 'M' }) : null;
  res.json({
    receipt: {
      receiptNo: `RC-${a.booking_code.replace(/^BK-/, '')}`,
      bookingCode: a.booking_code,
      issuedAt: pay?.reviewed_at || a.confirmed_at,
      bookingStatus: a.status,
      tokenNumber: a.token_number, tokenStatus: a.token_status, tokenValidUntil: a.expires_at, verificationCode: a.verification_code, qr,
      patient: { name: a.patient_name, code: a.patient_code },
      doctor: { name: a.doctor_name, specialization: a.specialization },
      hospital: { name: a.hospital_name, address: [a.hospital_address, a.hospital_location].filter(Boolean).join(', '), phone: a.hospital_phone, code: a.hospital_code },
      appointment: { date: a.date, time: a.time, endTime: a.end_time, durationMinutes: a.duration_minutes, rescheduled: a.reschedule_count },
      payment: {
        fee: a.fee, discount: a.discount, total: a.amount_due, paid: pay?.amount ?? 0,
        method: pay?.method || (a.amount_due === 0 ? 'Covered by subscription' : null),
        reference: pay?.reference ? `****${String(pay.reference).slice(-4)}` : null,
        paymentReceiptNo: pay?.receipt_no ?? null, submittedAt: pay?.submitted_at ?? null, verifiedAt: pay?.reviewed_at ?? null,
      },
      policy: {
        tokenValidityMinutes: policy.tokenValidityMinutes, cancelCutoffHours: policy.cancelCutoffHours, cancelRefundPercent: policy.cancelRefundPercent,
        rescheduleCutoffHours: policy.rescheduleCutoffHours, maxReschedules: policy.maxReschedules,
      },
    },
  });
}));

// ---------- Cancellation (policy-based) ----------
patientRouter.post('/appointments/:id/cancel', wrap(async (req, res) => {
  const policy = await getPolicy();
  const reason = validate(z.object({ reason: z.string().trim().max(200).optional().default('') }), req.body ?? {}).reason;
  const out = await tx(async (c) => {
    const r = await c.query(
      `SELECT a.id, a.status, EXTRACT(EPOCH FROM (((a.appt_date + a.slot_time) AT TIME ZONE 'Asia/Karachi') - now()))/3600 AS hours, a.patient_id
       FROM appointments a WHERE a.id=$1 AND a.patient_id=$2 FOR UPDATE`,
      [req.params.id, req.user!.id]
    );
    const a = r.rows[0];
    if (!a) throw new HttpError(404, 'Appointment not found');
    if (a.status === 'awaiting_payment') {
      await c.query(`UPDATE appointments SET status='cancelled', cancelled_at=now(), cancel_reason=$2 WHERE id=$1`, [a.id, reason || 'Cancelled by patient before payment']);
      await logEvent(c, a.id, 'cancelled', { beforePayment: true });
      return { refundAmount: 0 };
    }
    if (a.status === 'pending_verification') throw new HttpError(409, 'Your payment is still being verified. You can cancel once the booking is confirmed.');
    if (a.status !== 'confirmed') throw new HttpError(409, `This booking is ${a.status.replace('_', ' ')} and cannot be cancelled.`);
    if (Number(a.hours) < policy.cancelCutoffHours) {
      throw new HttpError(409, `Cancellation is only possible until ${policy.cancelCutoffHours} hour(s) before the appointment. Please contact support.`);
    }
    // The conditional token update is the guard: a token can be cancelled (or used/expired) only once.
    const tok = await c.query(`UPDATE tokens SET status='cancelled' WHERE appointment_id=$1 AND status='active' RETURNING id`, [a.id]);
    if (!tok.rows[0]) throw new HttpError(409, 'This token can no longer be cancelled.');
    const paid = (await c.query(`SELECT COALESCE(SUM(amount),0)::int AS amt FROM payments WHERE appointment_id=$1 AND status='approved'`, [a.id])).rows[0].amt as number;
    const refundAmount = Math.floor((paid * policy.cancelRefundPercent) / 100);
    if (refundAmount > 0) {
      await c.query(
        `INSERT INTO refunds (appointment_id, patient_id, original_amount, refund_amount, due_by, reason, refund_percent)
         VALUES ($1,$2,$3,$4, now() + ($5 || ' hours')::interval, 'cancelled', $6) ON CONFLICT (appointment_id) DO NOTHING`,
        [a.id, req.user!.id, paid, refundAmount, String(REFUND_WINDOW_HOURS), policy.cancelRefundPercent]
      );
    }
    await c.query(`UPDATE appointments SET status='cancelled', cancelled_at=now(), cancel_reason=$2 WHERE id=$1`, [a.id, reason || 'Cancelled by patient']);
    await logEvent(c, a.id, 'cancelled', { refundAmount, refundPercent: policy.cancelRefundPercent });
    await notify(c, { userId: req.user!.id, kind: 'cancelled', appointmentId: a.id, dedupeKey: `cancelled:${a.id}`, email: true,
      title: 'Booking cancelled',
      body: refundAmount > 0 ? `You cancelled this booking. A refund request of Rs ${refundAmount} (${policy.cancelRefundPercent}%) was created. It is not paid until the Refund Team verifies and sends it.` : 'You cancelled this booking. No refund is due under the policy.' });
    return { refundAmount };
  });
  await audit(req.user!.id, 'booking_cancelled', `appointment ${req.params.id}`);
  await flushEmails();
  res.json({ ok: true, ...out });
}));

// ---------- Rescheduling (same doctor and hospital, policy-based) ----------
patientRouter.post('/appointments/:id/reschedule', wrap(async (req, res) => {
  const d = validate(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), time: z.string().regex(/^\d{2}:\d{2}$/) }), req.body);
  const policy = await getPolicy();
  const a0 = await q1<any>(`SELECT doctor_id, hospital_id, appt_date::text AS date, to_char(slot_time,'HH24:MI') AS time FROM appointments WHERE id=$1 AND patient_id=$2`, [req.params.id, req.user!.id]);
  if (!a0) throw new HttpError(404, 'Appointment not found');
  if (a0.date === d.date && a0.time === d.time) throw new HttpError(400, 'That is your current appointment time. Please choose a different slot.');
  const today = await karachiToday();
  if (d.date < today) throw new HttpError(400, 'You cannot move a booking to a past date');
  if (d.date > addDays(today, policy.bookingWindowDays)) throw new HttpError(400, `Appointments can be booked up to ${policy.bookingWindowDays} days ahead`);
  await assertBookable(a0.doctor_id, a0.hospital_id, policy);

  const day = await computeAvailability(policy, a0.doctor_id, a0.hospital_id, d.date, Number(req.params.id));
  const slot = day.slots.find((x) => x.time === d.time);
  if (!slot) throw new HttpError(400, "This time is not part of the doctor's schedule");
  if (!slot.available) throw new HttpError(409, SLOT_MESSAGES[slot.state] || 'This slot is not available.');

  try {
    await tx(async (c) => {
      const r = await c.query(
        `SELECT a.id, a.status, a.reschedule_count, a.appt_date::text AS date, to_char(a.slot_time,'HH24:MI') AS time,
                EXTRACT(EPOCH FROM (((a.appt_date + a.slot_time) AT TIME ZONE 'Asia/Karachi') - now()))/3600 AS hours
         FROM appointments a WHERE a.id=$1 AND a.patient_id=$2 FOR UPDATE`,
        [req.params.id, req.user!.id]
      );
      const a = r.rows[0];
      if (!a) throw new HttpError(404, 'Appointment not found');
      if (a.status !== 'confirmed') throw new HttpError(409, 'Only confirmed (paid) bookings can be rescheduled.');
      if (a.reschedule_count >= policy.maxReschedules) throw new HttpError(409, `This booking was already rescheduled ${a.reschedule_count} time(s), the maximum allowed.`);
      if (Number(a.hours) < policy.rescheduleCutoffHours) throw new HttpError(409, `Rescheduling closes ${policy.rescheduleCutoffHours} hour(s) before the appointment.`);

      const sch = await c.query('SELECT slot_minutes, max_tokens, is_active FROM schedules WHERE id=$1 FOR UPDATE', [slot.scheduleId]);
      if (!sch.rows[0]?.is_active || sch.rows[0].slot_minutes !== slot.durationMinutes) throw new HttpError(409, "The doctor's schedule just changed. Please reload and pick a slot again.");
      if ((await sessionCount(c, slot.scheduleId, d.date, a.id)) >= sch.rows[0].max_tokens) throw new HttpError(409, SLOT_MESSAGES.full);

      await c.query(
        `UPDATE appointments SET appt_date=$2, slot_time=$3, duration_minutes=$4, schedule_id=$5, reschedule_count=reschedule_count+1 WHERE id=$1`,
        [a.id, d.date, d.time, slot.durationMinutes, slot.scheduleId]
      );
      // Same token, same QR - only its validity window moves with the new start time (still 60-120 minutes after start).
      const tok = await c.query(
        `UPDATE tokens t SET expires_at = ((a.appt_date + a.slot_time) AT TIME ZONE 'Asia/Karachi') + ($2 || ' minutes')::interval
         FROM appointments a WHERE a.id=t.appointment_id AND t.appointment_id=$1 AND t.status='active' RETURNING t.id`,
        [a.id, String(policy.tokenValidityMinutes)]
      );
      if (!tok.rows[0]) throw new HttpError(409, 'This token is no longer active, so the booking cannot be moved.');
      await logEvent(c, a.id, 'rescheduled', { from: { date: a.date, time: a.time }, to: { date: d.date, time: d.time } });
    });
  } catch (e) {
    const c = conflictFrom(e);
    if (c) throw c;
    throw e;
  }
  await audit(req.user!.id, 'booking_rescheduled', `appointment ${req.params.id}`);
  res.json({ ok: true });
}));

// ---------- Payment submission ----------
patientRouter.post('/appointments/:id/pay', paymentLimiter, paymentUpload.single('screenshot'), wrap(async (req, res) => {
  const d = validate(z.object({ methodId: z.coerce.number().int().positive(), reference: z.string().trim().min(4).max(60), payerAccount: z.string().trim().max(40).optional().default(''), paidAt: z.string().trim().max(40).optional().default('') }), req.body);
  if (!req.file) throw new HttpError(400, 'Please upload a screenshot of your payment');
  const method = await q1('SELECT id FROM payment_methods WHERE id=$1 AND is_active', [d.methodId]);
  if (!method) throw new HttpError(400, 'Selected payment method is not available');
  await releaseExpiredHolds(pool, { patientId: req.user!.id }); // a timed-out hold is released, never paid into
  try {
    await tx(async (c) => {
      const a = await c.query(`SELECT id, amount_due, status FROM appointments WHERE id=$1 AND patient_id=$2 FOR UPDATE`, [req.params.id, req.user!.id]);
      if (!a.rows[0]) throw new HttpError(404, 'Appointment not found');
      if (a.rows[0].status === 'cancelled') throw new HttpError(409, 'Your slot hold expired and the slot was released. Please book again.');
      if (a.rows[0].status !== 'awaiting_payment') throw new HttpError(409, 'This appointment is not waiting for payment');
      await c.query(
        `INSERT INTO payments (appointment_id, patient_id, method_id, amount, reference, screenshot, payer_account, paid_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [a.rows[0].id, req.user!.id, d.methodId, a.rows[0].amount_due, d.reference, req.file!.filename, d.payerAccount || null, d.paidAt && !isNaN(Date.parse(d.paidAt)) ? new Date(d.paidAt).toISOString() : null]
      );
      await c.query(`UPDATE appointments SET status='pending_verification', hold_until=NULL WHERE id=$1`, [a.rows[0].id]);
      await logEvent(c, a.rows[0].id, 'payment_submitted', { reference: `****${d.reference.slice(-4)}` });
    });
  } catch (e) {
    if (isUniqueViolation(e, 'uq_payment_ref')) throw new HttpError(409, 'This transaction ID has already been used. Please check the reference number.');
    throw e;
  }
  res.status(201).json({ ok: true, message: 'Payment submitted. It is NOT confirmed yet: our accountant checks the transaction ID in the provider account first. Your token appears once it is verified.' });
}));

patientRouter.get('/payments', wrap(async (req, res) => {
  const rows = await q(
    `SELECT p.id, p.amount, p.reference, p.status, p.receipt_no AS "receiptNo", p.review_note AS "reviewNote", p.created_at AS "createdAt", p.reviewed_at AS "reviewedAt",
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

patientRouter.post('/subscriptions', paymentLimiter, paymentUpload.single('screenshot'), wrap(async (req, res) => {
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

// ---------- Live queue tracking ----------
const QUEUE_APPT = `
  SELECT a.id, a.doctor_id AS "doctorId", a.hospital_id AS "hospitalId", a.appt_date::text AS date, to_char(a.slot_time,'HH24:MI') AS time, a.status,
         du.full_name AS "doctorName", h.name AS "hospitalName", t.token_number AS "tokenNumber"
  FROM appointments a JOIN doctors d ON d.user_id=a.doctor_id JOIN users du ON du.id=d.user_id JOIN hospitals h ON h.id=a.hospital_id
  LEFT JOIN tokens t ON t.appointment_id=a.id`;

patientRouter.get('/queue', wrap(async (req, res) => {
  const today = await karachiDay();
  await stretchLiveTokens();
  const buffer = (await getPolicy()).queueArrivalBufferMinutes;
  const rows = await q<any>(`${QUEUE_APPT} WHERE a.patient_id=$1 AND a.appt_date=$2 AND a.status IN ('confirmed','completed') ORDER BY a.slot_time`, [req.user!.id, today]);
  const upcoming = await q1<any>(`SELECT COUNT(*)::int AS n FROM appointments WHERE patient_id=$1 AND appt_date > $2 AND status='confirmed'`, [req.user!.id, today]);
  res.json({ today, items: await Promise.all(rows.map((a) => trackerFor(a, today, buffer))), upcomingLater: upcoming?.n ?? 0 });
}));

patientRouter.get('/appointments/:id/queue', wrap(async (req, res) => {
  const a = await q1<any>(`${QUEUE_APPT} WHERE a.id=$1 AND a.patient_id=$2`, [req.params.id, req.user!.id]);
  if (!a) throw new HttpError(404, 'Appointment not found');
  const today = await karachiDay();
  await stretchLiveTokens();
  res.json({ tracker: await trackerFor(a, today, (await getPolicy()).queueArrivalBufferMinutes) });
}));

// ---------- Travel time / departure suggestion ----------
patientRouter.get('/appointments/:id/departure', wrap(async (req, res) => {
  const d = validate(z.object({ lat: z.coerce.number().min(-90).max(90).optional(), lng: z.coerce.number().min(-180).max(180).optional() }), req.query);
  const origin = d.lat != null && d.lng != null ? { lat: d.lat, lng: d.lng } : undefined;
  res.json({ departure: await departureFor(req.user!.id, Number(req.params.id), origin), routingAvailable: routingConfigured() });
}));

patientRouter.put('/appointments/:id/travel', wrap(async (req, res) => {
  const d = validate(z.object({ minutes: z.number().int().min(0).max(600).nullable() }), req.body);
  const r = await q1(`UPDATE appointments SET travel_minutes=$3 WHERE id=$1 AND patient_id=$2 AND status IN ('confirmed','pending_verification','awaiting_payment') RETURNING id`, [req.params.id, req.user!.id, d.minutes]);
  if (!r) throw new HttpError(404, 'Appointment not found');
  res.json({ departure: await departureFor(req.user!.id, Number(req.params.id)) });
}));

// ---------- Chat (direct messages with a doctor the patient has actually booked with) ----------
async function assertPatientDoctorLink(patientId: number, doctorId: number) {
  const r = await q1(`SELECT 1 FROM appointments WHERE patient_id=$1 AND doctor_id=$2 LIMIT 1`, [patientId, doctorId]);
  if (!r) throw new HttpError(403, 'You can only message a doctor you have booked an appointment with');
}

patientRouter.get('/chats', wrap(async (req, res) => {
  res.json({
    chats: await q(
      `SELECT d.user_id AS "doctorId", u.full_name AS "doctorName", u.profile_picture AS "doctorPhoto", d.doctor_code AS "doctorCode", d.specialization,
              m.body AS "lastMessage", m.created_at AS "lastAt", m.sender_role AS "lastSenderRole",
              (SELECT COUNT(*)::int FROM chat_messages WHERE patient_id=$1 AND doctor_id=d.user_id AND sender_role='doctor' AND NOT read_by_patient) AS "unread"
       FROM (SELECT DISTINCT doctor_id FROM appointments WHERE patient_id=$1) ap
       JOIN doctors d ON d.user_id=ap.doctor_id JOIN users u ON u.id=d.user_id
       LEFT JOIN LATERAL (SELECT body, created_at, sender_role FROM chat_messages WHERE patient_id=$1 AND doctor_id=d.user_id ORDER BY created_at DESC LIMIT 1) m ON TRUE
       ORDER BY m.created_at DESC NULLS LAST, u.full_name`,
      [req.user!.id]
    ),
  });
}));

patientRouter.get('/chats/:doctorId', wrap(async (req, res) => {
  const doctorId = Number(req.params.doctorId);
  await assertPatientDoctorLink(req.user!.id, doctorId);
  const messages = await q(
    `SELECT id, sender_role AS "senderRole", body, created_at AS "createdAt" FROM chat_messages WHERE patient_id=$1 AND doctor_id=$2 ORDER BY created_at`,
    [req.user!.id, doctorId]
  );
  await q(`UPDATE chat_messages SET read_by_patient=TRUE WHERE patient_id=$1 AND doctor_id=$2 AND sender_role='doctor' AND NOT read_by_patient`, [req.user!.id, doctorId]);
  const doctor = await q1(`SELECT u.full_name AS "fullName", d.doctor_code AS "doctorCode" FROM doctors d JOIN users u ON u.id=d.user_id WHERE d.user_id=$1`, [doctorId]);
  res.json({ messages, doctor });
}));

patientRouter.post('/chats/:doctorId/messages', wrap(async (req, res) => {
  const doctorId = Number(req.params.doctorId);
  await assertPatientDoctorLink(req.user!.id, doctorId);
  const d = validate(z.object({ body: z.string().trim().min(1).max(3000) }), req.body);
  const r = await q1<any>(
    `INSERT INTO chat_messages (patient_id, doctor_id, sender_role, body) VALUES ($1,$2,'patient',$3) RETURNING id, created_at AS "createdAt"`,
    [req.user!.id, doctorId, d.body]
  );
  res.status(201).json({ id: r!.id, createdAt: r!.createdAt });
}));
