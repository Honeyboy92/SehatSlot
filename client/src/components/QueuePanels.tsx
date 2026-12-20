import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Coffee, Hourglass, Lock, Pause, Play, Radio, SkipForward, Stethoscope, Timer, UserCheck, Users, Undo2 } from 'lucide-react';
import { api } from '../lib/api';
import { usePoll, useClock } from '../lib/poll';
import { Alert, Button, Empty, Field, Input, Select, Spinner, Table } from './ui';
import { QueueStatusBadge } from './QueueTracker';
import { fmtClock, fmtTime, fmtWait } from '../lib/format';

const STATE_LABEL: Record<string, string> = { not_started: 'Not started', open: 'Open', on_break: 'On break', paused: 'Paused', closed: 'Closed' };
const STATE_TONE: Record<string, string> = { not_started: 'bg-gray-100 text-gray-700', open: 'bg-sehat-100 text-sehat-800', on_break: 'bg-amber-100 text-amber-800', paused: 'bg-amber-100 text-amber-800', closed: 'bg-gray-200 text-gray-700' };
export const StateChip = ({ s }: { s: string }) => <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATE_TONE[s] || STATE_TONE.not_started}`}>{STATE_LABEL[s] || s}</span>;

/** Doctor's live queue console. Every button writes to the database; patients' trackers and hospital boards read the same rows. */
export function QueueConsole() {
  const [hospitalId, setHospitalId] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [breakMin, setBreakMin] = useState('30');
  const [delayMin, setDelayMin] = useState('15');
  const [note, setNote] = useState('');
  const q = usePoll(() => api.get<any>(`/doctor/queue${hospitalId ? `?hospitalId=${hospitalId}` : ''}`), 5000, [hospitalId]);
  const now = useClock(1000);

  if (q.loading) return <Spinner />;
  if (q.error && !q.data) return <Alert>{q.error}</Alert>;
  const d = q.data;
  if (!d.hospitals.length) return <div className="card"><Empty icon={<Radio className="h-8 w-8" />} title="Link a hospital first" hint="Once you are linked to a hospital or clinic and have bookings, today's queue appears here." /></div>;
  const s = d.summary, entries: any[] = d.entries;
  const hid = d.hospitalId as number;
  const serving = entries.find((e) => e.queueStatus === 'in_consultation');
  const servingMin = serving?.consultStartedAt ? Math.max(0, Math.floor((now - new Date(serving.consultStartedAt).getTime()) / 60000)) : 0;

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key); setErr('');
    try { await fn(); q.refresh(); } catch (e: any) { setErr(e.message); } finally { setBusy(''); }
  };
  const session = (action: string, extra: Record<string, unknown> = {}) => run(action, () => api.post('/doctor/queue/session', { hospitalId: hid, action, note: note || undefined, ...extra }));
  const act = (id: number, action: string) => run(`${action}${id}`, () => api.post(`/doctor/queue/appointments/${id}/${action}`, {}));
  const nextWaiting = entries.find((e) => e.queueStatus === 'waiting');

  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center gap-3 p-4">
        <Select className="!w-auto" aria-label="Hospital" value={hid} onChange={(e) => setHospitalId(Number(e.target.value))}>
          {d.hospitals.map((h: any) => <option key={h.id} value={h.id}>{h.name}{h.activeToday ? '' : ' (no sessions today)'}</option>)}
        </Select>
        <StateChip s={s.state} />
        {s.state === 'on_break' && <span className="text-sm text-ink-700">Back at {fmtClock(s.breakUntil)}</span>}
        {s.delayMinutes > 0 && <span className="text-sm text-amber-800">Reported delay: {s.delayMinutes} min</span>}
        <span className="ml-auto text-xs text-ink-500">Live · refreshes every 5 s</span>
      </div>

      {err && <Alert>{err}</Alert>}
      {s.breakOverdue && <Alert kind="info">Your break time is over. Patients now see you as available again — call the next patient or extend your break.</Alert>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          { l: 'Now serving', v: serving ? <span className="font-mono text-lg">{serving.tokenNumber}</span> : '—', i: <Stethoscope className="h-3.5 w-3.5" />, sub: serving ? `${servingMin} min in` : 'No one in consultation' },
          { l: 'Waiting', v: s.waiting, i: <Users className="h-3.5 w-3.5" />, sub: s.skipped ? `${s.skipped} absent` : 'In queue' },
          { l: 'Completed', v: `${s.completed} / ${s.total}`, i: <UserCheck className="h-3.5 w-3.5" />, sub: 'Today' },
          { l: 'Avg consultation', v: s.avgConsultMinutes ? `${s.avgConsultMinutes} min` : '—', i: <Timer className="h-3.5 w-3.5" />, sub: s.avgConsultMinutes ? 'From real timings' : 'After first patient' },
          { l: 'Queue clears', v: s.clearsAt ? fmtClock(s.clearsAt) : '—', i: <Hourglass className="h-3.5 w-3.5" />, sub: s.clearsAt ? `in ${fmtWait(Math.max(0, Math.ceil((new Date(s.clearsAt).getTime() - new Date(s.serverTime).getTime()) / 60000)))}` : '' },
        ].map((x) => (
          <div key={x.l} className="card p-4"><div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">{x.i} {x.l}</div><div className="mt-1 font-display text-2xl font-extrabold">{x.v}</div><div className="text-xs text-ink-500">{x.sub}</div></div>
        ))}
      </div>

      <div className="card p-5">
        <h2 className="mb-3 font-bold">Queue controls</h2>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="space-y-2">
            <div className="text-sm font-semibold">Session</div>
            <div className="flex flex-wrap gap-2">
              {(s.state === 'not_started' || s.state === 'closed') && <Button loading={busy === 'open'} onClick={() => session('open')}><Play className="h-4 w-4" /> {s.state === 'closed' ? 'Reopen queue' : 'Open queue'}</Button>}
              {(s.state === 'on_break' || s.state === 'paused') && <Button loading={busy === 'resume'} onClick={() => session('resume')}><Play className="h-4 w-4" /> Resume</Button>}
              {s.state === 'open' && <Button variant="secondary" loading={busy === 'pause'} onClick={() => session('pause')}><Pause className="h-4 w-4" /> Pause</Button>}
              {s.state !== 'not_started' && s.state !== 'closed' && <Button variant="danger" loading={busy === 'close'} onClick={() => confirm('Close today\'s queue? Patients still waiting will be told it is closed.') && session('close')}><Lock className="h-4 w-4" /> Close queue</Button>}
            </div>
          </div>
          <div className="space-y-2">
            <div className="text-sm font-semibold">Take a break</div>
            <div className="flex gap-2">
              <Select className="!w-auto" aria-label="Break length" value={breakMin} onChange={(e) => setBreakMin(e.target.value)}>{[10, 15, 20, 30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}</Select>
              <Button variant="secondary" loading={busy === 'break'} disabled={!!serving || s.state === 'closed'} onClick={() => session('break', { minutes: Number(breakMin) })}><Coffee className="h-4 w-4" /> Start break</Button>
            </div>
            {serving && <p className="text-xs text-ink-500">Complete the current consultation first.</p>}
          </div>
          <div className="space-y-2">
            <div className="text-sm font-semibold">Running late</div>
            <div className="flex gap-2">
              <Input type="number" min={0} max={480} className="!w-24" aria-label="Delay minutes" value={delayMin} onChange={(e) => setDelayMin(e.target.value)} />
              <Button variant="secondary" loading={busy === 'delay'} disabled={s.state === 'closed'} onClick={() => session('delay', { minutes: Number(delayMin) })}>Announce delay</Button>
              {s.delayMinutes > 0 && <Button variant="ghost" onClick={() => session('delay', { minutes: 0 })}>Clear</Button>}
            </div>
            <p className="text-xs text-ink-500">All waiting patients' estimates move by this much. It clears when you call the next patient.</p>
          </div>
        </div>
        <div className="mt-4 max-w-md"><Field label="Message shown to waiting patients (optional)"><Input maxLength={160} placeholder="e.g. Emergency surgery, back soon" value={note} onChange={(e) => setNote(e.target.value)} /></Field></div>
      </div>

      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 p-5">
          <h2 className="text-lg font-bold">Today's patients</h2>
          {nextWaiting && !serving && <Button loading={busy === `start${nextWaiting.id}`} onClick={() => act(nextWaiting.id, 'start')}><Play className="h-4 w-4" /> Call next ({nextWaiting.tokenNumber})</Button>}
        </div>
        {entries.length === 0 ? <Empty icon={<Radio className="h-8 w-8" />} title="No confirmed bookings today" hint="Paid and verified bookings for today appear here automatically." /> : (
          <Table head={['Slot', 'Token', 'Patient', 'Status', 'Estimate', '']}>
            {entries.map((e) => (
              <tr key={e.id} className={e.queueStatus === 'in_consultation' ? 'bg-sehat-50' : ''}>
                <td className="td whitespace-nowrap font-semibold">{fmtTime(e.time)}<div className="text-xs font-normal text-ink-500">{e.durationMinutes} min</div></td>
                <td className="td font-mono text-xs">{e.tokenNumber}{e.bookingCode && <div className="text-ink-500">{e.bookingCode}</div>}</td>
                <td className="td"><div className="font-semibold">{e.patientName}</div><div className="font-mono text-xs text-ink-500">{e.patientCode}</div>{e.arrivedAt ? <div className="text-xs text-sehat-700">Checked in at reception</div> : null}</td>
                <td className="td"><QueueStatusBadge s={e.queueStatus} />{e.queueStatus === 'in_consultation' && <div className="mt-1 text-xs text-ink-500">{servingMin} min</div>}</td>
                <td className="td text-sm">{e.queueStatus === 'waiting' ? (e.waitMinutes == null ? '—' : <>{fmtWait(e.waitMinutes)}<div className="text-xs text-ink-500">{fmtClock(new Date(e.estStartMs).toISOString())}</div></>) : e.queueStatus === 'done' ? <span className="text-ink-500">{fmtClock(e.consultEndedAt)}</span> : ''}</td>
                <td className="td"><div className="flex flex-wrap gap-2">
                  {['waiting', 'skipped'].includes(e.queueStatus) && !serving && <Button className="!px-3 !py-1.5" loading={busy === `start${e.id}`} onClick={() => act(e.id, 'start')}><Play className="h-4 w-4" /> Call</Button>}
                  {e.queueStatus === 'in_consultation' && <Button className="!px-3 !py-1.5" loading={busy === `complete${e.id}`} onClick={() => act(e.id, 'complete')}>Complete</Button>}
                  {e.queueStatus === 'waiting' && <Button variant="ghost" className="!px-3 !py-1.5" loading={busy === `skip${e.id}`} onClick={() => act(e.id, 'skip')}><SkipForward className="h-4 w-4" /> Absent</Button>}
                  {e.queueStatus === 'skipped' && <Button variant="secondary" className="!px-3 !py-1.5" loading={busy === `recall${e.id}`} onClick={() => act(e.id, 'recall')}><Undo2 className="h-4 w-4" /> Recall</Button>}
                </div></td>
              </tr>
            ))}
          </Table>
        )}
      </div>
    </div>
  );
}

/** Hospital-side overview of every doctor's queue today (accountant + founder). Same data patients see. */
export function LiveQueuesPanel() {
  const q = usePoll(() => api.get<{ date: string; queues: any[] }>('/staff/queues'), 5000);
  if (q.loading) return <Spinner />;
  if (q.error && !q.data) return <Alert>{q.error}</Alert>;
  const rows = q.data!.queues;
  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 p-5"><h2 className="text-lg font-bold">Live queues today</h2><span className="text-xs text-ink-500">Live · refreshes every 5 s</span></div>
      {rows.length === 0 ? <Empty icon={<Radio className="h-8 w-8" />} title="No queues today" hint="Doctors with confirmed bookings today appear here." /> : (
        <Table head={['Hospital', 'Doctor', 'Queue', 'Now serving', 'Waiting', 'Done', 'Up next', 'Clears']}>
          {rows.map((r) => (
            <tr key={`${r.doctorId}-${r.hospitalId}`}>
              <td className="td">{r.hospitalName}</td>
              <td className="td"><div className="font-semibold">{r.doctorName}</div><div className="text-xs text-ink-500">{r.specialization}</div></td>
              <td className="td"><StateChip s={r.state} />{r.state === 'on_break' && <div className="text-xs text-ink-500">until {fmtClock(r.breakUntil)}</div>}{r.delayMinutes > 0 && <div className="text-xs text-amber-800">{r.delayMinutes} min late</div>}</td>
              <td className="td font-mono text-xs">{r.nowServing?.tokenNumber || '—'}</td>
              <td className="td font-semibold">{r.waiting}</td>
              <td className="td">{r.completed}/{r.total}</td>
              <td className="td text-xs">{r.upNext.length ? r.upNext.map((u: any) => <div key={u.tokenNumber} className="font-mono">{u.tokenNumber} <span className="font-sans text-ink-500">· {fmtWait(u.waitMinutes)}</span></div>) : '—'}</td>
              <td className="td text-sm">{r.clearsAt ? fmtClock(r.clearsAt) : '—'}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

export const boardLink = (id: number) => <Link to={`/hospitals/${id}/queue`} className="btn-secondary"><Radio className="h-4 w-4" /> Live queue board</Link>;
