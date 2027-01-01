import { Router } from 'express';
import { mailEnabled, sendMail } from '../mailer';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { q, q1 } from '../db';
import { env } from '../env';
import { allowedHospitalTypes, getPolicy, getSettings, policyFrom } from '../settings';
import { addDays, buildDay, computeAvailability, loadDoctorData, nextAvailable } from '../slots';
import { validate } from '../middleware';
import { HttpError, wrap } from '../util';
import { REFUND_PERCENT, REFUND_WINDOW_HOURS } from '../jobs';
import { karachiDay, loadQueues } from '../queue';

export const publicRouter = Router();

publicRouter.get('/config', wrap(async (_req, res) => {
  const s = await getSettings();
  res.json({
    aiEnabled: s.ai_enabled === 'true',
    emailVerification: mailEnabled,
    googleClientId: env.googleClientId || null,
    refundPercent: REFUND_PERCENT,
    refundWindowHours: REFUND_WINDOW_HOURS,
    tokenGraceMinutes: policyFrom(s).tokenValidityMinutes,
    policy: policyFrom(s),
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
const BASE = 'COALESCE(dh.fee, d.consultation_fee)';
// Integer PKR, rounded half up. Public prices include the platform fee.
const onlinePrice = (base:string) => `((${base} * 130 + 50) / 100)`;
const FEE = onlinePrice(BASE);
const DEFAULT_FEE = onlinePrice('d.consultation_fee');

publicRouter.get('/hospitals', wrap(async (req, res) => {
  const { search = '', type = '' } = req.query as Record<string, string>;
  const allowed = allowedHospitalTypes(await getPolicy());
  const rows = await q(
    `SELECT h.id, h.name, h.code, h.type, h.location, h.address, h.image, h.details, h.phone, h.latitude, h.longitude,
            (SELECT COUNT(*)::int FROM doctor_hospitals dh JOIN doctors d ON d.user_id=dh.doctor_id
              JOIN users u ON u.id=d.user_id
              WHERE dh.hospital_id=h.id AND d.verified AND u.is_active) AS "doctorCount",
            (SELECT MIN(${FEE}) FROM doctor_hospitals dh JOIN doctors d ON d.user_id=dh.doctor_id JOIN users u ON u.id=d.user_id
              WHERE dh.hospital_id=h.id AND d.verified AND u.is_active) AS "minFee",
            (SELECT MAX(${FEE}) FROM doctor_hospitals dh JOIN doctors d ON d.user_id=dh.doctor_id JOIN users u ON u.id=d.user_id
              WHERE dh.hospital_id=h.id AND d.verified AND u.is_active) AS "maxFee"
     FROM hospitals h
     WHERE h.is_active AND h.approved AND h.type = ANY($3)
       AND ($1 = '' OR h.name ILIKE '%'||$1||'%' OR h.location ILIKE '%'||$1||'%' OR h.address ILIKE '%'||$1||'%')
       AND ($2 = '' OR h.type = $2)
     ORDER BY h.name`,
    [search.trim(), allowed.includes(type) ? type : '', allowed]
  );
  res.json({ hospitals: rows });
}));

publicRouter.get('/hospitals/:id', wrap(async (req, res) => {
  const allowed = allowedHospitalTypes(await getPolicy());
  const h = await q1(
    `SELECT id, name, code, type, location, address, image, details, phone, latitude, longitude FROM hospitals WHERE id=$1 AND is_active AND approved AND type = ANY($2)`,
    [req.params.id, allowed]
  );
  if (!h) throw new HttpError(404, 'Hospital not found');
  const doctors = await doctorQuery({ hospitalId: Number(req.params.id) });
  res.json({ hospital: h, doctors });
}));

// ---------- Doctors ----------
interface DoctorFilter {
  search?: string; specialization?: string; hospitalId?: number; location?: string; minFee?: number; maxFee?: number; minExperience?: number;
  surgeon?: boolean; featured?: boolean; sort?: string; id?: number; limit?: number; date?: string;
}

async function doctorQuery(f: DoctorFilter) {
  const policy = await getPolicy();
  const allowed = allowedHospitalTypes(policy);
  const minFeeSql = `COALESCE((SELECT MIN(${FEE}) FROM doctor_hospitals dh JOIN hospitals h ON h.id=dh.hospital_id AND h.is_active AND h.approved AND h.type = ANY($8) WHERE dh.doctor_id=d.user_id), ${DEFAULT_FEE})`;
  const sort =
    f.sort === 'fee_asc' ? `${minFeeSql} ASC, u.full_name`
    : f.sort === 'fee_desc' ? `${minFeeSql} DESC, u.full_name`
    : f.sort === 'name' ? 'u.full_name'
    : 'd.featured DESC, d.experience_years DESC, u.full_name'; // default: featured first, then most experienced ('earliest' is sorted after enrichment)
  const rows = await q<any>(
    `SELECT d.user_id AS id, d.doctor_code AS "doctorCode", u.full_name AS "fullName", u.profile_picture AS "profilePicture",
            d.specialization, d.qualifications, d.experience_years AS "experienceYears", d.is_surgeon AS "isSurgeon",
            d.featured, d.bio, ${DEFAULT_FEE} AS "consultationFee", ${minFeeSql} AS "minFee",
            COALESCE((SELECT MAX(${FEE}) FROM doctor_hospitals dh JOIN hospitals h ON h.id=dh.hospital_id AND h.is_active AND h.approved AND h.type = ANY($8) WHERE dh.doctor_id=d.user_id), ${DEFAULT_FEE}) AS "maxFee",
            COALESCE((SELECT json_agg(json_build_object('id',h.id,'name',h.name,'type',h.type,'location',h.location,'address',h.address,'phone',h.phone,'tokenBase',${BASE},'fee',${FEE}) ORDER BY h.name)
              FROM doctor_hospitals dh JOIN hospitals h ON h.id=dh.hospital_id AND h.is_active AND h.approved AND h.type = ANY($8)
              WHERE dh.doctor_id=d.user_id), '[]'::json) AS hospitals,
            COALESCE((SELECT json_agg(json_build_object('id',s.id,'hospitalId',s.hospital_id,'day',s.day_of_week,'start',to_char(s.start_time,'HH24:MI'),'end',to_char(s.end_time,'HH24:MI'),
                'maxTokens',s.max_tokens,'slotMinutes',s.slot_minutes,
                'breaks', COALESCE((SELECT json_agg(json_build_object('start',to_char(b.start_time,'HH24:MI'),'end',to_char(b.end_time,'HH24:MI')) ORDER BY b.start_time) FROM schedule_breaks b WHERE b.schedule_id=s.id),'[]'::json))
              ORDER BY s.day_of_week, s.start_time)
              FROM schedules s JOIN hospitals h ON h.id=s.hospital_id AND h.type = ANY($8) WHERE s.doctor_id=d.user_id AND s.is_active), '[]'::json) AS schedules
     FROM doctors d JOIN users u ON u.id=d.user_id
     WHERE d.verified AND u.is_active
       AND ($1::text IS NULL OR u.full_name ILIKE '%'||$1||'%' OR d.specialization ILIKE '%'||$1||'%'
            OR EXISTS (SELECT 1 FROM doctor_hospitals x JOIN hospitals xh ON xh.id=x.hospital_id WHERE x.doctor_id=d.user_id AND xh.name ILIKE '%'||$1||'%'))
       AND ($2::text IS NULL OR d.specialization ILIKE $2)
       AND ($3::int IS NULL OR EXISTS (SELECT 1 FROM doctor_hospitals x WHERE x.doctor_id=d.user_id AND x.hospital_id=$3))
       AND ($4::boolean IS NOT TRUE OR d.is_surgeon)
       AND ($5::boolean IS NOT TRUE OR d.featured)
       AND ($6::int IS NULL OR d.user_id=$6)
       AND ($9::text IS NULL OR EXISTS (SELECT 1 FROM doctor_hospitals x JOIN hospitals xh ON xh.id=x.hospital_id WHERE x.doctor_id=d.user_id AND (xh.location ILIKE '%'||$9||'%' OR xh.address ILIKE '%'||$9||'%')))
       AND ($10::int IS NULL OR ${minFeeSql} <= $10)
       AND ($11::int IS NULL OR ${minFeeSql} >= $11)
       AND ($12::int IS NULL OR d.experience_years >= $12)
       AND (EXISTS (SELECT 1 FROM doctor_hospitals x JOIN hospitals xh ON xh.id=x.hospital_id WHERE x.doctor_id=d.user_id AND xh.is_active AND xh.approved AND xh.type = ANY($8))
            OR NOT EXISTS (SELECT 1 FROM doctor_hospitals x WHERE x.doctor_id=d.user_id))
     ORDER BY ${sort}
     LIMIT $7`,
    [f.search?.trim() || null, f.specialization?.trim() || null, f.hospitalId ?? null, f.surgeon ?? null, f.featured ?? null, f.id ?? null, f.limit ?? 100,
      allowed, f.location?.trim() || null, f.maxFee ?? null, f.minFee ?? null, f.minExperience ?? null]
  );

  // Enrich with live availability: earliest bookable slot, and (optionally) availability on a chosen date.
  if (rows.length === 0) return rows;
  const ids = rows.map((r: any) => r.id);
  const today = (await q1<{ d: string }>(`SELECT (now() AT TIME ZONE 'Asia/Karachi')::date::text AS d`))!.d;
  const horizon = addDays(today, 14);
  const from = f.date && f.date < today ? f.date : today;
  const to = f.date && f.date > horizon ? f.date : horizon;
  const data = await loadDoctorData(ids, from, to);
  let out = rows.map((r: any) => {
    const hospitalIds: number[] = r.hospitals.map((h: any) => h.id).filter((id: number) => f.hospitalId === undefined || id === f.hospitalId);
    const next = nextAvailable(data, policy, r.id, hospitalIds, today, 14);
    let onDate: { available: number; byHospital: Record<number, number> } | null = null;
    if (f.date) {
      const byHospital: Record<number, number> = {};
      let total = 0;
      for (const h of hospitalIds) { const n = buildDay(data, policy, r.id, h, f.date).available; byHospital[h] = n; total += n; }
      onDate = { available: total, byHospital };
    }
    return { ...r, nextAvailable: next, availableOnDate: onDate };
  });
  if (f.date) out = out.filter((r: any) => r.availableOnDate.available > 0);
  if (f.sort === 'earliest') {
    out.sort((a: any, b: any) => {
      const ka = a.nextAvailable ? `${a.nextAvailable.date} ${a.nextAvailable.time}` : '9999';
      const kb = b.nextAvailable ? `${b.nextAvailable.date} ${b.nextAvailable.time}` : '9999';
      return ka.localeCompare(kb) || a.fullName.localeCompare(b.fullName);
    });
  }
  return out;
}

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const numQ = (v: unknown) => (v === undefined || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));

publicRouter.get('/doctors', wrap(async (req, res) => {
  const qs = req.query as Record<string, string>;
  const date = qs.date && dateStr.safeParse(qs.date).success ? qs.date : undefined;
  const doctors = await doctorQuery({
    search: qs.search,
    specialization: qs.specialization,
    hospitalId: numQ(qs.hospitalId),
    location: qs.location,
    minFee: numQ(qs.minFee),
    maxFee: numQ(qs.maxFee),
    minExperience: numQ(qs.minExperience),
    surgeon: qs.surgeon === 'true',
    featured: qs.featured === 'true',
    sort: qs.sort,
    date,
    limit: Math.min(Number(qs.limit) || 100, 200),
  });
  res.json({ doctors });
}));

publicRouter.get('/doctors/:id', wrap(async (req, res) => {
  const [doctor] = await doctorQuery({ id: Number(req.params.id) });
  if (!doctor) throw new HttpError(404, 'Doctor not found');
  res.json({ doctor });
}));

async function requireBookable(doctorId: number, hospitalId: number) {
  const allowed = allowedHospitalTypes(await getPolicy());
  const ok = await q1(
    `SELECT 1 FROM doctors d JOIN users u ON u.id=d.user_id JOIN doctor_hospitals dh ON dh.doctor_id=d.user_id AND dh.hospital_id=$2
     JOIN hospitals h ON h.id=dh.hospital_id AND h.is_active AND h.approved AND h.type = ANY($3)
     WHERE d.user_id=$1 AND d.verified AND u.is_active`,
    [doctorId, hospitalId, allowed]
  );
  if (!ok) throw new HttpError(404, 'Doctor is not available at this hospital');
}

/** Slots for a doctor at a hospital on a date (Karachi time), including taken/held/past states. */
publicRouter.get('/doctors/:id/availability', wrap(async (req, res) => {
  const { hospitalId, date } = validate(z.object({ hospitalId: z.coerce.number().int().positive(), date: dateStr }), req.query);
  await requireBookable(Number(req.params.id), hospitalId);
  const day = await computeAvailability(await getPolicy(), Number(req.params.id), hospitalId, date);
  res.json({ ...day, tokensTotal: day.capacityTotal, tokensAvailable: Math.max(0, Math.min(day.available, day.capacityTotal - day.capacityBooked)) });
}));

/** Per-day availability for the date picker. */
publicRouter.get('/doctors/:id/days', wrap(async (req, res) => {
  const { hospitalId } = validate(z.object({ hospitalId: z.coerce.number().int().positive() }), req.query);
  const doctorId = Number(req.params.id);
  await requireBookable(doctorId, hospitalId);
  const policy = await getPolicy();
  const today = (await q1<{ d: string }>(`SELECT (now() AT TIME ZONE 'Asia/Karachi')::date::text AS d`))!.d;
  const last = addDays(today, policy.bookingWindowDays);
  const data = await loadDoctorData([doctorId], today, last, [hospitalId]);
  const days = [];
  for (let i = 0; i <= policy.bookingWindowDays; i++) {
    const date = addDays(today, i);
    const r = buildDay(data, policy, doctorId, hospitalId, date);
    days.push({ date, hasSchedule: r.sessions.length > 0, available: r.available, total: r.slots.length });
  }
  res.json({ days });
}));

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
      console.error('contact email failed');
    }
  }
  res.status(201).json({ ok: true });
}));

// ---------- Public hospital queue board (token numbers only - no patient data) ----------
publicRouter.get('/hospitals/:id/queue', wrap(async (req, res) => {
  const h = await q1<any>(`SELECT id, name, type, location FROM hospitals WHERE id=$1 AND is_active AND approved AND type = ANY($2)`, [req.params.id, allowedHospitalTypes(await getPolicy())]);
  if (!h) throw new HttpError(404, 'Hospital not found');
  const date = await karachiDay();
  const all = await loadQueues({ date, hospitalId: h.id });
  const doctors = [...all.values()].map(({ summary: s, entries }) => ({
    doctorId: s.doctorId, doctorName: s.doctorName, specialization: s.specialization, state: s.state, breakUntil: s.breakUntil, delayMinutes: s.delayMinutes,
    nowServing: s.nowServing?.tokenNumber ?? null, lastCompleted: s.lastCompleted, completed: s.completed, waiting: s.waiting, avgConsultMinutes: s.avgConsultMinutes,
    nextTokens: entries.filter((e) => e.queueStatus === 'waiting').slice(0, 5).map((e) => ({ tokenNumber: e.tokenNumber, time: e.time })),
    newPatientWaitMinutes: s.clearsAt ? Math.max(0, Math.ceil((new Date(s.clearsAt).getTime() - new Date(s.serverTime).getTime()) / 60000)) : null,
  })).sort((a, b) => a.doctorName.localeCompare(b.doctorName));
  res.json({ hospital: h, date, doctors, serverTime: new Date().toISOString() });
}));
