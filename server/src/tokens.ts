import { PoolClient } from 'pg';
import QRCode from 'qrcode';
import { q1 } from './db';
import { getPolicy } from './settings';
import { notify } from './notify';
import { HttpError, isUniqueViolation, newVerificationCode, randomCode } from './util';

export async function logEvent(c: { query: PoolClient['query'] }, appointmentId: number, event: string, detail?: Record<string, unknown>) {
  await c.query('INSERT INTO appointment_events (appointment_id, event, detail) VALUES ($1,$2,$3)', [appointmentId, event, detail ? JSON.stringify(detail) : null]);
}

/** Token validity is always 60-120 minutes after the appointment starts - separate from the consultation duration. */
export async function tokenValidityMinutes() {
  return (await getPolicy()).tokenValidityMinutes;
}

/**
 * Confirms an appointment after successful payment and issues its booking ID and token inside an existing transaction.
 * The appointment row is locked, so double-approval can never create two tokens.
 */
export async function issueToken(c: PoolClient, appointmentId: number) {
  const a = await c.query(`SELECT id, status, hold_until FROM appointments WHERE id=$1 FOR UPDATE`, [appointmentId]);
  if (!a.rows[0]) throw new HttpError(404, 'Appointment not found');
  if (!['awaiting_payment', 'pending_verification'].includes(a.rows[0].status)) {
    throw new HttpError(409, `Appointment is already ${a.rows[0].status}`);
  }
  const validity = await tokenValidityMinutes();
  const tokenNumber = `ST-${String(appointmentId).padStart(7, '0')}`;
  for (let i = 0; i < 8; i++) {
    const code = newVerificationCode();
    const booking = `BK-${randomCode(8)}`;
    try {
      await c.query('SAVEPOINT tok');
      await c.query(
        `INSERT INTO tokens (appointment_id, token_number, verification_code, expires_at)
         SELECT a.id, $2, $3, ((a.appt_date + a.slot_time) AT TIME ZONE 'Asia/Karachi') + ($4 || ' minutes')::interval
         FROM appointments a WHERE a.id=$1`,
        [appointmentId, tokenNumber, code, String(validity)]
      );
      await c.query(`UPDATE appointments SET status='confirmed', hold_until=NULL, confirmed_at=now(), booking_code=COALESCE(booking_code,$2) WHERE id=$1`, [appointmentId, booking]);
      await c.query('RELEASE SAVEPOINT tok');
      await logEvent(c, appointmentId, 'confirmed', { tokenNumber });
      const info = (await c.query(
        `SELECT a.patient_id, a.appt_date::text AS date, to_char(a.slot_time,'HH24:MI') AS time, a.booking_code, du.full_name AS doctor, h.name AS hospital
         FROM appointments a JOIN users du ON du.id=a.doctor_id JOIN hospitals h ON h.id=a.hospital_id WHERE a.id=$1`, [appointmentId])).rows[0];
      if (info) {
        await notify(c, { userId: info.patient_id, kind: 'booking_confirmed', appointmentId, email: true, dedupeKey: `confirmed:${appointmentId}`,
          title: 'Appointment confirmed',
          body: `Your appointment with ${info.doctor} at ${info.hospital} on ${info.date} at ${info.time} is confirmed. Booking ID ${info.booking_code}, token ${tokenNumber}. Show the QR code at reception.` });
      }
      return;
    } catch (e) {
      await c.query('ROLLBACK TO SAVEPOINT tok');
      if (!isUniqueViolation(e, 'verification_code') && !isUniqueViolation(e, 'booking_code')) throw e;
    }
  }
  throw new HttpError(500, 'Could not generate a token, please retry');
}

export const TOKEN_SELECT = `
  t.id AS "tokenId", t.token_number AS "tokenNumber", t.verification_code AS "verificationCode", t.status AS "tokenStatus",
  t.expires_at AS "expiresAt", t.verified_at AS "verifiedAt",
  a.id AS "appointmentId", a.booking_code AS "bookingCode", a.appt_date::text AS "date", to_char(a.slot_time,'HH24:MI') AS "time",
  to_char(a.slot_time + make_interval(mins => a.duration_minutes),'HH24:MI') AS "endTime", a.duration_minutes AS "durationMinutes", a.status AS "appointmentStatus",
  pu.full_name AS "patientName", p.patient_code AS "patientCode",
  du.full_name AS "doctorName", d.specialization, h.name AS "hospitalName", h.location AS "hospitalLocation"`;

export const TOKEN_FROM = `
  FROM tokens t
  JOIN appointments a ON a.id=t.appointment_id
  JOIN patients p ON p.user_id=a.patient_id JOIN users pu ON pu.id=p.user_id
  JOIN doctors d ON d.user_id=a.doctor_id JOIN users du ON du.id=d.user_id
  JOIN hospitals h ON h.id=a.hospital_id`;

export async function tokenForAppointment(appointmentId: number) {
  const t = await q1<any>(`SELECT ${TOKEN_SELECT} ${TOKEN_FROM} WHERE a.id=$1`, [appointmentId]);
  if (!t) return null;
  // QR encodes only the verification code - no personal data is stored inside the image.
  const qr = await QRCode.toDataURL(`SEHATSLOT:${t.verificationCode}`, { margin: 1, width: 360, errorCorrectionLevel: 'M' });
  return { ...t, qr };
}
