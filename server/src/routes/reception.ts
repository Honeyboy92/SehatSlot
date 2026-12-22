import { Router } from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { env } from '../env';
import { audit, q, q1, tx } from '../db';
import { imageUpload, requireRole, uploadedPath, validate } from '../middleware';
import { HttpError, normalizeCode, wrap } from '../util';
import { TOKEN_FROM, TOKEN_SELECT } from '../tokens';
import { checkIn, createWalkIn, walkInSlots, walkInTicket } from '../checkin';
import { consultAction, karachiDay, loadQueues, stretchLiveTokens } from '../queue';

/**
 * Receptionist desk. Strictly scoped to the hospitals an administrator assigned to this account.
 * The desk can check patients in, register walk-ins and mark a waiting patient absent/recall them.
 * It can NOT cancel, reorder or take over a confirmed appointment: calling patients is the doctor's job.
 */
const checkInLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: env.isProd ? 60 : 2000, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many check-in attempts. Please wait a bit.' } });
export const receptionRouter = Router();
receptionRouter.use(requireRole('receptionist'));

async function myHospitalIds(userId: number): Promise<number[]> {
  const rows = await q<{ hospital_id: number }>(
    `SELECT rh.hospital_id FROM receptionist_hospitals rh JOIN hospitals h ON h.id=rh.hospital_id WHERE rh.user_id=$1 AND h.is_active`, [userId]);
  return rows.map((r) => r.hospital_id);
}

async function scopedHospital(userId: number, raw: unknown) {
  const ids = await myHospitalIds(userId);
  if (!ids.length) throw new HttpError(403, 'No hospital has been assigned to your account yet. Please contact the administrator.');
  const id = raw == null || raw === '' ? ids[0] : Number(raw);
  if (!ids.includes(id)) throw new HttpError(403, 'You are not assigned to this hospital');
  return { id, ids };
}

receptionRouter.get('/hospitals', wrap(async (req, res) => {
  const rows = await q(
    `SELECT h.id, h.name, h.location, h.type FROM receptionist_hospitals rh JOIN hospitals h ON h.id=rh.hospital_id WHERE rh.user_id=$1 AND h.is_active ORDER BY h.name`,
    [req.user!.id]
  );
  res.json({ hospitals: rows });
}));

/** Everything the desk needs in one poll: every doctor's queue at this hospital today. */
receptionRouter.get('/board', wrap(async (req, res) => {
  const h = await scopedHospital(req.user!.id, req.query.hospitalId);
  const date = await karachiDay();
  await stretchLiveTokens();
  const [queues, doctors] = await Promise.all([
    loadQueues({ date, hospitalId: h.id }),
    q(
      `SELECT d.user_id AS id, u.full_name AS name, d.specialization,
              EXISTS (SELECT 1 FROM schedules s WHERE s.doctor_id=d.user_id AND s.hospital_id=$1 AND s.is_active AND s.day_of_week=EXTRACT(DOW FROM $2::date)::int) AS "worksToday"
       FROM doctor_hospitals dh JOIN doctors d ON d.user_id=dh.doctor_id JOIN users u ON u.id=d.user_id
       WHERE dh.hospital_id=$1 AND d.verified AND u.is_active ORDER BY u.full_name`,
      [h.id, date]
    ),
  ]);
  const byDoctor = new Map<number, any>();
  for (const [k, v] of queues) byDoctor.set(Number(k.split(':')[0]), v);
  const stats = { waiting: 0, arrived: 0, notArrived: 0, inConsultation: 0, completed: 0, skipped: 0, walkIns: 0 };
  const out = doctors.map((d: any) => {
    const qd = byDoctor.get(d.id);
    const entries = qd?.entries ?? [];
    for (const e of entries) {
      if (e.source === 'walk_in') stats.walkIns++;
      if (e.queueStatus === 'waiting') { stats.waiting++; e.arrivedAt ? stats.arrived++ : stats.notArrived++; }
      else if (e.queueStatus === 'in_consultation') stats.inConsultation++;
      else if (e.queueStatus === 'done') stats.completed++;
      else if (e.queueStatus === 'skipped') stats.skipped++;
    }
    return { ...d, state: qd?.summary.state ?? 'not_started', summary: qd?.summary ?? null, entries };
  });
  res.json({ date, hospitalId: h.id, doctors: out, stats, serverTime: new Date().toISOString() });
}));

receptionRouter.get('/lookup', wrap(async (req, res) => {
  const { code } = validate(z.object({ code: z.string().trim().min(5).max(40) }), req.query);
  const t = await q1<any>(
    `SELECT ${TOKEN_SELECT}, a.hospital_id AS "hospitalId", a.source, a.arrived_at AS "arrivedAt", a.queue_status AS "queueStatus",
            (a.appt_date = (now() AT TIME ZONE 'Asia/Karachi')::date) AS "isToday",
            CASE WHEN t.status='active' AND t.expires_at < now() THEN 'expired' ELSE t.status END AS state ${TOKEN_FROM} WHERE t.verification_code=$1`,
    [normalizeCode(code)]
  );
  if (!t) throw new HttpError(404, 'No token found for this code');
  const ids = await myHospitalIds(req.user!.id);
  if (!ids.includes(t.hospitalId)) throw new HttpError(403, 'This booking belongs to a hospital you are not assigned to');
  res.json({ token: t });
}));

receptionRouter.post('/check-in', checkInLimiter, wrap(async (req, res) => {
  const d = validate(
    z.object({ code: z.string().trim().min(5).max(40).optional(), appointmentId: z.coerce.number().int().positive().optional(), method: z.enum(['qr', 'code', 'manual']).default('manual') })
      .refine((v) => v.code || v.appointmentId, 'Provide a code or an appointment'),
    req.body
  );
  const ids = await myHospitalIds(req.user!.id);
  const id = await checkIn({ code: d.code, appointmentId: d.appointmentId, by: req.user!.id, method: d.method, hospitalIds: ids });
  await audit(req.user!.id, 'patient_checked_in', `appointment ${id} via ${d.method}`);
  res.json({ ok: true, appointmentId: id });
}));

/** Mark absent / recall: only a waiting (or skipped) patient of an assigned hospital, and the reason is always logged. */
receptionRouter.post('/queue/appointments/:id/:action', wrap(async (req, res) => {
  const action = validate(z.enum(['skip', 'recall']), req.params.action);
  const reason = validate(z.object({ reason: z.string().trim().max(160).optional() }), req.body).reason;
  if (action === 'skip' && (!reason || reason.length < 3)) throw new HttpError(400, 'Please give a short reason (for example: not present when called)');
  const a = await q1<any>('SELECT doctor_id, hospital_id FROM appointments WHERE id=$1', [req.params.id]);
  if (!a) throw new HttpError(404, 'Appointment not found');
  const ids = await myHospitalIds(req.user!.id);
  if (!ids.includes(a.hospital_id)) throw new HttpError(403, 'This booking belongs to a hospital you are not assigned to');
  await tx((c) => consultAction(c, a.doctor_id, Number(req.params.id), action, { role: 'receptionist', reason }));
  res.json({ ok: true });
}));

// ---------- Walk-ins ----------
receptionRouter.get('/doctors', wrap(async (req, res) => {
  const h = await scopedHospital(req.user!.id, req.query.hospitalId);
  const date = await karachiDay();
  const docs = await q<any>(
    `SELECT d.user_id AS id, u.full_name AS name, d.specialization, COALESCE(dh.fee, d.consultation_fee) AS fee
     FROM doctor_hospitals dh JOIN doctors d ON d.user_id=dh.doctor_id JOIN users u ON u.id=d.user_id
     WHERE dh.hospital_id=$1 AND d.verified AND u.is_active
       AND EXISTS (SELECT 1 FROM schedules s WHERE s.doctor_id=d.user_id AND s.hospital_id=$1 AND s.is_active AND s.day_of_week=EXTRACT(DOW FROM $2::date)::int)
     ORDER BY u.full_name`,
    [h.id, date]
  );
  const out = [];
  for (const d of docs) {
    const slots = await walkInSlots(d.id, h.id, date);
    out.push({ ...d, freeSlots: slots.map((s) => ({ time: s.time, end: s.end })), nextFree: slots[0]?.time ?? null });
  }
  res.json({ date, hospitalId: h.id, doctors: out });
}));

receptionRouter.post('/walk-ins', wrap(async (req, res) => {
  const d = validate(
    z.object({
      hospitalId: z.coerce.number().int().positive(),
      doctorId: z.coerce.number().int().positive(),
      time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      fullName: z.string().trim().min(2).max(100),
      phone: z.string().trim().regex(/^[0-9+\-\s]{7,20}$/, 'Enter a valid phone number'),
      age: z.coerce.number().int().min(0).max(130).optional(),
      gender: z.enum(['male', 'female', 'other']).optional(),
      cashCollected: z.coerce.number().int().min(0).max(1000000).optional(),
    }),
    req.body
  );
  const h = await scopedHospital(req.user!.id, d.hospitalId);
  const date = await karachiDay();
  const r = await createWalkIn({ ...d, hospitalId: h.id, date, registeredBy: req.user!.id });
  await audit(req.user!.id, 'walk_in_registered', `appointment ${r.id}`);
  res.status(201).json({ ok: true, ticket: await walkInTicket(r.id) });
}));

// ---------- Profile ----------
const receptionProfileUpload = imageUpload('profiles');

receptionRouter.get('/profile', wrap(async (req, res) => {
  const p = await q1<any>(`SELECT id, full_name AS "fullName", email, profile_picture AS "profilePicture" FROM users WHERE id=$1`, [req.user!.id]);
  res.json({ profile: p });
}));

receptionRouter.put('/profile', receptionProfileUpload.single('profilePicture'), wrap(async (req, res) => {
  const d = validate(z.object({ fullName: z.string().trim().min(2).max(100) }), req.body);
  await q('UPDATE users SET full_name=$1, profile_picture = COALESCE($2, profile_picture) WHERE id=$3', [d.fullName, uploadedPath('profiles', req.file), req.user!.id]);
  res.json({ ok: true });
}));
