import { Router } from 'express';
import { z } from 'zod';
import { q, q1, tx } from '../db';
import { imageUpload, requireRole, uploadedPath, validate } from '../middleware';
import { HttpError, wrap } from '../util';
import { allowedHospitalTypes, getPolicy } from '../settings';
import { consultAction, karachiDay, loadQueue, sessionAction, stretchLiveTokens } from '../queue';

export const doctorRouter = Router();
doctorRouter.use(requireRole('doctor'));

const profileUpload = imageUpload('profiles');
const hospitalUpload = imageUpload('hospitals');

async function requireVerified(doctorId: number) {
  const d = await q1<any>('SELECT verified FROM doctors WHERE user_id=$1', [doctorId]);
  if (!d?.verified) throw new HttpError(403, 'Your account is awaiting verification by the SehatSlot team');
}

// ---------- Profile ----------
doctorRouter.get('/profile', wrap(async (req, res) => {
  const p = await q1<any>(
    `SELECT u.id, u.full_name AS "fullName", u.email, u.profile_picture AS "profilePicture", d.doctor_code AS "doctorCode",
            d.specialization, d.qualifications, d.experience_years AS "experienceYears", d.bio, d.consultation_fee AS "consultationFee",
            d.is_surgeon AS "isSurgeon", d.affiliation_text AS "affiliation", d.verified, d.rejected
     FROM users u JOIN doctors d ON d.user_id=u.id WHERE u.id=$1`,
    [req.user!.id]
  );
  res.json({ profile: p });
}));

doctorRouter.put('/profile', profileUpload.single('profilePicture'), wrap(async (req, res) => {
  const d = validate(
    z.object({
      fullName: z.string().trim().min(2).max(100),
      specialization: z.string().trim().min(2).max(100),
      qualifications: z.string().trim().min(2).max(300),
      experienceYears: z.coerce.number().int().min(0).max(70),
      bio: z.string().trim().max(1500).optional().default(''),
      consultationFee: z.coerce.number().int().min(0).max(100000),
      isSurgeon: z.enum(['true', 'false']).transform((v) => v === 'true'),
      affiliation: z.string().trim().max(200).optional().default(''),
    }),
    req.body
  );
  await tx(async (c) => {
    await c.query('UPDATE users SET full_name=$1, profile_picture=COALESCE($2, profile_picture) WHERE id=$3', [d.fullName, uploadedPath('profiles', req.file), req.user!.id]);
    await c.query(
      `UPDATE doctors SET specialization=$1, qualifications=$2, experience_years=$3, bio=$4, consultation_fee=$5, is_surgeon=$6, affiliation_text=$7 WHERE user_id=$8`,
      [d.specialization, d.qualifications, d.experienceYears, d.bio, d.consultationFee, d.isSurgeon, d.affiliation, req.user!.id]
    );
  });
  res.json({ ok: true });
}));

// ---------- Hospitals ----------
doctorRouter.get('/hospitals', wrap(async (req, res) => {
  const mine = await q(
    `SELECT h.id, h.name, h.type, h.location, h.approved, dh.fee, COALESCE(dh.fee, d.consultation_fee) AS "effectiveFee"
     FROM doctor_hospitals dh JOIN hospitals h ON h.id=dh.hospital_id JOIN doctors d ON d.user_id=dh.doctor_id WHERE dh.doctor_id=$1 ORDER BY h.name`,
    [req.user!.id]
  );
  const all = await q(`SELECT id, name, type, location FROM hospitals WHERE is_active AND approved AND type = ANY($1) ORDER BY name`, [allowedHospitalTypes(await getPolicy())]);
  res.json({ mine, all });
}));

doctorRouter.post('/hospitals/link', wrap(async (req, res) => {
  await requireVerified(req.user!.id);
  const { hospitalId } = validate(z.object({ hospitalId: z.coerce.number().int().positive() }), req.body);
  const h = await q1('SELECT id FROM hospitals WHERE id=$1 AND is_active AND approved AND type = ANY($2)', [hospitalId, allowedHospitalTypes(await getPolicy())]);
  if (!h) throw new HttpError(404, 'Hospital not found');
  await q('INSERT INTO doctor_hospitals (doctor_id, hospital_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.user!.id, hospitalId]);
  res.json({ ok: true });
}));

/** Consultation fee at one hospital. null = use the fee from the profile. Existing bookings keep the fee they were made at. */
doctorRouter.put('/hospitals/:id/fee', wrap(async (req, res) => {
  const { fee } = validate(z.object({ fee: z.union([z.coerce.number().int().min(0).max(100000), z.null()]) }), req.body);
  const r = await q('UPDATE doctor_hospitals SET fee=$3 WHERE doctor_id=$1 AND hospital_id=$2 RETURNING id', [req.user!.id, req.params.id, fee]);
  if (!r[0]) throw new HttpError(404, 'You are not linked to this hospital');
  res.json({ ok: true });
}));

doctorRouter.delete('/hospitals/:id', wrap(async (req, res) => {
  const future = await q1(
    `SELECT 1 FROM appointments WHERE doctor_id=$1 AND hospital_id=$2 AND status IN ('pending_verification','confirmed') AND appt_date >= (now() AT TIME ZONE 'Asia/Karachi')::date LIMIT 1`,
    [req.user!.id, req.params.id]
  );
  if (future) throw new HttpError(409, 'You still have upcoming appointments at this hospital');
  await tx(async (c) => {
    await c.query('UPDATE schedules SET is_active=FALSE WHERE doctor_id=$1 AND hospital_id=$2', [req.user!.id, req.params.id]);
    await c.query('DELETE FROM doctor_hospitals WHERE doctor_id=$1 AND hospital_id=$2', [req.user!.id, req.params.id]);
  });
  res.json({ ok: true });
}));

/** Doctors can add a hospital that is missing; it goes live once the founder approves it. */
doctorRouter.post('/hospitals', hospitalUpload.single('image'), wrap(async (req, res) => {
  await requireVerified(req.user!.id);
  const d = validate(
    z.object({
      name: z.string().trim().min(3).max(150),
      type: z.enum(['private', 'clinic', 'government']),
      location: z.string().trim().min(2).max(100),
      address: z.string().trim().max(250).optional().default(''),
      details: z.string().trim().max(1500).optional().default(''),
      phone: z.string().trim().max(30).optional().default(''),
    }),
    req.body
  );
  if (!allowedHospitalTypes(await getPolicy()).includes(d.type)) throw new HttpError(400, 'SehatSlot currently supports private hospitals and clinics only');
  const h = await tx(async (c) => {
    const r = await c.query(
      `INSERT INTO hospitals (name,type,location,address,image,details,phone,approved,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,FALSE,$8) RETURNING id`,
      [d.name, d.type, d.location, d.address, uploadedPath('hospitals', req.file), d.details, d.phone, req.user!.id]
    );
    await c.query('INSERT INTO doctor_hospitals (doctor_id, hospital_id) VALUES ($1,$2)', [req.user!.id, r.rows[0].id]);
    return r.rows[0];
  });
  res.status(201).json({ hospitalId: h.id, message: 'Hospital submitted. It becomes public after founder approval.' });
}));

// ---------- Schedules (fixed slots generated from each doctor's own settings) ----------
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM time');
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

const breakSchema = z.object({ startTime: hhmm, endTime: hhmm, label: z.string().trim().max(40).optional().default('') });

const scheduleSchema = z
  .object({
    hospitalId: z.coerce.number().int().positive(),
    dayOfWeek: z.coerce.number().int().min(0).max(6),
    startTime: hhmm,
    endTime: hhmm,
    slotMinutes: z.coerce.number().int().min(5).max(120).refine((n) => n % 5 === 0, 'Consultation duration must be a multiple of 5 minutes'),
    maxTokens: z.coerce.number().int().min(1).max(200),
    breaks: z.array(breakSchema).max(6).optional().default([]),
  })
  .superRefine((s, ctx) => {
    const st = toMin(s.startTime), en = toMin(s.endTime);
    if (en <= st) return ctx.addIssue({ code: 'custom', message: 'End time must be after start time' });
    const sorted = [...s.breaks].sort((x, y) => x.startTime.localeCompare(y.startTime));
    sorted.forEach((b, i) => {
      if (toMin(b.endTime) <= toMin(b.startTime)) ctx.addIssue({ code: 'custom', message: 'Each break must end after it starts' });
      else if (toMin(b.startTime) < st || toMin(b.endTime) > en) ctx.addIssue({ code: 'custom', message: 'Breaks must fall inside your working hours' });
      if (i > 0 && toMin(b.startTime) < toMin(sorted[i - 1].endTime)) ctx.addIssue({ code: 'custom', message: 'Breaks cannot overlap each other' });
    });
    const n = countSlots(s.startTime, s.endTime, s.slotMinutes, s.breaks);
    if (n < 1) ctx.addIssue({ code: 'custom', message: 'These hours and duration produce no appointment slots' });
    else if (s.maxTokens > n) ctx.addIssue({ code: 'custom', message: `Daily patient capacity (${s.maxTokens}) is more than the ${n} slots these hours allow` });
  });

function countSlots(start: string, end: string, dur: number, breaks: { startTime: string; endTime: string }[]) {
  let n = 0;
  for (let m = toMin(start); m + dur <= toMin(end); m += dur) {
    if (!breaks.some((b) => toMin(b.startTime) < m + dur && toMin(b.endTime) > m)) n++;
  }
  return n;
}

const SCHEDULE_SELECT = `
  SELECT s.id, s.hospital_id AS "hospitalId", h.name AS "hospitalName", s.day_of_week AS "dayOfWeek", to_char(s.start_time,'HH24:MI') AS "startTime",
         to_char(s.end_time,'HH24:MI') AS "endTime", s.slot_minutes AS "slotMinutes", s.max_tokens AS "maxTokens",
         COALESCE((SELECT json_agg(json_build_object('startTime',to_char(b.start_time,'HH24:MI'),'endTime',to_char(b.end_time,'HH24:MI'),'label',b.label) ORDER BY b.start_time)
                   FROM schedule_breaks b WHERE b.schedule_id=s.id),'[]'::json) AS breaks
  FROM schedules s JOIN hospitals h ON h.id=s.hospital_id`;

doctorRouter.get('/schedules', wrap(async (req, res) => {
  res.json({ schedules: await q(`${SCHEDULE_SELECT} WHERE s.doctor_id=$1 AND s.is_active ORDER BY s.day_of_week, s.start_time`, [req.user!.id]) });
}));

async function assertNoScheduleClash(doctorId: number, day: number, start: string, end: string, exceptId?: number) {
  const overlap = await q1(
    `SELECT 1 FROM schedules WHERE doctor_id=$1 AND day_of_week=$2 AND is_active AND id <> COALESCE($5,-1) AND start_time < $4::time AND end_time > $3::time`,
    [doctorId, day, start, end, exceptId ?? null]
  );
  if (overlap) throw new HttpError(409, 'This overlaps another schedule on the same day (a doctor cannot be in two places at once)');
}

doctorRouter.post('/schedules', wrap(async (req, res) => {
  await requireVerified(req.user!.id);
  const d = validate(scheduleSchema, req.body);
  const linked = await q1('SELECT 1 FROM doctor_hospitals dh JOIN hospitals h ON h.id=dh.hospital_id WHERE dh.doctor_id=$1 AND dh.hospital_id=$2 AND h.type = ANY($3)', [req.user!.id, d.hospitalId, allowedHospitalTypes(await getPolicy())]);
  if (!linked) throw new HttpError(400, 'Add this hospital to your profile first');
  await assertNoScheduleClash(req.user!.id, d.dayOfWeek, d.startTime, d.endTime);
  const id = await tx(async (c) => {
    const r = await c.query(
      `INSERT INTO schedules (doctor_id, hospital_id, day_of_week, start_time, end_time, slot_minutes, max_tokens) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [req.user!.id, d.hospitalId, d.dayOfWeek, d.startTime, d.endTime, d.slotMinutes, d.maxTokens]
    );
    for (const b of d.breaks) await c.query('INSERT INTO schedule_breaks (schedule_id, start_time, end_time, label) VALUES ($1,$2,$3,$4)', [r.rows[0].id, b.startTime, b.endTime, b.label || null]);
    return r.rows[0].id;
  });
  res.status(201).json({ ok: true, id });
}));

/** Edit hours, duration, breaks and capacity. While patients hold upcoming bookings, only capacity can change. */
doctorRouter.put('/schedules/:id', wrap(async (req, res) => {
  await requireVerified(req.user!.id);
  const cur = await q1<any>(`${SCHEDULE_SELECT} WHERE s.id=$1 AND s.doctor_id=$2 AND s.is_active`, [req.params.id, req.user!.id]);
  if (!cur) throw new HttpError(404, 'Schedule not found');
  const d = validate(scheduleSchema, { ...req.body, hospitalId: cur.hospitalId, dayOfWeek: cur.dayOfWeek });
  await assertNoScheduleClash(req.user!.id, cur.dayOfWeek, d.startTime, d.endTime, cur.id);

  const upcoming = await q<{ appt_date: string; n: number }>(
    `SELECT appt_date::text, COUNT(*)::int AS n FROM appointments
     WHERE schedule_id=$1 AND appt_date >= (now() AT TIME ZONE 'Asia/Karachi')::date
       AND status IN ('awaiting_payment','pending_verification','confirmed')
       AND (status <> 'awaiting_payment' OR hold_until IS NULL OR hold_until > now())
     GROUP BY appt_date`,
    [cur.id]
  );
  if (upcoming.length > 0) {
    const same = d.startTime === cur.startTime && d.endTime === cur.endTime && d.slotMinutes === cur.slotMinutes &&
      JSON.stringify(d.breaks.map((b) => [b.startTime, b.endTime])) === JSON.stringify(cur.breaks.map((b: any) => [b.startTime, b.endTime]));
    if (!same) throw new HttpError(409, 'Patients already have upcoming bookings in this schedule, so its hours, duration and breaks are locked. You can still change the daily capacity, or block specific slots under Time off.');
    const peak = Math.max(...upcoming.map((u) => u.n));
    if (d.maxTokens < peak) throw new HttpError(409, `Capacity cannot go below ${peak}: that many patients are already booked on one day.`);
  }
  await tx(async (c) => {
    await c.query('UPDATE schedules SET start_time=$2, end_time=$3, slot_minutes=$4, max_tokens=$5 WHERE id=$1', [cur.id, d.startTime, d.endTime, d.slotMinutes, d.maxTokens]);
    await c.query('DELETE FROM schedule_breaks WHERE schedule_id=$1', [cur.id]);
    for (const b of d.breaks) await c.query('INSERT INTO schedule_breaks (schedule_id, start_time, end_time, label) VALUES ($1,$2,$3,$4)', [cur.id, b.startTime, b.endTime, b.label || null]);
  });
  res.json({ ok: true });
}));

doctorRouter.delete('/schedules/:id', wrap(async (req, res) => {
  const s = await q1<any>('SELECT id FROM schedules WHERE id=$1 AND doctor_id=$2', [req.params.id, req.user!.id]);
  if (!s) throw new HttpError(404, 'Schedule not found');
  const future = await q1(
    `SELECT 1 FROM appointments WHERE schedule_id=$1 AND status IN ('pending_verification','confirmed') AND appt_date >= (now() AT TIME ZONE 'Asia/Karachi')::date LIMIT 1`,
    [s.id]
  );
  if (future) throw new HttpError(409, 'Patients have upcoming paid bookings in this schedule. It cannot be removed until they are completed.');
  await q('UPDATE schedules SET is_active=FALSE WHERE id=$1', [s.id]);
  res.json({ ok: true });
}));

// ---------- Time off / blocked slots ----------
doctorRouter.get('/exceptions', wrap(async (req, res) => {
  res.json({
    exceptions: await q(
      `SELECT e.id, e.exc_date::text AS date, to_char(e.start_time,'HH24:MI') AS "startTime", to_char(e.end_time,'HH24:MI') AS "endTime", e.reason,
              e.hospital_id AS "hospitalId", h.name AS "hospitalName"
       FROM schedule_exceptions e LEFT JOIN hospitals h ON h.id=e.hospital_id
       WHERE e.doctor_id=$1 AND e.exc_date >= (now() AT TIME ZONE 'Asia/Karachi')::date ORDER BY e.exc_date, e.start_time NULLS FIRST`,
      [req.user!.id]
    ),
  });
}));

doctorRouter.post('/exceptions', wrap(async (req, res) => {
  await requireVerified(req.user!.id);
  const d = validate(
    z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      hospitalId: z.coerce.number().int().positive().optional().nullable(),
      startTime: hhmm.optional().nullable(),
      endTime: hhmm.optional().nullable(),
      reason: z.string().trim().max(120).optional().default(''),
    }).refine((x) => (!x.startTime && !x.endTime) || (x.startTime && x.endTime && x.endTime > x.startTime), { message: 'Give both a start and an end time (end after start), or leave both empty to block the whole day' }),
    req.body
  );
  const today = (await q1<{ d: string }>(`SELECT (now() AT TIME ZONE 'Asia/Karachi')::date::text AS d`))!.d;
  if (d.date < today) throw new HttpError(400, 'Choose today or a future date');
  if (d.hospitalId && !(await q1('SELECT 1 FROM doctor_hospitals WHERE doctor_id=$1 AND hospital_id=$2', [req.user!.id, d.hospitalId]))) throw new HttpError(400, 'You are not linked to that hospital');
  // Never block time that already has patients in it.
  const clash = await q1<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM appointments
     WHERE doctor_id=$1 AND appt_date=$2 AND ($3::int IS NULL OR hospital_id=$3)
       AND status IN ('awaiting_payment','pending_verification','confirmed')
       AND (status <> 'awaiting_payment' OR hold_until IS NULL OR hold_until > now())
       AND ($4::time IS NULL OR period && tsrange($2::date + $4::time, $2::date + $5::time, '[)'))`,
    [req.user!.id, d.date, d.hospitalId ?? null, d.startTime ?? null, d.endTime ?? null]
  );
  if (clash && clash.n > 0) throw new HttpError(409, `${clash.n} patient(s) already have bookings in that period. Their bookings must be rescheduled or cancelled by them (or by support) before you can block it.`);
  await q(
    `INSERT INTO schedule_exceptions (doctor_id, hospital_id, exc_date, start_time, end_time, reason) VALUES ($1,$2,$3,$4,$5,$6)`,
    [req.user!.id, d.hospitalId ?? null, d.date, d.startTime ?? null, d.endTime ?? null, d.reason || null]
  );
  res.status(201).json({ ok: true });
}));

doctorRouter.delete('/exceptions/:id', wrap(async (req, res) => {
  const r = await q('DELETE FROM schedule_exceptions WHERE id=$1 AND doctor_id=$2 RETURNING id', [req.params.id, req.user!.id]);
  if (!r[0]) throw new HttpError(404, 'Not found');
  res.json({ ok: true });
}));

// ---------- Appointments ----------
const DAPPT = `
  SELECT a.id, a.booking_code AS "bookingCode", a.appt_date::text AS date, to_char(a.slot_time,'HH24:MI') AS time,
         to_char(a.slot_time + make_interval(mins => a.duration_minutes),'HH24:MI') AS "endTime", a.status, a.doctor_accepted AS "doctorAccepted",
         pu.full_name AS "patientName", p.patient_code AS "patientCode", p.age, h.name AS "hospitalName", t.token_number AS "tokenNumber", t.status AS "tokenStatus"
  FROM appointments a JOIN patients p ON p.user_id=a.patient_id JOIN users pu ON pu.id=p.user_id
  JOIN hospitals h ON h.id=a.hospital_id LEFT JOIN tokens t ON t.appointment_id=a.id`;

doctorRouter.get('/appointments', wrap(async (req, res) => {
  const scope = req.query.scope === 'history' ? 'history' : 'upcoming';
  // Unpaid bookings are not shown to doctors; only paid/confirmed ones matter.
  const rows = await q(
    scope === 'upcoming'
      ? `${DAPPT} WHERE a.doctor_id=$1 AND a.status IN ('pending_verification','confirmed') AND a.appt_date >= (now() AT TIME ZONE 'Asia/Karachi')::date ORDER BY a.appt_date, a.slot_time`
      : `${DAPPT} WHERE a.doctor_id=$1 AND a.status IN ('completed','expired','rejected','confirmed','pending_verification') AND (a.status IN ('completed','expired','rejected') OR a.appt_date < (now() AT TIME ZONE 'Asia/Karachi')::date) ORDER BY a.appt_date DESC, a.slot_time DESC LIMIT 300`,
    [req.user!.id]
  );
  res.json({ appointments: rows });
}));

doctorRouter.post('/appointments/:id/accept', wrap(async (req, res) => {
  const r = await q(
    `UPDATE appointments SET doctor_accepted=TRUE WHERE id=$1 AND doctor_id=$2 AND status IN ('pending_verification','confirmed') RETURNING id`,
    [req.params.id, req.user!.id]
  );
  if (!r[0]) throw new HttpError(404, 'Appointment not found or not open');
  res.json({ ok: true });
}));

// ---------- Patients & prescriptions ----------
doctorRouter.get('/patients/lookup', wrap(async (req, res) => {
  await requireVerified(req.user!.id);
  const { code } = validate(z.object({ code: z.string().trim().min(5).max(30) }), req.query);
  const p = await q1<any>(
    `SELECT u.id, u.full_name AS "fullName", u.profile_picture AS "profilePicture", p.patient_code AS "patientCode", p.age
     FROM patients p JOIN users u ON u.id=p.user_id WHERE p.patient_code = upper($1) AND u.is_active`,
    [code]
  );
  if (!p) throw new HttpError(404, 'No patient found with this Patient ID');
  const visits = await q(
    `SELECT a.id, a.appt_date::text AS date, a.status FROM appointments a WHERE a.patient_id=$1 AND a.doctor_id=$2 ORDER BY a.appt_date DESC LIMIT 10`,
    [p.id, req.user!.id]
  );
  const prescriptions = await q(
    `SELECT pr.id, pr.created_at AS "createdAt", pr.diagnosis_notes AS notes,
            COALESCE((SELECT json_agg(json_build_object('medicine',i.medicine,'dosage',i.dosage,'duration',i.duration) ORDER BY i.id) FROM prescription_items i WHERE i.prescription_id=pr.id),'[]'::json) AS items
     FROM prescriptions pr WHERE pr.patient_id=$1 AND pr.doctor_id=$2 ORDER BY pr.id DESC LIMIT 10`,
    [p.id, req.user!.id]
  );
  res.json({ patient: p, visits, prescriptions });
}));

const rxSchema = z.object({
  patientCode: z.string().trim().min(5).max(30),
  appointmentId: z.coerce.number().int().positive().optional(),
  notes: z.string().trim().max(2000).optional().default(''),
  items: z
    .array(
      z.object({
        medicine: z.string().trim().min(2).max(150),
        dosage: z.string().trim().min(1).max(100),
        instructions: z.string().trim().max(300).optional().default(''),
        duration: z.string().trim().min(1).max(100),
      })
    )
    .min(1, 'Add at least one medicine')
    .max(30),
});

doctorRouter.post('/prescriptions', wrap(async (req, res) => {
  await requireVerified(req.user!.id);
  const d = validate(rxSchema, req.body);
  const patient = await q1<any>('SELECT user_id FROM patients WHERE patient_code=upper($1)', [d.patientCode]);
  if (!patient) throw new HttpError(404, 'No patient found with this Patient ID');
  if (d.appointmentId) {
    const ok = await q1('SELECT 1 FROM appointments WHERE id=$1 AND doctor_id=$2 AND patient_id=$3', [d.appointmentId, req.user!.id, patient.user_id]);
    if (!ok) throw new HttpError(400, 'That appointment does not belong to this doctor and patient');
  }
  const id = await tx(async (c) => {
    const r = await c.query(
      `INSERT INTO prescriptions (appointment_id, doctor_id, patient_id, diagnosis_notes) VALUES ($1,$2,$3,$4) RETURNING id`,
      [d.appointmentId ?? null, req.user!.id, patient.user_id, d.notes || null]
    );
    for (const it of d.items) {
      await c.query(`INSERT INTO prescription_items (prescription_id, medicine, dosage, instructions, duration) VALUES ($1,$2,$3,$4,$5)`, [
        r.rows[0].id, it.medicine, it.dosage, it.instructions || null, it.duration,
      ]);
    }
    return r.rows[0].id;
  });
  res.status(201).json({ prescriptionId: id });
}));

doctorRouter.get('/prescriptions', wrap(async (req, res) => {
  const rows = await q(
    `SELECT pr.id, pr.created_at AS "createdAt", pu.full_name AS "patientName", p.patient_code AS "patientCode",
            (SELECT COUNT(*)::int FROM prescription_items i WHERE i.prescription_id=pr.id) AS "itemCount"
     FROM prescriptions pr JOIN patients p ON p.user_id=pr.patient_id JOIN users pu ON pu.id=p.user_id
     WHERE pr.doctor_id=$1 ORDER BY pr.id DESC LIMIT 200`,
    [req.user!.id]
  );
  res.json({ prescriptions: rows });
}));

// ---------- Live queue (derived from real appointments; see queue.ts) ----------
doctorRouter.get('/queue', wrap(async (req, res) => {
  const date = await karachiDay();
  await stretchLiveTokens();
  const hospitals = await q<any>(
    `SELECT h.id, h.name,
            (EXISTS (SELECT 1 FROM appointments a WHERE a.doctor_id=dh.doctor_id AND a.hospital_id=h.id AND a.appt_date=$2 AND a.status IN ('confirmed','completed'))
             OR EXISTS (SELECT 1 FROM queue_sessions s WHERE s.doctor_id=dh.doctor_id AND s.hospital_id=h.id AND s.queue_date=$2)
             OR EXISTS (SELECT 1 FROM schedules sc WHERE sc.doctor_id=dh.doctor_id AND sc.hospital_id=h.id AND sc.is_active AND sc.day_of_week=EXTRACT(DOW FROM $2::date)::int)) AS "activeToday"
     FROM doctor_hospitals dh JOIN hospitals h ON h.id=dh.hospital_id WHERE dh.doctor_id=$1 AND h.approved AND h.is_active ORDER BY h.name`,
    [req.user!.id, date]
  );
  const wanted = Number(req.query.hospitalId);
  const hospital = hospitals.find((h) => h.id === wanted) ?? hospitals.find((h) => h.activeToday) ?? hospitals[0];
  if (!hospital) return res.json({ date, hospitals: [], hospitalId: null, summary: null, entries: [] });
  const data = await loadQueue(req.user!.id, hospital.id, date);
  const summary = data?.summary ?? {
    doctorId: req.user!.id, hospitalId: hospital.id, hospitalName: hospital.name, date, state: 'not_started', breakUntil: null, breakOverdue: false, delayMinutes: 0, note: null,
    startedAt: null, nowServing: null, lastCompleted: null, completed: 0, waiting: 0, skipped: 0, total: 0, paceRatio: 1, avgConsultMinutes: null, clearsAt: null, version: 0, serverTime: new Date().toISOString(),
  };
  res.json({ date, hospitals, hospitalId: hospital.id, summary, entries: data?.entries ?? [] });
}));

doctorRouter.post('/queue/session', wrap(async (req, res) => {
  await requireVerified(req.user!.id);
  const d = validate(z.object({
    hospitalId: z.coerce.number().int().positive(),
    action: z.enum(['open', 'break', 'resume', 'pause', 'close', 'delay']),
    minutes: z.coerce.number().int().min(0).max(480).optional(),
    note: z.string().trim().max(160).optional(),
  }), req.body);
  const date = await karachiDay();
  await tx((c) => sessionAction(c, req.user!.id, d.hospitalId, date, d));
  res.json({ ok: true });
}));

doctorRouter.post('/queue/appointments/:id/:action', wrap(async (req, res) => {
  await requireVerified(req.user!.id);
  const action = validate(z.enum(['start', 'complete', 'skip', 'recall']), req.params.action);
  await tx((c) => consultAction(c, req.user!.id, Number(req.params.id), action));
  res.json({ ok: true });
}));
