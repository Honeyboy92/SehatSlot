import { q } from './db';
import { Policy } from './settings';

/**
 * Slot engine. A doctor's weekly schedule (hours, consultation duration, breaks, daily capacity) is expanded into
 * fixed appointment slots; time-off, existing bookings and live payment holds are then subtracted.
 * This is only the *read* side - the database exclusion constraints are what finally prevent double booking.
 */

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export type SlotState = 'available' | 'booked' | 'held' | 'past' | 'full' | 'blocked';

export interface Slot {
  time: string;
  end: string;
  durationMinutes: number;
  scheduleId: number;
  state: SlotState;
  available: boolean;
}

interface ScheduleRow { id: number; doctor_id: number; hospital_id: number; day_of_week: number; start_time: string; end_time: string; slot_minutes: number; max_tokens: number }
interface BreakRow { schedule_id: number; start_time: string; end_time: string }
interface ExcRow { doctor_id: number; hospital_id: number | null; exc_date: string; start_time: string | null; end_time: string | null }
interface ApptRow { id: number; doctor_id: number; hospital_id: number; schedule_id: number | null; appt_date: string; start: number; end: number; held: boolean }

export interface DoctorData {
  schedules: ScheduleRow[];
  breaks: BreakRow[];
  exceptions: ExcRow[];
  appts: ApptRow[];
  nowDate: string;
  nowMinutes: number;
}

export const addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
export const dayOfWeek = (iso: string) => new Date(iso + 'T00:00:00Z').getUTCDay();

/** Loads everything needed to compute slots for several doctors over a date range in 5 queries total. */
export async function loadDoctorData(doctorIds: number[], from: string, to: string, hospitalIds?: number[]): Promise<DoctorData> {
  if (doctorIds.length === 0) return { schedules: [], breaks: [], exceptions: [], appts: [], nowDate: from, nowMinutes: 0 };
  const hosp = hospitalIds && hospitalIds.length ? hospitalIds : null;
  const [now, schedules, breaks, exceptions, appts] = await Promise.all([
    q<{ d: string; m: number }>(
      `SELECT (now() AT TIME ZONE 'Asia/Karachi')::date::text AS d,
              (EXTRACT(HOUR FROM now() AT TIME ZONE 'Asia/Karachi')*60 + EXTRACT(MINUTE FROM now() AT TIME ZONE 'Asia/Karachi'))::int AS m`
    ),
    q<ScheduleRow>(
      `SELECT id, doctor_id, hospital_id, day_of_week, start_time::text, end_time::text, slot_minutes, max_tokens
       FROM schedules WHERE doctor_id = ANY($1) AND is_active AND ($2::int[] IS NULL OR hospital_id = ANY($2))`,
      [doctorIds, hosp]
    ),
    q<BreakRow>(
      `SELECT b.schedule_id, b.start_time::text, b.end_time::text FROM schedule_breaks b JOIN schedules s ON s.id=b.schedule_id
       WHERE s.doctor_id = ANY($1) AND s.is_active`,
      [doctorIds]
    ),
    q<ExcRow>(
      `SELECT doctor_id, hospital_id, exc_date::text, start_time::text, end_time::text FROM schedule_exceptions
       WHERE doctor_id = ANY($1) AND exc_date BETWEEN $2 AND $3`,
      [doctorIds, from, to]
    ),
    // Active bookings. A payment hold that has already timed out no longer blocks the slot.
    q<any>(
      `SELECT id, doctor_id, hospital_id, schedule_id, appt_date::text AS appt_date,
              (EXTRACT(HOUR FROM slot_time)*60 + EXTRACT(MINUTE FROM slot_time))::int AS start,
              (EXTRACT(HOUR FROM slot_time)*60 + EXTRACT(MINUTE FROM slot_time))::int + duration_minutes AS "end",
              (status = 'awaiting_payment') AS held
       FROM appointments
       WHERE doctor_id = ANY($1) AND appt_date BETWEEN $2 AND $3
         AND status IN ('awaiting_payment','pending_verification','confirmed','completed')
         AND (status <> 'awaiting_payment' OR hold_until IS NULL OR hold_until > now())`,
      [doctorIds, from, to]
    ),
  ]);
  return { schedules, breaks, exceptions, appts, nowDate: now[0].d, nowMinutes: now[0].m };
}

export interface DayResult {
  date: string;
  slots: Slot[];
  sessions: { scheduleId: number; start: string; end: string; durationMinutes: number; capacity: number; booked: number; breaks: { start: string; end: string }[] }[];
  capacityTotal: number;
  capacityBooked: number;
  available: number;
}

/** Expands one doctor/hospital/date into slots. `ignoreAppointmentId` lets a booking be moved without blocking itself. */
export function buildDay(d: DoctorData, policy: Policy, doctorId: number, hospitalId: number, date: string, ignoreAppointmentId?: number): DayResult {
  const dow = dayOfWeek(date);
  const sessions: DayResult['sessions'] = [];
  const slots: Slot[] = [];
  const dayAppts = d.appts.filter((a) => a.doctor_id === doctorId && a.appt_date === date && a.id !== ignoreAppointmentId);
  const exc = d.exceptions.filter((e) => e.doctor_id === doctorId && e.exc_date === date && (e.hospital_id === null || e.hospital_id === hospitalId));
  const earliest = d.nowDate === date ? d.nowMinutes + policy.leadMinutes : date < d.nowDate ? Infinity : -Infinity;
  const beyondWindow = date > addDays(d.nowDate, policy.bookingWindowDays);
  const schedules = d.schedules.filter((s) => s.doctor_id === doctorId && s.hospital_id === hospitalId && s.day_of_week === dow).sort((a, b) => a.start_time.localeCompare(b.start_time));

  for (const s of schedules) {
    const dur = s.slot_minutes;
    const brks = d.breaks.filter((b) => b.schedule_id === s.id).map((b) => ({ s: toMin(b.start_time), e: toMin(b.end_time) }));
    const booked = dayAppts.filter((a) => a.schedule_id === s.id).length;
    const full = booked >= s.max_tokens;
    sessions.push({
      scheduleId: s.id, start: s.start_time.slice(0, 5), end: s.end_time.slice(0, 5), durationMinutes: dur, capacity: s.max_tokens, booked,
      breaks: brks.map((b) => ({ start: fromMin(b.s), end: fromMin(b.e) })),
    });
    for (let m = toMin(s.start_time); m + dur <= toMin(s.end_time); m += dur) {
      const e = m + dur;
      if (brks.some((b) => b.s < e && b.e > m)) continue; // inside a break: not a slot at all
      const base = { time: fromMin(m), end: fromMin(e), durationMinutes: dur, scheduleId: s.id };
      const blocked = exc.some((x) => x.start_time === null || (toMin(x.start_time) < e && toMin(x.end_time!) > m));
      const clash = dayAppts.find((a) => a.start < e && a.end > m);
      let state: SlotState = 'available';
      if (blocked) state = 'blocked';
      else if (m < earliest || beyondWindow) state = 'past';
      else if (clash) state = clash.held ? 'held' : 'booked';
      else if (full) state = 'full';
      slots.push({ ...base, state, available: state === 'available' });
    }
  }
  const capacityTotal = sessions.reduce((n, s) => n + s.capacity, 0);
  const capacityBooked = sessions.reduce((n, s) => n + s.booked, 0);
  return { date, slots, sessions, capacityTotal, capacityBooked, available: slots.filter((s) => s.available).length };
}

/** Throws-free validity check used by the booking write path. */
export async function computeAvailability(policy: Policy, doctorId: number, hospitalId: number, date: string, ignoreAppointmentId?: number) {
  const data = await loadDoctorData([doctorId], date, date, [hospitalId]);
  return buildDay(data, policy, doctorId, hospitalId, date, ignoreAppointmentId);
}

export interface NextSlot { date: string; time: string; hospitalId: number }

/** Earliest bookable slot per doctor within `days` days (used by search results). */
export function nextAvailable(d: DoctorData, policy: Policy, doctorId: number, hospitalIds: number[], from: string, days: number): NextSlot | null {
  let best: NextSlot | null = null;
  for (let i = 0; i <= days; i++) {
    const date = addDays(from, i);
    for (const h of hospitalIds) {
      const day = buildDay(d, policy, doctorId, h, date);
      const s = day.slots.find((x) => x.available);
      if (s && (!best || date < best.date || (date === best.date && s.time < best.time))) best = { date, time: s.time, hospitalId: h };
    }
    if (best) return best; // earliest date found (later dates cannot be earlier)
  }
  return best;
}
