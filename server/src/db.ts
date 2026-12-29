import supabaseRoot from './supabase-ca.json';
import { Pool, PoolClient, types } from 'pg';
import { env } from './env';

// Return DATE and TIME columns as plain strings (YYYY-MM-DD / HH:MM:SS) to avoid timezone shifting.
types.setTypeParser(1082, (v) => v);
types.setTypeParser(1083, (v) => v);

const url=new URL(env.databaseUrl);
const hosted=/\.supabase\.(co|com)$/.test(url.hostname) || (env.isProd && !['localhost','127.0.0.1','[::1]'].includes(url.hostname));
if(hosted) for(const key of ['ssl','sslmode','sslcert','sslkey','sslrootcert','uselibpqcompat']) url.searchParams.delete(key);
export const pool = new Pool({
  connectionString: url.href,
  connectionTimeoutMillis: 8000,
  max: process.env.VERCEL ? 3 : 10,
  ssl: hosted ? { rejectUnauthorized: true, ca:process.env.DATABASE_CA_PEM?.replace(/\\n/g,'\n') || (/\.supabase\.(co|com)$/.test(url.hostname) ? supabaseRoot.pem : undefined) } : undefined,
});

export const TZ = 'Asia/Karachi';

export async function q<T = any>(text: string, params: any[] = []): Promise<T[]> {
  const r = await pool.query(text, params);
  return r.rows as T[];
}

export async function q1<T = any>(text: string, params: any[] = []): Promise<T | undefined> {
  return (await q<T>(text, params))[0];
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

export async function audit(userId: number | null, action: string, detail?: string) {
  await q('INSERT INTO audit_log (user_id, action, detail) VALUES ($1,$2,$3)', [userId, action, detail ?? null]);
}
