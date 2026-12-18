// Vercel serverless entry point: every /api/* and /uploads/* request is rewritten here (see vercel.json).
import type { IncomingMessage, ServerResponse } from 'http';
import { createApp, ensureReady } from '../server/src/index';

const app = createApp();

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await ensureReady();
  return (app as any)(req, res);
}
