import nodemailer from 'nodemailer';
import { env } from './env';

export const mailEnabled = Boolean(env.smtpUser && env.smtpPass);

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;
function getTransport() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: env.smtpHost,
      requireTLS: true, disableFileAccess: true, disableUrlAccess: true,
      port: env.smtpPort,
      secure: env.smtpPort === 465,
      auth: { user: env.smtpUser, pass: env.smtpPass },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
  }
  return transport;
}

const clean = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();

export async function sendMail(opts: { to: string; subject: string; text: string; replyTo?: string }) {
  if (!mailEnabled) throw new Error('Email is not configured');
  await getTransport().sendMail({
    from: env.mailFrom || `"SehatSlot" <${env.smtpUser}>`,
    to: opts.to,
    subject: clean(opts.subject),
    text: opts.text,
    replyTo: opts.replyTo ? clean(opts.replyTo) : undefined,
  });
}

export async function sendVerificationCode(to: string, name: string, code: string) {
  await sendMail({
    to,
    subject: `${code} is your SehatSlot verification code`,
    text:
      `Hello ${clean(name)},\n\nYour SehatSlot verification code is:\n\n    ${code}\n\n` +
      `It expires in 10 minutes. If you did not try to create a SehatSlot account, you can ignore this email.\n\n- SehatSlot`,
  });
}
