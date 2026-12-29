import { NextFunction, Request, Response } from 'express';
import {createHash,randomUUID} from 'node:crypto';
import { requiresMfa, privileged, record } from './security';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { ZodError, ZodTypeAny, z } from 'zod';
import { env } from './env';
import { HttpError } from './util';
import { q, q1 } from './db';

export type Role = 'patient' | 'doctor' | 'accountant' | 'receptionist' | 'refund_team' | 'founder' | 'admin' | 'hospital_admin';
export interface AuthUser {
  id: number;
  role: Role;
  fullName: string;
  email: string;
  version?:number; mfa?:boolean; issued?:number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      chatSession?: {hash:string;exp:number};
    }
  }
}

export const COOKIE_NAME = 'sehatslot_session';

export function signSession(user: AuthUser): string {
  return jwt.sign({ id: user.id, role: user.role, ...(user.version===undefined?{}:{v:user.version,mfa:!!user.mfa}) }, env.jwtSecret, { expiresIn: privileged(user.role)?'8h':'7d', jwtid: randomUUID() });
}

function fingerprint(token:string) {
  return createHash('sha256').update(token).digest('hex');
}
export async function revokeSession(req:Request) {
  const token=req.cookies?.[COOKIE_NAME];
  if(typeof token!=='string') return;
  let claims;
  try { claims=jwt.verify(token,env.jwtSecret,{algorithms:['HS256']}); } catch { return; }
  if(typeof claims==='string' || !claims.exp) return;
  await q('INSERT INTO revoked_sessions(token_hash,expires_at) VALUES ($1,to_timestamp($2)) ON CONFLICT DO NOTHING',[fingerprint(token),claims.exp]);
  if(claims.jti && claims.v!==undefined) await q('UPDATE security_sessions SET revoked=true WHERE id=$1',[claims.jti]);
  await q('DELETE FROM chat_devices WHERE session_hash=$1 OR expires_at<=now()',[fingerprint(token)]);
  await q('DELETE FROM revoked_sessions WHERE expires_at<=now()');
}

export async function issueSession(res:Response,u:any,mfa=false){
  const token=signSession({id:u.id,role:u.role,email:u.email,fullName:u.full_name,version:u.session_version,mfa});
  const claims=jwt.decode(token) as jwt.JwtPayload;
  await q('INSERT INTO security_sessions(id,user_id,version,expires_at) VALUES($1,$2,$3,to_timestamp($4))',
    [claims.jti,u.id,u.session_version,claims.exp]);
  setSessionCookie(res,token);
}
export function setSessionCookie(res: Response, token: string) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProd,
    maxAge: Math.max(0, Number((jwt.decode(token) as jwt.JwtPayload).exp)*1000-Date.now()),
    path: '/',
  });
}

/** Loads the user from the session cookie (always re-checks the DB so deactivated users lose access immediately). */
export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) return next();
    const p=jwt.verify(token,env.jwtSecret,{algorithms:['HS256']}) as jwt.JwtPayload;
    if(!Number.isSafeInteger(p.id)||!p.exp||!p.iat) return next();
    const u=await q1(`SELECT id,role,full_name,email,session_version, EXISTS(SELECT 1 FROM security_keys WHERE user_id=users.id) AS keyed
      FROM users WHERE id=$1 AND is_active AND (suspended_until IS NULL OR suspended_until<=now())
      AND session_version=$2 AND NOT EXISTS(SELECT FROM revoked_sessions WHERE token_hash=$3)
      AND ($4::uuid IS NULL OR EXISTS(SELECT FROM security_sessions WHERE id=$4 AND user_id=users.id
        AND version=users.session_version AND NOT revoked AND expires_at>now()))`,
      [p.id,p.v??0,fingerprint(token),p.v===undefined?null:p.jti??null]);
    if(!u || u.role!==p.role || (p.v!==undefined&&!p.jti)) return next();
    if(privileged(u.role) && (u.keyed || requiresMfa()) && !p.mfa) return next();
    req.chatSession={hash:fingerprint(token),exp:p.exp};
    req.user={id:u.id,role:u.role,fullName:u.full_name,email:u.email,version:u.session_version,mfa:p.mfa,issued:p.iat};
  } catch(e) {
    if(!(e instanceof jwt.JsonWebTokenError)) return next(e);
  }
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new HttpError(401, 'Please log in to continue'));
  next();
}

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new HttpError(401, 'Please log in to continue'));
    if (!roles.includes(req.user.role)) return next(new HttpError(403, 'You do not have access to this resource'));
    next();
  };

export function validate<T extends ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const msg = r.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ');
    throw new HttpError(400, msg);
  }
  return r.data;
}

// ---------- Uploads (stored in PostgreSQL so they persist on serverless hosts) ----------
const ALLOWED: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

class DbStorage implements multer.StorageEngine {
  constructor(private folder: string) {}
  _handleFile(_req: Request, file: Express.Multer.File, cb: (error?: any, info?: Partial<Express.Multer.File>) => void) {
    const chunks: Buffer[] = [];
    file.stream.on('data', (c: Buffer) => chunks.push(c));
    file.stream.on('error', cb);
    file.stream.on('end', async () => {
      try {
        if("truncated" in file.stream && file.stream.truncated) return cb(new HttpError(400,'Image exceeds size limit'));
        const data = Buffer.concat(chunks);
        const mime=data.subarray(0,3).equals(Buffer.from('ffd8ff','hex')) ? 'image/jpeg'
          :data.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))?'image/png'
          :data.toString('ascii',0,4)==='RIFF' && data.toString('ascii',8,12)==='WEBP'?'image/webp':null;
        if(!mime || (file.mimetype!==mime && file.mimetype!=='image/*')) return cb(new HttpError(400,'Invalid image content'));
        file.mimetype=mime;
        const row = await q1<{ id: string }>('INSERT INTO files (folder, mime, data) VALUES ($1,$2,$3) RETURNING id', [this.folder, file.mimetype, data]);
        cb(null, { filename: row!.id, size: data.length });
      } catch (e) {
        cb(e);
      }
    });
  }
  _removeFile(_req: Request, file: Express.Multer.File, cb: (error: Error | null) => void) {
    q('DELETE FROM files WHERE id=$1', [file.filename]).then(() => cb(null), (e) => cb(e));
  }
}

export function imageUpload(folder: 'profiles' | 'hospitals' | 'payments' | 'site') {
  return multer({
    storage: new DbStorage(folder),
    limits: { fileSize: 4 * 1024 * 1024, files: 1, fields: 24, parts: 25, fieldSize: 16384 },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED[file.mimetype] && file.mimetype!=='image/*') return cb(new HttpError(400, 'Only JPG, PNG or WEBP images up to 4 MB are allowed'));
      cb(null, true);
    },
  });
}

/** Public URL for an uploaded image (served by GET /uploads/:folder/:id). */
export const uploadedPath = (folder: string, file?: Express.Multer.File) => (file ? `/uploads/${folder}/${file.filename}` : null);

export async function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  const tokenRoute=/^\/api\/(reception|staff)\/(lookup|check-in|verify)/i.test(_req.path);
  if(err instanceof HttpError && (([401,403].includes(err.status) && !_req.path.startsWith('/api/auth/')) || tokenRoute)){
    const area=tokenRoute?'token':_req.path.startsWith('/api/admin')?'admin':_req.path.includes('report')?'export':'api';
    if(err.message!=='Access denied')
      await record(tokenRoute?'token_denied':'access_denied',area==='admin'||area==='export'?'high':'medium',_req.user?.id??null,area,'denied').catch(()=>console.warn('Event unavailable'));
  }
  if(err?.type==='entity.too.large') return res.status(413).json({error:'Request too large'});
  if(err?.type==='entity.parse.failed') return res.status(400).json({error:'Invalid JSON'});
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err instanceof ZodError) return res.status(400).json({ error: 'Invalid input' });
  if (err?.name === 'MulterError') return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 4 MB)' : err.message });
  console.error('Request failed');
  res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
}
