import { notifyDevice,checkLogin,failed,take,record,privileged } from '../security';
import { consume,emailCode,enroll,secondFactor } from '../factors';
import { Router } from 'express';
import { strongPassword, hashPassword, matches } from '../passwords';
import { rateLimit } from 'express-rate-limit';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import crypto from 'crypto';
import { q, q1, tx, audit } from '../db';
import { env } from '../env';
import {
  COOKIE_NAME, revokeSession, imageUpload, requireAuth, issueSession, uploadedPath, validate,
} from '../middleware';
import { HttpError, isUniqueViolation, newPublicId, wrap } from '../util';
import { mailEnabled, sendVerificationCode } from '../mailer';

export const authRouter = Router();

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: env.isProd ? 30 : 1000, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Please wait a few minutes.' } });
const profileUpload = imageUpload('profiles');

const password = strongPassword;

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

type Pending =
  | { role: 'patient'; fullName: string; email: string; hash: string; picture: string | null; age: number }
  | { role: 'doctor'; fullName: string; email: string; hash: string; picture: string | null; specialization: string; qualifications: string; affiliation: string; experienceYears: number };

async function createPatientAccount(d: Extract<Pending, { role: 'patient' }>) {
  let user: any;
  let patientCode = '';
  try {
    await tx(async (c) => {
      const r = await c.query(
        `INSERT INTO users (role, full_name, email, password_hash, profile_picture) VALUES ('patient',$1,$2,$3,$4) RETURNING *`,
        [d.fullName, d.email, d.hash, d.picture]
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
  return { user, patientCode };
}

async function createDoctorAccount(d: Extract<Pending, { role: 'doctor' }>) {
  let doctorCode = '';
  try {
    await tx(async (c) => {
      const r = await c.query(
        `INSERT INTO users (role, full_name, email, password_hash, profile_picture) VALUES ('doctor',$1,$2,$3,$4) RETURNING id`,
        [d.fullName, d.email, d.hash, d.picture]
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
  return doctorCode;
}

const DOCTOR_DONE_MESSAGE = 'Registration received. The SehatSlot team will verify your credentials before your profile appears publicly. You can log in meanwhile.';

async function finishRegistration(res: any, d: Pending) {
  if (d.role === 'patient') {
    const { user, patientCode } = await createPatientAccount(d);
    await issueSession(res,user);
    return res.status(201).json({ user: { ...publicUser(user), patientCode } });
  }
  // Doctors are NOT logged in automatically and are hidden publicly until the founder verifies them.
  const doctorCode = await createDoctorAccount(d);
  return res.status(201).json({ message: DOCTOR_DONE_MESSAGE, doctorCode });
}

// ---- Email verification (6-digit code, 10 minutes, 5 attempts) ----
const CODE_TTL_MIN = 10;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_S = 60;
const hashCode = (email: string, code: string) => crypto.createHmac('sha256', env.jwtSecret).update(`${email}:${code}`).digest('hex');

async function startVerification(res: any, d: Pending) {
  if (await q1('SELECT 1 FROM users WHERE email=$1', [d.email])) return res.status(202).json({ verificationRequired:true,email:d.email,expiresInMinutes:CODE_TTL_MIN });
  const existing = await q1<any>('SELECT sent_at FROM email_verifications WHERE email=$1', [d.email]);
  if (existing && Date.now() - new Date(existing.sent_at).getTime() < RESEND_COOLDOWN_S * 1000) {
    throw new HttpError(429, 'A code was just sent. Please wait a minute before requesting another.');
  }
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const saved=await q1(
    `INSERT INTO email_verifications (email, code_hash, payload, attempts, sent_at, expires_at)
     VALUES ($1,$2,$3,0,now(), now() + ($4 || ' minutes')::interval)
     ON CONFLICT (email) DO UPDATE SET code_hash=EXCLUDED.code_hash, payload=EXCLUDED.payload, attempts=0, sent_at=now(), expires_at=EXCLUDED.expires_at WHERE email_verifications.sent_at<now()-interval '60 seconds' RETURNING email`,
    [d.email, hashCode(d.email, code), JSON.stringify(d), String(CODE_TTL_MIN)]
  );
  try {
    if(!saved) return res.status(429).json({error:"Wait a minute before resending."});
    await sendVerificationCode(d.email, d.fullName, code);
  } catch (e) {
    console.error('verification email failed');
    await q('DELETE FROM email_verifications WHERE email=$1 AND code_hash=$2', [d.email,hashCode(d.email,code)]);
    throw new HttpError(502, 'We could not send the verification email. Please check the address and try again.');
  }
  res.status(202).json({ verificationRequired: true, email: d.email, expiresInMinutes: CODE_TTL_MIN });
}

authRouter.post('/register/patient', authLimiter, profileUpload.single('profilePicture'), wrap(async (req, res) => {
  const v = validate(patientSchema, req.body);
  const d: Pending = { role: 'patient', fullName: v.fullName, email: v.email, hash: await hashPassword(v.password), picture: uploadedPath('profiles', req.file), age: v.age };
  if (mailEnabled) return startVerification(res, d);
  if(env.isProd) throw new HttpError(503,'Email verification is unavailable');
  return finishRegistration(res, d);
}));

authRouter.post('/register/doctor', authLimiter, profileUpload.single('profilePicture'), wrap(async (req, res) => {
  const v = validate(doctorSchema, req.body);
  const d: Pending = {
    role: 'doctor', fullName: v.fullName, email: v.email, hash: await hashPassword(v.password), picture: uploadedPath('profiles', req.file),
    specialization: v.specialization, qualifications: v.qualifications, affiliation: v.affiliation, experienceYears: v.experienceYears,
  };
  if (mailEnabled) return startVerification(res, d);
  if(env.isProd) throw new HttpError(503,'Email verification is unavailable');
  return finishRegistration(res, d);
}));

authRouter.post('/register/verify', authLimiter, wrap(async (req, res) => {
  const { email, code } = validate(z.object({ email: z.string().trim().toLowerCase().email(), code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') }), req.body);
  const row = await q1<any>('SELECT * FROM email_verifications WHERE email=$1', [email]);
  if (!row) throw new HttpError(400, 'No pending registration for this email. Please sign up again.');
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await q('DELETE FROM email_verifications WHERE email=$1 AND code_hash=$2', [email,row.code_hash]);
    throw new HttpError(400, 'This code has expired. Please sign up again to get a new one.');
  }
  if (row.attempts >= MAX_ATTEMPTS) {
    await q('DELETE FROM email_verifications WHERE email=$1 AND code_hash=$2', [email,row.code_hash]);
    throw new HttpError(429, 'Too many wrong attempts. Please sign up again.');
  }
  const a = Buffer.from(hashCode(email, code));
  const b = Buffer.from(row.code_hash);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    await q('UPDATE email_verifications SET attempts = attempts + 1 WHERE email=$1 AND code_hash=$2', [email,row.code_hash]);
    throw new HttpError(400, 'Incorrect code. Please check your email and try again.');
  }
  // consume atomically so a code can only be used once
  const used = await q1('DELETE FROM email_verifications WHERE email=$1 AND code_hash=$2 AND expires_at>now() AND attempts<5 RETURNING email', [email,row.code_hash]);
  if (!used) throw new HttpError(400, 'This code was already used.');
  return finishRegistration(res, row.payload as Pending);
}));

authRouter.post('/register/resend', authLimiter, wrap(async (req, res) => {
  const { email } = validate(z.object({ email: z.string().trim().toLowerCase().email() }), req.body);
  const row = await q1<any>('SELECT * FROM email_verifications WHERE email=$1 AND expires_at>now()', [email]);
  if (!row) return res.status(202).json({verificationRequired:true,email,expiresInMinutes:CODE_TTL_MIN});
  return startVerification(res, row.payload as Pending);
}));

authRouter.post('/login', authLimiter, wrap(async (req, res) => {
  const d=validate(z.object({email:z.string().trim().toLowerCase().email().max(254),password:z.string().min(1).max(256),
    code:z.string().regex(/^\d{8}$/).nullish(),challenge:z.string().max(512).optional(),assertion:z.any().optional()}),req.body);
  const key=await checkLogin(d.email);
  const u=await q1('SELECT * FROM users WHERE email=$1',[d.email]);
  // v24 has no OTP field. Only parse the suffix after a failed exact match,
  // or when bcrypt's 72-byte truncation could mask it. Never skip secondFactor.
  let matched=await matches(d.password,u?.password_hash);
  if(res.locals.legacy24 && u && privileged(u.role) && !d.code && !d.assertion){
    const suffix=/ #([0-9]{8})$/.exec(d.password);
    if(suffix && (!matched || Buffer.byteLength(d.password)>72) &&
       await matches(d.password.slice(0,suffix.index),u.password_hash)){
      d.code=suffix[1];
      matched=true;
    }
  }
  if(!matched || !u?.is_active || u.is_walk_in || new Date(u.suspended_until)>new Date()){
    await failed(key,u?.role);
    throw new HttpError(401,'Incorrect email or password');
  }
  const factor=await secondFactor(u,d);
  if(typeof factor==='object' && res.locals.legacy24){
    throw new HttpError(403,'emailCode' in factor
      ? 'Check your email. Enter your password followed by a space, # and the 8-digit code, then sign in again.'
      : 'A passkey is required. Sign in using your browser at sehatslot.vercel.app.');
  }
  if(typeof factor==='object') return res.status(202).json(factor);
  await q('DELETE FROM security_limits WHERE bucket=$1',[key]);
  await issueSession(res,u,factor);
  await notifyDevice(req,res,u).catch(()=>console.warn('Login notification unavailable'));
  if(privileged(u.role)) await record('privileged_login','info',u.id,'auth','allowed');
  res.json({user:publicUser(u)});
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
  if(u?.google_id && u.google_id!==payload.sub) throw new HttpError(403,'Google account mismatch');
  if(u && (u.is_walk_in || new Date(u.suspended_until)>new Date())) throw new HttpError(403,'Account unavailable');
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
    if(!await q1('UPDATE users SET google_id=$1 WHERE id=$2 AND google_id IS NULL AND email=$3 RETURNING id', [payload.sub,u.id,email])) throw new HttpError(409,'Retry sign-in');
  }
  await issueSession(res,u);
  await notifyDevice(req,res,u).catch(()=>console.warn('Login notification unavailable'));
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

authRouter.post('/logout', wrap(async (req, res) => {
  await revokeSession(req);
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
}));

authRouter.get('/me', wrap(async (req, res) => {
  if (!req.user) return res.json({ user: null });
  const u = await q1<any>('SELECT * FROM users WHERE id=$1', [req.user.id]);
  const extra: any = {};
  if (u.role === 'patient') {
    const p = await q1<any>('SELECT patient_code, age FROM patients WHERE user_id=$1', [u.id]);
    if (!p) return res.status(409).json({error:'Patient profile incomplete. Contact support.'});
    extra.patientCode = p.patient_code;
    extra.age = p.age;
  }
  if (u.role === 'doctor') {
    const d = await q1<any>('SELECT doctor_code, verified, rejected FROM doctors WHERE user_id=$1', [u.id]);
    if (!d) return res.status(409).json({error:'Doctor profile incomplete. Contact support.'});
    extra.doctorCode = d.doctor_code;
    extra.verified = d.verified;
    extra.rejected = d.rejected;
  }
  res.json({ user: { ...publicUser(u), ...extra } });
}));

authRouter.put('/password', requireAuth, authLimiter, wrap(async (req, res) => {
  const d = validate(z.object({ currentPassword: z.string().min(1), newPassword: password }), req.body);
  const u = await q1<any>('SELECT password_hash FROM users WHERE id=$1', [req.user!.id]);
  if (!u?.password_hash || !(await matches(d.currentPassword, u.password_hash))) throw new HttpError(400, 'Current password is incorrect');
  const changed=await q1('UPDATE users SET password_hash=$1 WHERE id=$2 AND session_version=$3 RETURNING *',[await hashPassword(d.newPassword),req.user!.id,req.user!.version]);
  if(!changed) throw new HttpError(409,'Sign in again');
  await issueSession(res,changed,req.user!.mfa);
  await audit(req.user!.id, 'password_changed');
  res.json({ ok: true });
}));

authRouter.post('/logout-all',requireAuth,async (req,res)=>{
  await q('UPDATE users SET session_version=session_version+1 WHERE id=$1',[req.user!.id]);
  res.clearCookie(COOKIE_NAME,{path:'/'});
  res.json({ok:true});
});

authRouter.post('/passkey',requireAuth,authLimiter,async(req,res)=>{
  await take('enrollment:'+req.user!.id,10);
  const d=validate(z.object({password:z.string().min(1).max(256),code:z.string().max(8).optional(),
    registration:z.any().optional(),challenge:z.string().max(512).optional()}),req.body);
  const u=await q1('SELECT * FROM users WHERE id=$1 AND session_version=$2',[req.user!.id,req.user!.version]);
  if(!u||!await matches(d.password,u.password_hash)) throw new HttpError(403,'Reauthentication failed');
  res.json(await enroll(u,d));
});

authRouter.post('/recover',authLimiter,async(req,res)=>{
  const {email}=validate(z.object({email:z.string().trim().toLowerCase().email().max(254)}),req.body);
  await take('recovery:'+email,5);
  const u=await q1("SELECT * FROM users WHERE email=$1 AND role::text IN ('patient','doctor') AND is_active AND NOT is_walk_in AND password_hash IS NOT NULL",[email]);
  if(u) await emailCode(u,'reset').catch(()=>console.warn('Recovery delivery unavailable'));
  res.status(202).json({ok:true});
});

authRouter.post('/reset',authLimiter,async(req,res)=>{
  const d=validate(z.object({email:z.string().trim().toLowerCase().email(),code:z.string().regex(/^\d{8}$/),password}),req.body);
  await take('reset:'+d.email,10);
  const u=await q1("SELECT * FROM users WHERE email=$1 AND role::text IN ('patient','doctor') AND is_active AND NOT is_walk_in",[d.email]);
  if(!u) throw new HttpError(400,'Invalid or expired verification. Please start again.');
  await consume(u,'reset',d.code);
  if(!await q1('UPDATE users SET password_hash=$1 WHERE id=$2 AND session_version=$3 RETURNING id',[await hashPassword(d.password),u.id,u.session_version]))
    throw new HttpError(409,'Restart recovery');
  await record('password_reset','info',u.id,'auth','sessions_revoked');
  res.json({ok:true});
});
