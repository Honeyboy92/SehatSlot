import { PoolClient } from 'pg';
import { pool, q, q1 } from './db';
import { HttpError } from './util';
import { logEvent } from './tokens';
import { TOKEN_MAX_MINUTES } from './settings';

/**
 * Virtual queue engine.
 *
 * Nothing here is a stored counter. Every number (now serving, patients ahead, completed, waiting time) is derived on each
 * request from real rows: confirmed appointments, their queue_status/consultation timestamps, and the doctor's queue session
 * (open / break / paused / closed + reported delay). Waiting times are a simulation of the remaining work, so they update
 * the moment a consultation is completed, a break starts, a delay is reported or availability changes.
 */

export type QStatus = 'waiting' | 'in_consultation' | 'done' | 'skipped';
export type SessionState = 'not_started' | 'open' | 'on_break' | 'paused' | 'closed';

export interface QEntry {
  id: number;
  patientId: number;
  patientName: string;
  patientCode: string;
  bookingCode: string | null;
  tokenNumber: string | null;
  tokenStatus: string | null;
  tokenValidUntil: string | null;
  time: string;
  endTime: string;
  durationMinutes: number;
  queueStatus: QStatus;
  source: 'online' | 'walk_in';
  age: number | null;
  gender: string | null;
  phone: string | null;
  arrivalMethod: string | null;
  deferredUntil: string | null;
  delayReason: string | null;
  arrivedAt: string | null;
  consultStartedAt: string | null;
  consultEndedAt: string | null;
  slotMs: number;
  /** patients that must be served before this one (includes the one in consultation) */
  ahead: number;
  estStartMs: number | null;
  waitMinutes: number | null;
}

export interface QueueSummary {
  doctorId: number;
  doctorName: string;
  specialization: string;
  hospitalId: number;
  hospitalName: string;
  date: string;
  state: SessionState;
  breakUntil: string | null;
  breakOverdue: boolean;
  delayMinutes: number;
  note: string | null;
  startedAt: string | null;
  nowServing: { tokenNumber: string | null; since: string | null } | null;
  lastCompleted: string | null;
  completed: number;
  waiting: number;
  skipped: number;
  total: number;
  paceRatio: number;
  avgConsultMinutes: number | null;
  clearsAt: string | null;
  version: number;
  serverTime: string;
}

export interface QueueData { summary: QueueSummary; entries: QEntry[] }

const iso = (ms: number | null) => (ms == null ? null : new Date(ms).toISOString());

interface Filter { date: string; hospitalId?: number; doctorId?: number }

/** Loads and simulates every queue (doctor x hospital) for one date in three queries. */
export async function loadQueues(f: Filter, db: { query: PoolClient['query'] } = pool): Promise<Map<string, QueueData>> {
  const where: string[] = [`a.appt_date = $1`, `a.status IN ('confirmed','completed')`];
  const sw: string[] = [`s.queue_date = $1`];
  const params: any[] = [f.date];
  if (f.hospitalId) { params.push(f.hospitalId); where.push(`a.hospital_id = $${params.length}`); sw.push(`s.hospital_id = $${params.length}`); }
  if (f.doctorId) { params.push(f.doctorId); where.push(`a.doctor_id = $${params.length}`); sw.push(`s.doctor_id = $${params.length}`); }

  const [nowR, entriesR, sessR] = await Promise.all([
    db.query(`SELECT (EXTRACT(EPOCH FROM now())*1000)::float8 AS ms`),
    db.query(
      `SELECT a.id, a.patient_id, pu.full_name AS patient_name, p.patient_code, a.booking_code, a.doctor_id, a.hospital_id,
              to_char(a.slot_time,'HH24:MI') AS time, to_char(a.slot_time + make_interval(mins => a.duration_minutes),'HH24:MI') AS end_time,
              a.duration_minutes, a.queue_status, a.arrived_at, a.consult_started_at, a.consult_ended_at, a.source, a.arrival_method, a.delay_reason, p.age, p.gender, p.phone,
              (EXTRACT(EPOCH FROM a.delayed_until)*1000)::float8 AS delayed_ms,
              (EXTRACT(EPOCH FROM ((a.appt_date + a.slot_time) AT TIME ZONE 'Asia/Karachi'))*1000)::float8 AS slot_ms,
              (EXTRACT(EPOCH FROM a.consult_started_at)*1000)::float8 AS started_ms, (EXTRACT(EPOCH FROM a.consult_ended_at)*1000)::float8 AS ended_ms,
              t.token_number, t.status AS token_status, t.expires_at,
              du.full_name AS doctor_name, d.specialization, h.name AS hospital_name
       FROM appointments a
       JOIN patients p ON p.user_id=a.patient_id JOIN users pu ON pu.id=p.user_id
       JOIN doctors d ON d.user_id=a.doctor_id JOIN users du ON du.id=d.user_id
       JOIN hospitals h ON h.id=a.hospital_id
       LEFT JOIN tokens t ON t.appointment_id=a.id
       WHERE ${where.join(' AND ')}
       ORDER BY a.doctor_id, a.hospital_id, a.slot_time, a.id`,
      params
    ),
    db.query(
      `SELECT s.*, (EXTRACT(EPOCH FROM s.break_until)*1000)::float8 AS break_ms, du.full_name AS doctor_name, d.specialization, h.name AS hospital_name
       FROM queue_sessions s JOIN doctors d ON d.user_id=s.doctor_id JOIN users du ON du.id=d.user_id JOIN hospitals h ON h.id=s.hospital_id
       WHERE ${sw.join(' AND ')}`,
      params
    ),
  ]);
  const now: number = nowR.rows[0].ms;
  const sessions = new Map<string, any>();
  for (const s of sessR.rows) sessions.set(`${s.doctor_id}:${s.hospital_id}`, s);
  const groups = new Map<string, any[]>();
  for (const r of entriesR.rows) {
    const k = `${r.doctor_id}:${r.hospital_id}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  }
  for (const k of sessions.keys()) if (!groups.has(k)) groups.set(k, []);

  const out = new Map<string, QueueData>();
  for (const [k, rows] of groups) out.set(k, simulate(f.date, now, sessions.get(k), rows));
  return out;
}

export async function loadQueue(doctorId: number, hospitalId: number, date: string, db?: { query: PoolClient['query'] }): Promise<QueueData | null> {
  const m = await loadQueues({ date, doctorId, hospitalId }, db);
  return m.get(`${doctorId}:${hospitalId}`) ?? null;
}

function simulate(date: string, now: number, s: any | undefined, rows: any[]): QueueData {
  const first = rows[0] ?? s;
  const delay: number = s?.delay_minutes ?? 0;
  let state: SessionState = s ? (s.status as SessionState) : 'not_started';
  let breakOverdue = false;
  if (state === 'on_break' && (s.break_ms ?? 0) <= now) { state = 'open'; breakOverdue = true; }

  // Actual pace today: how long consultations really take compared with what was planned.
  const done = rows.filter((r) => r.queue_status === 'done' && r.started_ms && r.ended_ms);
  let paceRatio = 1;
  let avg: number | null = null;
  if (done.length) {
    const actual = done.reduce((t, r) => t + (r.ended_ms - r.started_ms) / 60000, 0);
    const planned = done.reduce((t, r) => t + r.duration_minutes, 0);
    avg = Math.round((actual / done.length) * 10) / 10;
    if (done.length >= 2 && planned > 0) paceRatio = Math.min(2, Math.max(0.5, actual / planned));
  }
  const expected = (r: any) => r.duration_minutes * paceRatio * 60000;

  const inC = rows.find((r) => r.queue_status === 'in_consultation');
  // A doctor can explicitly defer one patient; they wait behind everyone else until the deferral time passes.
  const isDeferred = (r: any) => (r.delayed_ms ?? 0) > now;
  const waitingAll = rows.filter((r) => r.queue_status === 'waiting');
  const waiting = [...waitingAll.filter((r) => !isDeferred(r)), ...waitingAll.filter(isDeferred).sort((a, b) => a.delayed_ms - b.delayed_ms)];
  const live = state === 'open' || state === 'on_break' || state === 'not_started';

  const est = new Map<number, number>();
  let cursor = now;
  if (state === 'on_break') cursor = Math.max(cursor, s.break_ms);
  if (inC) cursor += Math.max(60000, expected(inC) - (now - (inC.started_ms ?? now)));
  // A reported delay pushes everyone back (it is cleared automatically when the next patient is called)
  if (live) cursor += delay * 60000;
  let clears: number | null = null;
  if (live) {
    for (const r of waiting) {
      const start = Math.max(cursor, r.slot_ms + delay * 60000, isDeferred(r) ? r.delayed_ms : 0);
      est.set(r.id, start);
      cursor = start + expected(r);
    }
    clears = waiting.length || inC ? cursor : null;
  }

  const order = new Map<number, number>();
  waiting.forEach((r, i) => order.set(r.id, i));
  const entries: QEntry[] = rows.map((r) => {
    const e = est.get(r.id);
    return {
      source: r.source, age: r.age ?? null, gender: r.gender ?? null, phone: r.phone ?? null, arrivalMethod: r.arrival_method ?? null,
      deferredUntil: isDeferred(r) ? new Date(r.delayed_ms).toISOString() : null, delayReason: isDeferred(r) ? r.delay_reason ?? null : null,
      id: r.id, patientId: r.patient_id, patientName: r.patient_name, patientCode: r.patient_code, bookingCode: r.booking_code,
      tokenNumber: r.token_number, tokenStatus: r.token_status, tokenValidUntil: r.expires_at ? new Date(r.expires_at).toISOString() : null,
      time: r.time, endTime: r.end_time, durationMinutes: r.duration_minutes, queueStatus: r.queue_status,
      arrivedAt: r.arrived_at ? new Date(r.arrived_at).toISOString() : null,
      consultStartedAt: r.consult_started_at ? new Date(r.consult_started_at).toISOString() : null,
      consultEndedAt: r.consult_ended_at ? new Date(r.consult_ended_at).toISOString() : null,
      slotMs: r.slot_ms,
      ahead: r.queue_status === 'waiting' ? (order.get(r.id) ?? 0) + (inC ? 1 : 0) : 0,
      estStartMs: e ?? null,
      waitMinutes: e == null ? null : Math.max(0, Math.ceil((e - now) / 60000)),
    };
  });

  const lastDone = [...done].sort((a, b) => b.ended_ms - a.ended_ms)[0];
  return {
    summary: {
      doctorId: first?.doctor_id, doctorName: first?.doctor_name, specialization: first?.specialization,
      hospitalId: first?.hospital_id, hospitalName: first?.hospital_name, date,
      state, breakUntil: s?.break_until ? new Date(s.break_until).toISOString() : null, breakOverdue,
      delayMinutes: delay, note: s?.note ?? null, startedAt: s?.started_at ? new Date(s.started_at).toISOString() : null,
      nowServing: inC ? { tokenNumber: inC.token_number, since: inC.consult_started_at ? new Date(inC.consult_started_at).toISOString() : null } : null,
      lastCompleted: lastDone?.token_number ?? null,
      completed: rows.filter((r) => r.queue_status === 'done').length,
      waiting: waiting.length, skipped: rows.filter((r) => r.queue_status === 'skipped').length, total: rows.length,
      paceRatio: Math.round(paceRatio * 100) / 100, avgConsultMinutes: avg, clearsAt: iso(clears),
      version: s?.version ?? 0, serverTime: new Date(now).toISOString(),
    },
    entries,
  };
}

export const karachiDay = async () => (await q1<{ d: string }>(`SELECT (now() AT TIME ZONE 'Asia/Karachi')::date::text AS d`))!.d;

/**
 * While a doctor's queue is live, patients who are still waiting keep a valid token up to the policy maximum
 * (slot start + 2 hours), so a running-late clinic never makes a patient lose their token or refund share.
 */
export async function stretchLiveTokens(db: { query: PoolClient['query'] } = pool) {
  await db.query(
    `UPDATE tokens t SET expires_at = ((a.appt_date + a.slot_time) AT TIME ZONE 'Asia/Karachi') + ($1 || ' minutes')::interval
     FROM appointments a
     WHERE a.id=t.appointment_id AND t.status='active' AND a.status='confirmed' AND a.queue_status='waiting'
       AND t.expires_at < now() + interval '10 minutes'
       AND ((a.appt_date + a.slot_time) AT TIME ZONE 'Asia/Karachi') + ($1 || ' minutes')::interval > GREATEST(t.expires_at, now())
       AND EXISTS (SELECT 1 FROM queue_sessions s WHERE s.doctor_id=a.doctor_id AND s.hospital_id=a.hospital_id AND s.queue_date=a.appt_date AND s.status <> 'closed')`,
    [String(TOKEN_MAX_MINUTES)]
  );
}

// ---------------------------------------------------------------- doctor actions

async function lockSession(c: PoolClient, doctorId: number, hospitalId: number, date: string, create: boolean) {
  if (create) {
    await c.query(`INSERT INTO queue_sessions (doctor_id, hospital_id, queue_date) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [doctorId, hospitalId, date]);
  }
  const r = await c.query(`SELECT *, (EXTRACT(EPOCH FROM break_until)*1000)::float8 AS break_ms, (EXTRACT(EPOCH FROM now())*1000)::float8 AS now_ms FROM queue_sessions WHERE doctor_id=$1 AND hospital_id=$2 AND queue_date=$3 FOR UPDATE`, [doctorId, hospitalId, date]);
  return r.rows[0] as any | undefined;
}

const touch = (c: PoolClient, id: number) => c.query(`UPDATE queue_sessions SET version=version+1, updated_at=now() WHERE id=$1`, [id]);

/** Tell every still-waiting patient about a change to the queue (shows in their booking timeline). */
async function notifyWaiting(c: PoolClient, doctorId: number, hospitalId: number, date: string, event: string, detail: Record<string, unknown>) {
  await c.query(
    `INSERT INTO appointment_events (appointment_id, event, detail)
     SELECT id, $4, $5::jsonb FROM appointments WHERE doctor_id=$1 AND hospital_id=$2 AND appt_date=$3 AND queue_status='waiting' AND status IN ('confirmed','completed')`,
    [doctorId, hospitalId, date, event, JSON.stringify(detail)]
  );
}

async function inConsultation(c: PoolClient, doctorId: number) {
  return (await c.query(`SELECT id FROM appointments WHERE doctor_id=$1 AND queue_status='in_consultation'`, [doctorId])).rows[0];
}

export type SessionAction = 'open' | 'break' | 'resume' | 'pause' | 'close' | 'delay';

export async function sessionAction(c: PoolClient, doctorId: number, hospitalId: number, date: string, a: { action: SessionAction; minutes?: number; note?: string }) {
  const linked = await c.query(`SELECT 1 FROM doctor_hospitals WHERE doctor_id=$1 AND hospital_id=$2`, [doctorId, hospitalId]);
  if (!linked.rows[0]) throw new HttpError(404, 'You are not linked to this hospital');
  const s = await lockSession(c, doctorId, hospitalId, date, a.action === 'open');
  if (!s) throw new HttpError(409, 'Open today\'s queue first');
  const note = a.note?.trim() || null;
  const busy = await inConsultation(c, doctorId);
  switch (a.action) {
    case 'open':
      await c.query(`UPDATE queue_sessions SET status='open', break_until=NULL, ended_at=NULL, note=COALESCE($2, note) WHERE id=$1`, [s.id, note]);
      if (s.status !== 'open') await notifyWaiting(c, doctorId, hospitalId, date, 'queue_resumed', {});
      break;
    case 'break': {
      const m = a.minutes ?? 0;
      if (m < 5 || m > 180) throw new HttpError(400, 'A break must be between 5 and 180 minutes');
      if (busy) throw new HttpError(409, 'Complete the current consultation before starting a break');
      if (s.status === 'closed') throw new HttpError(409, 'Today\'s queue is closed. Reopen it first.');
      await c.query(`UPDATE queue_sessions SET status='on_break', break_until=now() + ($2 || ' minutes')::interval, note=$3 WHERE id=$1`, [s.id, String(m), note]);
      await notifyWaiting(c, doctorId, hospitalId, date, 'queue_break', { minutes: m, note });
      break;
    }
    case 'resume':
      if (s.status === 'closed') throw new HttpError(409, 'Today\'s queue is closed. Reopen it first.');
      await c.query(`UPDATE queue_sessions SET status='open', break_until=NULL, note=$2 WHERE id=$1`, [s.id, note]);
      await notifyWaiting(c, doctorId, hospitalId, date, 'queue_resumed', {});
      break;
    case 'pause':
      if (busy) throw new HttpError(409, 'Complete the current consultation before pausing');
      if (s.status === 'closed') throw new HttpError(409, 'Today\'s queue is closed. Reopen it first.');
      await c.query(`UPDATE queue_sessions SET status='paused', break_until=NULL, note=$2 WHERE id=$1`, [s.id, note]);
      await notifyWaiting(c, doctorId, hospitalId, date, 'queue_paused', { note });
      break;
    case 'close':
      if (busy) throw new HttpError(409, 'Complete the current consultation before closing the queue');
      await c.query(`UPDATE queue_sessions SET status='closed', break_until=NULL, ended_at=now(), note=$2 WHERE id=$1`, [s.id, note]);
      await notifyWaiting(c, doctorId, hospitalId, date, 'queue_closed', { note });
      break;
    case 'delay': {
      const m = a.minutes ?? 0;
      if (m < 0 || m > 480) throw new HttpError(400, 'Delay must be between 0 and 480 minutes');
      if (s.status === 'closed') throw new HttpError(409, 'Today\'s queue is closed. Reopen it first.');
      await c.query(`UPDATE queue_sessions SET delay_minutes=$2, note=$3 WHERE id=$1`, [s.id, m, note]);
      if (m !== s.delay_minutes) await notifyWaiting(c, doctorId, hospitalId, date, 'queue_delay', { minutes: m, note });
      break;
    }
  }
  await touch(c, s.id);
}

export type ConsultAction = 'start' | 'complete' | 'skip' | 'recall';

export interface ActionCtx { role: 'doctor' | 'receptionist'; reason?: string }

export async function consultAction(c: PoolClient, doctorId: number, appointmentId: number, action: ConsultAction, ctx: ActionCtx = { role: 'doctor' }) {
  const r = await c.query(
    `SELECT a.id, a.status, a.queue_status, a.hospital_id, a.appt_date::text AS date, a.patient_id, a.slot_time,
            (a.appt_date = (now() AT TIME ZONE 'Asia/Karachi')::date) AS is_today
     FROM appointments a WHERE a.id=$1 AND a.doctor_id=$2 FOR UPDATE`,
    [appointmentId, doctorId]
  );
  const a = r.rows[0];
  if (!a) throw new HttpError(404, 'Appointment not found');
  if (!['confirmed', 'completed'].includes(a.status)) throw new HttpError(409, `This booking is ${a.status.replace('_', ' ')} and is not in the queue`);
  if (!a.is_today) throw new HttpError(409, 'Queue actions are only available on the appointment day');
  const s = await lockSession(c, doctorId, a.hospital_id, a.date, action === 'start');

  if (action === 'start') {
    if (!['waiting', 'skipped'].includes(a.queue_status)) throw new HttpError(409, 'This patient is not waiting');
    if (s.status === 'closed') throw new HttpError(409, 'Today\'s queue is closed. Reopen it first.');
    if (s.status === 'paused') throw new HttpError(409, 'The queue is paused. Resume it first.');
    if (s.status === 'on_break' && (s.break_ms ?? 0) > s.now_ms) throw new HttpError(409, 'You are on a break. End the break before calling the next patient.');
    if (s.status === 'on_break') await c.query(`UPDATE queue_sessions SET status='open', break_until=NULL WHERE id=$1`, [s.id]);
    if (s.delay_minutes) await c.query(`UPDATE queue_sessions SET delay_minutes=0 WHERE id=$1`, [s.id]); // the doctor is seeing patients again: the announced delay is over
    try {
      await c.query(`UPDATE appointments SET queue_status='in_consultation', consult_started_at=now(), consult_ended_at=NULL, delayed_until=NULL, delay_reason=NULL,
                       arrival_method=CASE WHEN arrived_at IS NULL THEN 'doctor' ELSE arrival_method END, arrived_by=CASE WHEN arrived_at IS NULL THEN $2 ELSE arrived_by END,
                       arrived_at=COALESCE(arrived_at, now()) WHERE id=$1`, [a.id, doctorId]);
    } catch (e: any) {
      if (e?.code === '23505') throw new HttpError(409, 'Finish the current consultation first - only one patient can be in consultation at a time.');
      throw e;
    }
    // Being seen counts as the token being used, so it can never expire and trigger a refund afterwards.
    await c.query(`UPDATE tokens SET status='used', verified_by=COALESCE(verified_by,$2), verified_at=COALESCE(verified_at, now()) WHERE appointment_id=$1 AND status='active'`, [a.id, doctorId]);
    // Calling someone while an earlier waiting patient is still in the queue is allowed, but it is recorded - never silent.
    const earlier = await c.query(
      `SELECT 1 FROM appointments WHERE doctor_id=$1 AND hospital_id=$2 AND appt_date=$3 AND id<>$4 AND queue_status='waiting' AND status IN ('confirmed','completed')
         AND (slot_time, id) < ($5::time, $4) AND (delayed_until IS NULL OR delayed_until <= now()) LIMIT 1`,
      [doctorId, a.hospital_id, a.date, a.id, a.slot_time]
    );
    await logEvent(c, a.id, 'consultation_started', earlier.rows[0] ? { outOfOrder: true } : undefined);
  } else if (action === 'complete') {
    if (a.queue_status !== 'in_consultation') throw new HttpError(409, 'This patient is not in consultation');
    await c.query(`UPDATE appointments SET queue_status='done', consult_ended_at=now(), status='completed' WHERE id=$1`, [a.id]);
    await logEvent(c, a.id, 'consultation_completed');
  } else if (action === 'skip') {
    if (a.queue_status !== 'waiting') throw new HttpError(409, 'Only a waiting patient can be skipped');
    await c.query(`UPDATE appointments SET queue_status='skipped', delayed_until=NULL WHERE id=$1`, [a.id]);
    await logEvent(c, a.id, 'queue_skipped', { by: ctx.role, reason: ctx.reason || null });
  } else {
    if (a.queue_status !== 'skipped') throw new HttpError(409, 'Only a skipped patient can be recalled');
    await c.query(`UPDATE appointments SET queue_status='waiting' WHERE id=$1`, [a.id]);
    await logEvent(c, a.id, 'queue_recalled', { by: ctx.role });
  }
  if (s) await touch(c, s.id);
  else {
    await c.query(`INSERT INTO queue_sessions (doctor_id, hospital_id, queue_date) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [doctorId, a.hospital_id, a.date]);
  }
}

// ---------------------------------------------------------------- patient view

export interface Tracker {
  appointmentId: number;
  live: boolean;
  reason?: 'future' | 'not_confirmed';
  date: string;
  time: string;
  doctorName: string;
  hospitalName: string;
  tokenNumber: string | null;
  tokenValidUntil: string | null;
  myStatus: QStatus | null;
  state: SessionState | null;
  breakUntil: string | null;
  delayMinutes: number;
  note: string | null;
  ahead: number | null;
  waitMinutes: number | null;
  estStart: string | null;
  leaveBy: string | null;
  nowServing: string | null;
  lastCompleted: string | null;
  completed: number;
  waiting: number;
  total: number;
  avgConsultMinutes: number | null;
  serverTime: string;
}

export async function trackerFor(appt: { id: number; doctorId: number; hospitalId: number; date: string; time: string; status: string; doctorName: string; hospitalName: string; tokenNumber: string | null }, today: string, bufferMinutes: number): Promise<Tracker> {
  const base = {
    appointmentId: appt.id, date: appt.date, time: appt.time, doctorName: appt.doctorName, hospitalName: appt.hospitalName, tokenNumber: appt.tokenNumber,
    tokenValidUntil: null, myStatus: null, state: null, breakUntil: null, delayMinutes: 0, note: null, ahead: null, waitMinutes: null, estStart: null, leaveBy: null,
    nowServing: null, lastCompleted: null, completed: 0, waiting: 0, total: 0, avgConsultMinutes: null, serverTime: new Date().toISOString(),
  };
  if (!['confirmed', 'completed'].includes(appt.status)) return { ...base, live: false, reason: 'not_confirmed' };
  if (appt.date !== today) return { ...base, live: false, reason: appt.date > today ? 'future' : 'not_confirmed' };
  const data = await loadQueue(appt.doctorId, appt.hospitalId, appt.date);
  const mine = data?.entries.find((e) => e.id === appt.id);
  if (!data || !mine) return { ...base, live: false, reason: 'not_confirmed' };
  const s = data.summary;
  const leaveBy = mine.estStartMs != null && mine.queueStatus === 'waiting' ? mine.estStartMs - bufferMinutes * 60000 : null;
  return {
    ...base, live: true, tokenNumber: mine.tokenNumber, tokenValidUntil: mine.tokenValidUntil, myStatus: mine.queueStatus,
    state: s.state, breakUntil: s.breakUntil, delayMinutes: s.delayMinutes, note: s.note,
    ahead: mine.queueStatus === 'waiting' ? mine.ahead : null, waitMinutes: mine.waitMinutes, estStart: iso(mine.estStartMs), leaveBy: iso(leaveBy),
    nowServing: s.nowServing?.tokenNumber ?? null, lastCompleted: s.lastCompleted, completed: s.completed, waiting: s.waiting, total: s.total,
    avgConsultMinutes: s.avgConsultMinutes, serverTime: s.serverTime,
  };
}

void q;
