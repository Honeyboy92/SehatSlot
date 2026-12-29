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
  clientOrigin: process.env.CLIENT_ORIGIN || (process.env.VERCEL_ENV==='production'?'https://sehatslot.vercel.app':'http://localhost:5173'),
  founderName: process.env.FOUNDER_NAME || 'Muhammad Muneeb',
  founderEmail: process.env.FOUNDER_EMAIL || '',
  founderPassword: process.env.FOUNDER_PASSWORD || '',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  smtpHost: process.env.SMTP_HOST || 'smtp.gmail.com',
  smtpPort: Number(process.env.SMTP_PORT || 465),
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: (process.env.SMTP_PASS || '').replace(/\s+/g, ''),
  mailFrom: process.env.MAIL_FROM || '',
  contactInbox: process.env.CONTACT_INBOX || process.env.FOUNDER_EMAIL || '',
  groqKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
  geminiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  anthropicKey: process.env.ANTHROPIC_API_KEY || '',
  orsKey: process.env.ORS_API_KEY || '',
  assistantModel: process.env.ASSISTANT_MODEL || 'claude-haiku-5-5',
  uploadDir: path.join(__dirname, '..', 'uploads'),
};

if (isProd && env.jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters in production');
