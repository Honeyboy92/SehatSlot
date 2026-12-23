import { FormEvent, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, Footprints, Keyboard, Printer, ScanLine, UserCheck, UserMinus, UserPlus, Users, Undo2, UserRound, Stethoscope } from 'lucide-react';
import { api, qs, toForm } from '../lib/api';
import { usePoll } from '../lib/poll';
import { Container } from '../components/Layout';
import { QrScanner } from '../components/QrScanner';
import { StateChip } from '../components/QueuePanels';
import { useIsAppMode } from '../lib/appMode';
import { HeroHeader } from '../components/HeroHeader';
import { HomeTile } from '../components/HomeTile';
import { Alert, Avatar, Button, Empty, Field, Input, Modal, PageHeader, Select, Spinner, StatCard, Tabs, useLoad } from '../components/ui';
import { fmtClock, fmtDate, fmtDateTime, fmtTime, fmtWait, rs, timeLeft } from '../lib/format';

type Tab = 'checkin' | 'queue' | 'walkin' | 'profile';

export default function ReceptionDashboard() {
  const appMode = useIsAppMode();
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') as Tab) || 'checkin';
  const setTab = (t: Tab) => setSp({ tab: t }, { replace: true });
  const [hospitalId, setHospitalId] = useState<number | null>(null);
  const hospitals = useLoad(() => api.get<{ hospitals: any[] }>('/reception/hospitals'));
  const hs = hospitals.data?.hospitals;
  const hid = hospitalId ?? hs?.[0]?.id ?? null;
  const board = usePoll(() => (hid ? api.get<any>(`/reception/board${qs({ hospitalId: hid })}`) : Promise.resolve(null)), 5000, [hid]);
  const b = board.data;
  const me = useLoad(() => api.get<{ profile: any }>('/reception/profile'));

  if (hospitals.loading) return <Container className="py-8"><Spinner /></Container>;
  if (!hs?.length) {
    return <Container className="py-8"><PageHeader title="Reception desk" /><div className="card"><Empty icon={<Users className="h-8 w-8" />} title="No hospital assigned yet" hint="An administrator must assign at least one hospital to your account before you can use the desk." /></div></Container>;
  }

  if (appMode && tab === 'checkin' && me.data?.profile) {
    return <ReceptionHome p={me.data.profile} hospitalName={hs.length === 1 ? hs[0].name : undefined} b={b} onNavigate={setTab} onDone={board.refresh} />;
  }

  return (
    <Container className={appMode ? 'py-4' : 'py-8'}>
      {!appMode && (
        <>
          <PageHeader title="Reception desk" subtitle="Check patients in, register walk-ins and keep the waiting room moving. Confirmed appointments are never reordered or cancelled from here."
            action={hs.length > 1 ? <Select className="!w-auto" aria-label="Hospital" value={hid ?? ''} onChange={(e) => setHospitalId(Number(e.target.value))}>{hs.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</Select> : <div className="rounded-xl bg-sehat-50 px-4 py-2 text-sm font-semibold text-sehat-800">{hs[0].name}</div>} />
          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Waiting (arrived)" value={b?.stats.arrived ?? '-'} icon={<UserCheck className="h-5 w-5" />} />
            <StatCard label="Booked, not yet arrived" value={b?.stats.notArrived ?? '-'} tone="amber" icon={<Users className="h-5 w-5" />} />
            <StatCard label="In consultation" value={b?.stats.inConsultation ?? '-'} tone="blue" icon={<Stethoscope className="h-5 w-5" />} />
            <StatCard label="Walk-ins today" value={b?.stats.walkIns ?? '-'} tone="red" icon={<Footprints className="h-5 w-5" />} />
          </div>
          <Tabs<Tab> value={tab} onChange={setTab} tabs={[
            { id: 'checkin', label: 'Scan & check in', icon: <ScanLine className="h-4 w-4" /> },
            { id: 'queue', label: 'Waiting queue', icon: <Users className="h-4 w-4" />, count: b?.stats.waiting },
            { id: 'walkin', label: 'Register walk-in', icon: <UserPlus className="h-4 w-4" /> },
            { id: 'profile', label: 'Profile', icon: <UserRound className="h-4 w-4" /> },
          ]} />
        </>
      )}
      {appMode && hs.length > 1 && tab !== 'profile' && (
        <Select className="mb-3" aria-label="Hospital" value={hid ?? ''} onChange={(e) => setHospitalId(Number(e.target.value))}>{hs.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</Select>
      )}
      {appMode && tab === 'queue' && (
        <div className="mb-4 grid grid-cols-2 gap-3">
          <StatCard label="Waiting" value={b?.stats.arrived ?? '-'} icon={<UserCheck className="h-5 w-5" />} />
          <StatCard label="Not arrived" value={b?.stats.notArrived ?? '-'} tone="amber" icon={<Users className="h-5 w-5" />} />
        </div>
      )}
      <div className={appMode ? '' : 'mt-5'}>
        {tab === 'checkin' && <CheckIn onDone={board.refresh} />}
        {tab === 'queue' && <QueueBoard board={b} loading={board.loading} error={board.error} onChange={board.refresh} />}
        {tab === 'walkin' && hid && <WalkIn hospitalId={hid} onDone={board.refresh} />}
        {tab === 'profile' && <ReceptionProfile />}
      </div>
    </Container>
  );
}

function ReceptionHome({ p, hospitalName, b, onNavigate, onDone }: { p: any; hospitalName?: string; b: any; onNavigate: (t: Tab) => void; onDone: () => void }) {
  return (
    <div>
      <HeroHeader name={p.fullName} idLabel="Reception" idValue={hospitalName} photo={p.profilePicture}
        extra={<div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl bg-white/10 px-3 py-2"><div className="text-lg font-extrabold">{b?.stats.arrived ?? '-'}</div><div className="text-[11px] text-white/80">Waiting</div></div>
          <div className="rounded-xl bg-white/10 px-3 py-2"><div className="text-lg font-extrabold">{b?.stats.walkIns ?? '-'}</div><div className="text-[11px] text-white/80">Walk-ins today</div></div>
        </div>} />
      <div className="space-y-4 p-4">
        <CheckIn onDone={onDone} />
        <section className="grid grid-cols-3 gap-3">
          <HomeTile icon={Users} label="Queue" hint="Waiting room" tone="green" onClick={() => onNavigate('queue')} />
          <HomeTile icon={UserPlus} label="Walk-in" hint="Register" tone="light" onClick={() => onNavigate('walkin')} />
          <HomeTile icon={UserRound} label="Profile" hint="Your account" tone="light" onClick={() => onNavigate('profile')} />
        </section>
      </div>
    </div>
  );
}

function ReceptionProfile() {
  const { data, loading, error, reload } = useLoad(() => api.get<{ profile: any }>('/reception/profile'));
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const p = data?.profile;
  if (loading) return <Spinner />;
  if (error) return <Alert>{error}</Alert>;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api.put('/reception/profile', toForm({ fullName: fullName || p.fullName })); reload(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="card space-y-4 p-5">
      <div className="flex items-center gap-3"><Avatar src={p.profilePicture} name={p.fullName} size={48} /><div><div className="font-bold">{p.fullName}</div><div className="text-xs text-ink-500">{p.email}</div></div></div>
      <Field label="Full name"><Input defaultValue={p.fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
      {err && <Alert>{err}</Alert>}
      <Button loading={busy}>Save changes</Button>
    </form>
  );
}

// ---------- Check-in ----------
function CheckIn({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<'scan' | 'manual'>('scan');
  const [code, setCode] = useState('');
  const [method, setMethod] = useState<'qr' | 'code'>('qr');
  const [token, setToken] = useState<any | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const lookup = async (c: string, m: 'qr' | 'code') => {
    setErr(''); setMsg(''); setToken(null); setMethod(m);
    if (!c.trim()) return;
    setBusy(true);
    try { setToken((await api.get<{ token: any }>(`/reception/lookup${qs({ code: c.trim() })}`)).token); }
    catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  };
  const arrive = async () => {
    setBusy(true); setErr('');
    try {
      await api.post('/reception/check-in', { code: token.verificationCode, method });
      setMsg(`${token.patientName} is checked in and now shows as arrived in the doctor's queue.`);
      setToken(null); setCode(''); onDone();
    } catch (e: any) { setErr(e.message); await lookup(token.verificationCode, method); }
    finally { setBusy(false); }
  };

  const problem = token
    ? token.arrivedAt ? `Already checked in at ${fmtDateTime(token.arrivedAt)}.`
      : token.state === 'expired' ? 'This token has expired.'
      : token.state === 'cancelled' ? 'This booking was cancelled.'
      : token.state === 'rejected' ? 'This token was rejected.'
      : !token.isToday ? `This appointment is for ${fmtDate(token.date)}, not today.`
      : token.appointmentStatus !== 'confirmed' ? `This booking is ${String(token.appointmentStatus).replace('_', ' ')}.`
      : ''
    : '';

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="card p-6">
        <h2 className="text-lg font-bold">Verify token</h2>
        <div className="my-4 grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1">
          <button onClick={() => setMode('scan')} className={`flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold ${mode === 'scan' ? 'bg-white text-sehat-700 shadow-sm' : 'text-ink-500'}`}><ScanLine className="h-4 w-4" /> Scan QR</button>
          <button onClick={() => setMode('manual')} className={`flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold ${mode === 'manual' ? 'bg-white text-sehat-700 shadow-sm' : 'text-ink-500'}`}><Keyboard className="h-4 w-4" /> Enter code</button>
        </div>
        {mode === 'scan' ? <QrScanner onScan={(t) => { setCode(t.replace(/^SEHATSLOT:/, '')); lookup(t, 'qr'); }} /> : (
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); lookup(code, 'code'); }} className="space-y-3">
            <Field label="Verification code" hint="Printed above the QR code, e.g. K7M2P-9XQ4R"><Input autoFocus value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="XXXXX-XXXXX" className="font-mono text-lg tracking-wider" maxLength={20} /></Field>
            <Button loading={busy} className="w-full">Check token</Button>
          </form>
        )}
      </div>
      <div className="card p-6">
        <h2 className="mb-4 text-lg font-bold">Result</h2>
        {msg && <div className="mb-4"><Alert kind="success">{msg}</Alert></div>}
        {err && <div className="mb-4"><Alert>{err}</Alert></div>}
        {!token && !msg && !err && <Empty title="Waiting for a token" hint="Scan the patient's QR code or type the verification code." />}
        {token && (
          <div className="space-y-4">
            {problem ? <Alert>{problem}</Alert> : <Alert kind="success">Valid token — valid until {fmtClock(token.expiresAt)} ({timeLeft(token.expiresAt)}).</Alert>}
            <dl className="divide-y divide-gray-50 text-sm">
              {([['Patient', `${token.patientName} · ${token.patientCode}`], ['Token', token.tokenNumber], ['Doctor', token.doctorName], ['Appointment', `${fmtDate(token.date)} · ${fmtTime(token.time)}`], ['Booked via', token.source === 'walk_in' ? 'Walk-in' : 'Online']] as [string, string][]).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-ink-500">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>
              ))}
            </dl>
            {!problem && <Button className="w-full" loading={busy} onClick={arrive}><CheckCircle2 className="h-4 w-4" /> Mark as arrived</Button>}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- Queue ----------
function QueueBoard({ board, loading, error, onChange }: { board: any; loading: boolean; error: string; onChange: () => void }) {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [absent, setAbsent] = useState<any | null>(null);
  if (loading && !board) return <Spinner />;
  if (error && !board) return <Alert>{error}</Alert>;
  if (!board) return null;
  const run = async (key: string, fn: () => Promise<unknown>) => { setBusy(key); setErr(''); try { await fn(); onChange(); } catch (e: any) { setErr(e.message); } finally { setBusy(''); } };
  const doctors: any[] = board.doctors.filter((d: any) => d.entries.length > 0 || d.worksToday);

  return (
    <div className="space-y-5">
      {err && <Alert>{err}</Alert>}
      <Alert kind="info">The queue follows the booked time slots. Only the doctor calls patients in. You can check people in, mark someone absent when they are not present, and bring them back.</Alert>
      {doctors.length === 0 && <div className="card"><Empty title="No doctors working here today" /></div>}
      {doctors.map((d) => (
        <div key={d.id} className="card">
          <div className="flex flex-wrap items-center gap-3 border-b border-gray-100 p-4">
            <div className="min-w-0 flex-1"><div className="font-bold">Dr. {d.name.replace(/^dr\.?\s*/i, '')}</div><div className="text-xs text-ink-500">{d.specialization}</div></div>
            <StateChip s={d.state} />
            {d.state === 'on_break' && d.summary?.breakUntil && <span className="text-sm">Back at {fmtClock(d.summary.breakUntil)}</span>}
            {d.summary?.delayMinutes > 0 && <span className="text-sm text-amber-800">Delay {d.summary.delayMinutes} min</span>}
            {d.summary?.nowServing && <span className="text-sm">Serving <span className="font-mono font-semibold">{d.summary.nowServing.tokenNumber}</span></span>}
          </div>
          {d.entries.length === 0 ? <p className="p-5 text-sm text-ink-500">No appointments yet today.</p> : (
            <ul className="divide-y divide-gray-50">
              {d.entries.map((e: any) => {
                const waiting = e.queueStatus === 'waiting';
                const deferred = e.deferredUntil && new Date(e.deferredUntil) > new Date();
                return (
                  <li key={e.id} className="flex flex-wrap items-center gap-3 p-4">
                    <div className="w-16 shrink-0 text-sm font-bold">{fmtTime(e.time)}</div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{e.patientName}</div>
                      <div className="truncate text-xs text-ink-500">{e.tokenNumber} · {e.patientCode}{e.phone ? ` · ${e.phone}` : ''}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
                      {e.source === 'walk_in' ? <span className="rounded-full bg-purple-50 px-2.5 py-0.5 text-purple-800">Walk-in</span> : <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-blue-800">Online</span>}
                      {e.queueStatus === 'in_consultation' && <span className="rounded-full bg-sehat-600 px-2.5 py-0.5 text-white">In consultation</span>}
                      {e.queueStatus === 'done' && <span className="rounded-full bg-sehat-100 px-2.5 py-0.5 text-sehat-800">Done</span>}
                      {e.queueStatus === 'skipped' && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800">Absent</span>}
                      {waiting && (e.arrivedAt ? <span className="rounded-full bg-sehat-50 px-2.5 py-0.5 text-sehat-800">Arrived {fmtClock(e.arrivedAt)}</span> : <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-gray-700">Not arrived</span>)}
                      {deferred && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800">Doctor delayed to {fmtClock(e.deferredUntil)}</span>}
                      {waiting && e.waitMinutes != null && <span className="text-ink-500">~{fmtWait(e.waitMinutes)}</span>}
                    </div>
                    <div className="flex gap-2">
                      {waiting && !e.arrivedAt && <Button className="!px-3 !py-1.5" loading={busy === `in${e.id}`} onClick={() => run(`in${e.id}`, () => api.post('/reception/check-in', { appointmentId: e.id, method: 'manual' }))}><UserCheck className="h-4 w-4" /> Check in</Button>}
                      {waiting && <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setAbsent(e)}><UserMinus className="h-4 w-4" /> Absent</Button>}
                      {e.queueStatus === 'skipped' && <Button variant="secondary" className="!px-3 !py-1.5" loading={busy === `re${e.id}`} onClick={() => run(`re${e.id}`, () => api.post(`/reception/queue/appointments/${e.id}/recall`, {}))}><Undo2 className="h-4 w-4" /> Bring back</Button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ))}
      {absent && <AbsentModal e={absent} onClose={() => setAbsent(null)} onDone={() => { setAbsent(null); onChange(); }} />}
    </div>
  );
}

function AbsentModal({ e, onClose, onDone }: { e: any; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('Not present when called');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => { setBusy(true); setErr(''); try { await api.post(`/reception/queue/appointments/${e.id}/skip`, { reason }); onDone(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); } };
  return (
    <Modal title={`Mark ${e.patientName} absent`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-ink-700">The booking stays confirmed and the patient can be brought back at any time. This is recorded with your name and reason.</p>
        {err && <Alert>{err}</Alert>}
        <Field label="Reason"><Input value={reason} maxLength={160} onChange={(x) => setReason(x.target.value)} /></Field>
        <div className="flex gap-3"><Button variant="secondary" onClick={onClose}>Back</Button><Button className="flex-1" loading={busy} disabled={reason.trim().length < 3} onClick={submit}>Mark absent</Button></div>
      </div>
    </Modal>
  );
}

// ---------- Walk-in ----------
function WalkIn({ hospitalId, onDone }: { hospitalId: number; onDone: () => void }) {
  const docs = usePoll(() => api.get<any>(`/reception/doctors${qs({ hospitalId })}`), 10000, [hospitalId]);
  const [f, setF] = useState({ fullName: '', phone: '', age: '', gender: '', doctorId: '', time: '', cash: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState<any | null>(null);
  const list: any[] = docs.data?.doctors || [];
  const doc = list.find((d) => String(d.id) === f.doctorId);

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const r = await api.post<{ ticket: any }>('/reception/walk-ins', {
        hospitalId, doctorId: Number(f.doctorId), time: f.time || undefined, fullName: f.fullName, phone: f.phone,
        age: f.age ? Number(f.age) : undefined, gender: f.gender || undefined, cashCollected: f.cash ? Number(f.cash) : undefined,
      });
      setTicket(r.ticket); setF({ fullName: '', phone: '', age: '', gender: '', doctorId: '', time: '', cash: '' }); docs.refresh(); onDone();
    } catch (x: any) { setErr(x.message); docs.refresh(); } finally { setBusy(false); }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <form onSubmit={submit} className="card space-y-4 p-6">
        <h2 className="text-lg font-bold">Register a walk-in patient</h2>
        <p className="text-sm text-ink-500">Walk-ins only get a slot that is genuinely free. A confirmed or held booking is never moved or replaced.</p>
        {err && <Alert>{err}</Alert>}
        <Field label="Full name"><Input required minLength={2} value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Phone"><Input required inputMode="tel" placeholder="03XX-XXXXXXX" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Age"><Input type="number" min={0} max={130} value={f.age} onChange={(e) => setF({ ...f, age: e.target.value })} /></Field>
        </div>
        <Field label="Gender"><Select value={f.gender} onChange={(e) => setF({ ...f, gender: e.target.value })}><option value="">Not stated</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></Select></Field>
        <Field label="Doctor" hint={docs.loading ? 'Loading…' : list.length === 0 ? 'No doctor has a session here today.' : undefined}>
          <Select required value={f.doctorId} onChange={(e) => setF({ ...f, doctorId: e.target.value, time: '', cash: String(list.find((d) => String(d.id) === e.target.value)?.fee ?? '') })}>
            <option value="">Select doctor</option>
            {list.map((d) => <option key={d.id} value={d.id} disabled={!d.nextFree}>Dr. {d.name.replace(/^dr\.?\s*/i, '')} — {d.specialization} · {d.nextFree ? `next free ${fmtTime(d.nextFree)}` : 'no free slot'}</option>)}
          </Select>
        </Field>
        {doc && (
          <>
            <Field label="Slot" hint="Leave on automatic to take the earliest free slot.">
              <Select value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })}>
                <option value="">Earliest free slot{doc.nextFree ? ` (${fmtTime(doc.nextFree)})` : ''}</option>
                {doc.freeSlots.map((s: any) => <option key={s.time} value={s.time}>{fmtTime(s.time)} – {fmtTime(s.end)}</option>)}
              </Select>
            </Field>
            <Field label={`Cash collected (fee ${rs(doc.fee)})`} hint="Recorded on the booking for the accountant's reconciliation."><Input type="number" min={0} value={f.cash} onChange={(e) => setF({ ...f, cash: e.target.value })} /></Field>
          </>
        )}
        <Button className="w-full" loading={busy} disabled={!f.doctorId || (!!doc && !doc.nextFree)}><UserPlus className="h-4 w-4" /> Register and issue token</Button>
      </form>
      <div className="card p-6">
        {!ticket ? <Empty icon={<UserPlus className="h-8 w-8" />} title="Ticket appears here" hint="After registering, print or show the token to the patient." /> : (
          <div className="space-y-4" id="walkin-ticket">
            <Alert kind="success">Registered. The patient is marked as arrived and is in the doctor's queue.</Alert>
            <div className="rounded-2xl border-2 border-dashed border-sehat-200 p-5 text-center">
              <div className="text-xs uppercase tracking-wide text-ink-500">Token</div>
              <div className="font-mono text-3xl font-extrabold">{ticket.tokenNumber}</div>
              <div className="mt-1 text-sm">Booking ID <span className="font-mono font-semibold">{ticket.bookingCode}</span></div>
            </div>
            <dl className="divide-y divide-gray-50 text-sm">
              {([['Patient', `${ticket.patientName} · ${ticket.patientCode}`], ['Doctor', ticket.doctorName], ['Hospital', ticket.hospitalName], ['Slot', `${fmtDate(ticket.date)} · ${fmtTime(ticket.time)}`], ['Fee', rs(ticket.fee)], ['Cash collected', ticket.cashCollected != null ? rs(ticket.cashCollected) : 'Not recorded']] as [string, string][]).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-ink-500">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>
              ))}
            </dl>
            <Button variant="secondary" className="w-full" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
          </div>
        )}
      </div>
    </div>
  );
}
