import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import crypto from 'crypto';
import { q, q1, tx, audit } from '../db';
import { env } from '../env';
import {
  COOKIE_NAME, imageUpload, requireAuth, setSessionCookie, signSession, uploadedPath, validate,
} from '../middleware';
import { HttpError, isUniqueViolation, newPublicId, wrap } from '../util';

export const authRouter = Router();

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: env.isProd ? 30 : 1000, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Please wait a few minutes.' } });
const profileUpload = imageUpload('profiles');

const password = z.string().min(8, 'Password must be at least 8 characters').max(128);

const patientSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email(),
  password,
  age: z.coerce.number().int().min(0).max(130),
});

const doctorSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email(),
  password,
  specialization: z.string().trim().min(2).max(100),
  qualifications: z.string().trim().min(2).max(300),
  affiliation: z.string().trim().min(2).max(200),
  experienceYears: z.coerce.number().int().min(0).max(70),
});

export function publicUser(u: any) {
  return { id: u.id, role: u.role, fullName: u.full_name, email: u.email, profilePicture: u.profile_picture };
}

async function createUniqueId(prefix: string, table: 'patients' | 'doctors', col: string, insert: (id: string) => Promise<void>) {
  for (let i = 0; i < 8; i++) {
    const id = newPublicId(prefix);
    try {
      await insert(id);
      return id;
    } catch (e) {
      if (isUniqueViolation(e, col)) continue;
      throw e;
    }
  }
  throw new HttpError(500, 'Could not generate a unique ID, please retry');
}

authRouter.post('/register/patient', authLimiter, profileUpload.single('profilePicture'), wrap(async (req, res) => {
  const d = validate(patientSchema, req.body);
  const hash = await bcrypt.hash(d.password, 12);
  let user: any;
  let patientCode = '';
  try {
    await tx(async (c) => {
      const r = await c.query(
        `INSERT INTO users (role, full_name, email, password_hash, profile_picture) VALUES ('patient',$1,$2,$3,$4) RETURNING *`,
        [d.fullName, d.email, hash, uploadedPath('profiles', req.file)]
      );
      user = r.rows[0];
      for (let i = 0; i < 8; i++) {
        patientCode = newPublicId('SP-P');
        try {
          await c.query('SAVEPOINT pc');
          await c.query('INSERT INTO patients (user_id, patient_code, age) VALUES ($1,$2,$3)', [user.id, patientCode, d.age]);
          await c.query('RELEASE SAVEPOINT pc');
          return;
        } catch (e) {
          await c.query('ROLLBACK TO SAVEPOINT pc');
          if (!isUniqueViolation(e, 'patient_code')) throw e;
        }
      }
      throw new HttpError(500, 'Could not generate a unique Patient ID, please retry');
    });
  } catch (e) {
    if (isUniqueViolation(e, 'email')) throw new HttpError(409, 'An account with this email already exists');
    throw e;
  }
  setSessionCookie(res, signSession({ id: user.id, role: 'patient', fullName: user.full_name, email: user.email }));
  res.status(201).json({ user: { ...publicUser(user), patientCode } });
}));

authRouter.post('/register/doctor', authLimiter, profileUpload.single('profilePicture'), wrap(async (req, res) => {
  const d = validate(doctorSchema, req.body);
  const hash = await bcrypt.hash(d.password, 12);
  let doctorCode = '';
  try {
    await tx(async (c) => {
      const r = await c.query(
        `INSERT INTO users (role, full_name, email, password_hash, profile_picture) VALUES ('doctor',$1,$2,$3,$4) RETURNING id`,
        [d.fullName, d.email, hash, uploadedPath('profiles', req.file)]
      );
      for (let i = 0; i < 8; i++) {
        doctorCode = newPublicId('SP-D');
        try {
          await c.query('SAVEPOINT dc');
          await c.query(
            `INSERT INTO doctors (user_id, doctor_code, specialization, qualifications, experience_years, affiliation_text)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [r.rows[0].id, doctorCode, d.specialization, d.qualifications, d.experienceYears, d.affiliation]
          );
          await c.query('RELEASE SAVEPOINT dc');
          return;
        } catch (e) {
          await c.query('ROLLBACK TO SAVEPOINT dc');
          if (!isUniqueViolation(e, 'doctor_code')) throw e;
        }
      }
      throw new HttpError(500, 'Could not generate a unique Doctor ID, please retry');
    });
  } catch (e) {
    if (isUniqueViolation(e, 'email')) throw new HttpError(409, 'An account with this email already exists');
    throw e;
  }
  // Doctors are NOT logged in automatically and are hidden publicly until the founder verifies them.
  res.status(201).json({ message: 'Registration received. The SehatSlot team will verify your credentials before your profile appears publicly. You can log in meanwhile.', doctorCode });
}));

authRouter.post('/login', authLimiter, wrap(async (req, res) => {
  const d = validate(z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1) }), req.body);
  const u = await q1<any>('SELECT * FROM users WHERE email=$1', [d.email]);
  // Same message for unknown email / wrong password / Google-only account, to avoid account enumeration.
  const ok = u?.password_hash ? await bcrypt.compare(d.password, u.password_hash) : false;
  if (!u || !ok) throw new HttpError(401, 'Incorrect email or password');
  if (!u.is_active) throw new HttpError(403, 'This account has been deactivated. Please contact support.');
  setSessionCookie(res, signSession({ id: u.id, role: u.role, fullName: u.full_name, email: u.email }));
  res.json({ user: publicUser(u) });
}));

authRouter.post('/google', authLimiter, wrap(async (req, res) => {
  if (!env.googleClientId) throw new HttpError(501, 'Google login is not configured on this server');
  const { credential } = validate(z.object({ credential: z.string().min(10) }), req.body);
  const client = new OAuth2Client(env.googleClientId);
  let payload;
  try {
    const ticket = await client.verifyIdToken({ idToken: credential, audience: env.googleClientId });
    payload = ticket.getPayload();
  } catch {
    throw new HttpError(401, 'Google sign-in could not be verified');
  }
  if (!payload?.email || !payload.email_verified || !payload.sub) throw new HttpError(401, 'Your Google email is not verified');
  const email = payload.email.toLowerCase();
  let u = await q1<any>('SELECT * FROM users WHERE google_id=$1 OR email=$2', [payload.sub, email]);
  if (u && !u.is_active) throw new HttpError(403, 'This account has been deactivated. Please contact support.');
  if (u && u.role !== 'patient') throw new HttpError(403, 'Google login is available for patient accounts only');
  if (!u) {
    await tx(async (c) => {
      const r = await c.query(
        `INSERT INTO users (role, full_name, email, google_id, profile_picture) VALUES ('patient',$1,$2,$3,$4) RETURNING *`,
        [payload!.name || email.split('@')[0], email, payload!.sub, payload!.picture || null]
      );
      u = r.rows[0];
      await createUniqueIdTx(c, u.id);
    });
  } else if (!u.google_id) {
    await q('UPDATE users SET google_id=$1 WHERE id=$2', [payload.sub, u.id]);
  }
  setSessionCookie(res, signSession({ id: u.id, role: u.role, fullName: u.full_name, email: u.email }));
  res.json({ user: publicUser(u) });
}));

async function createUniqueIdTx(c: any, userId: number) {
  for (let i = 0; i < 8; i++) {
    const code = newPublicId('SP-P');
    try {
      await c.query('SAVEPOINT g');
      await c.query('INSERT INTO patients (user_id, patient_code, age) VALUES ($1,$2,NULL)', [userId, code]);
      await c.query('RELEASE SAVEPOINT g');
      return;
    } catch (e) {
      await c.query('ROLLBACK TO SAVEPOINT g');
      if (!isUniqueViolation(e, 'patient_code')) throw e;
    }
  }
  throw new HttpError(500, 'Could not generate a unique Patient ID');
}

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

authRouter.get('/me', wrap(async (req, res) => {
  if (!req.user) return res.json({ user: null });
  const u = await q1<any>('SELECT * FROM users WHERE id=$1', [req.user.id]);
  const extra: any = {};
  if (u.role === 'patient') {
    const p = await q1<any>('SELECT patient_code, age FROM patients WHERE user_id=$1', [u.id]);
    extra.patientCode = p.patient_code;
    extra.age = p.age;
  }
  if (u.role === 'doctor') {
    const d = await q1<any>('SELECT doctor_code, verified, rejected FROM doctors WHERE user_id=$1', [u.id]);
    extra.doctorCode = d.doctor_code;
    extra.verified = d.verified;
    extra.rejected = d.rejected;
  }
  res.json({ user: { ...publicUser(u), ...extra } });
}));

authRouter.put('/password', requireAuth, authLimiter, wrap(async (req, res) => {
  const d = validate(z.object({ currentPassword: z.string().min(1), newPassword: password }), req.body);
  const u = await q1<any>('SELECT password_hash FROM users WHERE id=$1', [req.user!.id]);
  if (!u?.password_hash || !(await bcrypt.compare(d.currentPassword, u.password_hash))) throw new HttpError(400, 'Current password is incorrect');
  await q('UPDATE users SET password_hash=$1 WHERE id=$2', [await bcrypt.hash(d.newPassword, 12), req.user!.id]);
  await audit(req.user!.id, 'password_changed');
  res.json({ ok: true });
}));

// quiet the unused import warning for crypto in some TS configs
void crypto;
