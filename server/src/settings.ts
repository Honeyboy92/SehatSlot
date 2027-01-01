import { q } from './db';

// Recognize the original seeded copy without overwriting custom settings.
const previousHero = {
  hero_title: 'Skip the queue. Book your hospital token online.',
  hero_subtitle:
    'SehatSlot makes hospital appointments, doctor availability and token management simple across Karachi — for private hospitals and clinics.',
};

export const DEFAULT_SETTINGS: Record<string, string> = {
  ai_enabled: 'true',
  token_grace_minutes: '60',      // token stays valid this long after the booked slot time
  unpaid_hold_minutes: '30',      // unpaid bookings release their slot after this long
  booking_window_days: '30',      // how far ahead patients can book
  booking_lead_minutes: '30',     // a slot must start at least this many minutes from now
  cancel_cutoff_hours: '6',       // paid bookings can be cancelled until this many hours before the slot
  cancel_refund_percent: '50',    // refund given for a cancellation made inside the policy window
  reschedule_cutoff_hours: '6',   // paid bookings can be moved until this many hours before the slot
  max_reschedules: '2',           // how many times one booking can be moved
  queue_arrival_buffer_minutes: '15', // patients are told to leave home this long before their estimated turn
  allow_government_hospitals: 'false', // SehatSlot starts with private hospitals and clinics only
  hero_title: 'Find a doctor in Karachi',
  hero_subtitle: 'Compare fees, see available times and book your visit before you leave home.',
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
  for (const key of ['hero_title', 'hero_subtitle'] as const) {
    if (out[key] === previousHero[key]) out[key] = DEFAULT_SETTINGS[key];
  }
  return out;
}

export async function setSetting(key: string, value: string) {
  await q(
    'INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
    [key, value]
  );
}

/** Token validity policy: always between one and two hours after the appointment start. */
export const TOKEN_MIN_MINUTES = 60;
export const TOKEN_MAX_MINUTES = 120;
export const clampTokenMinutes = (n: number) => Math.min(TOKEN_MAX_MINUTES, Math.max(TOKEN_MIN_MINUTES, Number.isFinite(n) ? n : TOKEN_MIN_MINUTES));

export interface Policy {
  holdMinutes: number;
  bookingWindowDays: number;
  leadMinutes: number;
  cancelCutoffHours: number;
  cancelRefundPercent: number;
  rescheduleCutoffHours: number;
  maxReschedules: number;
  tokenValidityMinutes: number;
  allowGovernment: boolean;
  queueArrivalBufferMinutes: number;
}

export function policyFrom(s: Record<string, string>): Policy {
  const n = (k: string, d: number) => (Number.isFinite(Number(s[k])) && s[k] !== '' ? Number(s[k]) : d);
  return {
    holdMinutes: n('unpaid_hold_minutes', 30),
    bookingWindowDays: n('booking_window_days', 30),
    leadMinutes: n('booking_lead_minutes', 30),
    cancelCutoffHours: n('cancel_cutoff_hours', 6),
    cancelRefundPercent: n('cancel_refund_percent', 50),
    rescheduleCutoffHours: n('reschedule_cutoff_hours', 6),
    maxReschedules: n('max_reschedules', 2),
    tokenValidityMinutes: clampTokenMinutes(n('token_grace_minutes', 60)),
    allowGovernment: s.allow_government_hospitals === 'true',
    queueArrivalBufferMinutes: n('queue_arrival_buffer_minutes', 15),
  };
}

export async function getPolicy(): Promise<Policy> {
  return policyFrom(await getSettings());
}

/** Hospital types patients can currently book at. */
export const allowedHospitalTypes = (p: Policy) => (p.allowGovernment ? ['private', 'clinic', 'government'] : ['private', 'clinic']);
