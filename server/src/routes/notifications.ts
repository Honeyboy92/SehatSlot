import { Router } from 'express';
import { z } from 'zod';
import { pool, q, q1 } from '../db';
import { requireAuth, validate } from '../middleware';
import { wrap } from '../util';
import { notify, flushEmails, unreadCount } from '../notify';
import { karachiDay, stretchLiveTokens, trackerFor } from '../queue';
import { getPolicy } from '../settings';

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

/**
 * Creates "your turn is close" alerts from the live queue. There is no push server: alerts are generated when the patient's app
 * (which polls) asks, and each stage is deduplicated so it is only ever created once per booking.
 */
async function turnAlerts(patientId: number) {
  const today = await karachiDay();
  const rows = await q<any>(
    `SELECT a.id, a.doctor_id AS "doctorId", a.hospital_id AS "hospitalId", a.appt_date::text AS date, to_char(a.slot_time,'HH24:MI') AS time, a.status,
            a.travel_minutes AS "travelMinutes", du.full_name AS "doctorName", h.name AS "hospitalName", t.token_number AS "tokenNumber"
     FROM appointments a JOIN users du ON du.id=a.doctor_id JOIN hospitals h ON h.id=a.hospital_id LEFT JOIN tokens t ON t.appointment_id=a.id
     WHERE a.patient_id=$1 AND a.appt_date=$2 AND a.status='confirmed'`, [patientId, today]);
  if (!rows.length) return;
  await stretchLiveTokens();
  const buffer = (await getPolicy()).queueArrivalBufferMinutes;
  const c = await pool.connect();
  try {
    for (const a of rows) {
      const t = await trackerFor(a, today, buffer);
      if (!t.live) continue;
      const where = `${a.doctorName} at ${a.hospitalName}`;
      if (t.myStatus === 'in_consultation') {
        await notify(c, { userId: patientId, kind: 'turn_now', appointmentId: a.id, dedupeKey: `turn:${a.id}:now`, email: false, title: "It's your turn", body: `The doctor is ready for you (${where}). Please go in now.` });
      } else if (t.myStatus === 'waiting') {
        if (t.ahead === 0) await notify(c, { userId: patientId, kind: 'turn_approaching', appointmentId: a.id, dedupeKey: `turn:${a.id}:next`, title: "You're next", body: `You are next to see ${where}. Please be at the door.` });
        else if (t.ahead != null && t.ahead <= 2) await notify(c, { userId: patientId, kind: 'turn_approaching', appointmentId: a.id, dedupeKey: `turn:${a.id}:ahead2`, email: true, title: 'Your turn is close', body: `Only ${t.ahead} patient(s) ahead of you at ${where}${t.waitMinutes != null ? `, about ${t.waitMinutes} min` : ''}. Please head to the clinic if you have not already.` });
        if (a.travelMinutes != null && t.estStart) {
          const leaveMs = new Date(t.estStart).getTime() - (a.travelMinutes + buffer) * 60000;
          if (leaveMs - Date.now() <= 10 * 60000 && leaveMs - Date.now() > -30 * 60000) {
            await notify(c, { userId: patientId, kind: 'reminder', appointmentId: a.id, dedupeKey: `leave:${a.id}`, email: true, title: 'Time to leave', body: `To reach ${where} on time (your trip takes about ${a.travelMinutes} min), leave about now. Estimated turn: ${new Date(t.estStart).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' })}.` });
          }
        }
      }
    }
  } finally { c.release(); }
  await flushEmails();
}

notificationsRouter.get('/', wrap(async (req, res) => {
  if (req.user!.role === 'patient') { try { await turnAlerts(req.user!.id); } catch { /* alerts are best effort */ } }
  const { unreadOnly } = validate(z.object({ unreadOnly: z.enum(['1', '0']).optional() }), req.query);
  const items = await q(
    `SELECT id, kind, title, body, appointment_id AS "appointmentId", refund_id AS "refundId", read_at IS NOT NULL AS read, created_at AS "createdAt"
     FROM notifications WHERE user_id=$1 ${unreadOnly === '1' ? 'AND read_at IS NULL' : ''} ORDER BY id DESC LIMIT 50`, [req.user!.id]);
  res.json({ unread: await unreadCount(req.user!.id), items });
}));

notificationsRouter.post('/read', wrap(async (req, res) => {
  const d = validate(z.object({ id: z.number().int().positive().optional() }), req.body ?? {});
  if (d.id) await q('UPDATE notifications SET read_at=now() WHERE id=$1 AND user_id=$2 AND read_at IS NULL', [d.id, req.user!.id]);
  else await q('UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL', [req.user!.id]);
  res.json({ ok: true, unread: await unreadCount(req.user!.id) });
}));
