import {founderFeatures, withdraw} from '../featured';
import { Router } from 'express';
import {take,record} from '../security';
import { strongPassword, hashPassword, matches } from '../passwords';
import { z } from 'zod';
import { audit, q, q1, tx } from '../db';
import { imageUpload, requireRole, uploadedPath, validate } from '../middleware';
import { HttpError, isUniqueViolation, wrap } from '../util';
import { cancelBookings, notifyCancelled } from '../refunds';
import { getSettings, setSetting, TOKEN_MAX_MINUTES, TOKEN_MIN_MINUTES } from '../settings';

/** Founder / super-admin: complete control. An 'admin' account shares almost all of this so the
 *  founder can step back from day-to-day operations; a short list of sensitive actions below
 *  (creating/managing admin accounts, touching a founder's or another admin's own account) stays
 *  founder-only so an admin can never grant itself more access or lock the founder out. */
export const adminRouter = Router();
adminRouter.use(requireRole('founder', 'admin'));
founderFeatures(adminRouter);
const founderOnly = requireRole('founder');

const hospitalUpload = imageUpload('hospitals');
const siteUpload = imageUpload('site');
const profileUpload = imageUpload('profiles');

// ---------- Analytics ----------
adminRouter.get('/stats', wrap(async (_req, res) => {
  const totals = await q1<any>(
    `SELECT
       (SELECT COUNT(*)::int FROM patients) AS patients,
       (SELECT COUNT(*)::int FROM doctors WHERE verified) AS doctors,
       (SELECT COUNT(*)::int FROM doctors WHERE NOT verified AND NOT rejected) AS "pendingDoctors",
       (SELECT COUNT(*)::int FROM hospitals WHERE approved) AS hospitals,
       (SELECT COUNT(*)::int FROM hospitals WHERE NOT approved) AS "pendingHospitals",
       (SELECT COUNT(*)::int FROM appointments WHERE status IN ('confirmed','completed','expired')) AS bookings,
       (SELECT COUNT(*)::int FROM tokens WHERE status='used') AS "tokensUsed",
       (SELECT COUNT(*)::int FROM tokens WHERE status='expired') AS "tokensExpired",
       (SELECT COUNT(*)::int FROM payments WHERE status='pending') AS "paymentsPending",
       (SELECT COUNT(*)::int FROM refunds WHERE status='pending') AS "refundsPending",
       COALESCE((SELECT SUM(amount) FROM payments WHERE status='approved'),0)::int AS "appointmentRevenue",
       COALESCE((SELECT SUM(amount) FROM subscriptions WHERE status IN ('active','expired')),0)::int AS "subscriptionRevenue",
       COALESCE((SELECT SUM(refund_amount) FROM refunds WHERE status='processed'),0)::int AS "refundsPaid",
       (SELECT COUNT(*)::int FROM subscriptions WHERE status='active') AS "activeSubscriptions"`
  );
  const daily = await q(
    `SELECT to_char(d::date,'DD Mon') AS day,
            COALESCE((SELECT COUNT(*) FROM appointments a WHERE a.created_at AT TIME ZONE 'Asia/Karachi' >= d AND a.created_at AT TIME ZONE 'Asia/Karachi' < d + interval '1 day' AND a.status IN ('confirmed','completed','expired')),0)::int AS bookings,
            COALESCE((SELECT SUM(amount) FROM payments p WHERE p.status='approved' AND p.reviewed_at AT TIME ZONE 'Asia/Karachi' >= d AND p.reviewed_at AT TIME ZONE 'Asia/Karachi' < d + interval '1 day'),0)::int AS revenue
     FROM generate_series(((now() AT TIME ZONE 'Asia/Karachi')::date - 13)::timestamp, (now() AT TIME ZONE 'Asia/Karachi')::date::timestamp, interval '1 day') d`
  );
  const bySpecialization = await q(
    `SELECT d.specialization AS name, COUNT(*)::int AS value FROM appointments a JOIN doctors d ON d.user_id=a.doctor_id
     WHERE a.status IN ('confirmed','completed','expired') GROUP BY 1 ORDER BY 2 DESC LIMIT 8`
  );
  res.json({ totals, daily, bySpecialization });
}));

// ---------- Users ----------
adminRouter.put('/accountants/:id/refunds',founderOnly,wrap(async(req,res)=>{
  const {allow}=validate(z.object({allow:z.boolean()}),req.body);
  await tx(async c=>{
    const r=await c.query("UPDATE users SET refund_authorized=$1 WHERE id=$2 AND role='accountant'",[allow,req.params.id]);
    if(!r.rowCount) throw new HttpError(404,'Accountant not found');
    await c.query("INSERT INTO audit_log(user_id,action,detail) VALUES ($1,'refund_permission',$2)",[req.user!.id,JSON.stringify({accountant:req.params.id,allow})]);
  });
  res.json({ok:true});
}));

adminRouter.get('/users', wrap(async (req, res) => {
  const { role = '', search = '' } = req.query as Record<string, string>;
  const rows = await q(
    `SELECT u.id, u.role, u.refund_authorized AS "refundAuthorized", u.full_name AS "fullName", u.email, u.is_active AS "isActive", u.created_at AS "createdAt",
            p.patient_code AS "patientCode", d.doctor_code AS "doctorCode", d.verified
     FROM users u LEFT JOIN patients p ON p.user_id=u.id LEFT JOIN doctors d ON d.user_id=u.id
     WHERE NOT u.is_walk_in AND ($1='' OR u.role::text=$1) AND ($2='' OR u.full_name ILIKE '%'||$2||'%' OR u.email ILIKE '%'||$2||'%' OR p.patient_code ILIKE '%'||$2||'%' OR d.doctor_code ILIKE '%'||$2||'%')
     ORDER BY u.created_at DESC LIMIT 300`,
    [role, search.trim()]
  );
  res.json({ users: rows });
}));

adminRouter.post('/users/:id/active', wrap(async (req, res) => {
  const { active } = validate(z.object({ active: z.boolean() }), req.body);
  if (Number(req.params.id) === req.user!.id) throw new HttpError(400, 'You cannot deactivate your own account');
  const target = await q1<{ role: string }>('SELECT role FROM users WHERE id=$1', [req.params.id]);
  if (!target) throw new HttpError(404, 'User not found');
  if ((target.role === 'founder' || target.role === 'hospital_admin' || target.role === 'admin') && req.user!.role !== 'founder') {
    throw new HttpError(403, 'Only the founder can activate or deactivate a founder or admin account');
  }
  const r = await q('UPDATE users SET is_active=$1 WHERE id=$2 AND role=$3 RETURNING id', [active, req.params.id,target.role]);
  if (!r[0]) throw new HttpError(404, 'User not found');
  await audit(req.user!.id, active ? 'user_activated' : 'user_deactivated', `user ${req.params.id}`);
  res.json({ ok: true });
}));

adminRouter.post('/accountants', wrap(async (req, res) => {
  const d = validate(
    z.object({ fullName: z.string().trim().min(2).max(100), email: z.string().trim().toLowerCase().email(), password: strongPassword }),
    req.body
  );
  try {
    const r = await q(`INSERT INTO users (role, full_name, email, password_hash) VALUES ('accountant',$1,$2,$3) RETURNING id`, [d.fullName, d.email, await hashPassword(d.password)]);
    await audit(req.user!.id, 'accountant_created');
    res.status(201).json({ id: r[0].id });
  } catch (e) {
    if (isUniqueViolation(e, 'email')) throw new HttpError(409, 'An account with this email already exists');
    throw e;
  }
}));

adminRouter.post('/users/:id/reset-password', wrap(async (req, res) => {
  const { password, currentPassword } = validate(z.object({ password: strongPassword,currentPassword:z.string().min(1).max(256) }), req.body);
  await take('admin-reset:'+req.user!.id,5);
  const operator=await q1('SELECT password_hash FROM users WHERE id=$1 AND session_version=$2 AND is_active',[req.user!.id,req.user!.version]);
  if(!operator || !await matches(currentPassword,operator.password_hash)){
    await record('reauth_failed','high',req.user!.id,'admin','denied');
    throw new HttpError(403,'Reauthentication failed');
  }
  const allowedRoles = req.user!.role === 'founder' ? ['accountant', 'doctor', 'patient', 'receptionist', 'refund_team', 'admin'] : ['accountant', 'doctor', 'patient', 'receptionist', 'refund_team'];
  const r = await q(`UPDATE users SET password_hash=$1 WHERE id=$2 AND role::text=ANY($3) AND NOT is_walk_in RETURNING id`, [await hashPassword(password), req.params.id, allowedRoles]);
  if (!r[0]) throw new HttpError(404, 'User not found');
  await record('admin_password_reset','high',req.user!.id,'admin','sessions_revoked');
  await audit(req.user!.id, 'password_reset', `user ${req.params.id}`);
  res.json({ ok: true });
}));

// ---------- Admin accounts (operators with founder-level day-to-day access) ----------
// Founder-only: creating/listing/deactivating admins must never be delegated to an admin itself,
// otherwise an admin could grant itself more admins or indirectly lock the founder out.
adminRouter.get('/admins', founderOnly, wrap(async (_req, res) => {
  res.json({ admins: await q(`SELECT id, full_name AS "fullName", email, is_active AS "isActive", created_at AS "createdAt" FROM users WHERE role::text='admin' ORDER BY id DESC`) });
}));

adminRouter.post('/admins', founderOnly, wrap(async (req, res) => {
  const d = validate(
    z.object({ fullName: z.string().trim().min(2).max(100), email: z.string().trim().toLowerCase().email(), password: strongPassword }),
    req.body
  );
  try {
    const r = await q(`INSERT INTO users (role, full_name, email, password_hash) VALUES ('admin',$1,$2,$3) RETURNING id`, [d.fullName, d.email, await hashPassword(d.password)]);
    await audit(req.user!.id, 'admin_created');
    res.status(201).json({ id: r[0].id });
  } catch (e) {
    if (isUniqueViolation(e, 'email')) throw new HttpError(409, 'An account with this email already exists');
    throw e;
  }
}));

// ---------- Receptionists (each one is tied to specific hospitals) ----------
const hospitalIdsSchema = z.array(z.coerce.number().int().positive()).length(1, 'Choose exactly one hospital');

async function setReceptionHospitals(c: any, userId: number, ids: number[]) {
  const ok = await c.query(`SELECT id FROM hospitals WHERE id = ANY($1) AND approved AND is_active`, [ids]);
  if (ok.rows.length !== new Set(ids).size) throw new HttpError(400, 'One or more hospitals do not exist');
  await c.query('DELETE FROM receptionist_hospitals WHERE user_id=$1', [userId]);
  await c.query('INSERT INTO receptionist_hospitals (user_id, hospital_id) SELECT $1, UNNEST($2::int[])', [userId, [...new Set(ids)]]);
}

adminRouter.get('/receptionists', wrap(async (_req, res) => {
  const rows = await q(
    `SELECT u.id, u.full_name AS "fullName", u.email, u.is_active AS "isActive", u.created_at AS "createdAt",
            COALESCE((SELECT json_agg(json_build_object('id', h.id, 'name', h.name) ORDER BY h.name) FROM receptionist_hospitals rh JOIN hospitals h ON h.id=rh.hospital_id WHERE rh.user_id=u.id), '[]') AS hospitals
     FROM users u WHERE u.role::text='receptionist' ORDER BY u.created_at DESC`
  );
  res.json({ receptionists: rows });
}));

adminRouter.post('/receptionists', wrap(async (req, res) => {
  const d = validate(
    z.object({ fullName: z.string().trim().min(2).max(100), email: z.string().trim().toLowerCase().email(), password: strongPassword, hospitalIds: hospitalIdsSchema }),
    req.body
  );
  try {
    const hash = await hashPassword(d.password);
    const id = await tx(async (c) => {
      const r = await c.query(`INSERT INTO users (role, full_name, email, password_hash) VALUES ('receptionist',$1,$2,$3) RETURNING id`, [d.fullName, d.email, hash]);
      await setReceptionHospitals(c, r.rows[0].id, d.hospitalIds);
      return r.rows[0].id as number;
    });
    await audit(req.user!.id, 'receptionist_created');
    res.status(201).json({ id });
  } catch (e) {
    if (isUniqueViolation(e, 'email')) throw new HttpError(409, 'An account with this email already exists');
    throw e;
  }
}));

adminRouter.put('/receptionists/:id/hospitals', wrap(async (req, res) => {
  const { hospitalIds } = validate(z.object({ hospitalIds: hospitalIdsSchema }), req.body);
  await tx(async (c) => {
    const u = await c.query(`SELECT 1 FROM users WHERE id=$1 AND role::text='receptionist'`, [req.params.id]);
    if (!u.rows[0]) throw new HttpError(404, 'Receptionist not found');
    await setReceptionHospitals(c, Number(req.params.id), hospitalIds);
  });
  await audit(req.user!.id, 'receptionist_hospitals_updated', `user ${req.params.id}`);
  res.json({ ok: true });
}));

// ---------- Refund team members ----------
adminRouter.get('/refund-team', wrap(async (_req, res) => {
  res.json({ members: await q(`SELECT id, full_name AS "fullName", email, is_active AS "isActive", created_at AS "createdAt" FROM users WHERE role::text='refund_team' ORDER BY id DESC`) });
}));

adminRouter.post('/refund-team', wrap(async (req, res) => {
  const d = validate(z.object({ fullName: z.string().trim().min(2).max(100), email: z.string().trim().toLowerCase().email(), password: strongPassword }), req.body);
  try {
    const r = await q(`INSERT INTO users (role, full_name, email, password_hash) VALUES ('refund_team',$1,$2,$3) RETURNING id`, [d.fullName, d.email, await hashPassword(d.password)]);
    await audit(req.user!.id, 'refund_team_created');
    res.status(201).json({ id: r[0].id });
  } catch (e) {
    if (isUniqueViolation(e, 'email')) throw new HttpError(409, 'An account with this email already exists');
    throw e;
  }
}));

// ---------- Hospital cancellation (doctor/hospital cannot see patients that day) ----------
adminRouter.post('/cancellations', wrap(async (req, res) => {
  const d = validate(z.object({
    hospitalId: z.coerce.number().int().positive(), doctorId: z.coerce.number().int().positive().optional().nullable(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().trim().min(3, 'Please give a reason the patients will see').max(200),
  }), req.body);
  if (!(await q1('SELECT 1 FROM hospitals WHERE id=$1', [d.hospitalId]))) throw new HttpError(404, 'Hospital not found');
  const out = await tx(async (c) => {
    const docs = await c.query(
      `SELECT DISTINCT doctor_id FROM (SELECT doctor_id FROM schedules WHERE hospital_id=$1 AND is_active AND day_of_week=EXTRACT(DOW FROM $2::date)::int
         UNION SELECT doctor_id FROM appointments WHERE hospital_id=$1 AND appt_date=$2) x WHERE $3::int IS NULL OR doctor_id=$3`, [d.hospitalId, d.date, d.doctorId ?? null]);
    for (const r of docs.rows) {
      const has = await c.query(`SELECT 1 FROM schedule_exceptions WHERE doctor_id=$1 AND hospital_id=$2 AND exc_date=$3 AND start_time IS NULL`, [r.doctor_id, d.hospitalId, d.date]);
      if (!has.rows[0]) await c.query(`INSERT INTO schedule_exceptions (doctor_id, hospital_id, exc_date, reason) VALUES ($1,$2,$3,$4)`, [r.doctor_id, d.hospitalId, d.date, d.reason]);
    }
    const ids = await c.query(
      `SELECT id FROM appointments WHERE hospital_id=$1 AND appt_date=$2 AND ($3::int IS NULL OR doctor_id=$3) AND status IN ('awaiting_payment','pending_verification','confirmed') ORDER BY slot_time`,
      [d.hospitalId, d.date, d.doctorId ?? null]);
    return cancelBookings(c, ids.rows.map((r) => r.id), 'hospital_cancelled', d.reason, req.user!.id);
  });
  await audit(req.user!.id, 'hospital_cancelled_appointments', `hospital ${d.hospitalId} ${d.date} cancelled ${out.cancelled}`);
  notifyCancelled(out.notify);
  res.json({ ok: true, cancelled: out.cancelled, skipped: out.skipped, refundRequested: out.refundTotal });
}));

// ---------- Doctors ----------
adminRouter.get('/doctors', wrap(async (req, res) => {
  const status = String(req.query.status || '');
  const rows = await q(
    `SELECT d.user_id AS id, d.doctor_code AS "doctorCode", u.full_name AS "fullName", u.email, u.profile_picture AS "profilePicture", d.specialization, d.qualifications,
            d.experience_years AS "experienceYears", d.affiliation_text AS affiliation, d.verified, d.rejected, d.featured, d.is_surgeon AS "isSurgeon", d.consultation_fee AS "consultationFee", u.is_active AS "isActive",
            COALESCE((SELECT json_agg(json_build_object('id',h.id,'name',h.name)) FROM doctor_hospitals dh JOIN hospitals h ON h.id=dh.hospital_id WHERE dh.doctor_id=d.user_id),'[]'::json) AS hospitals
     FROM doctors d JOIN users u ON u.id=d.user_id
     WHERE ($1='' OR ($1='pending' AND NOT d.verified AND NOT d.rejected) OR ($1='verified' AND d.verified) OR ($1='rejected' AND d.rejected))
     ORDER BY d.verified, u.created_at DESC LIMIT 300`,
    [status]
  );
  res.json({ doctors: rows });
}));

adminRouter.post('/doctors/:id/verify', wrap(async (req, res) => {
  const { approve } = validate(z.object({ approve: z.boolean() }), req.body);
  await tx(async c=>{
  const {rows:r} = await c.query(`UPDATE doctors SET verified=$1, rejected=NOT $1, featured = CASE WHEN $1 THEN featured ELSE FALSE END WHERE user_id=$2 RETURNING user_id`, [approve, req.params.id]);
  if (!r[0]) throw new HttpError(404, 'Doctor not found');
  if(!approve) await withdraw(c,r[0].user_id,req.user!.id,'Doctor verification revoked.');
  });
  await audit(req.user!.id, approve ? 'doctor_verified' : 'doctor_rejected', `doctor ${req.params.id}`);
  res.json({ ok: true });
}));

adminRouter.put('/doctors/:id', wrap(async (req, res) => {
  const d = validate(
    z.object({ featured: z.boolean().optional(), isSurgeon: z.boolean().optional(), consultationFee: z.number().int().min(0).max(100000).optional() }),
    req.body
  );
  if(d.featured!==undefined && (req.user!.role!=='founder' || d.featured))
    throw new HttpError(403,'Use the Founder PMDC review queue to approve requests.');
  await tx(async c=>{
    const {rows:[doctor]}=await c.query(`UPDATE doctors SET featured=COALESCE($1,featured), is_surgeon=COALESCE($2,is_surgeon),
      consultation_fee=COALESCE($3,consultation_fee) WHERE user_id=$4 RETURNING user_id`,
      [d.featured ?? null,d.isSurgeon ?? null,d.consultationFee ?? null,req.params.id]);
    if(!doctor) throw new HttpError(404,'Doctor not found');
    if(d.featured===false) await withdraw(c,doctor.user_id,req.user!.id,'Featured placement removed by the founder.');
  });
  res.json({ ok: true });
}));

adminRouter.post('/doctors/:id/hospitals', wrap(async (req, res) => {
  const { hospitalId, link } = validate(z.object({ hospitalId: z.number().int().positive(), link: z.boolean() }), req.body);
  if (link) await q('INSERT INTO doctor_hospitals (doctor_id, hospital_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.params.id, hospitalId]);
  else await q('DELETE FROM doctor_hospitals WHERE doctor_id=$1 AND hospital_id=$2', [req.params.id, hospitalId]);
  res.json({ ok: true });
}));

// ---------- Hospitals ----------
const hospitalSchema = z.object({
  name: z.string().trim().min(3).max(150),
  type: z.enum(['private', 'clinic', 'government']),
  location: z.string().trim().min(2).max(100),
  address: z.string().trim().max(250).optional().default(''),
  details: z.string().trim().max(1500).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
});

adminRouter.get('/hospitals', wrap(async (_req, res) => {
  res.json({
    hospitals: await q(
      `SELECT id, name, type, location, address, image, details, phone, is_active AS "isActive", approved, latitude, longitude FROM hospitals ORDER BY approved, name`
    ),
  });
}));

adminRouter.post('/hospitals', hospitalUpload.single('image'), wrap(async (req, res) => {
  const d = validate(hospitalSchema, req.body);
  const r = await q(
    `INSERT INTO hospitals (name,type,location,address,image,details,phone,approved,created_by,latitude,longitude) VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE,$8,$9,$10) RETURNING id`,
    [d.name, d.type, d.location, d.address, uploadedPath('hospitals', req.file), d.details, d.phone, req.user!.id, d.latitude ?? null, d.longitude ?? null]
  );
  await q(`UPDATE hospitals SET code = 'HC-' || lpad(id::text, 5, '0') WHERE id=$1`, [r[0].id]);
  res.status(201).json({ id: r[0].id });
}));

adminRouter.put('/hospitals/:id', hospitalUpload.single('image'), wrap(async (req, res) => {
  const d = validate(hospitalSchema.extend({ isActive: z.enum(['true', 'false']).optional(), approved: z.enum(['true', 'false']).optional() }), req.body);
  const r = await q(
    `UPDATE hospitals SET name=$1, type=$2, location=$3, address=$4, details=$5, phone=$6, image=COALESCE($7,image),
            is_active=COALESCE($8::boolean,is_active), approved=COALESCE($9::boolean,approved), latitude=$10, longitude=$11 WHERE id=$12 RETURNING id`,
    [d.name, d.type, d.location, d.address, d.details, d.phone, uploadedPath('hospitals', req.file), d.isActive ?? null, d.approved ?? null, d.latitude ?? null, d.longitude ?? null, req.params.id]
  );
  if (!r[0]) throw new HttpError(404, 'Hospital not found');
  res.json({ ok: true });
}));

adminRouter.delete('/hospitals/:id', wrap(async (req, res) => {
  const used = await q1('SELECT 1 FROM appointments WHERE hospital_id=$1 LIMIT 1', [req.params.id]);
  if (used) throw new HttpError(409, 'This hospital has appointment history. Deactivate it instead of deleting.');
  await q('DELETE FROM hospitals WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
}));

// ---------- Subscription plans ----------
adminRouter.get('/plans', wrap(async (_req, res) => {
  const rows = await q(`SELECT id, name, price, discount_percent AS "discountPercent", duration_days AS "durationDays", benefits, is_active AS "isActive" FROM subscription_plans ORDER BY price`);
  res.json({ plans: rows });
}));

adminRouter.put('/plans/:id', wrap(async (req, res) => {
  const d = validate(
    z.object({
      price: z.number().int().min(0).max(1000000),
      discountPercent: z.number().int().min(0).max(100),
      durationDays: z.number().int().min(1).max(3650),
      benefits: z.string().trim().min(3).max(1000),
      isActive: z.boolean(),
    }),
    req.body
  );
  const r = await q(
    `UPDATE subscription_plans SET price=$1, discount_percent=$2, duration_days=$3, benefits=$4, is_active=$5 WHERE id=$6 RETURNING id`,
    [d.price, d.discountPercent, d.durationDays, d.benefits, d.isActive, req.params.id]
  );
  if (!r[0]) throw new HttpError(404, 'Plan not found');
  await audit(req.user!.id, 'plan_updated', `plan ${req.params.id}`);
  res.json({ ok: true });
}));

// ---------- Payment methods ----------
const methodSchema = z.object({
  name: z.string().trim().min(2).max(60),
  kind: z.enum(['jazzcash', 'easypaisa', 'nayapay', 'sadapay', 'raast', 'bank', 'other']),
  bankName: z.string().trim().max(80).optional().default(''),
  accountTitle: z.string().trim().min(2).max(100),
  accountNumber: z.string().trim().min(3).max(60),
  instructions: z.string().trim().max(500).optional().default(''),
  isActive: z.boolean().optional().default(true),
});

adminRouter.get('/payment-methods', wrap(async (_req, res) => {
  res.json({ methods: await q(`SELECT id, name, kind, account_title AS "accountTitle", account_number AS "accountNumber", bank_name AS "bankName", instructions, is_active AS "isActive" FROM payment_methods ORDER BY id`) });
}));

adminRouter.post('/payment-methods', wrap(async (req, res) => {
  const d = validate(methodSchema, req.body);
  const r = await q(`INSERT INTO payment_methods (name,kind,account_title,account_number,instructions,is_active,bank_name) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [d.name, d.kind, d.accountTitle, d.accountNumber, d.instructions, d.isActive, d.bankName || null]);
  await audit(req.user!.id, 'payment_method_created');
  res.status(201).json({ id: r[0].id });
}));

adminRouter.put('/payment-methods/:id', wrap(async (req, res) => {
  const d = validate(methodSchema, req.body);
  const r = await q(`UPDATE payment_methods SET name=$1, kind=$2, account_title=$3, account_number=$4, instructions=$5, is_active=$6, bank_name=$8 WHERE id=$7 RETURNING id`, [d.name, d.kind, d.accountTitle, d.accountNumber, d.instructions, d.isActive, req.params.id, d.bankName || null]);
  if (!r[0]) throw new HttpError(404, 'Payment method not found');
  await audit(req.user!.id, 'payment_method_updated', `method ${req.params.id}`);
  res.json({ ok: true });
}));

adminRouter.delete('/payment-methods/:id', wrap(async (req, res) => {
  const used = await q1(
    `SELECT 1 FROM payments WHERE method_id=$1 UNION ALL SELECT 1 FROM subscriptions WHERE payment_method_id=$1 LIMIT 1`,
    [req.params.id]
  );
  if (used) {
    await q('UPDATE payment_methods SET is_active=FALSE WHERE id=$1', [req.params.id]);
    return res.json({ ok: true, deactivated: true });
  }
  await q('DELETE FROM payment_methods WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
}));

// ---------- Settings / website content / AI ----------
const EDITABLE = [
  'ai_enabled', 'token_grace_minutes', 'unpaid_hold_minutes', 'booking_window_days', 'booking_lead_minutes', 'cancel_cutoff_hours',
  'cancel_refund_percent', 'reschedule_cutoff_hours', 'max_reschedules', 'allow_government_hospitals', 'queue_arrival_buffer_minutes', 'hero_title', 'hero_subtitle', 'about_mission',
  'contact_email', 'contact_phone', 'contact_address',
] as const;

adminRouter.get('/settings', wrap(async (_req, res) => {
  const s = await getSettings();
  res.json({ settings: Object.fromEntries(EDITABLE.map((k) => [k, s[k]])), founderPhoto: s.founder_photo || null });
}));

adminRouter.put('/settings', wrap(async (req, res) => {
  const d = validate(
    z.object({
      ai_enabled: z.boolean().optional(),
      token_grace_minutes: z.number().int().min(TOKEN_MIN_MINUTES, 'Token validity must be at least 60 minutes').max(TOKEN_MAX_MINUTES, 'Token validity can be at most 120 minutes').optional(),
      unpaid_hold_minutes: z.number().int().min(5).max(180).optional(),
      booking_window_days: z.number().int().min(1).max(90).optional(),
      booking_lead_minutes: z.number().int().min(0).max(1440).optional(),
      cancel_cutoff_hours: z.number().int().min(0).max(168).optional(),
      cancel_refund_percent: z.number().int().min(0).max(100).optional(),
      reschedule_cutoff_hours: z.number().int().min(0).max(168).optional(),
      max_reschedules: z.number().int().min(0).max(10).optional(),
      allow_government_hospitals: z.boolean().optional(),
      queue_arrival_buffer_minutes: z.number().int().min(0).max(180).optional(),
      hero_title: z.string().trim().min(3).max(150).optional(),
      hero_subtitle: z.string().trim().min(3).max(400).optional(),
      about_mission: z.string().trim().min(3).max(1500).optional(),
      contact_email: z.string().trim().email().optional(),
      contact_phone: z.string().trim().max(40).optional(),
      contact_address: z.string().trim().max(200).optional(),
    }),
    req.body
  );
  for (const [k, v] of Object.entries(d)) if (v !== undefined) await setSetting(k, String(v));
  await audit(req.user!.id, 'settings_updated', Object.keys(d).join(','));
  res.json({ ok: true });
}));

adminRouter.post('/founder-photo', founderOnly, siteUpload.single('photo'), wrap(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Please choose an image');
  await setSetting('founder_photo', uploadedPath('site', req.file)!);
  res.json({ photo: uploadedPath('site', req.file) });
}));

adminRouter.post('/me/photo', profileUpload.single('photo'), wrap(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Please choose an image');
  await q('UPDATE users SET profile_picture=$1 WHERE id=$2', [uploadedPath('profiles', req.file), req.user!.id]);
  res.json({ ok: true });
}));

// ---------- All bookings & tokens, messages, audit ----------
adminRouter.get('/bookings', wrap(async (req, res) => {
  const { status = '', search = '' } = req.query as Record<string, string>;
  const rows = await q(
    `SELECT a.id, a.booking_code AS "bookingCode", a.appt_date::text AS date, to_char(a.slot_time,'HH24:MI') AS time, a.duration_minutes AS "durationMinutes", a.status, a.amount_due AS "amountDue",
            pu.full_name AS "patientName", p.patient_code AS "patientCode", du.full_name AS "doctorName", h.name AS "hospitalName",
            t.token_number AS "tokenNumber", t.status AS "tokenStatus", t.expires_at AS "expiresAt"
     FROM appointments a JOIN patients p ON p.user_id=a.patient_id JOIN users pu ON pu.id=p.user_id JOIN users du ON du.id=a.doctor_id
     JOIN hospitals h ON h.id=a.hospital_id LEFT JOIN tokens t ON t.appointment_id=a.id
     WHERE ($1='' OR a.status=$1) AND ($2='' OR pu.full_name ILIKE '%'||$2||'%' OR a.booking_code ILIKE '%'||$2||'%' OR p.patient_code ILIKE '%'||$2||'%' OR t.token_number ILIKE '%'||$2||'%' OR du.full_name ILIKE '%'||$2||'%')
     ORDER BY a.id DESC LIMIT 300`,
    [status, search.trim()]
  );
  res.json({ bookings: rows });
}));

adminRouter.get('/messages', wrap(async (_req, res) => {
  res.json({ messages: await q(`SELECT id, name, email, message, created_at AS "createdAt" FROM contact_messages ORDER BY id DESC LIMIT 200`) });
}));

adminRouter.get('/audit', wrap(async (_req, res) => {
  res.json({ log: await q(`SELECT l.id, l.action, NULL::text AS detail, l.created_at AS "createdAt", u.full_name AS "user" FROM audit_log l LEFT JOIN users u ON u.id=l.user_id ORDER BY l.id DESC LIMIT 200`) });
}));

void tx;
