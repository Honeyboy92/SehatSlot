import { Router } from 'express';
import { z } from 'zod';
import { q, q1, tx } from '../db';
import { imageUpload, requireRole, uploadedPath, validate } from '../middleware';
import { HttpError, wrap } from '../util';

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
    `SELECT h.id, h.name, h.type, h.location, h.approved FROM doctor_hospitals dh JOIN hospitals h ON h.id=dh.hospital_id WHERE dh.doctor_id=$1 ORDER BY h.name`,
    [req.user!.id]
  );
  const all = await q(`SELECT id, name, type, location FROM hospitals WHERE is_active AND approved ORDER BY name`);
  res.json({ mine, all });
}));

doctorRouter.post('/hospitals/link', wrap(async (req, res) => {
  await requireVerified(req.user!.id);
  const { hospitalId } = validate(z.object({ hospitalId: z.coerce.number().int().positive() }), req.body);
  const h = await q1('SELECT id FROM hospitals WHERE id=$1 AND is_active AND approved', [hospitalId]);
  if (!h) throw new HttpError(404, 'Hospital not found');
  await q('INSERT INTO doctor_hospitals (doctor_id, hospital_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.user!.id, hospitalId]);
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
      type: z.enum(['government', 'private']),
      location: z.string().trim().min(2).max(100),
      address: z.string().trim().max(250).optional().default(''),
      details: z.string().trim().max(1500).optional().default(''),
      phone: z.string().trim().max(30).optional().default(''),
    }),
    req.body
  );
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

// ---------- Schedules ----------
const scheduleSchema = z
  .object({
    hospitalId: z.coerce.number().int().positive(),
    dayOfWeek: z.coerce.number().int().min(0).max(6),
    startTime: z.string().regex(/^\d{2}:\d{2}$/),
    endTime: z.string().regex(/^\d{2}:\d{2}$/),
    slotMinutes: z.coerce.number().int().min(5).max(120),
    maxTokens: z.coerce.number().int().min(1).max(200),
  })
  .refine((s) => s.endTime > s.startTime, { message: 'End time must be after start time' });

doctorRouter.get('/schedules', wrap(async (req, res) => {
  res.json({
    schedules: await q(
      `SELECT s.id, s.hospital_id AS "hospitalId", h.name AS "hospitalName", s.day_of_week AS "dayOfWeek", to_char(s.start_time,'HH24:MI') AS "startTime",
              to_char(s.end_time,'HH24:MI') AS "endTime", s.slot_minutes AS "slotMinutes", s.max_tokens AS "maxTokens"
       FROM schedules s JOIN hospitals h ON h.id=s.hospital_id WHERE s.doctor_id=$1 AND s.is_active ORDER BY s.day_of_week, s.start_time`,
      [req.user!.id]
    ),
  });
}));

doctorRouter.post('/schedules', wrap(async (req, res) => {
  await requireVerified(req.user!.id);
  const d = validate(scheduleSchema, req.body);
  const linked = await q1('SELECT 1 FROM doctor_hospitals WHERE doctor_id=$1 AND hospital_id=$2', [req.user!.id, d.hospitalId]);
  if (!linked) throw new HttpError(400, 'Add this hospital to your profile first');
  const overlap = await q1(
    `SELECT 1 FROM schedules WHERE doctor_id=$1 AND day_of_week=$2 AND is_active AND start_time < $4::time AND end_time > $3::time`,
    [req.user!.id, d.dayOfWeek, d.startTime, d.endTime]
  );
  if (overlap) throw new HttpError(409, 'This overlaps another schedule on the same day (a doctor cannot be in two places at once)');
  await q(
    `INSERT INTO schedules (doctor_id, hospital_id, day_of_week, start_time, end_time, slot_minutes, max_tokens) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [req.user!.id, d.hospitalId, d.dayOfWeek, d.startTime, d.endTime, d.slotMinutes, d.maxTokens]
  );
  res.status(201).json({ ok: true });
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

// ---------- Appointments ----------
const DAPPT = `
  SELECT a.id, a.appt_date::text AS date, to_char(a.slot_time,'HH24:MI') AS time, a.status, a.doctor_accepted AS "doctorAccepted",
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
