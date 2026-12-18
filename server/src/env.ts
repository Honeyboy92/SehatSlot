import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const isProd = process.env.NODE_ENV === 'production';

function required(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (!v) throw new Error(`Missing required environment variable ${name}`);
  return v;
}

export const env = {
  isProd,
  port: Number(process.env.PORT || 4000),
  databaseUrl: required('DATABASE_URL', isProd ? undefined : 'postgres://postgres@localhost:5432/sehatslot'),
  jwtSecret: required('JWT_SECRET', isProd ? undefined : 'dev-only-secret-do-not-use-in-production'),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  founderName: process.env.FOUNDER_NAME || 'Muhammad Muneeb',
  founderEmail: process.env.FOUNDER_EMAIL || '',
  founderPassword: process.env.FOUNDER_PASSWORD || '',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  anthropicKey: process.env.ANTHROPIC_API_KEY || '',
  assistantModel: process.env.ASSISTANT_MODEL || 'claude-haiku-5-5',
  uploadDir: path.join(__dirname, '..', 'uploads'),
};

if (isProd && env.jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters in production');
