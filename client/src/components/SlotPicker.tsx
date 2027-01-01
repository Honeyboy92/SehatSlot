import { useEffect, useMemo } from 'react';
import { CalendarDays, Clock } from 'lucide-react';
import { api } from '../lib/api';
import { Alert, Empty, Spinner, useLoad } from './ui';
import { DAYS_SHORT, fmtDate, fmtRange, fmtTime } from '../lib/format';

export interface SlotInfo { time: string; end: string; durationMinutes: number; scheduleId: number; state: 'available' | 'booked' | 'held' | 'past' | 'full' | 'blocked'; available: boolean }
interface Avail { date: string; slots: SlotInfo[]; capacityTotal: number; capacityBooked: number; available: number; tokensAvailable: number; tokensTotal: number }
interface DayInfo { date: string; hasSchedule: boolean; available: number; total: number }

const STATE_LABEL: Record<string, string> = { booked: 'Booked', held: 'On hold', full: 'Full', blocked: 'Off', past: 'Passed' };

/** Date strip + exact-time slot grid for one doctor at one hospital. All data comes from the live slot engine. */
export function SlotPicker({ doctorId, hospitalId, date, time, onDate, onTime, preferredTime, reloadKey = 0 }: {
  doctorId: number; hospitalId: number; date: string; time: string; onDate: (d: string) => void; onTime: (t: string) => void; preferredTime?: string; reloadKey?: number;
}) {
  const days = useLoad(() => api.get<{ days: DayInfo[] }>(`/public/doctors/${doctorId}/days?hospitalId=${hospitalId}`), [doctorId, hospitalId, reloadKey]);
  const list = days.data?.days || [];

  // Pick the first bookable day automatically when nothing (valid) is selected.
  useEffect(() => {
    if (!list.length) return;
    const cur = list.find((d) => d.date === date);
    if (!cur || (cur.available === 0 && !date)) {
      const first = list.find((d) => d.available > 0);
      if (first) onDate(first.date);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days.data]);

  const avail = useLoad(() => (date ? api.get<Avail>(`/public/doctors/${doctorId}/availability?hospitalId=${hospitalId}&date=${date}`) : Promise.resolve(null)), [doctorId, hospitalId, date, reloadKey]);
  useEffect(() => { onTime(''); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [hospitalId, date]);

  useEffect(()=>{
    if (preferredTime && avail.data?.date===date && avail.data.slots.some(s=>s.available&&s.time===preferredTime)) onTime(preferredTime);
  },[avail.data,date,preferredTime,onTime]);
  const groups = useMemo(() => {
    const g: Record<string, SlotInfo[]> = { Morning: [], Afternoon: [], Evening: [] };
    for (const s of avail.data?.slots || []) {
      if (s.state === 'past') continue;
      const h = Number(s.time.slice(0, 2));
      g[h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening'].push(s);
    }
    return Object.entries(g).filter(([, v]) => v.length);
  }, [avail.data]);

  return (
    <>
      <section className="card p-6">
        <h2 className="mb-3 flex items-center gap-2 font-bold"><CalendarDays className="h-4 w-4 text-sehat-600" /> Choose date</h2>
        {days.loading ? <Spinner /> : days.error ? <Alert>{days.error}</Alert> : !list.some((d) => d.hasSchedule) ? (
          <Empty title="No timings published" hint="This doctor has not published a schedule at this hospital yet." />
        ) : (
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
            {list.map((x) => {
              const dt = new Date(x.date + 'T00:00:00');
              const off = x.available === 0;
              return (
                <button key={x.date} disabled={off} onClick={() => onDate(x.date)} aria-pressed={date === x.date}
                  title={off ? (x.hasSchedule ? 'Fully booked' : 'Doctor not available') : `${x.available} slots open`}
                  className={`flex w-16 shrink-0 flex-col items-center rounded-xl border py-2.5 transition ${date === x.date ? 'border-sehat-600 bg-sehat-600 text-white' : off ? 'cursor-not-allowed border-ink-100 bg-ink-50 text-ink-300' : 'border-ink-200 hover:border-sehat-300'}`}>
                  <span className="text-xs">{DAYS_SHORT[dt.getDay()]}</span>
                  <span className="font-display text-xl font-bold">{dt.getDate()}</span>
                  <span className="text-xs opacity-80">{dt.toLocaleString('en-GB', { month: 'short' })}</span>
                  <span className={`mt-0.5 text-[10px] ${date === x.date ? 'text-white/90' : off ? '' : 'text-sehat-700'}`}>{off ? (x.hasSchedule ? 'Full' : '—') : `${x.available} open`}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="card p-6">
        <h2 className="mb-1 flex items-center gap-2 font-bold"><Clock className="h-4 w-4 text-sehat-600" /> Choose exact time</h2>
        {avail.data && date && (
          <p className="mb-4 text-sm text-ink-500">
            {fmtDate(date)} · {avail.data.tokensAvailable} of {avail.data.tokensTotal} daily patient slots still open
            {avail.data.slots[0] && <> · {avail.data.slots[0].durationMinutes}-minute consultations</>}
          </p>
        )}
        {!date ? <p className="text-sm text-ink-500">Pick a date first.</p> : avail.loading ? <Spinner /> : avail.error ? <Alert>{avail.error}</Alert> : groups.length === 0 ? (
          <Empty title="No timings left on this day" hint="Try another date." />
        ) : (
          <div className="space-y-5">
            {groups.map(([name, slots]) => (
              <div key={name}>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-500">{name}</div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                  {slots.map((s) => (
                    <button key={s.time} disabled={!s.available} onClick={() => onTime(s.time)} aria-pressed={time === s.time}
                      title={s.available ? `${fmtRange(s.time, s.end)} (${s.durationMinutes} min)` : STATE_LABEL[s.state]}
                      className={`rounded-lg border px-2 py-2 text-center transition ${time === s.time ? 'border-sehat-600 bg-sehat-600 text-white' : s.available ? 'border-ink-200 hover:border-sehat-400 hover:bg-sehat-50' : 'cursor-not-allowed border-ink-100 bg-ink-50 text-ink-300'}`}>
                      <div className="text-sm font-semibold">{fmtTime(s.time)}</div>
                      <div className={`text-[11px] ${time === s.time ? 'text-white/85' : s.available ? 'text-ink-500' : ''}`}>{s.available ? `to ${fmtTime(s.end)}` : STATE_LABEL[s.state]}</div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
