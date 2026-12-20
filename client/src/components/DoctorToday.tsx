import { useState } from 'react';
import { AlertTriangle, CalendarDays, CheckCircle2, Clock, Footprints, Hourglass, Pause, Phone, Play, PhoneCall, Stethoscope, UserCheck, Users, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import { usePoll } from '../lib/poll';
import { Alert, Button, Empty, Field, Input, Modal, Select, Spinner, Textarea, useLoad } from './ui';
import { StateChip } from './QueuePanels';
import { fmtClock, fmtDate, fmtDateTime, fmtTime, karachiDate } from '../lib/format';

const STATUS: Record<string, { label: string; cls: string }> = {
  confirmed: { label: 'Confirmed', cls: 'bg-blue-50 text-blue-800' },
  completed: { label: 'Completed', cls: 'bg-sehat-100 text-sehat-800' },
  cancelled: { label: 'Cancelled', cls: 'bg-red-50 text-red-700' },
};
const Chip = ({ cls, children }: { cls: string; children: React.ReactNode }) => <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{children}</span>;

function rowState(a: any) {
  if (a.status === 'cancelled') return STATUS.cancelled;
  if (a.queueStatus === 'in_consultation') return { label: 'In consultation', cls: 'bg-sehat-600 text-white' };
  if (a.status === 'completed' || a.queueStatus === 'done') return STATUS.completed;
  if (a.queueStatus === 'skipped') return { label: 'Absent when called', cls: 'bg-amber-100 text-amber-800' };
  return STATUS.confirmed;
}

/** Doctor's day view: every appointment of the chosen date with patient details, plus Call / Complete / Delay / Cancel and queue pause. */
export function DoctorToday() {
  const [date, setDate] = useState(karachiDate());
  const [hospitalId, setHospitalId] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [modal, setModal] = useState<{ kind: 'detail' | 'delay' | 'cancel' | 'absent'; a?: any } | null>(null);
  const day = usePoll(() => api.get<any>(`/doctor/day?date=${date}${hospitalId ? `&hospitalId=${hospitalId}` : ''}`), 5000, [date, hospitalId]);
  const isToday = day.data ? date === day.data.today : date === karachiDate();
  const hospitals = useLoad(() => api.get<{ hospitals: any[] }>('/doctor/hospitals'));
  const queue = usePoll(() => (isToday ? api.get<any>(`/doctor/queue${hospitalId ? `?hospitalId=${hospitalId}` : ''}`) : Promise.resolve(null)), 5000, [isToday, hospitalId]);

  if (day.loading && !day.data) return <Spinner />;
  if (day.error && !day.data) return <Alert>{day.error}</Alert>;
  const d = day.data;
  const list: any[] = d.appointments;
  const q = queue.data;
  const qState = q?.summary?.state as string | undefined;
  const qHospital = q?.hospitalId as number | undefined;
  const serving = list.find((a) => a.queueStatus === 'in_consultation');

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key); setErr('');
    try { await fn(); day.refresh(); queue.refresh(); } catch (e: any) { setErr(e.message); } finally { setBusy(''); }
  };
  const call = (a: any) => {
    if (!a.arrivedAt && !confirm(`${a.patientName} has not been checked in at the front desk yet. Call anyway?`)) return;
    return run(`start${a.id}`, () => api.post(`/doctor/queue/appointments/${a.id}/start`, {}));
  };
  const session = (action: string) => qHospital && run(action, () => api.post('/doctor/queue/session', { hospitalId: qHospital, action }));

  const tiles = [
    { l: 'Appointments', v: d.stats.total, i: <CalendarDays className="h-3.5 w-3.5" /> },
    { l: 'Waiting', v: d.stats.waiting, i: <Users className="h-3.5 w-3.5" /> },
    { l: 'Arrived', v: d.stats.arrived, i: <UserCheck className="h-3.5 w-3.5" /> },
    { l: 'Completed', v: d.stats.completed, i: <CheckCircle2 className="h-3.5 w-3.5" /> },
    { l: 'Cancelled', v: d.stats.cancelled, i: <XCircle className="h-3.5 w-3.5" /> },
    { l: 'Walk-ins', v: d.stats.walkIns, i: <Footprints className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center gap-3 p-4">
        <Input type="date" className="!w-auto" aria-label="Date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <button className="btn-secondary !py-2" onClick={() => setDate(karachiDate())}>Today</button>
        <Select className="!w-auto" aria-label="Hospital" value={hospitalId} onChange={(e) => setHospitalId(e.target.value)}>
          <option value="">All hospitals</option>
          {(hospitals.data?.hospitals || []).map((h: any) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </Select>
        {isToday && qState && <StateChip s={qState} />}
        {isToday && qState === 'on_break' && <span className="text-sm text-ink-700">Back at {fmtClock(q.summary.breakUntil)}</span>}
        <span className="ml-auto text-xs text-ink-500">{isToday ? 'Live · refreshes every 5 s' : fmtDate(date)}</span>
        <Button variant="ghost" className="!px-3 !py-1.5 !text-red-700" onClick={() => setModal({ kind: 'absent' })}><AlertTriangle className="h-4 w-4" /> Report absence</Button>
      </div>

      {err && <Alert>{err}</Alert>}

      {isToday && qHospital && (
        <div className="card flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">Queue at {q.summary.hospitalName}</div>
            <div className="text-xs text-ink-500">
              {serving ? <>Now serving <span className="font-mono font-semibold">{serving.tokenNumber}</span> · {serving.patientName}</> : 'No one in consultation'}
              {q.summary.clearsAt ? <> · expected to clear around {fmtClock(q.summary.clearsAt)}</> : null}
            </div>
          </div>
          {qState === 'open' && <Button variant="secondary" loading={busy === 'pause'} onClick={() => session('pause')}><Pause className="h-4 w-4" /> Pause queue</Button>}
          {(qState === 'paused' || qState === 'on_break') && <Button loading={busy === 'resume'} onClick={() => session('resume')}><Play className="h-4 w-4" /> Resume queue</Button>}
          {(qState === 'not_started' || qState === 'closed') && <Button loading={busy === 'open'} onClick={() => session('open')}><Play className="h-4 w-4" /> {qState === 'closed' ? 'Reopen queue' : 'Open queue'}</Button>}
        </div>
      )}
      {isToday && (qState === 'paused' || qState === 'on_break') && <Alert kind="info">Your queue is paused. Patients see this live and nobody can be called until you resume.</Alert>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {tiles.map((x) => <div key={x.l} className="card p-4"><div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">{x.i} {x.l}</div><div className="mt-1 font-display text-2xl font-extrabold">{x.v}</div></div>)}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <div className="border-b border-gray-100 p-5"><h2 className="text-lg font-bold">Appointments · {fmtDate(date)}</h2></div>
          {list.length === 0 ? <Empty icon={<CalendarDays className="h-8 w-8" />} title="No appointments on this day" hint="Confirmed bookings and walk-ins appear here as soon as they exist." /> : (
            <ul className="divide-y divide-gray-50">
              {list.map((a) => {
                const st = rowState(a);
                const open = a.status === 'confirmed' && ['waiting', 'skipped'].includes(a.queueStatus);
                const delayed = a.delayedUntil && new Date(a.delayedUntil) > new Date();
                return (
                  <li key={a.id} className="flex flex-wrap items-center gap-3 p-4">
                    <div className="w-16 shrink-0 text-sm font-bold">{fmtTime(a.time)}</div>
                    <button className="min-w-0 flex-1 text-left" onClick={() => setModal({ kind: 'detail', a })}>
                      <div className="truncate font-semibold hover:underline">{a.patientName}</div>
                      <div className="truncate text-xs text-ink-500">{a.patientCode}{a.age != null ? ` · ${a.age} yrs` : ''}{a.gender ? ` · ${a.gender}` : ''} · {a.hospitalName}{a.tokenNumber ? ` · ${a.tokenNumber}` : ''}</div>
                    </button>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Chip cls={st.cls}>{st.label}</Chip>
                      {a.source === 'walk_in' && <Chip cls="bg-purple-50 text-purple-800"><Footprints className="h-3 w-3" /> Walk-in</Chip>}
                      {open && (a.arrivedAt ? <Chip cls="bg-sehat-50 text-sehat-800"><UserCheck className="h-3 w-3" /> Arrived {fmtClock(a.arrivedAt)}</Chip> : <Chip cls="bg-gray-100 text-gray-700">Not arrived</Chip>)}
                      {delayed && <Chip cls="bg-amber-100 text-amber-800"><Hourglass className="h-3 w-3" /> Delayed to {fmtClock(a.delayedUntil)}</Chip>}
                    </div>
                    {isToday && a.status === 'confirmed' && (
                      <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                        {open && <Button className="!px-3 !py-1.5" loading={busy === `start${a.id}`} onClick={() => call(a)}><PhoneCall className="h-4 w-4" /> Call</Button>}
                        {a.queueStatus === 'in_consultation' && <Button className="!px-3 !py-1.5" loading={busy === `complete${a.id}`} onClick={() => run(`complete${a.id}`, () => api.post(`/doctor/queue/appointments/${a.id}/complete`, {}))}><CheckCircle2 className="h-4 w-4" /> Complete</Button>}
                        {open && <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setModal({ kind: 'delay', a })}><Clock className="h-4 w-4" /> Delay</Button>}
                        {open && <Button variant="ghost" className="!px-3 !py-1.5 !text-red-700" onClick={() => setModal({ kind: 'cancel', a })}><XCircle className="h-4 w-4" /> Cancel</Button>}
                      </div>
                    )}
                    {!isToday && open && <Button variant="ghost" className="!px-3 !py-1.5 !text-red-700" onClick={() => setModal({ kind: 'cancel', a })}><XCircle className="h-4 w-4" /> Cancel</Button>}
                    {a.status === 'cancelled' && a.cancelReason && <div className="w-full text-xs text-ink-500">Reason: {a.cancelReason}</div>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="card h-fit p-5">
          <h2 className="mb-3 flex items-center gap-2 text-lg font-bold"><Stethoscope className="h-5 w-5 text-sehat-600" /> Consultation schedule</h2>
          {d.schedules.length === 0 ? <p className="text-sm text-ink-500">No working session on this day.</p> : (
            <ul className="space-y-3">
              {d.schedules.map((s: any) => (
                <li key={s.id} className="rounded-xl bg-gray-50 p-3 text-sm">
                  <div className="font-semibold">{fmtTime(s.start)} – {fmtTime(s.end)}</div>
                  <div className="text-xs text-ink-500">{s.hospitalName} · {s.slotMinutes} min each · up to {s.maxTokens} patients</div>
                  {s.breaks.length > 0 && <div className="mt-1 text-xs text-ink-700">Breaks: {s.breaks.map((b: any) => `${fmtTime(b.start)}–${fmtTime(b.end)}`).join(', ')}</div>}
                </li>
              ))}
            </ul>
          )}
          {d.exceptions.length > 0 && <div className="mt-3"><Alert kind="info">Time off: {d.exceptions.map((e: any) => (e.start ? `${fmtTime(e.start)}–${fmtTime(e.end)}` : 'whole day') + (e.reason ? ` (${e.reason})` : '')).join(', ')}</Alert></div>}
        </div>
      </div>

      {modal?.kind === 'absent' && <AbsentModal date={date} hospitalId={hospitalId} onClose={() => setModal(null)} onDone={() => { setModal(null); day.refresh(); queue.refresh(); }} />}
      {modal?.kind === 'detail' && <DetailModal a={modal.a} onClose={() => setModal(null)} />}
      {modal?.kind === 'delay' && <DelayModal a={modal.a} onClose={() => setModal(null)} onDone={() => { setModal(null); day.refresh(); queue.refresh(); }} />}
      {modal?.kind === 'cancel' && <CancelModal a={modal.a} onClose={() => setModal(null)} onDone={() => { setModal(null); day.refresh(); queue.refresh(); }} />}
    </div>
  );
}

const EVENTS: Record<string, string> = {
  confirmed: 'Booking confirmed', arrived: 'Checked in at the hospital', walk_in_registered: 'Registered as walk-in', consultation_started: 'Consultation started', consultation_completed: 'Consultation completed',
  queue_skipped: 'Marked absent', queue_recalled: 'Called back', appointment_delayed: 'Turn delayed', appointment_delay_cleared: 'Delay cleared', cancelled: 'Cancelled', token_extended: 'Token extended', token_reissued: 'Token code re-issued', rescheduled: 'Rescheduled',
};

function DetailModal({ a, onClose }: { a: any; onClose: () => void }) {
  const { data, loading, error } = useLoad(() => api.get<any>(`/doctor/appointments/${a.id}/detail`), [a.id]);
  const x = data?.appointment;
  return (
    <Modal title="Patient details" onClose={onClose} wide>
      {loading ? <Spinner /> : error ? <Alert>{error}</Alert> : (
        <div className="space-y-5">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            {([['Patient', x.patientName], ['Patient ID', x.patientCode], ['Age', x.age ?? '—'], ['Gender', x.gender ?? '—'], ['Phone', x.phone || '—'], ['Hospital', x.hospitalName], ['Slot', `${fmtDate(x.date)} · ${fmtTime(x.time)}`], ['Token', x.tokenNumber || '—'], ['Booking ID', x.bookingCode || '—'], ['Booked via', x.source === 'walk_in' ? 'Walk-in (front desk)' : 'Online']] as [string, any][]).map(([k, v]) => (
              <div key={k}><dt className="text-xs text-ink-500">{k}</dt><dd className="font-semibold">{v}</dd></div>
            ))}
          </dl>
          {x.phone && <a href={`tel:${x.phone}`} className="btn-secondary !py-1.5 text-sm"><Phone className="h-4 w-4" /> Call patient</a>}
          <div>
            <h4 className="mb-2 text-sm font-bold">Timeline</h4>
            <ul className="space-y-1.5 text-sm">
              {data.events.map((e: any, i: number) => (
                <li key={i} className="flex justify-between gap-3"><span>{EVENTS[e.event] || e.event.replace(/_/g, ' ')}{e.detail?.reason ? ` — ${e.detail.reason}` : ''}{e.detail?.outOfOrder ? ' (called ahead of an earlier patient)' : ''}</span><span className="shrink-0 text-xs text-ink-500">{fmtDateTime(e.at)}</span></li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="mb-2 text-sm font-bold">Previous visits with you</h4>
            {data.previous.length === 0 ? <p className="text-sm text-ink-500">First visit.</p> : <ul className="space-y-1 text-sm">{data.previous.map((p: any) => <li key={p.id}>{fmtDate(p.date)} · {fmtTime(p.time)} · <span className="capitalize">{p.status}</span></li>)}</ul>}
            {data.prescriptions.length > 0 && <ul className="mt-2 space-y-1 text-sm text-ink-700">{data.prescriptions.map((p: any) => <li key={p.id}>Prescription {fmtDate(p.at)}{p.diagnosis ? ` — ${p.diagnosis}` : ''}</li>)}</ul>}
          </div>
        </div>
      )}
    </Modal>
  );
}

function DelayModal({ a, onClose, onDone }: { a: any; onClose: () => void; onDone: () => void }) {
  const [minutes, setMinutes] = useState(a.delayedUntil ? '0' : '15');
  const [reason, setReason] = useState(a.delayReason || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => { setBusy(true); setErr(''); try { await api.post(`/doctor/appointments/${a.id}/delay`, { minutes: Number(minutes), reason }); onDone(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <Modal title={`Delay ${a.patientName}`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-ink-700">The patient stays in the queue but is served after the people behind them for this long. Everyone's waiting time is recalculated. Set 0 to clear a delay.</p>
        {err && <Alert>{err}</Alert>}
        <Field label="Delay (minutes)"><Input type="number" min={0} max={120} value={minutes} onChange={(e) => setMinutes(e.target.value)} /></Field>
        <Field label="Reason (optional)"><Input value={reason} maxLength={160} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="flex gap-3"><Button variant="secondary" onClick={onClose}>Back</Button><Button className="flex-1" loading={busy} onClick={submit}>{minutes === '0' ? 'Clear delay' : 'Apply delay'}</Button></div>
      </div>
    </Modal>
  );
}

function CancelModal({ a, onClose, onDone }: { a: any; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => { setBusy(true); setErr(''); try { await api.post(`/doctor/appointments/${a.id}/cancel`, { reason }); onDone(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <Modal title={`Cancel ${a.patientName}'s appointment`} onClose={onClose}>
      <div className="space-y-4">
        <Alert kind="info"><AlertTriangle className="mr-1 inline h-4 w-4" /> The patient is notified and receives a 100% refund of anything they paid. This cannot be undone.</Alert>
        {err && <Alert>{err}</Alert>}
        <Field label="Reason shown to the patient"><Textarea value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="flex gap-3"><Button variant="secondary" onClick={onClose}>Keep appointment</Button><Button variant="danger" className="flex-1" loading={busy} disabled={reason.trim().length < 3} onClick={submit}>Cancel appointment</Button></div>
      </div>
    </Modal>
  );
}

function AbsentModal({ date, hospitalId, onClose, onDone }: { date: string; hospitalId: string; onClose: () => void; onDone: () => void }) {
  const [d, setD] = useState(date);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<any | null>(null);
  const submit = async () => {
    if (!confirm(`Cancel every booking on ${d}${hospitalId ? ' at the selected hospital' : ' at all your hospitals'}? Patients are notified and get a 100% refund request. This cannot be undone.`)) return;
    setBusy(true); setErr('');
    try { setRes(await api.post('/doctor/absent', { date: d, hospitalId: hospitalId ? Number(hospitalId) : null, reason })); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="Report absence" onClose={res ? onDone : onClose}>
      {res ? (
        <div className="space-y-4"><Alert kind="success">{res.cancelled} booking(s) cancelled and the day is blocked. Refund requests worth Rs {res.refundRequested} went to the Refund Team (not paid yet). {res.skipped ? `${res.skipped} already started and were left alone.` : ''}</Alert><Button className="w-full" onClick={onDone}>Close</Button></div>
      ) : (
        <div className="space-y-4">
          <Alert kind="info">Use this when you cannot attend. Every booking that has not started is cancelled automatically, patients are told why, and each gets a 100% refund request.</Alert>
          {err && <Alert>{err}</Alert>}
          <Field label="Date"><Input type="date" value={d} onChange={(e) => setD(e.target.value)} /></Field>
          <Field label="Reason shown to patients"><Textarea maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="flex gap-3"><Button variant="secondary" onClick={onClose}>Back</Button><Button variant="danger" className="flex-1" loading={busy} disabled={reason.trim().length < 3 || !d} onClick={submit}>Cancel bookings and request refunds</Button></div>
        </div>
      )}
    </Modal>
  );
}
