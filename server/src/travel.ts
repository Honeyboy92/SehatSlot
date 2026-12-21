import { env } from './env';
import { q1 } from './db';
import { HttpError } from './util';
import { getPolicy } from './settings';
import { karachiDay, stretchLiveTokens, trackerFor } from './queue';

export interface Departure {
  available: boolean;
  /** where the travel time came from: routing provider, the patient's own estimate, or none */
  source: 'routing' | 'patient' | 'none';
  travelMinutes: number | null;
  bufferMinutes: number;
  /** estimated moment the patient is seen (live queue ETA when the queue is running, otherwise the booked slot time) */
  seenAt: string | null;
  seenAtBasis: 'live_queue' | 'booked_slot' | null;
  leaveAt: string | null;
  note: string;
}

export const routingConfigured = () => Boolean(env.orsKey);

/** Road travel time via OpenRouteService (typical driving time, NO live traffic). Returns null when it cannot be determined. */
async function routeMinutes(from: { lat: number; lng: number }, to: { lat: number; lng: number }): Promise<number | null> {
  if (!env.orsKey) return null;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 5000);
    const r = await fetch('https://api.openrouteservice.org/v2/directions/driving-car', {
      method: 'POST', signal: ctl.signal,
      headers: { Authorization: env.orsKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ coordinates: [[from.lng, from.lat], [to.lng, to.lat]] }),
    });
    clearTimeout(t);
    if (!r.ok) return null;
    const j: any = await r.json();
    const sec = j?.routes?.[0]?.summary?.duration;
    return typeof sec === 'number' && sec > 0 && sec < 6 * 3600 ? Math.ceil(sec / 60) : null;
  } catch { return null; }
}

export async function departureFor(patientId: number, appointmentId: number, origin?: { lat: number; lng: number }): Promise<Departure> {
  const a = await q1<any>(
    `SELECT a.id, a.doctor_id AS "doctorId", a.hospital_id AS "hospitalId", a.appt_date::text AS date, to_char(a.slot_time,'HH24:MI') AS time, a.status,
            a.travel_minutes AS "travelMinutes", h.latitude, h.longitude, h.name AS "hospitalName", du.full_name AS "doctorName", t.token_number AS "tokenNumber",
            ((a.appt_date + a.slot_time) AT TIME ZONE 'Asia/Karachi') AS slot_at
     FROM appointments a JOIN hospitals h ON h.id=a.hospital_id JOIN users du ON du.id=a.doctor_id LEFT JOIN tokens t ON t.appointment_id=a.id
     WHERE a.id=$1 AND a.patient_id=$2`, [appointmentId, patientId]);
  if (!a) throw new HttpError(404, 'Appointment not found');
  const policy = await getPolicy();
  const buffer = policy.queueArrivalBufferMinutes;
  const none = (note: string): Departure => ({ available: false, source: 'none', travelMinutes: null, bufferMinutes: buffer, seenAt: null, seenAtBasis: null, leaveAt: null, note });
  if (a.status !== 'confirmed') return none('A departure suggestion is only available for confirmed bookings.');

  let seenMs = new Date(a.slot_at).getTime();
  let basis: Departure['seenAtBasis'] = 'booked_slot';
  const today = await karachiDay();
  if (a.date === today) {
    await stretchLiveTokens();
    const tr = await trackerFor(a, today, buffer);
    if (tr.live && tr.estStart) { seenMs = new Date(tr.estStart).getTime(); basis = 'live_queue'; }
  }

  let minutes: number | null = null;
  let source: Departure['source'] = 'none';
  if (origin && a.latitude != null && a.longitude != null) {
    minutes = await routeMinutes(origin, { lat: a.latitude, lng: a.longitude });
    if (minutes != null) source = 'routing';
  }
  if (minutes == null && a.travelMinutes != null) { minutes = a.travelMinutes; source = 'patient'; }
  if (minutes == null) {
    const why = !routingConfigured() ? 'Automatic travel time is not enabled on this server.' : a.latitude == null ? "This hospital's map location has not been added yet." : !origin ? 'Share your location or enter your own travel time.' : 'The routing service could not be reached.';
    return { ...none(`${why} Enter how long the trip takes you and we will work out when to leave.`), seenAt: new Date(seenMs).toISOString(), seenAtBasis: basis };
  }
  const leave = seenMs - (minutes + buffer) * 60000;
  return {
    available: true, source, travelMinutes: minutes, bufferMinutes: buffer, seenAt: new Date(seenMs).toISOString(), seenAtBasis: basis, leaveAt: new Date(leave).toISOString(),
    note: (source === 'routing' ? 'Typical driving time from your location (no live traffic). ' : 'Based on the travel time you entered. ') +
      `Includes ${buffer} min to arrive early. ${basis === 'live_queue' ? 'Follows the live queue, so it moves if the doctor runs late.' : 'Based on your booked slot; it becomes live on the day of the visit.'}`,
  };
}
