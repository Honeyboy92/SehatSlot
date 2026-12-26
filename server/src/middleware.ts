import { NextFunction, Request, Response } from 'express';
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
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const COOKIE_NAME = 'sehatslot_session';

export function signSession(user: AuthUser): string {
  return jwt.sign({ id: user.id, role: user.role }, env.jwtSecret, { expiresIn: '7d' });
}

export function setSessionCookie(res: Response, token: string) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProd,
    maxAge: 7 * 24 * 3600 * 1000,
    path: '/',
  });
}

/** Loads the user from the session cookie (always re-checks the DB so deactivated users lose access immediately). */
export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) return next();
    const payload = jwt.verify(token, env.jwtSecret) as { id: number };
    const u = await q1<any>('SELECT id, role, full_name, email, is_active FROM users WHERE id=$1', [payload.id]);
    if (u && u.is_active) req.user = { id: u.id, role: u.role, fullName: u.full_name, email: u.email };
  } catch {
    /* invalid or expired token -> treated as logged out */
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
        const data = Buffer.concat(chunks);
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
    limits: { fileSize: 4 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED[file.mimetype]) return cb(new HttpError(400, 'Only JPG, PNG or WEBP images up to 4 MB are allowed'));
      cb(null, true);
    },
  });
}

/** Public URL for an uploaded image (served by GET /uploads/:folder/:id). */
export const uploadedPath = (folder: string, file?: Express.Multer.File) => (file ? `/uploads/${folder}/${file.filename}` : null);

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err instanceof ZodError) return res.status(400).json({ error: err.issues.map((i) => i.message).join('; ') });
  if (err?.name === 'MulterError') return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 4 MB)' : err.message });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
}
