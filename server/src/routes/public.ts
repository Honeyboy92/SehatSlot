import { Router } from 'express';
import { mailEnabled, sendMail } from '../mailer';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { q, q1 } from '../db';
import { env } from '../env';
import { getSettings } from '../settings';
import { validate } from '../middleware';
import { HttpError, wrap } from '../util';
import { REFUND_PERCENT, REFUND_WINDOW_HOURS } from '../jobs';

export const publicRouter = Router();

publicRouter.get('/config', wrap(async (_req, res) => {
  const s = await getSettings();
  res.json({
    aiEnabled: s.ai_enabled === 'true',
    emailVerification: mailEnabled,
    googleClientId: env.googleClientId || null,
    refundPercent: REFUND_PERCENT,
    refundWindowHours: REFUND_WINDOW_HOURS,
    tokenGraceMinutes: Number(s.token_grace_minutes),
    content: {
      heroTitle: s.hero_title,
      heroSubtitle: s.hero_subtitle,
      aboutMission: s.about_mission,
      contactEmail: s.contact_email,
      contactPhone: s.contact_phone,
      contactAddress: s.contact_address,
      founderPhoto: s.founder_photo || null,
    },
  });
}));

publicRouter.get('/plans', wrap(async (_req, res) => {
  const rows = await q(
    `SELECT id, name, price, discount_percent AS "discountPercent", duration_days AS "durationDays", benefits
     FROM subscription_plans WHERE is_active ORDER BY price`
  );
  res.json({ plans: rows.map((r: any) => ({ ...r, benefits: String(r.benefits).split('|') })) });
}));

publicRouter.get('/specializations', wrap(async (_req, res) => {
  const rows = await q(`SELECT DISTINCT specialization FROM doctors WHERE verified ORDER BY 1`);
  res.json({ specializations: rows.map((r: any) => r.specialization) });
}));

// ---------- Hospitals ----------
publicRouter.get('/hospitals', wrap(async (req, res) => {
  const { search = '', type = '' } = req.query as Record<string, string>;
  const rows = await q(
    `SELECT h.id, h.name, h.type, h.location, h.address, h.image, h.details, h.phone,
            (SELECT COUNT(*)::int FROM doctor_hospitals dh JOIN doctors d ON d.user_id=dh.doctor_id
              JOIN users u ON u.id=d.user_id
              WHERE dh.hospital_id=h.id AND d.verified AND u.is_active) AS "doctorCount"
     FROM hospitals h
     WHERE h.is_active AND h.approved
       AND ($1 = '' OR h.name ILIKE '%'||$1||'%' OR h.location ILIKE '%'||$1||'%' OR h.address ILIKE '%'||$1||'%')
       AND ($2 = '' OR h.type = $2)
     ORDER BY h.name`,
    [search.trim(), type === 'government' || type === 'private' ? type : '']
  );
  res.json({ hospitals: rows });
}));

publicRouter.get('/hospitals/:id', wrap(async (req, res) => {
  const h = await q1(`SELECT id, name, type, location, address, image, details, phone FROM hospitals WHERE id=$1 AND is_active AND approved`, [req.params.id]);
  if (!h) throw new HttpError(404, 'Hospital not found');
  const doctors = await doctorQuery({ hospitalId: Number(req.params.id) });
  res.json({ hospital: h, doctors });
}));

// ---------- Doctors ----------
interface DoctorFilter {
  search?: string; specialization?: string; hospitalId?: number; surgeon?: boolean; featured?: boolean; sort?: string; id?: number; limit?: number;
}

async function doctorQuery(f: DoctorFilter) {
  const sort =
    f.sort === 'fee_asc' ? 'd.consultation_fee ASC, u.full_name'
    : f.sort === 'fee_desc' ? 'd.consultation_fee DESC, u.full_name'
    : f.sort === 'name' ? 'u.full_name'
    : 'd.featured DESC, d.experience_years DESC, u.full_name'; // default: featured first, then most experienced
  const rows = await q(
    `SELECT d.user_id AS id, d.doctor_code AS "doctorCode", u.full_name AS "fullName", u.profile_picture AS "profilePicture",
            d.specialization, d.qualifications, d.experience_years AS "experienceYears", d.is_surgeon AS "isSurgeon",
            d.featured, d.bio, d.consultation_fee AS "consultationFee",
            COALESCE((SELECT json_agg(json_build_object('id',h.id,'name',h.name,'type',h.type,'location',h.location) ORDER BY h.name)
              FROM doctor_hospitals dh JOIN hospitals h ON h.id=dh.hospital_id AND h.is_active AND h.approved
              WHERE dh.doctor_id=d.user_id), '[]'::json) AS hospitals,
            COALESCE((SELECT json_agg(json_build_object('hospitalId',s.hospital_id,'day',s.day_of_week,'start',to_char(s.start_time,'HH24:MI'),'end',to_char(s.end_time,'HH24:MI'),'maxTokens',s.max_tokens)
              ORDER BY s.day_of_week, s.start_time)
              FROM schedules s WHERE s.doctor_id=d.user_id AND s.is_active), '[]'::json) AS schedules
     FROM doctors d JOIN users u ON u.id=d.user_id
     WHERE d.verified AND u.is_active
       AND ($1::text IS NULL OR u.full_name ILIKE '%'||$1||'%' OR d.specialization ILIKE '%'||$1||'%')
       AND ($2::text IS NULL OR d.specialization ILIKE $2)
       AND ($3::int IS NULL OR EXISTS (SELECT 1 FROM doctor_hospitals x WHERE x.doctor_id=d.user_id AND x.hospital_id=$3))
       AND ($4::boolean IS NOT TRUE OR d.is_surgeon)
       AND ($5::boolean IS NOT TRUE OR d.featured)
       AND ($6::int IS NULL OR d.user_id=$6)
     ORDER BY ${sort}
     LIMIT $7`,
    [f.search?.trim() || null, f.specialization?.trim() || null, f.hospitalId ?? null, f.surgeon ?? null, f.featured ?? null, f.id ?? null, f.limit ?? 100]
  );
  return rows;
}

publicRouter.get('/doctors', wrap(async (req, res) => {
  const qs = req.query as Record<string, string>;
  const doctors = await doctorQuery({
    search: qs.search,
    specialization: qs.specialization,
    hospitalId: qs.hospitalId ? Number(qs.hospitalId) : undefined,
    surgeon: qs.surgeon === 'true',
    featured: qs.featured === 'true',
    sort: qs.sort,
    limit: Math.min(Number(qs.limit) || 100, 200),
  });
  res.json({ doctors });
}));

publicRouter.get('/doctors/:id', wrap(async (req, res) => {
  const [doctor] = await doctorQuery({ id: Number(req.params.id) });
  if (!doctor) throw new HttpError(404, 'Doctor not found');
  res.json({ doctor });
}));

/** Free slots for a doctor at a hospital on a date (Karachi time). */
publicRouter.get('/doctors/:id/availability', wrap(async (req, res) => {
  const { hospitalId, date } = validate(
    z.object({ hospitalId: z.coerce.number().int().positive(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
    req.query
  );
  res.json(await computeAvailability(Number(req.params.id), hospitalId, date));
}));

const hhmm = (t: string) => t.slice(0, 5);
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export async function computeAvailability(doctorId: number, hospitalId: number, date: string) {
  const now = await q1<{ today: string; minutes: number }>(
    `SELECT (now() AT TIME ZONE 'Asia/Karachi')::date::text AS today,
            (EXTRACT(HOUR FROM now() AT TIME ZONE 'Asia/Karachi')*60 + EXTRACT(MINUTE FROM now() AT TIME ZONE 'Asia/Karachi'))::int AS minutes`
  );
  const ok = await q1(
    `SELECT 1 FROM doctors d JOIN users u ON u.id=d.user_id JOIN doctor_hospitals dh ON dh.doctor_id=d.user_id AND dh.hospital_id=$2
     JOIN hospitals h ON h.id=dh.hospital_id AND h.is_active AND h.approved
     WHERE d.user_id=$1 AND d.verified AND u.is_active`,
    [doctorId, hospitalId]
  );
  if (!ok) throw new HttpError(404, 'Doctor is not available at this hospital');
  const dow = new Date(date + 'T00:00:00Z').getUTCDay();
  const schedules = await q<any>(
    `SELECT id, start_time, end_time, slot_minutes, max_tokens FROM schedules
     WHERE doctor_id=$1 AND hospital_id=$2 AND day_of_week=$3 AND is_active ORDER BY start_time`,
    [doctorId, hospitalId, dow]
  );
  const booked = await q<{ slot_time: string }>(
    `SELECT slot_time FROM appointments WHERE doctor_id=$1 AND hospital_id=$2 AND appt_date=$3
     AND status IN ('awaiting_payment','pending_verification','confirmed','completed')`,
    [doctorId, hospitalId, date]
  );
  const bookedSet = new Set(booked.map((b) => hhmm(b.slot_time)));
  const slots: { time: string; scheduleId: number; available: boolean }[] = [];
  let tokensTotal = 0;
  for (const s of schedules) {
    let count = 0;
    for (let m = toMin(s.start_time); m + s.slot_minutes <= toMin(s.end_time) && count < s.max_tokens; m += s.slot_minutes, count++) {
      const t = fromMin(m);
      const past = date < now!.today || (date === now!.today && m <= now!.minutes);
      slots.push({ time: t, scheduleId: s.id, available: !past && !bookedSet.has(t) });
      tokensTotal++;
    }
  }
  return { date, slots, tokensTotal, tokensAvailable: slots.filter((s) => s.available).length };
}

// ---------- Contact ----------
const contactLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many messages. Please try later.' } });
publicRouter.post('/contact', contactLimiter, wrap(async (req, res) => {
  const d = validate(
    z.object({ name: z.string().trim().min(2).max(100), email: z.string().trim().email(), message: z.string().trim().min(10).max(2000) }),
    req.body
  );
  await q('INSERT INTO contact_messages (name,email,message) VALUES ($1,$2,$3)', [d.name, d.email, d.message]);
  // Forward to the founder's inbox. The message is already saved, so a mail failure must not lose it.
  if (mailEnabled && env.contactInbox) {
    try {
      await sendMail({
        to: env.contactInbox,
        replyTo: d.email,
        subject: `SehatSlot contact: ${d.name}`,
        text: `New message from the SehatSlot contact form\n\nName: ${d.name}\nEmail: ${d.email}\n\n${d.message}\n`,
      });
    } catch (e) {
      console.error('contact email failed', e);
    }
  }
  res.status(201).json({ ok: true });
}));
