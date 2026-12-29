import {turnstile} from './turnstile';
import { chatPush } from './chatPush';
import { notificationsRouter } from './routes/notifications';
import { guard, perimeter, maintenance } from './security';
import { securityRouter } from './routes/security';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'path';
import fs from 'fs';
import { env } from './env';
import { migrate } from './migrate';
import { loadUser, errorHandler } from './middleware';
import { startJobs, runExpiryJob, maybeRunExpiry } from './jobs';
import { q1 } from './db';
import { authRouter } from './routes/auth';
import { publicRouter } from './routes/public';
import { patientRouter } from './routes/patient';
import { doctorRouter } from './routes/doctor';
import { staffRouter, filesRouter } from './routes/staff';
import { receptionRouter } from './routes/reception';
import { supportRouter } from './routes/support';
import { refundsRouter } from './routes/refunds';
import { hospitalRouter } from './routes/hospital';
import { adminRouter } from './routes/admin';
import { assistantRouter } from './routes/assistant';
import { rateLimit } from 'express-rate-limit';

export function createApp() {
  const app = express();
  // Shared preview credentials must never expose production APIs.
  if(process.env.VERCEL_ENV==='preview'){
    app.use((_req,res)=>{res.status(503).json({error:'Preview API disabled.'})});
    return app;
  }
  app.set('trust proxy', process.env.VERCEL==='1'?1:false);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], styleSrc:["'self'","'unsafe-inline'",'https://accounts.google.com'], scriptSrc:["'self'",'https://accounts.google.com','https://challenges.cloudflare.com'], frameSrc:["'self'",'https://accounts.google.com','https://challenges.cloudflare.com'], connectSrc:["'self'",'https://accounts.google.com','https://challenges.cloudflare.com'], imgSrc:["'self'",'https:', 'blob:', 'data:'], frameAncestors:["'none'"], workerSrc:["'self'",'blob:'] } }, frameguard:{action:'deny'} }));
  app.use('/api',perimeter);
  app.use((_req,res,next)=>{res.setHeader('Permissions-Policy','camera=(self), microphone=(), geolocation=(self)');next()});
  app.use(cors({ origin: env.clientOrigin, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: env.isProd ? 600 : 100000, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please slow down.' } }));

  // Public images (profile pictures, hospital images, founder photo) are stored in PostgreSQL.
  // Payment screenshots are NOT public; see filesRouter.
  const PUBLIC = new Set(['profiles', 'hospitals', 'site']);
  app.get('/uploads/:folder/:id', async (req, res, next) => {
    try {
      const { folder, id } = req.params;
      if (!PUBLIC.has(folder) || !/^[0-9a-f-]{36}$/.test(id)) return res.status(404).end();
      const f = await q1<any>('SELECT mime, data FROM files WHERE id=$1 AND folder=$2', [id, folder]);
      if (!f || !['image/jpeg','image/png','image/webp'].includes(f.mime)) return res.status(404).end();
      res.setHeader('Content-Type', f.mime);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.send(f.data);
    } catch (e) {
      next(e);
    }
  });

  // Vercel Cron calls this daily with "Authorization: Bearer $CRON_SECRET". The job also runs lazily on API traffic.
  app.get('/api/cron/expiry', async (req, res, next) => {
    try {
      const secret = process.env.CRON_SECRET;
      if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(404).json({ error: 'Not found' });
      await runExpiryJob();
      await maintenance();
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  });

  // Read-only readiness probe. Do not trigger expiry jobs or generate user events.
  app.get('/api/health', async (_req, res) => {
    if(process.env.VERCEL_ENV==='production'){
      if(!process.env.TURNSTILE_SITE_KEY || !process.env.TURNSTILE_SECRET_KEY ||
         process.env.SEHATSLOT_ROLLOUT!=='legacy24' && process.env.TURNSTILE_REQUIRED!=='true')
        return res.status(503).json({ok:false});
      await q1('SELECT 1 FROM security_control WHERE singleton LIMIT 1');
      await q1('SELECT credential FROM security_keys LIMIT 0');
    }
    res.json({ok:true});
  });

  if (process.env.VERCEL) {
    app.use('/api', async (_req, _res, next) => {
      try { await maybeRunExpiry(); } catch (e) { console.error('expiry failed'); }
      next();
    });
  }


  app.use('/api',loadUser,guard,turnstile);
  app.use('/api/security',securityRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/public', publicRouter);
  app.use('/api/chat-push',chatPush);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/patient', patientRouter);
  app.use('/api/patient', supportRouter);
  app.use('/api/refund-team', refundsRouter);
  app.use('/api/doctor', doctorRouter);
  app.use('/api/reception', receptionRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/files', filesRouter);
  app.use('/api/hospital', hospitalRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/assistant', assistantRouter);

  // Serve the built React app when present (single-process production deployment)
  const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^\/(?!api|uploads).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(errorHandler);
  return app;
}

let ready: Promise<void> | null = null;
/** Creates/updates tables once per instance (idempotent). Used by the Vercel entry point. */
export function ensureReady() {
  if(process.env.VERCEL || process.env.MIGRATE_ON_START==='false') return Promise.resolve();
  return (ready ??= migrate().catch((e) => { ready = null; throw e; }));
}

async function main() {
  await ensureReady();
  startJobs();
  createApp().listen(env.port, () => console.log(`SehatSlot API running on http://localhost:${env.port}`));
}

if (require.main === module) {
  main().catch((e) => {
    console.error('Failed to start');
    process.exit(1);
  });
}
