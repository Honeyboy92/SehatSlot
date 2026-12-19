import crypto from 'crypto';
import { NextFunction, Request, RequestHandler, Response } from 'express';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const wrap =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>): RequestHandler =>
  (req, res, next) =>
    fn(req, res, next).catch(next);

// Unambiguous alphabet (no 0/O/1/I/L) for codes that people may read aloud or type.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function randomCode(len: number): string {
  let s = '';
  for (let i = 0; i < len; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return s;
}

/** Verification code shown above the QR, e.g. K7M2P-9XQ4R */
export function newVerificationCode(): string {
  return `${randomCode(5)}-${randomCode(5)}`;
}

export function normalizeCode(input: string): string {
  const cleaned = input.trim().toUpperCase().replace(/^SEHATSLOT:/, '').replace(/[^A-Z0-9]/g, '');
  return cleaned.length === 10 ? `${cleaned.slice(0, 5)}-${cleaned.slice(5)}` : input.trim().toUpperCase();
}

export function newPublicId(prefix: string): string {
  return `${prefix}-${crypto.randomInt(100000, 999999)}${crypto.randomInt(10, 99)}`;
}

export function isUniqueViolation(e: any, constraintHint?: string): boolean {
  return e?.code === '23505' && (!constraintHint || String(e.constraint || '').includes(constraintHint));
}

/** Postgres exclusion_violation (23P01): the overlap guard rejected the row. */
export function isExclusionViolation(e: any, constraintHint?: string): boolean {
  return e?.code === '23P01' && (!constraintHint || String(e.constraint || '').includes(constraintHint));
}

export const roundMoney = (n: number) => Math.round(n);
