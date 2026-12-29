import { hash, verify, Algorithm } from '@node-rs/argon2';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';

export const strongPassword = z.string().min(12).max(128).refine(
  value => value.trim().length >= 12 && new Set(value).size >= 5 &&
    !/^(password|qwerty|sehatslot|12345678)/i.test(value), 'Choose a less predictable passphrase');
export const hashPassword = (value:string) => hash(value, {
  algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1
});
let dummy: Promise<string> | undefined;
export async function matches(value:string, stored?:string | null) {
  if (!stored) {
    dummy ??= hashPassword(randomBytes(32).toString('hex'));
    await verify(await dummy, value);
    return false;
  }
  return stored.startsWith('$argon2id$') ? verify(stored,value) : bcrypt.compare(value,stored);
}
