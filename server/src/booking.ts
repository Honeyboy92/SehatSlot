import { PoolClient } from 'pg';
import { pool, q, q1 } from './db';
import { Policy, allowedHospitalTypes } from './settings';
import { HttpError, isExclusionViolation, isUniqueViolation } from './util';
import { logEvent } from './tokens';

type Db = { query: PoolClient['query'] };

/**
 * Releases payment holds that timed out, freeing the slot immediately. Runs before every booking/payment/read so a
 * slot never stays blocked just because the background job has not fired yet. With no filter it releases everything.
 */
export async function releaseExpiredHolds(db: Db = pool, filter: { patientId?: number; doctorId?: number } = {}) {
  const r = await db.query(
    `UPDATE appointments SET status='cancelled', cancelled_at=now(), cancel_reason='Payment was not completed in time - slot released'
     WHERE status='awaiting_payment' AND hold_until IS NOT NULL AND hold_until < now()
       AND (($1::int IS NULL AND $2::int IS NULL) OR patient_id=$1 OR doctor_id=$2)
     RETURNING id`,
    [filter.patientId ?? null, filter.doctorId ?? null]
  );
  for (const row of r.rows) await logEvent(db, row.id, 'hold_expired');
  return r.rows.length;
}

/** Doctor must be verified, active and practising at a hospital whose type is currently bookable. Returns the effective fee. */
export async function assertBookable(doctorId: number, hospitalId: number, policy: Policy) {
  const row = await q1<any>(
    `SELECT COALESCE(dh.fee, d.consultation_fee) AS fee
     FROM doctors d JOIN users u ON u.id=d.user_id
     JOIN doctor_hospitals dh ON dh.doctor_id=d.user_id AND dh.hospital_id=$2
     JOIN hospitals h ON h.id=dh.hospital_id AND h.is_active AND h.approved AND h.type = ANY($3)
     WHERE d.user_id=$1 AND d.verified AND u.is_active`,
    [doctorId, hospitalId, allowedHospitalTypes(policy)]
  );
  if (!row) throw new HttpError(404, 'This doctor is not available for booking at the selected hospital');
  return row.fee as number;
}

export async function karachiToday() {
  return (await q1<{ d: string }>(`SELECT (now() AT TIME ZONE 'Asia/Karachi')::date::text AS d`))!.d;
}

export interface Flags {
  canCancel: boolean;
  cancelNote: string;
  canReschedule: boolean;
  rescheduleNote: string;
  refundIfCancelled: number;
}

/** What the patient may do with a booking right now, according to the configurable policy. */
export function bookingFlags(a: any, policy: Policy, paid: number): Flags {
  const hours: number = Number(a.hoursToStart);
  const tokenActive = a.tokenStatus === 'active';
  const out: Flags = { canCancel: false, cancelNote: '', canReschedule: false, rescheduleNote: '', refundIfCancelled: 0 };

  if (a.status === 'awaiting_payment') {
    out.canCancel = true;
    out.cancelNote = 'You have not paid yet, so cancelling simply releases the slot.';
  } else if (a.status === 'pending_verification') {
    out.cancelNote = 'Your payment is being verified. You can cancel or reschedule once the booking is confirmed.';
  } else if (a.status === 'confirmed' && tokenActive) {
    const refund = Math.floor((paid * policy.cancelRefundPercent) / 100);
    out.refundIfCancelled = refund;
    if (hours >= policy.cancelCutoffHours) {
      out.canCancel = true;
      out.cancelNote = refund > 0
        ? `Cancelling now refunds ${policy.cancelRefundPercent}% (Rs ${refund.toLocaleString('en-PK')}).`
        : 'Cancelling now gives no refund under the current policy.';
    } else {
      out.cancelNote = `Cancellation closes ${policy.cancelCutoffHours} hour(s) before the appointment.`;
    }
    if (a.rescheduleCount >= policy.maxReschedules) {
      out.rescheduleNote = `This booking has already been rescheduled ${a.rescheduleCount} time(s), the maximum allowed.`;
    } else if (hours < policy.rescheduleCutoffHours) {
      out.rescheduleNote = `Rescheduling closes ${policy.rescheduleCutoffHours} hour(s) before the appointment.`;
    } else {
      out.canReschedule = true;
      out.rescheduleNote = `You can move this booking ${policy.maxReschedules - a.rescheduleCount} more time(s), up to ${policy.rescheduleCutoffHours} hour(s) before it starts.`;
    }
  }
  return out;
}

export const paidAmount = async (appointmentId: number) =>
  (await q1<{ amt: number }>(`SELECT COALESCE(SUM(amount),0)::int AS amt FROM payments WHERE appointment_id=$1 AND status='approved'`, [appointmentId]))!.amt;

void q;

export const SLOT_MESSAGES: Record<string, string> = {
  booked: 'Sorry, this slot has just been taken. Please pick another time.',
  held: 'This slot is currently being held by another patient who is paying. Please pick another time, or try again in a few minutes.',
  past: 'This time has passed or starts too soon to be booked. Please pick a later slot.',
  full: "The doctor's patient limit for this session has been reached. Please choose another day.",
  blocked: 'The doctor is not available at this time. Please pick another slot.',
};

/** Translates database-level overlap/uniqueness failures into friendly conflicts. */
export function conflictFrom(e: any): HttpError | null {
  if (isExclusionViolation(e, 'ex_doctor_no_overlap') || isUniqueViolation(e, 'uq_slot_active')) return new HttpError(409, 'Sorry, this slot has just been taken or overlaps another appointment. Please pick another time.');
  if (isExclusionViolation(e, 'ex_patient_no_overlap') || isUniqueViolation(e, 'uq_patient_time_active')) return new HttpError(409, 'You already have an appointment that overlaps this time.');
  return null;
}

/** Counts active bookings in one schedule session on a date. Call while holding the schedule row lock. */
export async function sessionCount(c: PoolClient, scheduleId: number, date: string, excludeId?: number) {
  const r = await c.query(
    `SELECT COUNT(*)::int AS n FROM appointments
     WHERE schedule_id=$1 AND appt_date=$2 AND id <> COALESCE($3,-1)
       AND status IN ('awaiting_payment','pending_verification','confirmed','completed')
       AND (status <> 'awaiting_payment' OR hold_until IS NULL OR hold_until > now())`,
    [scheduleId, date, excludeId ?? null]
  );
  return r.rows[0].n as number;
}

