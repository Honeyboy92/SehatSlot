import { PoolClient } from 'pg';
import { pool, q, q1, tx } from './db';
import { assertBookable, conflictFrom, releaseExpiredHolds, SLOT_MESSAGES, sessionCount } from './booking';
import { getPolicy } from './settings';
import { buildDay, loadDoctorData } from './slots';
import { issueToken, logEvent } from './tokens';
import { HttpError, newPublicId, normalizeCode } from './util';

export type ArrivalMethod = 'qr' | 'code' | 'manual' | 'staff' | 'walk_in';

const fmt = (d: any) => new Date(d).toLocaleString('en-GB', { timeZone: 'Asia/Karachi' });

export interface CheckInOpts {
  appointmentId?: number;
  code?: string;
  by: number;
  method: ArrivalMethod;
  /** receptionists may only check in bookings of their own hospitals */
  hospitalIds?: number[];

}

/**
 * Marks a patient as arrived. The appointment keeps its place and its status (confirmed): checking in only records
 * that the patient is physically present and consumes the token, so the same QR can never be used twice.
 */
export async function checkIn(o: CheckInOpts) {
  return tx(async (c) => {
    if (o.code && o.appointmentId) throw new HttpError(400,'Use one check-in identifier');
    if (!o.code && (o.method==='qr' || o.method==='code')) throw new HttpError(400,'Token code required');
    let id = o.appointmentId;
    if (!id) {
      const t = await c.query(`SELECT appointment_id FROM tokens WHERE verification_code=$1`, [normalizeCode(o.code || '')]);
      if (!t.rows[0]) throw new HttpError(404, 'No token found for this code');
      id = t.rows[0].appointment_id as number;
    }
    const r = await c.query(
      `SELECT a.id, a.status, a.hospital_id, a.arrived_at, a.appt_date::text AS date, (a.appt_date = (now() AT TIME ZONE 'Asia/Karachi')::date) AS is_today,
              t.id AS token_id, t.status AS token_status, (t.expires_at < now()) AS token_past
       FROM appointments a LEFT JOIN tokens t ON t.appointment_id=a.id WHERE a.id=$1 FOR UPDATE OF a`,
      [id]
    );
    const a = r.rows[0];
    if (!a) throw new HttpError(404, 'Appointment not found');
    if (o.hospitalIds && !o.hospitalIds.includes(a.hospital_id)) throw new HttpError(403, 'This booking belongs to a hospital you are not assigned to');
    if (a.arrived_at) throw new HttpError(409, `Already used - this patient was checked in at ${fmt(a.arrived_at)}. Duplicate check-in is not allowed.`);
    if (a.status === 'cancelled') throw new HttpError(409, 'This booking was cancelled. The token is no longer valid.');
    if (a.status === 'expired' || (a.token_status === 'active' && a.token_past)) throw new HttpError(409, 'This token has expired and can no longer be used.');
    if (a.status !== 'confirmed' || !a.token_id) throw new HttpError(409, `This booking is ${String(a.status).replace('_', ' ')} and cannot be checked in.`);
    if (a.token_status === 'rejected') throw new HttpError(409, 'This token was rejected.');
    if (a.token_status !== 'active') throw new HttpError(409, 'This token is not valid.');
    if (!a.is_today) throw new HttpError(409, `This appointment is for ${a.date}, not today.`);
    await c.query(`UPDATE appointments SET arrived_at=now(), arrived_by=$2, arrival_method=$3 WHERE id=$1`, [a.id, o.by, o.method]);
    const token = await c.query(`UPDATE tokens SET status='used', verified_by=COALESCE(verified_by,$2), verified_at=COALESCE(verified_at, now())
      WHERE appointment_id=$1 AND status='active' AND expires_at>clock_timestamp()
        AND ($3::text IS NULL OR verification_code=$3) RETURNING id`, [a.id, o.by, o.code?normalizeCode(o.code):null]);
    if (!token.rowCount) throw new HttpError(409,'Token no longer valid');
    await logEvent(c, a.id, 'arrived', { method: o.method, by: o.by });
    return a.id as number;
  });
}

// ---------------------------------------------------------------- walk-ins

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Real free slots for walking in today: nothing booked, held or blocked; a slot already under way still counts until it ends. */
export async function walkInSlots(doctorId: number, hospitalId: number, date: string) {
  const policy = await getPolicy();
  await releaseExpiredHolds(pool, { doctorId });
  const data = await loadDoctorData([doctorId], date, date, [hospitalId]);
  const day = buildDay(data, { ...policy, leadMinutes: -600 }, doctorId, hospitalId, date);
  return day.slots.filter((s) => s.available && toMin(s.end) > data.nowMinutes);
}

export interface WalkInInput {
  doctorId: number;
  hospitalId: number;
  date: string;
  time?: string;
  fullName: string;
  phone: string;
  age?: number | null;
  gender?: 'male' | 'female' | 'other' | null;
  cashCollected?: number | null;
  registeredBy: number;
}

async function walkInPatient(c: PoolClient, d: WalkInInput): Promise<number> {
  const ex = await c.query(`SELECT u.id FROM users u JOIN patients p ON p.user_id=u.id WHERE u.is_walk_in AND p.phone=$1 ORDER BY u.id LIMIT 1`, [d.phone]);
  if (ex.rows[0]) {
    await c.query(`UPDATE users SET full_name=$2 WHERE id=$1`, [ex.rows[0].id, d.fullName]);
    await c.query(`UPDATE patients SET age=COALESCE($2,age), gender=COALESCE($3,gender) WHERE user_id=$1`, [ex.rows[0].id, d.age ?? null, d.gender ?? null]);
    return ex.rows[0].id;
  }
  const u = await c.query(
    `INSERT INTO users (role, full_name, email, password_hash, is_walk_in) VALUES ('patient',$1,$2,NULL,TRUE) RETURNING id`,
    [d.fullName, `walkin-${newPublicId('W').toLowerCase()}@walkin.invalid`]
  );
  await c.query(`INSERT INTO patients (user_id, patient_code, age, phone, gender) VALUES ($1,$2,$3,$4,$5)`, [u.rows[0].id, newPublicId('SP-P'), d.age ?? null, d.phone, d.gender ?? null]);
  return u.rows[0].id;
}

/**
 * Registers a patient who walks in. The walk-in gets a REAL free slot (never one that belongs to a confirmed or held booking):
 * the same exclusion constraints that protect online bookings protect this insert, so a confirmed appointment can't be displaced.
 */
export async function createWalkIn(d: WalkInInput) {
  const policy = await getPolicy();
  const fee = await assertBookable(d.doctorId, d.hospitalId, policy);
  const free = await walkInSlots(d.doctorId, d.hospitalId, d.date);
  const slot = d.time ? free.find((s) => s.time === d.time) : free[0];
  if (!slot) {
    throw new HttpError(409, d.time ? 'That slot is no longer free. Confirmed and held appointments are never overridden - pick another slot.' : 'No free slot is left for this doctor today. Existing appointments cannot be displaced.');
  }
  try {
    return await tx(async (c) => {
      const sch = await c.query('SELECT slot_minutes, max_tokens, is_active FROM schedules WHERE id=$1 FOR UPDATE', [slot.scheduleId]);
      if (!sch.rows[0]?.is_active || sch.rows[0].slot_minutes !== slot.durationMinutes) throw new HttpError(409, "The doctor's schedule just changed. Please reload.");
      if ((await sessionCount(c, slot.scheduleId, d.date)) >= sch.rows[0].max_tokens) throw new HttpError(409, SLOT_MESSAGES.full);
      const patientId = await walkInPatient(c, d);
      const r = await c.query(
        `INSERT INTO appointments (patient_id, doctor_id, hospital_id, schedule_id, appt_date, slot_time, duration_minutes, fee, discount, amount_due, status, hold_until, source, registered_by, cash_collected)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,0,$8,'pending_verification', NULL, 'walk_in', $9, $10) RETURNING id`,
        [patientId, d.doctorId, d.hospitalId, slot.scheduleId, d.date, slot.time, slot.durationMinutes, fee, d.registeredBy, d.cashCollected ?? null]
      );
      const id: number = r.rows[0].id;
      await logEvent(c, id, 'walk_in_registered', { by: d.registeredBy, time: slot.time, cashCollected: d.cashCollected ?? null });
      await issueToken(c, id);
      await c.query(`UPDATE appointments SET arrived_at=now(), arrived_by=$2, arrival_method='walk_in' WHERE id=$1`, [id, d.registeredBy]);
      await c.query(`UPDATE tokens SET status='used', verified_by=$2, verified_at=now() WHERE appointment_id=$1`, [id, d.registeredBy]);
      await logEvent(c, id, 'arrived', { method: 'walk_in', by: d.registeredBy });
      return { id, time: slot.time, endTime: slot.end, patientId };
    });
  } catch (e) {
    const c = conflictFrom(e);
    if (c) throw c;
    throw e;
  }
}

export async function walkInTicket(id: number) {
  return q1<any>(
    `SELECT a.id, a.booking_code AS "bookingCode", t.token_number AS "tokenNumber", a.appt_date::text AS date, to_char(a.slot_time,'HH24:MI') AS time,
            pu.full_name AS "patientName", p.patient_code AS "patientCode", du.full_name AS "doctorName", h.name AS "hospitalName", a.fee, a.cash_collected AS "cashCollected"
     FROM appointments a JOIN tokens t ON t.appointment_id=a.id JOIN patients p ON p.user_id=a.patient_id JOIN users pu ON pu.id=p.user_id
     JOIN users du ON du.id=a.doctor_id JOIN hospitals h ON h.id=a.hospital_id WHERE a.id=$1`,
    [id]
  );
}
