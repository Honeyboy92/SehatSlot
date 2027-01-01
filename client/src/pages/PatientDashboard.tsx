import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LifeBuoy, Radio, CalendarCheck, CreditCard, Crown, Download, FileText, MessageSquare, Pill, QrCode, RotateCcw, UserRound, Upload } from 'lucide-react';
import { api, toForm } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Container } from '../components/Layout';
import { PatientRefunds, PatientSupport } from '../components/PatientSupport';
import { PatientChats } from '../components/ChatList';
import { TokenCard } from '../components/TokenCard';
import { QueueStatusBadge, QueueTracker, Tracker } from '../components/QueueTracker';
import { usePoll } from '../lib/poll';
import { useIsAppMode } from '../lib/appMode';
import { RefChips } from '../components/RefChips';
import { HeroHeader } from '../components/HeroHeader';
import { HomeTile } from '../components/HomeTile';
import { Alert, Avatar, Badge, Button, Empty, Field, Input, Modal, PageHeader, Select, Spinner, Table, Tabs, useLoad } from '../components/ui';
import { karachiDate, fmtDate, fmtDateTime, fmtRange, fmtTime, rs } from '../lib/format';

type Tab = 'home' | 'support' | 'queue' | 'appointments' | 'payments' | 'refunds' | 'prescriptions' | 'subscription' | 'profile' | 'chat';

export default function PatientDashboard() {
  const appMode = useIsAppMode();
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') as Tab) || (appMode ? 'home' : 'appointments');
  const setTab = (t: Tab) => setSp({ tab: t }, { replace: true });
  const profile = useLoad(() => api.get<{ profile: any; subscription: any }>('/patient/profile'));
  const p = profile.data?.profile;

  if (!p && !profile.loading && appMode && tab === 'home') return (
    <div className="card m-4 p-5"><p role="alert">{profile.error || 'Patient profile unavailable.'}</p>
      <button className="btn-secondary mt-4" onClick={profile.reload}>Retry</button></div>
  );
  if (appMode && tab === 'home') {
    return <PatientHome profile={p} subscription={profile.data?.subscription} onNavigate={setTab} />;
  }

  return (
    <Container className={appMode ? 'py-4' : 'py-8'}>
      {!appMode && (
        <>
          <PageHeader title={p ? `Hello, ${p.fullName.split(' ')[0]}` : 'Patient portal'} subtitle="Manage your appointments, tokens, payments and prescriptions." action={<Link to="/doctors" className="btn-primary">Book new appointment</Link>} />
          {p && (
            <div className="card mb-6 flex flex-wrap items-center gap-4 p-5">
              <Avatar src={p.profilePicture} name={p.fullName} size={56} />
              <div className="min-w-0 flex-1"><div className="font-bold">{p.fullName}</div><div className="text-sm text-ink-500">{p.email}</div></div>
              <div className="rounded-xl bg-sehat-50 px-4 py-2 text-center"><div className="text-xs text-ink-500">Patient ID</div><div className="font-mono font-bold text-sehat-800">{p.patientCode}</div></div>
              <div className="rounded-xl bg-amber-50 px-4 py-2 text-center"><div className="text-xs text-ink-500">Plan</div><div className="font-bold text-amber-800">{profile.data?.subscription ? profile.data.subscription.plan : 'None'}</div></div>
            </div>
          )}
          <Tabs<Tab> value={tab} onChange={setTab} tabs={[
            { id: 'queue', label: 'Live queue', icon: <Radio className="h-4 w-4" /> },
            { id: 'appointments', label: 'Appointments', icon: <CalendarCheck className="h-4 w-4" /> },
            { id: 'payments', label: 'Payments', icon: <CreditCard className="h-4 w-4" /> },
            { id: 'refunds', label: 'Refunds', icon: <RotateCcw className="h-4 w-4" /> },
            { id: 'support', label: 'Contact us', icon: <LifeBuoy className="h-4 w-4" /> },
            { id: 'prescriptions', label: 'Prescriptions', icon: <Pill className="h-4 w-4" /> },
            { id: 'subscription', label: 'Subscription', icon: <Crown className="h-4 w-4" /> },
            { id: 'profile', label: 'Profile', icon: <UserRound className="h-4 w-4" /> },
          ]} />
        </>
      )}
      <div className={appMode ? '' : 'mt-5'}>
        {tab === 'queue' && <LiveQueue />}
        {tab === 'appointments' && <Appointments paid={sp.get('paid') === '1'} appMode={appMode} />}
        {tab === 'payments' && <Payments />}
        {tab === 'refunds' && (appMode ? <div className="space-y-6"><PatientRefunds /><div><h2 className="mb-2 text-base font-bold">Contact us</h2><PatientSupport /></div></div> : <PatientRefunds />)}
        {tab === 'support' && <PatientSupport />}
        {tab === 'chat' && <PatientChats />}
        {tab === 'prescriptions' && <Prescriptions />}
        {tab === 'subscription' && <Subscription initialPlan={sp.get('plan')} onChange={profile.reload} />}
        {tab === 'profile' && p && <ProfileForm p={p} onSaved={profile.reload} />}
      </div>
    </Container>
  );
}

function PatientHome({ profile: p, subscription, onNavigate }: { profile: any; subscription: any; onNavigate: (t: Tab) => void }) {
  const live = usePoll(() => api.get<{ today: string; items: Tracker[]; upcomingLater: number }>('/patient/queue'), 15000);
  const visits = useLoad(() => api.get<{appointments: {id:number;date:string;time:string;endTime:string;status:string;doctorName:string;hospitalName:string}[]}>('/patient/appointments'));
  const todayKey = karachiDate();
  const next = visits.data?.appointments.filter(a=>a.status==='confirmed' && a.date>todayKey)
    .sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))[0];
  if (!p) return <Spinner />;
  const today = live.data?.items ?? [];
  return (
    <div>
      <HeroHeader name={p.fullName} idLabel="Patient ID" idValue={p.patientCode} photo={p.profilePicture}
        extra={<RefChips items={[{ label: 'Plan', value: subscription?.plan || 'None' }]} />} />
      <div className="space-y-4 p-4">
        {today.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-base font-bold">Today - Live queue</h2>
            {today.map((t) => (
              <div key={t.appointmentId} className="card space-y-2 p-4">
                <div className="flex items-center justify-between text-sm font-semibold"><span>{t.hospitalName}</span><Link to="/patient?tab=appointments" className="text-sehat-700 underline">Details</Link></div>
                <QueueTracker t={t} fetchedAt={live.fetchedAt} />
              </div>
            ))}
          </section>
        )}
        {next && <section className="card p-4">
          <h2 className="font-bold">Next confirmed visit</h2>
          <p className="mt-2 font-semibold">{next.doctorName}</p>
          <p className="text-sm">{next.hospitalName}</p>
          <p className="my-2 text-sm">{fmtDate(next.date)} · {fmtRange(next.time,next.endTime)}</p>
          <Link className="btn-secondary" to={`/booking/${next.id}`}>View appointment</Link>
        </section>}
        <Link className="btn-primary w-full" to="/doctors"><CalendarCheck size={18}/> Book an appointment</Link>
        <section className="grid grid-cols-2 gap-3">
          <HomeTile icon={CalendarCheck} label="Bookings" hint="QR & queue" tone="green" onClick={() => onNavigate('appointments')} />
          <HomeTile icon={MessageSquare} label="Chat" hint="Your doctor" tone="light" onClick={() => onNavigate('chat')} />
          <HomeTile icon={CreditCard} label="Payments" hint="& receipts" tone="light" onClick={() => onNavigate('payments')} />
          <HomeTile icon={Pill} label="Prescriptions" hint="From doctors" tone="light" onClick={() => onNavigate('prescriptions')} />
          <HomeTile icon={RotateCcw} label="Refunds" hint="& contact us" tone="light" onClick={() => onNavigate('refunds')} />
          <HomeTile icon={Crown} label="Subscription" hint="Plans" tone="light" onClick={() => onNavigate('subscription')} />

        </section>
      </div>
    </div>
  );
}

function LiveQueue() {
  const live = usePoll(() => api.get<{ today: string; items: Tracker[]; upcomingLater: number }>('/patient/queue'), 5000);
  if (live.loading) return <Spinner />;
  if (live.error && !live.data) return <Alert>{live.error}</Alert>;
  const items = live.data!.items;
  return (
    <div className="space-y-5">
      {items.length === 0 ? (
        <div className="card"><Empty icon={<Radio className="h-8 w-8" />} title="No appointments in the queue today" hint={live.data!.upcomingLater > 0 ? 'Your upcoming bookings will appear here on their appointment day, with live waiting times.' : 'Book an appointment and track your place in line from home on the day.'} /></div>
      ) : items.map((t) => (
        <div key={t.appointmentId} className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="font-semibold">{t.hospitalName} · {fmtTime(t.time)}</span><Link to={`/booking/${t.appointmentId}`} className="font-semibold text-sehat-700 underline">Booking details</Link></div>
          <QueueTracker t={t} fetchedAt={live.fetchedAt} />
        </div>
      ))}
      <p className="text-center text-xs text-ink-500">This page refreshes by itself every few seconds while it is open.</p>
    </div>
  );
}

function AppointmentCard({ a, onOpenToken, onCancel }: { a: any; onOpenToken: (id: number) => void; onCancel: (id: number) => void }) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
  return (
    <article className="card space-y-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-bold">{a.doctorName}</div>
          <div className="truncate text-xs text-ink-500">{a.specialization} · {a.hospitalName}</div>
        </div>
        <Badge status={a.status} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-semibold">{fmtDate(a.date)} · {fmtRange(a.time, a.endTime)}</span>
        {['confirmed', 'completed'].includes(a.status) && a.date === today && <QueueStatusBadge s={a.queueStatus} />}
      </div>
      <RefChips items={[
        { label: 'Booking Ref', value: a.bookingCode },
        { label: 'Queue Token', value: a.tokenNumber },
        { label: 'Hospital Code', value: a.hospitalCode },
      ]} />
      {a.tokenNumber && <div className={`text-xs ${a.tokenStatus === 'active' ? 'text-sehat-700' : 'text-ink-500'}`}>{a.tokenStatus === 'active' ? `Token expires ${fmtDateTime(a.expiresAt)}` : `Token ${a.tokenStatus}`}</div>}
      {a.refundStatus && <div className="text-xs text-ink-500">Refund {a.refundStatus}</div>}
      <div className="flex flex-wrap gap-2 pt-1">
        {a.status === 'awaiting_payment' && <><Link to={`/payment/${a.id}`} className="btn-primary !px-3 !py-1.5">Pay {rs(a.amountDue)}</Link><Button variant="ghost" className="!px-3 !py-1.5" onClick={() => onCancel(a.id)}>Cancel</Button></>}
        {a.tokenNumber && <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => onOpenToken(a.id)}><QrCode className="h-4 w-4" /> Token</Button>}
        <Link to={`/booking/${a.id}`} className="btn-secondary !px-3 !py-1.5">{a.canReschedule || a.canCancel ? 'Manage' : 'Details'}</Link>
        {a.bookingCode && <Link to={`/booking/${a.id}/receipt`} className="btn-ghost !px-3 !py-1.5"><FileText className="h-4 w-4" /> Receipt</Link>}
      </div>
    </article>
  );
}

function Appointments({ paid, appMode }: { paid: boolean; appMode?: boolean }) {
  const { data, loading, error, reload } = useLoad(() => api.get<{ appointments: any[] }>('/patient/appointments'));
  const selectedRequest=useRef(0);
  const [tokenPending, setTokenPending]=useState(false);
  const [token, setToken] = useState<any | null>(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');

  const open = async (id:number) => {
    const request=++selectedRequest.current;
    setTokenPending(true);
    setErr('');
    setToken(null);
    try {
      const result=await api.get<{token:import('../components/TokenCard').TokenData}>('/patient/appointments/'+id+'/token');
      if(request!==selectedRequest.current)return;
      setToken(result.token);
      requestAnimationFrame(()=>document.querySelector<HTMLElement>('.visit-ticket button')?.focus());
    } catch(e:any){
      if(request===selectedRequest.current)setErr(e.message);
    } finally {
      if(request===selectedRequest.current)setTokenPending(false);
    }
  };
  const cancel = async (id: number) => {
    if (!confirm('Cancel this unpaid booking and release the slot?')) return;
    try { await api.post(`/patient/appointments/${id}/cancel`); reload(); } catch (e: any) { setErr(e.message); }
  };

  if (loading) return <Spinner />;
  if (error) return <Alert>{error}</Alert>;
  const needle = search.trim().toLowerCase();
  const all = data!.appointments.filter((a) =>
    (!filter || a.status === filter) &&
    (!needle || [a.doctorName, a.hospitalName, a.bookingCode, a.tokenNumber, a.date].some((v) => String(v || '').toLowerCase().includes(needle)))
  );
  const upcoming = all.filter((a) => ['awaiting_payment', 'pending_verification', 'confirmed'].includes(a.status));
  const previous = all.filter((a) => !upcoming.includes(a));

  const Row = ({ a }: { a: any }) => (
    <tr>
      <td className="td"><div className="font-semibold">{a.doctorName}</div><div className="text-xs text-ink-500">{a.specialization}</div>{a.bookingCode && <div className="mt-1 font-mono text-xs text-sehat-700">{a.bookingCode}</div>}</td>
      <td className="td"><div>{a.hospitalName}</div><div className="text-xs text-ink-500">{a.hospitalLocation}</div></td>
      <td className="td whitespace-nowrap">{fmtDate(a.date)}<div className="text-xs text-ink-500">{fmtRange(a.time, a.endTime)}</div></td>
      <td className="td"><Badge status={a.status} />{['confirmed', 'completed'].includes(a.status) && a.date === new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }) && <div className="mt-1"><QueueStatusBadge s={a.queueStatus} /></div>}{a.refundStatus && <div className="mt-1 text-xs text-ink-500">Refund {a.refundStatus}</div>}</td>
      <td className="td text-xs">
        {a.tokenNumber ? (<><div className="font-mono">{a.tokenNumber}</div><div className={a.tokenStatus === 'active' ? 'text-sehat-700' : 'text-ink-500'}>{a.tokenStatus === 'active' ? `Expires ${fmtDateTime(a.expiresAt)}` : `Token ${a.tokenStatus}`}</div></>) : '-'}
      </td>
      <td className="td">
        <div className="flex flex-wrap gap-2">
          {a.status === 'awaiting_payment' && <><Link to={`/payment/${a.id}`} className="btn-primary !px-3 !py-1.5">Pay {rs(a.amountDue)}</Link><Button variant="ghost" className="!px-3 !py-1.5" onClick={() => cancel(a.id)}>Cancel</Button></>}
          {a.tokenNumber && <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => open(a.id)}><QrCode className="h-4 w-4" /> View token</Button>}
          <Link to={`/booking/${a.id}`} className="btn-secondary !px-3 !py-1.5">{a.canReschedule || a.canCancel ? 'Manage' : 'Details'}</Link>
          {a.bookingCode && <Link to={`/booking/${a.id}/receipt`} className="btn-ghost !px-3 !py-1.5"><FileText className="h-4 w-4" /> Receipt</Link>}
        </div>
      </td>
    </tr>
  );

  const head = ['Doctor', 'Hospital', 'When', 'Status', 'Token', ''];
  return (
    <div className="space-y-6">
      {paid && <Alert kind="success">Payment submitted. An accountant will verify it shortly, and your QR token will appear here.</Alert>}
      {err && <Alert>{err}</Alert>}
      <div className="card grid gap-3 p-4 sm:grid-cols-3">
        <input className="input sm:col-span-2" placeholder="Search by doctor, hospital, booking ID or token" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search bookings" />
        <Select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          {['awaiting_payment', 'pending_verification', 'confirmed', 'completed', 'cancelled', 'expired'].map((x) => <option key={x} value={x}>{x.replace('_', ' ')}</option>)}
        </Select>
      </div>
      {tokenPending && <p role="status">Loading token...</p>}
      <div className={token ? 'visit-detail' : ''}>
      <div className="min-w-0 space-y-5">
      {appMode ? (
        <>
          <section className="space-y-3">
            <h2 className="text-lg font-bold">Upcoming</h2>
            {upcoming.length === 0 ? <div className="card"><Empty icon={<CalendarCheck className="h-8 w-8" />} title="No upcoming appointments" hint="Find a doctor and book your first token." /></div> : upcoming.map((a) => <AppointmentCard key={a.id} a={a} onOpenToken={open} onCancel={cancel} />)}
          </section>
          <section className="space-y-3">
            <h2 className="text-lg font-bold">Booking history</h2>
            {previous.length === 0 ? <div className="card"><Empty title="No previous appointments" /></div> : previous.map((a) => <AppointmentCard key={a.id} a={a} onOpenToken={open} onCancel={cancel} />)}
          </section>
        </>
      ) : (
        <>
          <section className="card">
            <div className="border-b border-ink-100 p-5"><h2 className="text-lg font-bold">Upcoming</h2></div>
            {upcoming.length === 0 ? <Empty icon={<CalendarCheck className="h-8 w-8" />} title="No upcoming appointments" hint="Find a doctor and book your first token." /> : <Table head={head}>{upcoming.map((a) => <Row key={a.id} a={a} />)}</Table>}
          </section>
          <section className="card">
            <div className="border-b border-ink-100 p-5"><h2 className="text-lg font-bold">Booking history</h2></div>
            {previous.length === 0 ? <Empty title="No previous appointments" /> : <Table head={head}>{previous.map((a) => <Row key={a.id} a={a} />)}</Table>}
          </section>
        </>
      )}
      </div>
      {token && <aside className="visit-ticket" aria-label="Selected token">
        <button className="btn-secondary mb-2" onClick={()=>setToken(null)}>Close token</button>
        <TokenCard token={token} />
      </aside>}
      </div>
    </div>
  );
}

function Payments() {
  const { data, loading, error } = useLoad(() => api.get<{ payments: any[]; subscriptionPayments: any[] }>('/patient/payments'));
  if (loading) return <Spinner />;
  if (error) return <Alert>{error}</Alert>;
  return (
    <div className="space-y-6">
      <section className="card">
        <div className="border-b border-ink-100 p-5"><h2 className="text-lg font-bold">Appointment payments</h2></div>
        {data!.payments.length === 0 ? <Empty title="No payments yet" /> : (
          <Table head={['Date', 'Doctor', 'Method', 'Reference', 'Amount', 'Status']}>
            {data!.payments.map((p) => (
              <tr key={p.id}>
                <td className="td text-xs">{fmtDateTime(p.createdAt)}</td><td className="td">{p.doctorName}<div className="text-xs text-ink-500">{fmtDate(p.date)}</div></td>
                <td className="td">{p.method}</td><td className="td font-mono text-xs">{p.reference}</td><td className="td font-semibold">{rs(p.amount)}</td>
                <td className="td"><Badge status={p.status} />{p.reviewNote && <div className="mt-1 max-w-xs text-xs text-red-700">{p.reviewNote}</div>}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>
      <section className="card">
        <div className="border-b border-ink-100 p-5"><h2 className="text-lg font-bold">Subscription payments</h2></div>
        {data!.subscriptionPayments.length === 0 ? <Empty title="No subscription payments" /> : (
          <Table head={['Date', 'Plan', 'Reference', 'Amount', 'Status']}>
            {data!.subscriptionPayments.map((s) => (
              <tr key={s.id}><td className="td text-xs">{fmtDateTime(s.createdAt)}</td><td className="td">{s.plan}</td><td className="td font-mono text-xs">{s.reference}</td><td className="td font-semibold">{rs(s.amount)}</td><td className="td"><Badge status={s.status} /></td></tr>
            ))}
          </Table>
        )}
      </section>
    </div>
  );
}

function Prescriptions() {
  const { data, loading, error } = useLoad(() => api.get<{ prescriptions: any[] }>('/patient/prescriptions'));
  if (loading) return <Spinner />;
  if (error) return <Alert>{error}</Alert>;
  if (data!.prescriptions.length === 0) return <div className="card"><Empty icon={<FileText className="h-8 w-8" />} title="No prescriptions yet" hint="Prescriptions written by your doctor appear here." /></div>;
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {data!.prescriptions.map((rx) => (
        <article key={rx.id} className="card p-5">
          <div className="flex items-start justify-between gap-3">
            <div><div className="font-bold">{rx.doctorName}</div><div className="text-sm text-ink-500">{rx.specialization} · {fmtDateTime(rx.createdAt)}</div></div>
            <a className="btn-secondary !px-3 !py-1.5" href={`/api/patient/prescriptions/${rx.id}/download`}><Download className="h-4 w-4" /> TXT</a>
          </div>
          <ul className="mt-4 space-y-3">
            {rx.items.map((it: any, i: number) => (
              <li key={i} className="rounded-xl bg-ink-50 p-3 text-sm">
                <div className="font-semibold">{it.medicine}</div>
                <div className="text-ink-700">{it.dosage} · {it.duration}</div>
                {it.instructions && <div className="text-ink-500">{it.instructions}</div>}
              </li>
            ))}
          </ul>
          {rx.notes && <p className="mt-3 text-sm text-ink-700"><span className="font-semibold">Notes:</span> {rx.notes}</p>}
        </article>
      ))}
    </div>
  );
}

function Subscription({ initialPlan, onChange }: { initialPlan: string | null; onChange: () => void }) {
  const plans = useLoad(() => api.get<{ plans: any[] }>('/public/plans'));
  const subs = useLoad(() => api.get<{ subscriptions: any[]; active: any }>('/patient/subscriptions'));
  const [plan, setPlan] = useState<any | null>(null);
  useEffect(() => { if (initialPlan && plans.data) setPlan(plans.data.plans.find((p) => String(p.id) === initialPlan) || null); }, [initialPlan, plans.data]);
  if (plans.loading || subs.loading) return <Spinner />;
  const active = subs.data?.active;
  const pending = subs.data?.subscriptions.find((s) => s.status === 'pending');
  return (
    <div className="space-y-6">
      <div className="card p-6">
        <h2 className="text-lg font-bold">Current plan</h2>
        {active ? (
          <div className="mt-3 flex flex-wrap items-center gap-4"><Badge status="active">{active.plan}</Badge><span className="text-sm">{active.discountPercent}% off every token · valid until <strong>{fmtDateTime(active.endsAt)}</strong></span></div>
        ) : <p className="mt-2 text-sm text-ink-500">You don't have an active subscription.</p>}
        {pending && <div className="mt-4"><Alert kind="info">Your {pending.plan} payment is waiting for verification.</Alert></div>}
      </div>
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {plans.data!.plans.map((p) => (
          <div key={p.id} className="card flex flex-col p-6">
            <h3 className="text-lg font-bold">{p.name}</h3>
            <div className="mt-2 font-display text-3xl font-extrabold">{rs(p.price)}<span className="text-sm font-normal text-ink-500"> / {p.durationDays} days</span></div>
            <div className="mt-1 text-sm font-semibold text-sehat-700">{p.discountPercent}% off every token</div>
            <ul className="mt-3 flex-1 list-disc space-y-1 pl-5 text-sm text-ink-700">{p.benefits.map((b: string) => <li key={b}>{b}</li>)}</ul>
            <Button className="mt-5" variant={active?.plan === p.name ? 'secondary' : 'primary'} disabled={!!pending} onClick={() => setPlan(p)}>{active?.plan === p.name ? 'Renew' : active ? 'Switch to this plan' : 'Subscribe'}</Button>
          </div>
        ))}
      </div>
      {plan && <SubscribeModal plan={plan} onClose={() => setPlan(null)} onDone={() => { setPlan(null); subs.reload(); onChange(); }} />}
    </div>
  );
}

function SubscribeModal({ plan, onClose, onDone }: { plan: any; onClose: () => void; onDone: () => void }) {
  const methods = useLoad(() => api.get<{ methods: any[] }>('/patient/payment-methods'));
  const [methodId, setMethodId] = useState('');
  const [reference, setReference] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const m = methods.data?.methods.find((x) => String(x.id) === (methodId || String(methods.data?.methods[0]?.id)));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file || !m) return setErr('Please choose a method and upload your payment screenshot');
    setBusy(true); setErr('');
    try { await api.post('/patient/subscriptions', toForm({ planId: plan.id, methodId: m.id, reference, screenshot: file })); onDone(); }
    catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Subscribe to ${plan.name}`} onClose={onClose}>
      {methods.loading ? <Spinner /> : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm">Send <strong>{rs(plan.price)}</strong> then upload your proof. The plan activates once an accountant verifies it.</p>
          <Field label="Payment method"><Select value={methodId || String(m?.id ?? '')} onChange={(e) => setMethodId(e.target.value)}>{methods.data?.methods.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
          {m && <div className="rounded-xl bg-sehat-50 p-3 text-sm"><div className="text-ink-500">{m.accountTitle}</div><div className="font-mono font-bold">{m.accountNumber}</div>{m.instructions && <div className="mt-1">{m.instructions}</div>}</div>}
          <Field label="Transaction ID"><Input required minLength={4} value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
          <Field label="Payment screenshot">
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-ink-200 p-3 hover:border-sehat-400"><Upload className="h-5 w-5 text-sehat-600" /><span className="text-sm">{file ? file.name : 'Choose screenshot…'}</span><input type="file" required accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
          </Field>
          {err && <Alert>{err}</Alert>}
          <Button loading={busy} className="w-full" disabled={!m}>Submit for verification</Button>
        </form>
      )}
    </Modal>
  );
}

function ProfileForm({ p, onSaved }: { p: any; onSaved: () => void }) {
  const { refresh } = useAuth();
  const [name, setName] = useState(p.fullName);
  const [age, setAge] = useState(String(p.age ?? ''));
  const [pic, setPic] = useState<File | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(''); setMsg('');
    try { await api.put('/patient/profile', toForm({ fullName: name, age, profilePicture: pic })); setMsg('Profile updated'); onSaved(); refresh(); }
    catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="card max-w-xl space-y-4 p-6">
      {msg && <Alert kind="success">{msg}</Alert>}{err && <Alert>{err}</Alert>}
      <Field label="Full name"><Input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Age"><Input type="number" required min={0} max={130} value={age} onChange={(e) => setAge(e.target.value)} /></Field>
      <Field label="Email"><Input value={p.email} disabled /></Field>
      <Field label="Patient ID" hint="Share this with your doctor so they can find your record"><Input value={p.patientCode} disabled className="font-mono" /></Field>
      <Field label="Profile picture"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPic(e.target.files?.[0] || null)} className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-sehat-50 file:px-3 file:py-2 file:font-semibold file:text-sehat-700" /></Field>
      <Button loading={busy}>Save changes</Button>
    </form>
  );
}
