import {maintenance} from './security';
import { q, tx } from './db';
import { releaseExpiredHolds } from './booking';
import { logEvent } from './tokens';
import { stretchLiveTokens } from './queue';

export const REFUND_PERCENT = 50; // business rule: expired, unfulfilled tokens are eligible for exactly 50%
export const REFUND_WINDOW_HOURS = 48; // refunds are processed within 24-48 hours

/**
 * 1. Releases unpaid bookings whose hold timed out (frees the slot).
 * 2. Expires active tokens past their expiry, marks the appointment expired, and creates ONE refund (50%).
 * Safe to run repeatedly and from multiple processes: every step is a conditional UPDATE.
 */
export async function runExpiryJob() {
  await releaseExpiredHolds();

  await stretchLiveTokens();

  await tx(async (c) => {
    const expired = await c.query(
      `UPDATE tokens SET status='expired' WHERE status='active' AND expires_at < now() RETURNING appointment_id`
    );
    for (const row of expired.rows) {
      const appt = await c.query(`UPDATE appointments SET status='expired' WHERE id=$1 AND status='confirmed' RETURNING id, patient_id`, [
        row.appointment_id,
      ]);
      if (!appt.rows[0]) continue;
      await logEvent(c, row.appointment_id, 'token_expired');
      const paid = await c.query(`SELECT COALESCE(SUM(amount),0)::int AS amt FROM payments WHERE appointment_id=$1 AND status='approved'`, [
        row.appointment_id,
      ]);
      const amount: number = paid.rows[0].amt;
      if (amount <= 0) continue;
      await c.query(
        `INSERT INTO refunds (appointment_id, patient_id, original_amount, refund_amount, due_by)
         VALUES ($1,$2,$3,$4, now() + ($5 || ' hours')::interval)
         ON CONFLICT (appointment_id) DO NOTHING`,
        [row.appointment_id, appt.rows[0].patient_id, amount, Math.floor((amount * REFUND_PERCENT) / 100), String(REFUND_WINDOW_HOURS)]
      );
    }
  });

  // Subscriptions past their end date
  await q(`UPDATE subscriptions SET status='expired' WHERE status='active' AND ends_at < now()`);
}

let lastRun = 0;
/** Runs the expiry job at most once a minute per instance. Used on serverless hosts where setInterval cannot run. */
export async function maybeRunExpiry() {
  if (Date.now() - lastRun < 60_000) return;
  lastRun = Date.now();
  await runExpiryJob();
}

export function startJobs() {
  const run = () => runExpiryJob().catch((e) => console.error('expiry job failed'));
  run();
  const clean=()=>maintenance().catch(()=>console.error('Security maintenance failed'));
  clean();
  setInterval(clean,3600000).unref();
  return setInterval(run, 60_000);
}
