import { q } from './db';

export const DEFAULT_SETTINGS: Record<string, string> = {
  ai_enabled: 'true',
  token_grace_minutes: '60',      // token stays valid this long after the booked slot time
  unpaid_hold_minutes: '30',      // unpaid bookings release their slot after this long
  hero_title: 'Skip the queue. Book your hospital token online.',
  hero_subtitle:
    'SehatSlot makes hospital appointments, doctor availability and token management simple across Karachi — for government and private hospitals.',
  about_mission:
    "SehatSlot exists to make hospital appointments, doctor availability and token management easier in Karachi. Patients should spend their time getting care, not standing in queues.",
  contact_email: 'raomuneebabbas@gmail.com',
  contact_phone: '',
  contact_address: 'Karachi, Pakistan',
  founder_photo: '',
};

export async function getSettings(): Promise<Record<string, string>> {
  const rows = await q<{ key: string; value: string }>('SELECT key, value FROM settings');
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export async function setSetting(key: string, value: string) {
  await q(
    'INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
    [key, value]
  );
}
