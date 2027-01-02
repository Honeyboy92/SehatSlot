import {ApplyFeatured} from '../components/FeaturedReview';
import { FormEvent, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Star, Wallet, Radio, CalendarDays, CalendarClock, Check, ClipboardList, Hospital, MessageSquare, Pencil, Pill, Plus, Search, Trash2, UserRound } from 'lucide-react';
import { api, toForm } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Container } from '../components/Layout';
import { DoctorToday } from '../components/DoctorToday';
import { DoctorChats } from '../components/ChatList';
import { QueueConsole } from '../components/QueuePanels';
import { useIsAppMode } from '../lib/appMode';
import { HeroHeader } from '../components/HeroHeader';
import { HomeTile } from '../components/HomeTile';
import { RefChips } from '../components/RefChips';
import { Alert, Avatar, Badge, Button, Empty, Field, Input, Modal, PageHeader, Select, Spinner, Table, Tabs, Textarea, useLoad } from '../components/ui';
import { DAYS, fmtDate, fmtDateTime, fmtTime, karachiDate } from '../lib/format';

type Tab = 'featured' | 'today' | 'queue' | 'appointments' | 'schedule' | 'hospitals' | 'prescriptions' | 'profile' | 'chat';

function TokenSales({value}:{value?:string | number}){
  const amount=value==null?NaN:Number(value)
  return <div className="token-sales">
    <Wallet size={20} aria-hidden />
    <div><span>Verified base sales</span>
      <strong>{Number.isSafeInteger(amount)&&amount>=0?'Rs '+amount.toLocaleString('en-PK'):'Unavailable'}</strong>
    </div>
  </div>
}

export default function DoctorDashboard() {
  const appMode = useIsAppMode();
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') as Tab) || 'today';
  const setTab = (t: Tab) => setSp({ tab: t }, { replace: true });
  const profile = useLoad(() => api.get<{ profile: any }>('/doctor/profile'));
  const p = profile.data?.profile;
  useEffect(()=>{
    const refresh=()=>{if(!document.hidden)profile.reload()}
    const timer=setInterval(refresh,60000)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}
  },[profile.reload]);

  if (appMode && tab === 'today' && p) {
    return <DoctorHome p={profile.error?{...p,verifiedTokenSales:undefined}:p} onNavigate={setTab} />;
  }

  return (
    <Container className={appMode ? 'py-4' : 'py-8'}>
      {!appMode && <PageHeader action={p?<TokenSales value={profile.error?undefined:p.verifiedTokenSales}/>:profile.error?<Button onClick={profile.reload}>Retry profile</Button>:<Spinner/>} title={p ? `Dr. ${p.fullName.replace(/^dr\.?\s*/i, '')}` : 'Doctor dashboard'} subtitle="Manage your schedule, patients and prescriptions." />}
      {p && !p.verified && (
        <div className="mb-6"><Alert kind="info">{p.rejected ? 'Your registration was not approved. Please contact support.' : 'Your account is awaiting verification by the SehatSlot team. You can complete your profile now; scheduling and prescriptions unlock once you are verified, and your profile is hidden from patients until then.'}</Alert></div>
      )}
      {p && !appMode && (
        <div className="card mb-6 flex flex-wrap items-center gap-4 p-5">
          <Avatar src={p.profilePicture} name={p.fullName} size={56} />
          <div className="min-w-0 flex-1"><div className="font-bold">{p.specialization}</div><div className="text-sm text-ink-500">{p.qualifications}</div></div>
          <div className="rounded-xl bg-sehat-50 px-4 py-2 text-center"><div className="text-xs text-ink-500">Doctor ID</div><div className="font-mono font-bold text-sehat-800">{p.doctorCode}</div></div>
          <Badge status={p.verified ? 'approved' : 'pending'}>{p.verified ? 'Verified' : 'Pending verification'}</Badge>
        </div>
      )}
      {!appMode && (
        <Tabs<Tab> value={tab} onChange={setTab} tabs={[
          { id: 'today', label: 'Today', icon: <CalendarDays className="h-4 w-4" /> },
          { id: 'queue', label: 'Live queue', icon: <Radio className="h-4 w-4" /> },
          { id: 'appointments', label: 'Appointments', icon: <ClipboardList className="h-4 w-4" /> },
          { id: 'chat', label: 'Chat', icon: <MessageSquare className="h-4 w-4" /> },
          { id: 'schedule', label: 'Schedule', icon: <CalendarClock className="h-4 w-4" /> },
          { id: 'hospitals', label: 'Hospitals', icon: <Hospital className="h-4 w-4" /> },
          { id: 'prescriptions', label: 'Prescriptions', icon: <Pill className="h-4 w-4" /> },
          { id: 'featured', label: 'Featured', icon: <Star className="h-4 w-4" /> },
          { id: 'profile', label: 'Profile', icon: <UserRound className="h-4 w-4" /> },
        ]} />
      )}
      <div className={appMode ? '' : 'mt-5'}>
        {tab === 'featured' && (profile.loading ? <Spinner/> : profile.error || !p ? <Button onClick={profile.reload}>Retry profile</Button> : <ApplyFeatured profile={p} reload={profile.reload}/> )}
        {tab === 'today' && <DoctorToday />}
        {tab === 'queue' && <QueueConsole />}
        {tab === 'appointments' && <Appointments appMode={appMode} />}
        {tab === 'chat' && <DoctorChats />}
        {tab === 'schedule' && <Schedule />}
        {tab === 'hospitals' && <Hospitals />}
        {tab === 'prescriptions' && <Prescriptions />}
        {tab === 'profile' && p && (
          <div className="space-y-4">
            {appMode && (
              <div className="grid grid-cols-3 gap-2">
                <button onClick={() => setTab('hospitals')} className="card flex flex-col items-center gap-1 p-3 text-center text-xs font-semibold"><Hospital className="h-5 w-5 text-sehat-700" />Hospitals</button>
                <button onClick={() => setTab('prescriptions')} className="card flex flex-col items-center gap-1 p-3 text-center text-xs font-semibold"><Pill className="h-5 w-5 text-sehat-700" />Prescriptions</button>
                <button onClick={() => setTab('queue')} className="card flex flex-col items-center gap-1 p-3 text-center text-xs font-semibold"><Radio className="h-5 w-5 text-sehat-700" />Live queue</button>
              </div>
            )}
            <ProfileForm p={p} onSaved={profile.reload} />
          </div>
        )}
      </div>
    </Container>
  );
}

function DoctorHome({ p, onNavigate }: { p: any; onNavigate: (t: Tab) => void }) {
  return (
    <div>
      <HeroHeader name={p.fullName.replace(/^dr\.?\s*/i, 'Dr. ')} idLabel="Doctor ID" idValue={p.doctorCode} photo={p.profilePicture}
        summary={<TokenSales value={p.verifiedTokenSales}/>}
        extra={!p.verified ? <Badge status="pending">Awaiting verification</Badge> : undefined} />
      <div className="space-y-4 p-4">
        <DoctorToday />
        <section className="grid grid-cols-3 gap-3">
          <HomeTile icon={Radio} label="Live queue" hint="Right now" tone="green" onClick={() => onNavigate('queue')} />
          <HomeTile icon={ClipboardList} label="Patients" hint="Appointments" tone="light" onClick={() => onNavigate('appointments')} />
          <HomeTile icon={MessageSquare} label="Chat" hint="Your patients" tone="light" onClick={() => onNavigate('chat')} />
          <HomeTile icon={CalendarClock} label="Schedule" hint="Timings" tone="light" onClick={() => onNavigate('schedule')} />
          <HomeTile icon={Hospital} label="Hospitals" hint="Where you work" tone="light" onClick={() => onNavigate('hospitals')} />
          <HomeTile icon={Star} label="Featured" hint="PMDC review" tone="light" onClick={() => onNavigate('featured')} />
          <HomeTile icon={Pill} label="Prescriptions" hint="Written" tone="light" onClick={() => onNavigate('prescriptions')} />
        </section>
      </div>
    </div>
  );
}

function AppointmentCard({ a, scope, onAccept, onPrescribe }: { a: any; scope: 'upcoming' | 'history'; onAccept: (id: number) => void; onPrescribe: (a: any) => void }) {
  return (
    <div className="card space-y-2.5 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-bold">{a.patientName}</div>
          <div className="font-mono text-xs text-ink-500">{a.patientCode}{a.age != null && ` · ${a.age} yrs`}</div>
        </div>
        <Badge status={a.status} />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-500">
        <span className="font-semibold text-ink-700">{fmtDate(a.date)} · {fmtTime(a.time)}{a.endTime ? `–${fmtTime(a.endTime)}` : ''}</span>
        <span>{a.hospitalName}</span>
      </div>
      <RefChips items={[{ label: 'Booking Ref', value: a.bookingCode }, { label: 'Status', value: a.doctorAccepted ? 'Accepted' : undefined }]} />
      <div className="flex flex-wrap gap-2 pt-1">
        {scope === 'upcoming' && !a.doctorAccepted && <Button className="!px-3 !py-1.5" onClick={() => onAccept(a.id)}><Check className="h-4 w-4" /> Accept</Button>}
        <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => onPrescribe({ patientCode: a.patientCode, appointmentId: a.id })}><Pill className="h-4 w-4" /> Prescribe</Button>
      </div>
    </div>
  );
}

function Appointments({ appMode }: { appMode?: boolean }) {
  const [scope, setScope] = useState<'upcoming' | 'history'>('upcoming');
  const { data, loading, error, reload } = useLoad(() => api.get<{ appointments: any[] }>(`/doctor/appointments?scope=${scope}`), [scope]);
  const [err, setErr] = useState('');
  const [rx, setRx] = useState<any | null>(null);
  const accept = async (id: number) => { setErr(''); try { await api.post(`/doctor/appointments/${id}/accept`); reload(); } catch (e: any) { setErr(e.message); } };
  const scopeSwitch = <div className="flex gap-1 rounded-xl bg-gray-100 p-1">{(['upcoming', 'history'] as const).map((s) => <button key={s} onClick={() => setScope(s)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold capitalize ${scope === s ? 'bg-white text-sehat-700 shadow-sm' : 'text-ink-500'}`}>{s}</button>)}</div>;

  if (appMode) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold">{scope === 'upcoming' ? 'Upcoming' : 'History'}</h2>{scopeSwitch}</div>
        {err && <Alert>{err}</Alert>}
        {loading ? <Spinner /> : error ? <Alert>{error}</Alert> : data!.appointments.length === 0 ? <div className="card"><Empty icon={<ClipboardList className="h-8 w-8" />} title="No appointments" hint="Paid bookings appear here." /></div> : (
          data!.appointments.map((a) => <AppointmentCard key={a.id} a={a} scope={scope} onAccept={accept} onPrescribe={setRx} />)
        )}
        {rx && <PrescriptionModal initial={rx} onClose={() => setRx(null)} />}
      </div>
    );
  }
  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-5">
        <h2 className="text-lg font-bold">{scope === 'upcoming' ? 'Upcoming patient bookings' : 'Appointment history'}</h2>
        {scopeSwitch}
      </div>
      {err && <div className="p-4"><Alert>{err}</Alert></div>}
      {loading ? <Spinner /> : error ? <div className="p-4"><Alert>{error}</Alert></div> : data!.appointments.length === 0 ? <Empty icon={<ClipboardList className="h-8 w-8" />} title="No appointments" hint="Paid bookings appear here." /> : (
        <Table head={['When', 'Patient', 'Hospital', 'Status', '']}>
          {data!.appointments.map((a) => (
            <tr key={a.id}>
              <td className="td whitespace-nowrap font-semibold">{fmtDate(a.date)}<div className="text-xs font-normal text-ink-500">{fmtTime(a.time)}{a.endTime ? ` – ${fmtTime(a.endTime)}` : ''}</div></td>
              <td className="td"><div className="font-semibold">{a.patientName}</div><div className="font-mono text-xs text-ink-500">{a.patientCode}{a.age != null && ` · ${a.age} yrs`}</div>{a.bookingCode && <div className="font-mono text-xs text-sehat-700">{a.bookingCode}</div>}</td>
              <td className="td">{a.hospitalName}</td>
              <td className="td"><Badge status={a.status} />{a.doctorAccepted && <div className="mt-1 text-xs text-sehat-700">Accepted</div>}</td>
              <td className="td"><div className="flex flex-wrap gap-2">
                {scope === 'upcoming' && !a.doctorAccepted && <Button className="!px-3 !py-1.5" onClick={() => accept(a.id)}><Check className="h-4 w-4" /> Accept</Button>}
                <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setRx({ patientCode: a.patientCode, appointmentId: a.id })}><Pill className="h-4 w-4" /> Prescribe</Button>
              </div></td>
            </tr>
          ))}
        </Table>
      )}
      {rx && <PrescriptionModal initial={rx} onClose={() => setRx(null)} />}
    </div>
  );
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
interface Brk { startTime: string; endTime: string; label?: string }
/** Mirrors the server's slot generator so the doctor sees the real slot count before saving. */
function countSlots(start: string, end: string, dur: number, breaks: Brk[]) {
  if (!start || !end || !dur || toMin(end) <= toMin(start)) return 0;
  let n = 0;
  for (let t = toMin(start); t + dur <= toMin(end); t += dur) {
    if (!breaks.some((b) => b.startTime && b.endTime && t < toMin(b.endTime) && t + dur > toMin(b.startTime))) n++;
  }
  return n;
}
const DURATIONS = [5, 10, 15, 20, 30, 45, 60, 90, 120];

function ScheduleForm({ mine, initial, onSaved, onCancel }: { mine: any[]; initial?: any; onSaved: () => void; onCancel?: () => void }) {
  const editing = !!initial;
  const [f, setF] = useState({
    hospitalId: String(initial?.hospitalId ?? mine[0]?.id ?? ''), dayOfWeek: String(initial?.dayOfWeek ?? 1),
    startTime: initial?.startTime ?? '09:00', endTime: initial?.endTime ?? '13:00', slotMinutes: String(initial?.slotMinutes ?? 15), maxTokens: String(initial?.maxTokens ?? 12),
  });
  const [breaks, setBreaks] = useState<Brk[]>(initial?.breaks ?? []);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const slots = countSlots(f.startTime, f.endTime, Number(f.slotMinutes), breaks);
  const setBrk = (i: number, k: keyof Brk, v: string) => setBreaks(breaks.map((b, x) => (x === i ? { ...b, [k]: v } : b)));

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const body = { ...f, hospitalId: f.hospitalId || mine[0]?.id, breaks: breaks.filter((b) => b.startTime && b.endTime) };
      if (editing) await api.put(`/doctor/schedules/${initial.id}`, body); else await api.post('/doctor/schedules', body);
      onSaved();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {!editing && mine.length === 0 && <Alert kind="info">Add a hospital or clinic first (Hospitals tab).</Alert>}
      {!editing && <Field label="Hospital / clinic"><Select value={f.hospitalId} onChange={(e) => setF({ ...f, hospitalId: e.target.value })}>{mine.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</Select></Field>}
      {!editing && <Field label="Day"><Select value={f.dayOfWeek} onChange={(e) => setF({ ...f, dayOfWeek: e.target.value })}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</Select></Field>}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Working from"><Input type="time" required value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.target.value })} /></Field>
        <Field label="Working until"><Input type="time" required value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.target.value })} /></Field>
        <Field label="Consultation duration"><Select value={f.slotMinutes} onChange={(e) => setF({ ...f, slotMinutes: e.target.value })}>{DURATIONS.map((d) => <option key={d} value={d}>{d} minutes</option>)}</Select></Field>
        <Field label="Daily patient capacity" hint={`${slots} slots fit these hours`}><Input type="number" min={1} max={200} required value={f.maxTokens} onChange={(e) => setF({ ...f, maxTokens: e.target.value })} /></Field>
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between"><span className="label !mb-0">Break times</span><button type="button" className="text-sm font-semibold text-sehat-700" disabled={breaks.length >= 6} onClick={() => setBreaks([...breaks, { startTime: '13:00', endTime: '14:00' }])}>+ Add break</button></div>
        {breaks.length === 0 && <p className="text-sm text-ink-500">No breaks. Slots run continuously.</p>}
        <div className="space-y-2">
          {breaks.map((b, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input type="time" aria-label="Break start" value={b.startTime} onChange={(e) => setBrk(i, 'startTime', e.target.value)} />
              <span className="text-ink-500">to</span>
              <Input type="time" aria-label="Break end" value={b.endTime} onChange={(e) => setBrk(i, 'endTime', e.target.value)} />
              <button type="button" className="rounded-lg p-2 text-red-600 hover:bg-red-50" aria-label="Remove break" onClick={() => setBreaks(breaks.filter((_, x) => x !== i))}><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
      </div>
      {Number(f.maxTokens) > slots && <Alert kind="info">Capacity is higher than the {slots} slots available — it must be {slots} or fewer.</Alert>}
      {err && <Alert>{err}</Alert>}
      <div className="flex gap-3">
        <Button loading={busy} disabled={!editing && mine.length === 0} className="flex-1">{editing ? 'Save changes' : <><Plus className="h-4 w-4" /> Add timing</>}</Button>
        {onCancel && <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>}
      </div>
      {editing && <p className="text-xs text-ink-500">If patients already hold upcoming bookings in this timing, only the daily capacity can be changed.</p>}
    </form>
  );
}

function TimeOff({ mine }: { mine: any[] }) {
  const ex = useLoad(() => api.get<{ exceptions: any[] }>('/doctor/exceptions'));
  const [f, setF] = useState({ date: '', hospitalId: '', startTime: '', endTime: '', reason: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      await api.post('/doctor/exceptions', { date: f.date, hospitalId: f.hospitalId || null, startTime: f.startTime || null, endTime: f.endTime || null, reason: f.reason });
      setF({ ...f, date: '', startTime: '', endTime: '', reason: '' }); ex.reload();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  const del = async (id: number) => { try { await api.del(`/doctor/exceptions/${id}`); ex.reload(); } catch (x: any) { setErr(x.message); } };
  return (
    <div className="card lg:col-span-3">
      <div className="border-b border-gray-100 p-5"><h2 className="text-lg font-bold">Time off &amp; blocked slots</h2><p className="text-sm text-ink-500">Block a whole day or a time range (leave times empty for the whole day). Days that already have bookings cannot be blocked.</p></div>
      <form onSubmit={add} className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2 lg:grid-cols-6">
        <Field label="Date"><Input type="date" required min={karachiDate(0)} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Hospital"><Select value={f.hospitalId} onChange={(e) => setF({ ...f, hospitalId: e.target.value })}><option value="">All hospitals</option>{mine.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</Select></Field>
        <Field label="From (optional)"><Input type="time" value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.target.value })} /></Field>
        <Field label="To (optional)"><Input type="time" value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.target.value })} /></Field>
        <Field label="Reason"><Input maxLength={120} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
        <div className="flex items-end"><Button loading={busy} className="w-full">Block</Button></div>
      </form>
      {err && <div className="px-5 pb-4"><Alert>{err}</Alert></div>}
      {ex.data && ex.data.exceptions.length > 0 && (
        <Table head={['Date', 'Hospital', 'Time', 'Reason', '']}>
          {ex.data.exceptions.map((x) => (
            <tr key={x.id}><td className="td font-semibold">{fmtDate(x.date)}</td><td className="td">{x.hospitalName || 'All'}</td><td className="td">{x.startTime ? `${fmtTime(x.startTime)} - ${fmtTime(x.endTime)}` : 'Whole day'}</td><td className="td text-ink-500">{x.reason || '-'}</td>
              <td className="td"><button className="rounded-lg p-2 text-red-600 hover:bg-red-50" aria-label="Remove time off" onClick={() => del(x.id)}><Trash2 className="h-4 w-4" /></button></td></tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function Schedule() {
  const sched = useLoad(() => api.get<{ schedules: any[] }>('/doctor/schedules'));
  const hosp = useLoad(() => api.get<{ mine: any[] }>('/doctor/hospitals'));
  const [editing, setEditing] = useState<any | null>(null);
  const [err, setErr] = useState('');
  const mine = hosp.data?.mine.filter((h) => h.approved) || [];
  const remove = async (id: number) => { setErr(''); try { await api.del(`/doctor/schedules/${id}`); sched.reload(); } catch (x: any) { setErr(x.message); } };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="card space-y-4 p-6">
        <h2 className="text-lg font-bold">Add availability</h2>
        <ScheduleForm key={sched.data?.schedules.length} mine={mine} onSaved={sched.reload} />
      </div>
      <div className="card lg:col-span-2">
        <div className="border-b border-gray-100 p-5"><h2 className="text-lg font-bold">Weekly schedule</h2><p className="text-sm text-ink-500">Patients book exact slots generated from these timings. Token validity (1–2 hours) is a separate platform rule.</p></div>
        {err && <div className="p-4"><Alert>{err}</Alert></div>}
        {sched.loading ? <Spinner /> : sched.data!.schedules.length === 0 ? <Empty icon={<CalendarClock className="h-8 w-8" />} title="No timings yet" hint="Add your available days and hours so patients can book appointments." /> : (
          <Table head={['Day', 'Hours', 'Hospital', 'Slots', '']}>
            {sched.data!.schedules.map((s) => (
              <tr key={s.id}><td className="td font-semibold">{DAYS[s.dayOfWeek]}</td><td className="td whitespace-nowrap">{fmtTime(s.startTime)} - {fmtTime(s.endTime)}{s.breaks.length > 0 && <div className="text-xs text-ink-500">Break {s.breaks.map((b: Brk) => `${fmtTime(b.startTime)}–${fmtTime(b.endTime)}`).join(', ')}</div>}</td><td className="td">{s.hospitalName}</td><td className="td text-xs text-ink-500">{s.slotMinutes} min each · up to {s.maxTokens} patients</td>
                <td className="td whitespace-nowrap"><button className="rounded-lg p-2 text-sehat-700 hover:bg-sehat-50" aria-label="Edit timing" onClick={() => setEditing(s)}><Pencil className="h-4 w-4" /></button><button className="rounded-lg p-2 text-red-600 hover:bg-red-50" aria-label="Remove timing" onClick={() => remove(s.id)}><Trash2 className="h-4 w-4" /></button></td></tr>
            ))}
          </Table>
        )}
      </div>
      <TimeOff mine={mine} />
      {editing && <Modal title={`Edit ${DAYS[editing.dayOfWeek]} · ${editing.hospitalName}`} onClose={() => setEditing(null)} wide><ScheduleForm mine={mine} initial={editing} onSaved={() => { setEditing(null); sched.reload(); }} onCancel={() => setEditing(null)} /></Modal>}
    </div>
  );
}

function Hospitals() {
  const { data, loading, reload } = useLoad(() => api.get<{ mine: any[]; all: any[] }>('/doctor/hospitals'));
  const [sel, setSel] = useState('');
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState('');
  const link = async () => { setErr(''); try { await api.post('/doctor/hospitals/link', { hospitalId: sel }); setSel(''); reload(); } catch (e: any) { setErr(e.message); } };
  const unlink = async (id: number) => { setErr(''); try { await api.del(`/doctor/hospitals/${id}`); reload(); } catch (e: any) { setErr(e.message); } };
  if (loading) return <Spinner />;
  const free = data!.all.filter((h) => !data!.mine.some((m) => m.id === h.id));
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="card space-y-4 p-6">
        <h2 className="text-lg font-bold">Add hospital</h2>
        <Field label="Choose an existing hospital"><Select value={sel} onChange={(e) => setSel(e.target.value)}><option value="">Select…</option>{free.map((h) => <option key={h.id} value={h.id}>{h.name} ({h.location})</option>)}</Select></Field>
        <Button disabled={!sel} onClick={link} className="w-full">Link to my profile</Button>
        <div className="border-t border-gray-100 pt-4"><p className="mb-2 text-sm text-ink-500">Hospital not listed?</p><Button variant="secondary" className="w-full" onClick={() => setAdding(true)}>Submit a new hospital</Button></div>
        {err && <Alert>{err}</Alert>}
      </div>
      <div className="card lg:col-span-2">
        <div className="border-b border-gray-100 p-5"><h2 className="text-lg font-bold">My hospitals</h2></div>
        {data!.mine.length === 0 ? <Empty title="No hospitals linked" hint="Link the hospitals where you practice." /> : (
          <Table head={['Hospital', 'Type', 'Location', 'Fee', 'Status', '']}>
            {data!.mine.map((h) => (
              <tr key={h.id}><td className="td font-semibold">{h.name}</td><td className="td"><Badge status={h.type} /></td><td className="td">{h.location}</td><td className="td"><FeeCell h={h} onSaved={reload} /></td><td className="td"><Badge status={h.approved ? 'approved' : 'pending'}>{h.approved ? 'Live' : 'Awaiting approval'}</Badge></td>
                <td className="td"><button className="rounded-lg p-2 text-red-600 hover:bg-red-50" aria-label="Unlink hospital" onClick={() => unlink(h.id)}><Trash2 className="h-4 w-4" /></button></td></tr>
            ))}
          </Table>
        )}
      </div>
      {adding && <NewHospital onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload(); }} />}
    </div>
  );
}

function PricePreview({base}:{base:number}){
  if(!Number.isInteger(base)||base<0||base>100000)return null
  const charge=Math.round(base*30/100)
  return <div className="mt-2 text-xs text-sehat-800">Online price <b>Rs {(base+charge).toLocaleString('en-PK')}</b> incl. Rs {charge} platform fee (30%) before discounts</div>
}

function FeeCell({ h, onSaved }: { h: any; onSaved: () => void }) {
  const [v, setV] = useState(h.fee == null ? '' : String(h.fee));
  const [err, setErr] = useState('');
  const save = async () => {
    const next = v.trim() === '' ? null : Number(v);
    if (next === (h.fee ?? null)) return;
    setErr('');
    try { await api.put(`/doctor/hospitals/${h.id}/fee`, { fee: next }); onSaved(); } catch (e: any) { setErr(e.message); }
  };
  return (
    <div>
      <input className="input !w-28 !py-1.5" type="number" min={0} max={100000} placeholder={String(h.effectiveFee)} value={v} onChange={(e) => setV(e.target.value)} onBlur={save} aria-label={`Fee at ${h.name}`} />
      <div className="mt-0.5 text-xs text-ink-500">{h.fee == null ? 'Using your base fee' : 'Custom fee'}</div>
      {(v!==''||h.fee==null)&&<PricePreview base={v===''?h.effectiveFee:Number(v)}/>}
      {err && <div className="text-xs text-red-700">{err}</div>}
    </div>
  );
}

function NewHospital({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState<Record<string, string>>({ type: 'private' });
  const [img, setImg] = useState<File | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<any>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api.post('/doctor/hospitals', toForm({ ...f, image: img })); onDone(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="Submit a new hospital" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Alert kind="info">New hospitals go live after founder approval.</Alert>
        <Field label="Hospital name"><Input required minLength={3} onChange={set('name')} /></Field>
        <Field label="Type"><Select value={f.type} onChange={set('type')}><option value="private">Private hospital</option><option value="clinic">Clinic</option></Select></Field>
        <Field label="Area / location (e.g. Gulshan-e-Iqbal)"><Input required onChange={set('location')} /></Field>
        <Field label="Address"><Input onChange={set('address')} /></Field>
        <Field label="Phone"><Input onChange={set('phone')} /></Field>
        <Field label="Details"><Textarea onChange={set('details')} /></Field>
        <Field label="Hospital image"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setImg(e.target.files?.[0] || null)} className="block w-full text-sm" /></Field>
        {err && <Alert>{err}</Alert>}
        <Button loading={busy} className="w-full">Submit hospital</Button>
      </form>
    </Modal>
  );
}

function Prescriptions() {
  const { data, loading, error, reload } = useLoad(() => api.get<{ prescriptions: any[] }>('/doctor/prescriptions'));
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-6">
      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-5">
          <div><h2 className="text-lg font-bold">Digital prescriptions</h2><p className="text-sm text-ink-500">Search a patient by Patient ID and send a prescription to their dashboard.</p></div>
          <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> New prescription</Button>
        </div>
        {loading ? <Spinner /> : error ? <div className="p-4"><Alert>{error}</Alert></div> : data!.prescriptions.length === 0 ? <Empty icon={<Pill className="h-8 w-8" />} title="No prescriptions written yet" /> : (
          <Table head={['Date', 'Patient', 'Patient ID', 'Medicines']}>
            {data!.prescriptions.map((r) => <tr key={r.id}><td className="td text-xs">{fmtDateTime(r.createdAt)}</td><td className="td font-semibold">{r.patientName}</td><td className="td font-mono text-xs">{r.patientCode}</td><td className="td">{r.itemCount}</td></tr>)}
          </Table>
        )}
      </div>
      {open && <PrescriptionModal initial={{}} onClose={() => { setOpen(false); reload(); }} />}
    </div>
  );
}

interface Item { medicine: string; dosage: string; instructions: string; duration: string }
const blank = (): Item => ({ medicine: '', dosage: '', instructions: '', duration: '' });

function PrescriptionModal({ initial, onClose }: { initial: { patientCode?: string; appointmentId?: number }; onClose: () => void }) {
  const [code, setCode] = useState(initial.patientCode || '');
  const [patient, setPatient] = useState<any | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [items, setItems] = useState<Item[]>([blank()]);
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const find = async (c = code) => {
    setErr(''); setPatient(null);
    try { const r = await api.get<{ patient: any; prescriptions: any[] }>(`/doctor/patients/lookup?code=${encodeURIComponent(c.trim())}`); setPatient(r.patient); setHistory(r.prescriptions); }
    catch (e: any) { setErr(e.message); }
  };
  useState(() => { if (initial.patientCode) find(initial.patientCode); });

  const setItem = (i: number, k: keyof Item, v: string) => setItems(items.map((it, idx) => (idx === i ? { ...it, [k]: v } : it)));
  const send = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api.post('/doctor/prescriptions', { patientCode: patient.patientCode, appointmentId: initial.appointmentId, notes, items }); setSent(true); }
    catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <Modal title="Write prescription" onClose={onClose} wide>
      {sent ? (
        <div className="space-y-4 text-center"><Alert kind="success">Prescription sent to {patient.fullName}'s dashboard.</Alert><Button onClick={onClose}>Done</Button></div>
      ) : (
        <div className="space-y-5">
          <form onSubmit={(e) => { e.preventDefault(); find(); }} className="flex items-end gap-2">
            <div className="flex-1"><Field label="Patient ID"><Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="SP-P-123456" className="font-mono" /></Field></div>
            <Button variant="secondary" className="mb-px"><Search className="h-4 w-4" /> Find</Button>
          </form>
          {err && <Alert>{err}</Alert>}
          {patient && (
            <>
              <div className="flex items-center gap-3 rounded-xl bg-sehat-50 p-3"><Avatar src={patient.profilePicture} name={patient.fullName} size={44} /><div><div className="font-bold">{patient.fullName}</div><div className="text-sm text-ink-500">{patient.patientCode}{patient.age != null && ` · ${patient.age} years`}</div></div></div>
              {history.length > 0 && <p className="text-xs text-ink-500">You previously prescribed to this patient {history.length} time{history.length > 1 ? 's' : ''}; latest on {fmtDateTime(history[0].createdAt)}.</p>}
              <form onSubmit={send} className="space-y-4">
                {items.map((it, i) => (
                  <fieldset key={i} className="space-y-3 rounded-xl border border-gray-200 p-4">
                    <div className="flex items-center justify-between"><legend className="text-sm font-bold">Medicine {i + 1}</legend>{items.length > 1 && <button type="button" className="text-red-600" aria-label="Remove medicine" onClick={() => setItems(items.filter((_, x) => x !== i))}><Trash2 className="h-4 w-4" /></button>}</div>
                    <Input required placeholder="Medicine name" value={it.medicine} onChange={(e) => setItem(i, 'medicine', e.target.value)} aria-label="Medicine name" />
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Input required placeholder="Dosage (e.g. 1 tablet twice daily)" value={it.dosage} onChange={(e) => setItem(i, 'dosage', e.target.value)} aria-label="Dosage" />
                      <Input required placeholder="Duration (e.g. 5 days)" value={it.duration} onChange={(e) => setItem(i, 'duration', e.target.value)} aria-label="Duration" />
                    </div>
                    <Input placeholder="Instructions (e.g. after meals)" value={it.instructions} onChange={(e) => setItem(i, 'instructions', e.target.value)} aria-label="Instructions" />
                  </fieldset>
                ))}
                <Button type="button" variant="secondary" onClick={() => setItems([...items, blank()])}><Plus className="h-4 w-4" /> Add medicine</Button>
                <Field label="Notes for the patient (optional)"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} /></Field>
                <Button loading={busy} className="w-full">Send to patient dashboard</Button>
              </form>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

function ProfileForm({ p, onSaved }: { p: any; onSaved: () => void }) {
  const { refresh } = useAuth();
  const [f, setF] = useState({ fullName: p.fullName, specialization: p.specialization, qualifications: p.qualifications, experienceYears: String(p.experienceYears), consultationFee: String(p.consultationFee), bio: p.bio || '', isSurgeon: String(p.isSurgeon), affiliation: p.affiliation || '' });
  const [pic, setPic] = useState<File | null>(null);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<any>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(''); setMsg('');
    try { await api.put('/doctor/profile', toForm({ ...f, profilePicture: pic })); setMsg('Profile updated'); onSaved(); refresh(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="card max-w-2xl space-y-4 p-6">
      {msg && <Alert kind="success">{msg}</Alert>}{err && <Alert>{err}</Alert>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Full name"><Input required value={f.fullName} onChange={set('fullName')} /></Field>
        <Field label="Specialization"><Input required value={f.specialization} onChange={set('specialization')} /></Field>
        <Field label="Qualifications"><Input required value={f.qualifications} onChange={set('qualifications')} /></Field>
        <Field label="Years of experience"><Input type="number" min={0} max={70} required value={f.experienceYears} onChange={set('experienceYears')} /></Field>
        <Field label="Your base token price (Rs)"><Input type="number" min={0} max={100000} required value={f.consultationFee} onChange={set('consultationFee')} /><PricePreview base={Number(f.consultationFee)}/></Field>
        <Field label="Are you a surgeon?"><Select value={f.isSurgeon} onChange={set('isSurgeon')}><option value="false">No</option><option value="true">Yes</option></Select></Field>
      </div>
      <Field label="Hospital affiliation (text)"><Input value={f.affiliation} onChange={set('affiliation')} /></Field>
      <Field label="About you"><Textarea value={f.bio} maxLength={1500} onChange={set('bio')} /></Field>
      <Field label="Profile picture"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPic(e.target.files?.[0] || null)} className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-sehat-50 file:px-3 file:py-2 file:font-semibold file:text-sehat-700" /></Field>
      <Button loading={busy}>Save profile</Button>
    </form>
  );
}
