import { PoolClient } from 'pg';
import { pool, q, q1 } from './db';
import { mailEnabled, sendMail } from './mailer';

export type NotifyKind = 'booking_confirmed' | 'turn_approaching' | 'turn_now' | 'cancelled' | 'refund' | 'payment' | 'reminder' | 'system';
interface Db { query: PoolClient['query'] }

export interface NotifyInput {
  userId: number; kind: NotifyKind; title: string; body: string;
  appointmentId?: number | null; refundId?: number | null;
  /** Same key for the same user = only ever one notification (e.g. "turn:123:2"). */
  dedupeKey?: string; email?: boolean;
}

/** Writes an in-app notification inside the caller's transaction. Returns true if it was new (not a duplicate). */
export async function notify(c: Db, n: NotifyInput): Promise<boolean> {
  const r = await c.query(
    `INSERT INTO notifications (user_id, kind, title, body, appointment_id, refund_id, dedupe_key, email_pending)
     SELECT $1,$2,$3,$4,$5,$6,$7, ($8 AND NOT u.is_walk_in) FROM users u WHERE u.id=$1
     ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING RETURNING id`,
    [n.userId, n.kind, n.title.slice(0, 160), n.body.slice(0, 1500), n.appointmentId ?? null, n.refundId ?? null, n.dedupeKey ?? null, n.email ?? false]
  );
  return r.rows.length > 0;
}

/** Sends emails for committed notifications. Best effort: the in-app notification is the reliable channel. Never throws. */
export async function flushEmails(): Promise<void> {
  if (!mailEnabled) return;
  try {
    const rows = await q<{ id: number; title: string; body: string; email: string }>(
      `UPDATE notifications n SET email_pending=FALSE, email_sent_at=now()
       FROM users u WHERE u.id=n.user_id AND n.email_pending AND n.id IN (SELECT id FROM notifications WHERE email_pending ORDER BY id LIMIT 20 FOR UPDATE SKIP LOCKED)
       RETURNING n.id, n.title, n.body, u.email`
    );
    await Promise.race([
      Promise.allSettled(rows.map((r) => sendMail({ to: r.email, subject: r.title, text: `${r.body}\n\nOpen SehatSlot to see details.\n(You can see all your alerts under the bell icon.)` }))),
      new Promise((res) => setTimeout(res, 6000)),
    ]);
  } catch { /* ignore */ }
}

/** Convenience for use outside transactions. */
export async function notifyNow(n: NotifyInput) {
  const c = await pool.connect();
  try { await notify(c, n); } finally { c.release(); }
  await flushEmails();
}

export const unreadCount = async (userId: number) => (await q1<{ n: number }>('SELECT COUNT(*)::int AS n FROM notifications WHERE user_id=$1 AND read_at IS NULL', [userId]))!.n;
