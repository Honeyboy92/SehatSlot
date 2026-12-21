import { notify } from './notify';
import { PoolClient } from 'pg';
import { q } from './db';
import { mailEnabled, sendMail } from './mailer';
import { logEvent } from './tokens';
import { REFUND_WINDOW_HOURS } from './jobs';

export type CancelCause = 'doctor_cancelled' | 'doctor_absent' | 'hospital_cancelled';

export const CAUSE_TEXT: Record<CancelCause, string> = {
  doctor_cancelled: 'the doctor cancelled your appointment',
  doctor_absent: 'the doctor is absent on that day',
  hospital_cancelled: 'the hospital cancelled the appointment',
};

export async function refundMessage(c: { query: PoolClient['query'] }, refundId: number, role: 'patient' | 'refund_team' | 'founder' | 'accountant' | 'system', senderId: number | null, body: string, internal = false) {
  await c.query('INSERT INTO refund_messages (refund_id, sender_id, sender_role, body, internal) VALUES ($1,$2,$3,$4,$5)', [refundId, senderId, role, body, internal]);
}

export interface CancelResult { cancelled: number; skipped: number; refundTotal: number; notify: { email: string; name: string; date: string; time: string; cause: CancelCause; reason: string; refundAmount: number }[] }

/**
 * Cancels bookings because the DOCTOR or the HOSPITAL cannot see the patient. This is never the patient's fault, so every rupee they
 * paid (or submitted for verification) goes into a 100% refund REQUEST for the Refund Team. Nothing is marked as refunded here:
 * the money only moves once the Refund Team verifies and processes it.
 * Bookings already in consultation / seen / past are left alone.
 */
export async function cancelBookings(c: PoolClient, ids: number[], cause: CancelCause, reason: string, actorId: number | null): Promise<CancelResult> {
  const out: CancelResult = { cancelled: 0, skipped: 0, refundTotal: 0, notify: [] };
  for (const id of ids) {
    const r = await c.query(
      `SELECT a.id, a.patient_id, a.status, a.queue_status, a.hospital_id, a.doctor_id, a.appt_date::text AS date, to_char(a.slot_time,'HH24:MI') AS time,
              (a.appt_date >= (now() AT TIME ZONE 'Asia/Karachi')::date) AS ok_date
       FROM appointments a WHERE a.id=$1 FOR UPDATE`, [id]);
    const a = r.rows[0];
    if (!a || !['awaiting_payment', 'pending_verification', 'confirmed'].includes(a.status) || !['waiting', 'skipped'].includes(a.queue_status) || !a.ok_date) { out.skipped++; continue; }
    await c.query(`UPDATE tokens SET status='cancelled' WHERE appointment_id=$1 AND status IN ('active','used')`, [id]);
    await c.query(
      `UPDATE appointments SET status='cancelled', cancelled_at=now(), cancel_reason=$2, cancelled_by=$3, cancel_cause=$4, delayed_until=NULL, hold_until=NULL WHERE id=$1`,
      [id, reason, cause === 'hospital_cancelled' ? 'hospital' : 'doctor', cause]
    );
    const pay = (await c.query(
      `SELECT COALESCE(SUM(amount) FILTER (WHERE status='approved'),0)::int AS approved, COALESCE(SUM(amount) FILTER (WHERE status='pending'),0)::int AS pending FROM payments WHERE appointment_id=$1`, [id])).rows[0];
    const total: number = pay.approved + pay.pending;
    let refundId: number | null = null;
    if (total > 0) {
      const ins = await c.query(
        `INSERT INTO refunds (appointment_id, patient_id, original_amount, refund_amount, refund_percent, due_by, reason, cause_note)
         VALUES ($1,$2,$3,$3,100, now() + ($4 || ' hours')::interval, $5, $6) ON CONFLICT (appointment_id) DO NOTHING RETURNING id`,
        [id, a.patient_id, total, String(REFUND_WINDOW_HOURS), cause, reason]
      );
      refundId = ins.rows[0]?.id ?? null;
      if (refundId) {
        out.refundTotal += total;
        await refundMessage(c, refundId, 'system', null,
          `Your appointment on ${a.date} at ${a.time} was cancelled because ${CAUSE_TEXT[cause]}. Reason given: ${reason}. A full (100%) refund request of Rs ${total} has been created and sent to the SehatSlot Refund Team. ` +
          (pay.pending > 0 ? 'Your payment had not been verified yet, so the Refund Team will first confirm it with the accountant. ' : '') +
          'The refund is NOT paid yet - its status will change here only after the team has verified and sent it. Please add your refund account details on this page.');
      }
    }
    await logEvent(c, id, 'cancelled', { by: cause === 'hospital_cancelled' ? 'hospital' : 'doctor', cause, reason, refundAmount: total, refundStatus: refundId ? 'requested' : 'none', actor: actorId });
    await c.query(`UPDATE queue_sessions SET version=version+1 WHERE doctor_id=$1 AND hospital_id=$2 AND queue_date=$3`, [a.doctor_id, a.hospital_id, a.date]);
    await notify(c, { userId: a.patient_id, kind: 'cancelled', appointmentId: id, refundId, dedupeKey: `cancelled:${id}`,
      title: 'Your appointment was cancelled',
      body: `Your appointment on ${a.date} at ${a.time} was cancelled because ${CAUSE_TEXT[cause]}. ` + (total > 0 ? `A 100% refund request of Rs ${total} was sent to the Refund Team. It is not paid yet - follow it under Refunds.` : 'You had not paid, so nothing is due.') });
    const u = await c.query(`SELECT email, full_name FROM users WHERE id=$1 AND NOT is_walk_in`, [a.patient_id]);
    if (u.rows[0]) out.notify.push({ email: u.rows[0].email, name: u.rows[0].full_name, date: a.date, time: a.time, cause, reason, refundAmount: total });
    out.cancelled++;
  }
  return out;
}

/** Best-effort e-mail after the transaction committed. The in-app message/appointment status is the reliable notice. */
export function notifyCancelled(list: CancelResult['notify']) {
  if (!mailEnabled) return;
  for (const n of list) {
    sendMail({
      to: n.email,
      subject: 'Your SehatSlot appointment was cancelled',
      text: `Hello ${n.name},\n\nYour appointment on ${n.date} at ${n.time} was cancelled because ${CAUSE_TEXT[n.cause]}.\nReason: ${n.reason}\n\n` +
        (n.refundAmount > 0
          ? `We have created a full refund request of Rs ${n.refundAmount} for our Refund Team. It has NOT been paid yet. Please log in to SehatSlot > Refunds, add your JazzCash/EasyPaisa/bank details and follow the status there. We will tell you once the refund has actually been sent and verified.\n`
          : 'You had not paid for this booking, so nothing is due.\n') +
        '\nYou can book another slot any time on SehatSlot.',
    }).catch(() => undefined);
  }
}

export function notifyRefundMessage(patientId: number, subject: string, text: string) {
  if (!mailEnabled) return;
  q<{ email: string; is_walk_in: boolean }>('SELECT email, is_walk_in FROM users WHERE id=$1', [patientId])
    .then((r) => { if (r[0] && !r[0].is_walk_in) return sendMail({ to: r[0].email, subject, text }); })
    .catch(() => undefined);
}

export const KIND_LABEL: Record<string, string> = {
  expired: 'Expired token (50%)', cancelled: 'Patient cancellation', doctor_cancelled: 'Doctor cancelled (100%)', doctor_absent: 'Doctor absent (100%)', hospital_cancelled: 'Hospital cancelled (100%)',
};
