import { PoolClient } from 'pg';
import QRCode from 'qrcode';
import { q1 } from './db';
import { getSettings } from './settings';
import { HttpError, isUniqueViolation, newVerificationCode } from './util';

/**
 * Confirms an appointment and issues its token inside an existing transaction.
 * The appointment row is locked, so double-approval can never create two tokens.
 */
export async function issueToken(c: PoolClient, appointmentId: number) {
  const a = await c.query(
    `SELECT id, appt_date::text AS appt_date, status FROM appointments WHERE id=$1 FOR UPDATE`,
    [appointmentId]
  );
  if (!a.rows[0]) throw new HttpError(404, 'Appointment not found');
  if (!['awaiting_payment', 'pending_verification'].includes(a.rows[0].status)) {
    throw new HttpError(409, `Appointment is already ${a.rows[0].status}`);
  }
  const grace = Number((await getSettings()).token_grace_minutes) || 60;
  const tokenNumber = `ST-${a.rows[0].appt_date.replace(/-/g, '')}-${String(appointmentId).padStart(6, '0')}`;
  for (let i = 0; i < 8; i++) {
    const code = newVerificationCode();
    try {
      await c.query('SAVEPOINT tok');
      await c.query(
        `INSERT INTO tokens (appointment_id, token_number, verification_code, expires_at)
         SELECT a.id, $2, $3, ((a.appt_date + a.slot_time) AT TIME ZONE 'Asia/Karachi') + ($4 || ' minutes')::interval
         FROM appointments a WHERE a.id=$1`,
        [appointmentId, tokenNumber, code, String(grace)]
      );
      await c.query('RELEASE SAVEPOINT tok');
      await c.query(`UPDATE appointments SET status='confirmed', hold_until=NULL WHERE id=$1`, [appointmentId]);
      return;
    } catch (e) {
      await c.query('ROLLBACK TO SAVEPOINT tok');
      if (!isUniqueViolation(e, 'verification_code')) throw e;
    }
  }
  throw new HttpError(500, 'Could not generate a token, please retry');
}

export const TOKEN_SELECT = `
  t.id AS "tokenId", t.token_number AS "tokenNumber", t.verification_code AS "verificationCode", t.status AS "tokenStatus",
  t.expires_at AS "expiresAt", t.verified_at AS "verifiedAt",
  a.id AS "appointmentId", a.appt_date::text AS "date", to_char(a.slot_time,'HH24:MI') AS "time", a.status AS "appointmentStatus",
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
