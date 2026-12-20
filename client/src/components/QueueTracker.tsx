import { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, Clock, Coffee, Home, PauseCircle, Radio, Stethoscope, UserCheck, Users } from 'lucide-react';
import { fmtClock, fmtDate, fmtTime, fmtWait } from '../lib/format';
import { useClock } from '../lib/poll';
import { Alert, Badge } from './ui';

export interface Tracker {
  appointmentId: number; live: boolean; reason?: 'future' | 'not_confirmed'; date: string; time: string; doctorName: string; hospitalName: string;
  tokenNumber: string | null; tokenValidUntil: string | null; myStatus: 'waiting' | 'in_consultation' | 'done' | 'skipped' | null;
  state: 'not_started' | 'open' | 'on_break' | 'paused' | 'closed' | null; breakUntil: string | null; delayMinutes: number; note: string | null;
  ahead: number | null; waitMinutes: number | null; estStart: string | null; leaveBy: string | null; nowServing: string | null; lastCompleted: string | null;
  completed: number; waiting: number; total: number; avgConsultMinutes: number | null; serverTime: string;
}

function Tile({ icon, label, value, sub, tone = 'plain' }: { icon: React.ReactNode; label: string; value: React.ReactNode; sub?: string; tone?: 'plain' | 'green' | 'amber' }) {
  const t = { plain: 'bg-white', green: 'bg-sehat-50 border-sehat-200', amber: 'bg-amber-50 border-amber-200' }[tone];
  return (
    <div className={`rounded-2xl border border-gray-100 p-4 ${t}`}>
      <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">{icon} {label}</div>
      <div className="mt-1 font-display text-2xl font-extrabold leading-tight break-words">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-ink-500">{sub}</div>}
    </div>
  );
}

/** Asks (once) for browser notification permission and alerts when the patient's turn is close. Purely additive. */
function useTurnAlerts(t: Tracker) {
  const sent = useRef<Record<string, boolean>>({});
  useEffect(() => {
    if (!t.live || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const fire = (key: string, body: string) => {
      if (sent.current[key]) return;
      sent.current[key] = true;
      try { new Notification('SehatSlot queue', { body, tag: `q-${t.appointmentId}-${key}` }); } catch { /* ignore */ }
    };
    if (t.myStatus === 'in_consultation') fire('now', `${t.doctorName} is ready for you now.`);
    else if (t.myStatus === 'waiting' && t.ahead != null && t.ahead <= 1) fire('next', 'You are next. Please be at the hospital.');
    else if (t.myStatus === 'waiting' && t.waitMinutes != null && t.waitMinutes <= 30) fire('soon', `About ${t.waitMinutes} minutes to go — time to head to the hospital.`);
  }, [t.myStatus, t.ahead, t.waitMinutes, t.live, t.appointmentId, t.doctorName]);
}

export function QueueTracker({ t, fetchedAt }: { t: Tracker; fetchedAt: number }) {
  const now = useClock(1000);
  useTurnAlerts(t);
  const [perm, setPerm] = useState(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
  // Tick the countdown between polls using the server's clock offset
  const skew = new Date(t.serverTime).getTime() - fetchedAt;
  const serverNow = now + skew;
  const liveWait = t.estStart && t.myStatus === 'waiting' ? Math.max(0, Math.ceil((new Date(t.estStart).getTime() - serverNow) / 60000)) : t.waitMinutes;
  const ago = fetchedAt ? Math.max(0, Math.round((now - fetchedAt) / 1000)) : 0;

  if (!t.live) {
    return (
      <div className="card p-6">
        <div className="flex items-center gap-2 font-bold"><Radio className="h-4 w-4 text-sehat-600" /> Live queue</div>
        <p className="mt-2 text-sm text-ink-700">
          {t.reason === 'future'
            ? <>Live tracking opens on the day of your appointment ({fmtDate(t.date)}, {fmtTime(t.time)}). You will see your place in line, the patient being served and your estimated waiting time right here, so you can stay at home until it is nearly your turn.</>
            : 'Live queue tracking is available for confirmed appointments.'}
        </p>
      </div>
    );
  }

  const closed = t.state === 'closed', paused = t.state === 'paused', onBreak = t.state === 'on_break';
  let headline: { kind: 'success' | 'info' | 'error'; text: string };
  if (t.myStatus === 'done') headline = { kind: 'success', text: 'Your consultation is complete. Thank you for using SehatSlot.' };
  else if (t.myStatus === 'in_consultation') headline = { kind: 'success', text: `It is your turn — ${t.doctorName} is seeing you now.` };
  else if (t.myStatus === 'skipped') headline = { kind: 'error', text: 'You were not present when called and have been moved aside. Please inform the hospital reception so the doctor can call you again.' };
  else if (closed) headline = { kind: 'error', text: "The doctor has closed today's queue. Please contact the hospital reception." };
  else if (paused) headline = { kind: 'info', text: 'The doctor has paused the queue for a moment. Your waiting time will update as soon as they resume.' };
  else if (onBreak) headline = { kind: 'info', text: `The doctor is on a break until about ${fmtClock(t.breakUntil)}.${t.note ? ` (${t.note})` : ''}` };
  else if (t.ahead === 0) headline = { kind: 'success', text: 'You are next. Please be at the hospital now.' };
  else if (liveWait != null && t.leaveBy && new Date(t.leaveBy).getTime() <= serverNow) headline = { kind: 'info', text: 'It is time to head to the hospital — your turn is approaching.' };
  else headline = { kind: 'info', text: 'You can stay at home for now. We will keep this page updated as the queue moves.' };

  const waiting = t.myStatus === 'waiting';
  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-sehat-600 px-5 py-3 text-white">
        <div className="flex items-center gap-2 font-bold"><Radio className="h-4 w-4" /> Live queue · {t.doctorName}</div>
        <div className="flex items-center gap-2 text-xs text-sehat-100"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-white" /></span> Updated {ago}s ago</div>
      </div>
      <div className="space-y-4 p-5">
        <Alert kind={headline.kind}>{headline.text}</Alert>
        {t.delayMinutes > 0 && !closed && <Alert kind="info">The doctor is running about {t.delayMinutes} minutes late{t.note ? ` — ${t.note}` : ''}. Waiting times already include this.</Alert>}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile tone="green" icon={<UserCheck className="h-3.5 w-3.5" />} label="Your token" value={<span className="whitespace-nowrap font-mono text-lg">{t.tokenNumber}</span>} sub={t.myStatus ? ({ waiting: 'Waiting', in_consultation: 'In consultation', done: 'Completed', skipped: 'Marked absent' } as const)[t.myStatus] : undefined} />
          <Tile icon={<Stethoscope className="h-3.5 w-3.5" />} label="Now serving" value={t.nowServing ? <span className="whitespace-nowrap font-mono text-lg">{t.nowServing}</span> : <span className="text-ink-300">—</span>} sub={t.nowServing ? undefined : t.lastCompleted ? `Last finished ${t.lastCompleted}` : 'No one yet'} />
          <Tile tone={waiting && t.ahead != null && t.ahead <= 2 ? 'amber' : 'plain'} icon={<Users className="h-3.5 w-3.5" />} label="Patients ahead" value={waiting ? t.ahead : t.myStatus === 'in_consultation' ? 0 : '—'} sub={`${t.waiting} waiting in total`} />
          <Tile icon={<UserCheck className="h-3.5 w-3.5" />} label="Completed" value={<>{t.completed}<span className="text-base font-semibold text-ink-500"> / {t.total}</span></>} sub={t.avgConsultMinutes ? `Avg ${t.avgConsultMinutes} min per patient` : 'Appointments today'} />
        </div>

        {waiting && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-gray-50 p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500"><Clock className="h-3.5 w-3.5" /> Estimated waiting time</div>
              <div className="mt-1 font-display text-3xl font-extrabold">{paused || closed ? '—' : fmtWait(liveWait)}</div>
              <div className="text-sm text-ink-500">{paused || closed ? 'Not available while the queue is stopped' : t.estStart ? `Expected around ${fmtClock(t.estStart)} (scheduled ${fmtTime(t.time)})` : ''}</div>
            </div>
            <div className="rounded-2xl bg-gray-50 p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">{onBreak ? <Coffee className="h-3.5 w-3.5" /> : paused ? <PauseCircle className="h-3.5 w-3.5" /> : <Home className="h-3.5 w-3.5" />} Suggested time to leave home</div>
              <div className="mt-1 font-display text-3xl font-extrabold">{t.leaveBy ? (new Date(t.leaveBy).getTime() <= serverNow ? 'Now' : fmtClock(t.leaveBy)) : '—'}</div>
              <div className="text-sm text-ink-500">Arrive at {t.hospitalName} shortly before your turn. This moves automatically when the queue changes.</div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-500">
          <span>Token valid until {t.tokenValidUntil ? fmtClock(t.tokenValidUntil) : '—'} · estimates are based on today's real consultation times and can change.</span>
          {t.myStatus !== 'done' && perm !== 'unsupported' && (
            perm === 'granted'
              ? <span className="inline-flex items-center gap-1 font-semibold text-sehat-700"><Bell className="h-3.5 w-3.5" /> Alerts on</span>
              : perm === 'denied'
                ? <span className="inline-flex items-center gap-1"><BellOff className="h-3.5 w-3.5" /> Alerts blocked in browser</span>
                : <button className="btn-secondary !px-3 !py-1.5" onClick={async () => setPerm(await Notification.requestPermission())}><Bell className="h-4 w-4" /> Alert me when my turn is near</button>
          )}
        </div>
      </div>
    </div>
  );
}

export const QueueStatusBadge = ({ s }: { s: string | null }) => (s ? <Badge status={s === 'done' ? 'completed' : s === 'in_consultation' ? 'confirmed' : s === 'skipped' ? 'expired' : 'pending'}>{({ waiting: 'In queue', in_consultation: 'In consultation', done: 'Seen', skipped: 'Absent' } as Record<string, string>)[s]}</Badge> : null);
