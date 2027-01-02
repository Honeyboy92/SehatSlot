import {FeaturedQueue} from '../components/FeaturedReview';
import SecurityCenter from '../components/SecurityCenter';
import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Activity, BarChart3, Building2, Radio, CalendarCheck, CreditCard, Crown, FileText, Plus, RotateCcw, ScanLine, Settings, Stethoscope, Users, Wallet,
} from 'lucide-react';
import { api, qs, toForm } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Container } from '../components/Layout';
import { LiveQueuesPanel } from '../components/QueuePanels';
import { PaymentsPanel, RefundsPanel, ReportsPanel, SubscriptionsPanel, VerifyPanel } from '../components/StaffPanels';
import { Alert, Avatar, Badge, Button, Empty, Field, Input, Modal, PageHeader, Select, Spinner, StatCard, Table, Tabs, Textarea, useLoad } from '../components/ui';
import { fmtDate, fmtDateTime, fmtTime, rs } from '../lib/format';

type Tab = 'security' | 'queues' | 'overview' | 'doctors' | 'users' | 'hospitals' | 'bookings' | 'payments' | 'subscriptions' | 'refunds' | 'verify' | 'reports' | 'plans' | 'methods' | 'content';

const PIE = ['#1d7f4e', '#4fb87c', '#82d2a2', '#2f6fb5', '#7c5cbf', '#d99a2b', '#c0504d', '#5b6b62'];

export default function FounderDashboard() {
  const { user: me } = useAuth();
  const isFounder = me?.role === 'founder';
  const [tab, setTab] = useState<Tab>(isFounder && new URLSearchParams(location.search).has('security')?'security':'overview');
  const stats = useLoad(() => api.get<any>('/admin/stats'));
  const t = stats.data?.totals;

  return (
    <Container className="py-8">
      <PageHeader
        title={isFounder ? 'Founder control panel' : 'Admin control panel'}
        subtitle={isFounder ? 'Complete control over users, hospitals, payments, content and platform settings.' : 'Day-to-day operations for SehatSlot - hospitals, doctors, bookings, payments, refunds and content.'}
      />
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview', icon: <Activity className="h-4 w-4" /> },
        ...(isFounder?[{id:'security' as const,label:'Security Center'}]:[]),
        { id: 'payments', label: 'Payments', icon: <CreditCard className="h-4 w-4" />, count: t?.paymentsPending },
        { id: 'methods', label: 'Payment methods', icon: <CreditCard className="h-4 w-4" /> },
        { id: 'hospitals', label: 'Hospitals', icon: <Building2 className="h-4 w-4" />, count: t?.pendingHospitals },
        { id: 'users', label: 'Users', icon: <Users className="h-4 w-4" /> },
        { id: 'doctors', label: 'Doctors', icon: <Stethoscope className="h-4 w-4" />, count: t?.pendingDoctors },
        { id: 'content', label: 'Content & settings', icon: <Settings className="h-4 w-4" /> },
        { id: 'plans', label: 'Plan pricing', icon: <Wallet className="h-4 w-4" /> },
        { id: 'queues', label: 'Live queues', icon: <Radio className="h-4 w-4" /> },
        { id: 'bookings', label: 'Bookings & tokens', icon: <CalendarCheck className="h-4 w-4" /> },
        { id: 'subscriptions', label: 'Subscriptions', icon: <Crown className="h-4 w-4" /> },
        { id: 'refunds', label: 'Refunds', icon: <RotateCcw className="h-4 w-4" />, count: t?.refundsPending },
        { id: 'verify', label: 'Verify token', icon: <ScanLine className="h-4 w-4" /> },
        { id: 'reports', label: 'Reports', icon: <BarChart3 className="h-4 w-4" /> },
      ]} />
      <div className="mt-5">
        {isFounder && tab === 'security' && <SecurityCenter/>}
        {tab === 'overview' && <Overview stats={stats} />}
        {tab === 'doctors' && <Doctors onChange={stats.reload} />}
        {tab === 'users' && <UsersPanel />}
        {tab === 'hospitals' && <HospitalsPanel onChange={stats.reload} />}
        {tab === 'queues' && <LiveQueuesPanel />}
        {tab === 'bookings' && <Bookings />}
        {tab === 'payments' && <PaymentsPanel onChange={stats.reload} />}
        {tab === 'subscriptions' && <SubscriptionsPanel onChange={stats.reload} />}
        {tab === 'refunds' && <div className="space-y-4"><div className="card flex flex-wrap items-center justify-between gap-3 p-4"><span className="text-sm">Refunds are handled on the Refund Team desk (approval, payout, verification, messages).</span><Link to="/refunds" className="btn-primary">Open Refund Team desk</Link></div><RefundsPanel onChange={stats.reload} /></div>}
        {tab === 'verify' && <VerifyPanel onChange={stats.reload} />}
        {tab === 'reports' && <ReportsPanel />}
        {tab === 'plans' && <Plans />}
        {tab === 'methods' && <Methods />}
        {tab === 'content' && <Content />}
      </div>
    </Container>
  );
}

function Overview({ stats }: { stats: ReturnType<typeof useLoad<any>> }) {
  if (stats.loading) return <Spinner />;
  if (stats.error) return <Alert>{stats.error}</Alert>;
  const { totals: t, daily, bySpecialization } = stats.data;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Patients" value={t.patients} icon={<Users className="h-5 w-5" />} />
        <StatCard label="Verified doctors" value={t.doctors} icon={<Stethoscope className="h-5 w-5" />} tone="blue" />
        <StatCard label="Hospitals" value={t.hospitals} icon={<Building2 className="h-5 w-5" />} tone="blue" />
        <StatCard label="Bookings" value={t.bookings} icon={<CalendarCheck className="h-5 w-5" />} />
        <StatCard label="Appointment revenue" value={rs(t.appointmentRevenue)} icon={<Wallet className="h-5 w-5" />} />
        <StatCard label="Subscription revenue" value={rs(t.subscriptionRevenue)} icon={<Crown className="h-5 w-5" />} />
        <StatCard label="Refunds paid" value={rs(t.refundsPaid)} tone="slate" icon={<RotateCcw className="h-5 w-5" />} />
        <StatCard label="Tokens used / expired" value={`${t.tokensUsed} / ${t.tokensExpired}`} tone="amber" icon={<ScanLine className="h-5 w-5" />} />
      </div>
      {(t.pendingDoctors > 0 || t.pendingHospitals > 0 || t.paymentsPending > 0 || t.refundsPending > 0) && (
        <Alert kind="info">Needs attention: {[t.pendingDoctors && `${t.pendingDoctors} doctor(s) to verify`, t.pendingHospitals && `${t.pendingHospitals} hospital(s) to approve`, t.paymentsPending && `${t.paymentsPending} payment(s) to review`, t.refundsPending && `${t.refundsPending} refund(s) pending`].filter(Boolean).join(' · ')}</Alert>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-2">
          <h2 className="mb-4 font-bold">Bookings, last 14 days</h2>
          <div className="h-64" role="img" aria-label="Bar chart of bookings per day">
            <ResponsiveContainer><BarChart data={daily}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef1ef" /><XAxis dataKey="day" tick={{ fontSize: 11 }} interval={1} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={28} /><Tooltip /><Bar dataKey="bookings" fill="#1d7f4e" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer>
          </div>
        </div>
        <div className="card p-5">
          <h2 className="mb-4 font-bold">Bookings by specialization</h2>
          {bySpecialization.length === 0 ? <Empty title="No bookings yet" /> : (
            <div className="h-64" role="img" aria-label="Pie chart of bookings by specialization">
              <ResponsiveContainer><PieChart><Pie data={bySpecialization} dataKey="value" nameKey="name" innerRadius={45} outerRadius={80} paddingAngle={2}>{bySpecialization.map((_: any, i: number) => <Cell key={i} fill={PIE[i % PIE.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
      <div className="card p-5">
        <h2 className="mb-4 font-bold">Revenue, last 14 days (Rs)</h2>
        <div className="h-60" role="img" aria-label="Line chart of daily revenue">
          <ResponsiveContainer><LineChart data={daily}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef1ef" /><XAxis dataKey="day" tick={{ fontSize: 11 }} interval={1} /><YAxis tick={{ fontSize: 11 }} width={48} /><Tooltip /><Line type="monotone" dataKey="revenue" stroke="#1d7f4e" strokeWidth={2.5} dot={false} /></LineChart></ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

function Doctors({ onChange }: { onChange: () => void }) {
  const isFounder=useAuth().user?.role==='founder';
  const [status, setStatus] = useState('pending');
  const { data, loading, error, reload } = useLoad(() => api.get<{ doctors: any[] }>(`/admin/doctors${qs({ status })}`), [status]);
  const [err, setErr] = useState('');
  const act = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); reload(); onChange(); } catch (e: any) { setErr(e.message); } };
  return (
    <div className="card">
      {isFounder && <FeaturedQueue onChange={()=>{reload();onChange()}}/>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-5">
        <div><h2 className="text-lg font-bold">Doctors</h2><p className="text-sm text-ink-500">Only verified doctors appear publicly.</p></div>
        <Select className="!w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter doctors"><option value="pending">Pending verification</option><option value="verified">Verified</option><option value="rejected">Rejected</option><option value="">All</option></Select>
      </div>
      {err && <div className="p-4"><Alert>{err}</Alert></div>}
      {loading ? <Spinner /> : error ? <div className="p-4"><Alert>{error}</Alert></div> : data!.doctors.length === 0 ? <Empty title="No doctors in this view" /> : (
        <Table head={['Doctor', 'Credentials', 'Affiliation', 'Status', 'Controls']}>
          {data!.doctors.map((d) => (
            <tr key={d.id}>
              <td className="td"><div className="flex items-center gap-3"><Avatar src={d.profilePicture} name={d.fullName} size={40} /><div><div className="font-semibold">{d.fullName}</div><div className="font-mono text-xs text-ink-500">{d.doctorCode}</div><div className="text-xs text-ink-500">{d.email}</div></div></div></td>
              <td className="td"><div>{d.specialization}</div><div className="text-xs text-ink-500">{d.qualifications} · {d.experienceYears} yrs</div></td>
              <td className="td text-sm">{d.affiliation || '-'}</td>
              <td className="td"><Badge status={d.verified ? 'approved' : d.rejected ? 'rejected' : 'pending'}>{d.verified ? 'Verified' : d.rejected ? 'Rejected' : 'Pending'}</Badge>{d.featured && <div className="mt-1 text-xs text-amber-700">Featured</div>}</td>
              <td className="td">
                <div className="flex flex-wrap gap-2">
                  {!d.verified && <Button className="!px-3 !py-1.5" onClick={() => act(() => api.post(`/admin/doctors/${d.id}/verify`, { approve: true }))}>Approve</Button>}
                  {!d.rejected && <Button variant={d.verified ? 'secondary' : 'danger'} className="!px-3 !py-1.5" onClick={() => act(() => api.post(`/admin/doctors/${d.id}/verify`, { approve: false }))}>{d.verified ? 'Revoke' : 'Reject'}</Button>}
                  {isFounder && d.featured && <Button variant="secondary" onClick={() => act(() => api.put('/admin/doctors/'+d.id, { featured: false }))}>Unfeature</Button>}
                  {d.verified && <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => act(() => api.put(`/admin/doctors/${d.id}`, { isSurgeon: !d.isSurgeon }))}>{d.isSurgeon ? 'Not surgeon' : 'Mark surgeon'}</Button>}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function UsersPanel() {
  const { user: me } = useAuth();
  const isFounder = me?.role === 'founder';
  const [role, setRole] = useState('');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [addingRec, setAddingRec] = useState(false);
  const [addingTeam, setAddingTeam] = useState(false);
  const [addingAdmin, setAddingAdmin] = useState(false);
  const [editRec, setEditRec] = useState<any | null>(null);
  const [reset, setReset] = useState<any | null>(null);
  const { data, loading, error, reload } = useLoad(() => api.get<{ users: any[] }>(`/admin/users${qs({ role, search })}`), [role, search]);
  const [err, setErr] = useState('');
  const toggle = async (u: any) => { setErr(''); try { await api.post(`/admin/users/${u.id}/active`, { active: !u.isActive }); reload(); } catch (e: any) { setErr(e.message); } };
  // Only the founder may activate/deactivate or reset the password of a founder or admin account -
  // mirrors the server-side guard in routes/admin.ts, so admins don't see controls that would just 403.
  const canManage = (u: any) => isFounder || (u.role !== 'founder' && u.role !== 'admin');
  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-3 border-b border-gray-100 p-5">
        <h2 className="mr-auto text-lg font-bold">All users</h2>
        <Input className="!w-56" placeholder="Search name, email or ID" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search users" />
        <Select className="!w-auto" value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role"><option value="">All roles</option><option value="patient">Patients</option><option value="doctor">Doctors</option><option value="accountant">Accountants</option><option value="receptionist">Receptionists</option><option value="refund_team">Refund team</option>{isFounder && <option value="admin">Admins</option>}<option value="founder">Founder</option></Select>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setAddingTeam(true)}><Plus className="h-4 w-4" /> Add refund team</Button>
          <Button variant="secondary" onClick={() => setAddingRec(true)}><Plus className="h-4 w-4" /> Add receptionist</Button>
          <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add accountant</Button>
          {isFounder && <Button variant="secondary" onClick={() => setAddingAdmin(true)}><Plus className="h-4 w-4" /> Add admin</Button>}
        </div>
      </div>
      {err && <div className="p-4"><Alert>{err}</Alert></div>}
      {loading ? <Spinner /> : error ? <div className="p-4"><Alert>{error}</Alert></div> : data!.users.length === 0 ? <Empty title="No users found" /> : (
        <Table head={['Name', 'Role', 'ID', 'Joined', 'Status', '']}>
          {data!.users.map((u) => (
            <tr key={u.id}>
              <td className="td"><div className="font-semibold">{u.fullName}</div><div className="text-xs text-ink-500">{u.email}</div></td>
              <td className="td capitalize">{u.role}</td>
              <td className="td font-mono text-xs">{u.patientCode || u.doctorCode || '-'}</td>
              <td className="td text-xs">{fmtDateTime(u.createdAt)}</td>
              <td className="td"><Badge status={u.isActive ? 'active' : 'rejected'}>{u.isActive ? 'Active' : 'Deactivated'}</Badge></td>
              <td className="td"><div className="flex gap-2">
                {u.id !== me?.id && canManage(u) && <Button variant={u.isActive ? 'secondary' : 'primary'} className="!px-3 !py-1.5" onClick={() => toggle(u)}>{u.isActive ? 'Deactivate' : 'Activate'}</Button>}
                {u.role === 'receptionist' && <Button variant="ghost" className="!px-3 !py-1.5" onClick={() => setEditRec(u)}>Hospitals</Button>}
                {u.role !== 'founder' && canManage(u) && <Button variant="ghost" className="!px-3 !py-1.5" onClick={() => setReset(u)}>Reset password</Button>}
              </div></td>
            </tr>
          ))}
        </Table>
      )}
      {addingTeam && <StaffModal kind="refund-team" title="Create refund team account" onClose={() => setAddingTeam(false)} onDone={() => { setAddingTeam(false); reload(); }} />}
      {addingRec && <ReceptionistModal onClose={() => setAddingRec(false)} onDone={() => { setAddingRec(false); reload(); }} />}
      {editRec && <ReceptionistModal edit={editRec} onClose={() => setEditRec(null)} onDone={() => { setEditRec(null); reload(); }} />}
      {adding && <AccountantModal onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload(); }} />}
      {addingAdmin && <StaffModal kind="admins" title="Create admin account" onClose={() => setAddingAdmin(false)} onDone={() => { setAddingAdmin(false); reload(); }} />}
      {reset && <ResetModal u={reset} onClose={() => setReset(null)} />}
    </div>
  );
}

function StaffModal({ kind, title, onClose, onDone }: { kind: string; title: string; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ fullName: '', email: '', password: '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { await api.post(`/admin/${kind}`, f); onDone(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); } };
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {err && <Alert>{err}</Alert>}
        <Field label="Full name"><Input required minLength={2} value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
        <Field label="Email"><Input required type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Temporary password" hint="At least 12 characters. Share it securely."><Input required type="password" minLength={12} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        <Button className="w-full" loading={busy}>Create account</Button>
      </form>
    </Modal>
  );
}

function ClosureModal({ onClose }: { onClose: () => void }) {
  const hospitals = useLoad(() => api.get<{ hospitals: any[] }>('/admin/hospitals'));
  const [f, setF] = useState({ hospitalId: '', date: '', reason: '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [done, setDone] = useState<any | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!confirm('Cancel ALL bookings of this hospital on that day? Every patient is notified and a 100% refund request is created. This cannot be undone.')) return;
    setBusy(true); setErr('');
    try { setDone(await api.post('/admin/cancellations', { hospitalId: Number(f.hospitalId), date: f.date, reason: f.reason })); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="Hospital cancellation" onClose={onClose}>
      {done ? (<div className="space-y-4"><Alert kind="success">{done.cancelled} booking(s) cancelled. Refund requests worth Rs {done.refundRequested} were sent to the Refund Team (not paid yet). {done.skipped ? `${done.skipped} already started and were left alone.` : ''}</Alert><Button className="w-full" onClick={onClose}>Close</Button></div>) : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-ink-700">Use when a hospital cannot see patients on a day. The day is blocked for new bookings, existing bookings are cancelled and patients are notified.</p>
          {err && <Alert>{err}</Alert>}
          <Field label="Hospital"><Select required value={f.hospitalId} onChange={(e) => setF({ ...f, hospitalId: e.target.value })}><option value="">Select</option>{(hospitals.data?.hospitals || []).map((h: any) => <option key={h.id} value={h.id}>{h.name}</option>)}</Select></Field>
          <Field label="Date"><Input required type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Reason shown to patients"><Textarea required minLength={3} maxLength={200} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
          <Button variant="danger" className="w-full" loading={busy}>Cancel bookings and request refunds</Button>
        </form>
      )}
    </Modal>
  );
}

function ReceptionistModal({ edit, onClose, onDone }: { edit?: any; onClose: () => void; onDone: () => void }) {
  const hospitals = useLoad(() => api.get<{ hospitals: any[] }>('/admin/hospitals'));
  const current = useLoad(() => (edit ? api.get<{ receptionists: any[] }>('/admin/receptionists') : Promise.resolve(null)), [edit?.id]);
  const [f, setF] = useState({ fullName: '', email: '', password: '' });
  const [ids, setIds] = useState<number[] | null>(edit ? null : []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const selected = ids ?? (current.data?.receptionists.find((r) => r.id === edit?.id)?.hospitals.map((h: any) => h.id) ?? []);
  const toggle = (id: number) => setIds([id]);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      if (edit) await api.put(`/admin/receptionists/${edit.id}/hospitals`, { hospitalIds: selected });
      else await api.post('/admin/receptionists', { ...f, hospitalIds: selected });
      onDone();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={edit ? `Hospitals for ${edit.fullName}` : 'Create receptionist account'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {err && <Alert>{err}</Alert>}
        {!edit && (<>
          <Field label="Full name"><Input required minLength={2} value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
          <Field label="Email"><Input required type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Temporary password" hint="At least 12 characters. Share it securely."><Input required type="password" minLength={12} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        </>)}
        <Field label="Assigned hospital" hint="Choose one hospital for this account.">
          <div className="max-h-56 space-y-1 overflow-y-auto rounded-xl border border-gray-200 p-2">
            {(hospitals.data?.hospitals || []).map((h: any) => (
              <label key={h.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-gray-50"><input type="radio" name="hospital" checked={selected.includes(h.id)} onChange={() => toggle(h.id)} /> {h.name}<span className="text-xs text-ink-500">{h.location}</span></label>
            ))}
          </div>
        </Field>
        <Button className="w-full" loading={busy} disabled={selected.length === 0}>{edit ? 'Save hospital' : 'Create receptionist'}</Button>
      </form>
    </Modal>
  );
}

function AccountantModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ fullName: '', email: '', password: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { await api.post('/admin/accountants', f); onDone(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); } };
  return (
    <Modal title="Create accountant account" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Full name"><Input required minLength={2} value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
        <Field label="Email"><Input required type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Temporary password" hint="At least 12 characters. Share it securely with the accountant."><Input required type="password" minLength={12} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        {err && <Alert>{err}</Alert>}
        <Button loading={busy} className="w-full">Create account</Button>
      </form>
    </Modal>
  );
}

function ResetModal({ u, onClose }: { u: any; onClose: () => void }) {
  const [currentPassword,setCurrentPassword]=useState('');
  const [password, setPassword] = useState(''); const [err, setErr] = useState(''); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { await api.post(`/admin/users/${u.id}/reset-password`, { password,currentPassword }); setDone(true); } catch (x: any) { setErr(x.message); } finally { setBusy(false); } };
  return (
    <Modal title={`Reset password for ${u.fullName}`} onClose={onClose}>
      {done ? <div className="space-y-4"><Alert kind="success">Password changed. Share the new password securely.</Alert><Button onClick={onClose}>Close</Button></div> : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Your current password"><Input type="password" autoComplete="current-password" required value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)}/></Field>
          <Field label="New password" hint="At least 12 characters"><Input required type="password" minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          {err && <Alert>{err}</Alert>}
          <Button loading={busy} className="w-full">Set password</Button>
        </form>
      )}
    </Modal>
  );
}

function HospitalsPanel({ onChange }: { onChange: () => void }) {
  const { data, loading, error, reload } = useLoad(() => api.get<{ hospitals: any[] }>('/admin/hospitals'));
  const [edit, setEdit] = useState<any | null | 'new'>(null);
  const [closure, setClosure] = useState(false);
  const [err, setErr] = useState('');
  const approve = async (h: any) => {
    setErr('');
    try { await api.put(`/admin/hospitals/${h.id}`, toForm({ name: h.name, type: h.type, location: h.location, address: h.address || '', details: h.details || '', phone: h.phone || '', approved: 'true' })); reload(); onChange(); }
    catch (e: any) { setErr(e.message); }
  };
  const del = async (h: any) => { if (!confirm(`Delete ${h.name}?`)) return; setErr(''); try { await api.del(`/admin/hospitals/${h.id}`); reload(); onChange(); } catch (e: any) { setErr(e.message); } };
  return (
    <div className="card">
      <div className="flex items-center justify-between border-b border-gray-100 p-5"><h2 className="text-lg font-bold">Hospitals</h2><div className="flex gap-2"><Button variant="danger" onClick={() => setClosure(true)}>Cancel a hospital day</Button><Button onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> Add hospital</Button></div></div>
      {err && <div className="p-4"><Alert>{err}</Alert></div>}
      {loading ? <Spinner /> : error ? <div className="p-4"><Alert>{error}</Alert></div> : data!.hospitals.length === 0 ? <Empty icon={<Building2 className="h-8 w-8" />} title="No hospitals yet" hint="Add the first private hospital or clinic." /> : (
        <Table head={['Hospital', 'Type', 'Location', 'Status', '']}>
          {data!.hospitals.map((h) => (
            <tr key={h.id}>
              <td className="td"><div className="flex items-center gap-3">{h.image ? <img src={h.image} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sehat-50 text-sehat-600"><Building2 className="h-5 w-5" /></div>}<span className="font-semibold">{h.name}</span></div></td>
              <td className="td"><Badge status={h.type} /></td><td className="td">{h.location}</td>
              <td className="td"><Badge status={!h.approved ? 'pending' : h.isActive ? 'active' : 'expired'}>{!h.approved ? 'Awaiting approval' : h.isActive ? 'Live' : 'Hidden'}</Badge></td>
              <td className="td"><div className="flex gap-2">{!h.approved && <Button className="!px-3 !py-1.5" onClick={() => approve(h)}>Approve</Button>}<Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setEdit(h)}>Edit</Button><Button variant="ghost" className="!px-3 !py-1.5 !text-red-600" onClick={() => del(h)}>Delete</Button></div></td>
            </tr>
          ))}
        </Table>
      )}
      {closure && <ClosureModal onClose={() => { setClosure(false); reload(); }} />}
      {edit && <HospitalForm h={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); onChange(); }} />}
    </div>
  );
}

function HospitalForm({ h, onClose, onDone }: { h: any | null; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: h?.name || '', type: h?.type || 'private', location: h?.location || '', address: h?.address || '', phone: h?.phone || '', details: h?.details || '', isActive: String(h?.isActive ?? true), latitude: h?.latitude ?? '', longitude: h?.longitude ?? '' });
  const [img, setImg] = useState<File | null>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<any>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { const body = toForm({ ...f, image: img }); h ? await api.put(`/admin/hospitals/${h.id}`, body) : await api.post('/admin/hospitals', body); onDone(); }
    catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={h ? 'Edit hospital' : 'Add hospital'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name"><Input required minLength={3} value={f.name} onChange={set('name')} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type"><Select value={f.type} onChange={set('type')}><option value="private">Private hospital</option><option value="clinic">Clinic</option><option value="government">Government (only shown to patients if enabled in settings)</option></Select></Field>
          <Field label="Area / location"><Input required value={f.location} onChange={set('location')} /></Field>
        </div>
        <Field label="Address"><Input value={f.address} onChange={set('address')} /></Field>
        <Field label="Phone"><Input value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Details"><Textarea value={f.details} onChange={set('details')} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Latitude (optional, for travel-time suggestions)"><Input type="number" step="any" min={-90} max={90} value={f.latitude} onChange={set('latitude')} placeholder="e.g. 24.8607" /></Field>
          <Field label="Longitude (optional)"><Input type="number" step="any" min={-180} max={180} value={f.longitude} onChange={set('longitude')} placeholder="e.g. 67.0011" /></Field>
        </div>
        {h && <Field label="Visibility"><Select value={f.isActive} onChange={set('isActive')}><option value="true">Live</option><option value="false">Hidden</option></Select></Field>}
        <Field label="Hospital image"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setImg(e.target.files?.[0] || null)} className="block w-full text-sm" /></Field>
        {err && <Alert>{err}</Alert>}
        <Button loading={busy} className="w-full">{h ? 'Save changes' : 'Add hospital'}</Button>
      </form>
    </Modal>
  );
}

function Bookings() {
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const { data, loading, error } = useLoad(() => api.get<{ bookings: any[] }>(`/admin/bookings${qs({ status, search })}`), [status, search]);
  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-3 border-b border-gray-100 p-5">
        <h2 className="mr-auto text-lg font-bold">All bookings & tokens</h2>
        <Input className="!w-56" placeholder="Patient, doctor, token or booking ID" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search bookings" />
        <Select className="!w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">All statuses</option>{['awaiting_payment', 'pending_verification', 'confirmed', 'completed', 'expired', 'cancelled', 'rejected'].map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
        </Select>
      </div>
      {loading ? <Spinner /> : error ? <div className="p-4"><Alert>{error}</Alert></div> : data!.bookings.length === 0 ? <Empty icon={<FileText className="h-8 w-8" />} title="No bookings match" /> : (
        <Table head={['When', 'Patient', 'Doctor / Hospital', 'Amount', 'Status', 'Token']}>
          {data!.bookings.map((b) => (
            <tr key={b.id}>
              <td className="td whitespace-nowrap">{fmtDate(b.date)}<div className="text-xs text-ink-500">{fmtTime(b.time)}{b.durationMinutes ? ` · ${b.durationMinutes} min` : ''}</div>{b.bookingCode && <div className="font-mono text-xs text-sehat-700">{b.bookingCode}</div>}</td>
              <td className="td"><div className="font-semibold">{b.patientName}</div><div className="font-mono text-xs text-ink-500">{b.patientCode}</div></td>
              <td className="td"><div>{b.doctorName}</div><div className="text-xs text-ink-500">{b.hospitalName}</div></td>
              <td className="td">{rs(b.amountDue)}</td>
              <td className="td"><Badge status={b.status} /></td>
              <td className="td text-xs">{b.tokenNumber ? <><div className="font-mono">{b.tokenNumber}</div><Badge status={b.tokenStatus} /></> : '-'}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function Plans() {
  const { data, loading, error, reload } = useLoad(() => api.get<{ plans: any[] }>('/admin/plans'));
  if (loading) return <Spinner />;
  if (error) return <Alert>{error}</Alert>;
  return <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">{data!.plans.map((p) => <PlanCard key={p.id} p={p} onSaved={reload} />)}</div>;
}

function PlanCard({ p, onSaved }: { p: any; onSaved: () => void }) {
  const [f, setF] = useState({ price: String(p.price), discountPercent: String(p.discountPercent), durationDays: String(p.durationDays), benefits: String(p.benefits).split('|').join('\n'), isActive: p.isActive });
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(''); setMsg('');
    try {
      await api.put(`/admin/plans/${p.id}`, { price: Number(f.price), discountPercent: Number(f.discountPercent), durationDays: Number(f.durationDays), benefits: f.benefits.split('\n').map((s) => s.trim()).filter(Boolean).join('|'), isActive: f.isActive });
      setMsg('Saved'); onSaved();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="card space-y-4 p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold"><Crown className="h-5 w-5 text-amber-500" /> {p.name}</h2>
      {msg && <Alert kind="success">{msg}</Alert>}{err && <Alert>{err}</Alert>}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Price (Rs)"><Input type="number" min={0} required value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
        <Field label="Token discount (%)"><Input type="number" min={0} max={100} required value={f.discountPercent} onChange={(e) => setF({ ...f, discountPercent: e.target.value })} /></Field>
      </div>
      <Field label="Duration (days)"><Input type="number" min={1} required value={f.durationDays} onChange={(e) => setF({ ...f, durationDays: e.target.value })} /></Field>
      <Field label="Benefits (one per line)"><Textarea required value={f.benefits} onChange={(e) => setF({ ...f, benefits: e.target.value })} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-sehat-600" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} /> Available for purchase</label>
      <Button loading={busy} className="w-full">Save plan</Button>
    </form>
  );
}

const KIND_LABEL: Record<string, string> = { jazzcash: 'JazzCash', easypaisa: 'EasyPaisa', nayapay: 'NayaPay', sadapay: 'SadaPay', raast: 'Raast', bank: 'Bank transfer (IBAN)', other: 'Other' };

function Methods() {
  const { data, loading, error, reload } = useLoad(() => api.get<{ methods: any[] }>('/admin/payment-methods'));
  const [edit, setEdit] = useState<any | 'new' | null>(null);
  const [err, setErr] = useState('');
  const del = async (m: any) => { if (!confirm(`Remove ${m.name}?`)) return; setErr(''); try { await api.del(`/admin/payment-methods/${m.id}`); reload(); } catch (e: any) { setErr(e.message); } };
  return (
    <div className="card">
      <div className="flex items-center justify-between border-b border-gray-100 p-5"><div><h2 className="text-lg font-bold">Payment methods</h2><p className="text-sm text-ink-500">Account details patients see on the payment page.</p></div><Button onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> Add method</Button></div>
      {err && <div className="p-4"><Alert>{err}</Alert></div>}
      {loading ? <Spinner /> : error ? <div className="p-4"><Alert>{error}</Alert></div> : data!.methods.length === 0 ? <Empty icon={<CreditCard className="h-8 w-8" />} title="No payment methods" hint="Add JazzCash, EasyPaisa, NayaPay or bank details so patients can pay." /> : (
        <Table head={['Method', 'Account title', 'Account number', 'Status', '']}>
          {data!.methods.map((m) => (
            <tr key={m.id}><td className="td font-semibold">{m.name}<div className="text-xs font-normal text-ink-500">{KIND_LABEL[m.kind]}</div></td><td className="td">{m.accountTitle}</td><td className="td font-mono">{m.accountNumber}</td><td className="td"><Badge status={m.isActive ? 'active' : 'expired'}>{m.isActive ? 'Active' : 'Disabled'}</Badge></td>
              <td className="td"><div className="flex gap-2"><Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setEdit(m)}>Edit</Button><Button variant="ghost" className="!px-3 !py-1.5 !text-red-600" onClick={() => del(m)}>Remove</Button></div></td></tr>
          ))}
        </Table>
      )}
      {edit && <MethodForm m={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

function MethodForm({ m, onClose, onDone }: { m: any | null; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: m?.name || '', kind: m?.kind || 'jazzcash', accountTitle: m?.accountTitle || '', accountNumber: m?.accountNumber || '', bankName: m?.bankName || '', instructions: m?.instructions || '', isActive: m?.isActive ?? true });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { m ? await api.put(`/admin/payment-methods/${m.id}`, f) : await api.post('/admin/payment-methods', f); onDone(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); } };
  return (
    <Modal title={m ? 'Edit payment method' : 'Add payment method'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Type"><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value, name: f.name || KIND_LABEL[e.target.value] })}>{Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Display name"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. JazzCash or Meezan Bank" /></Field>
        {(f.kind === 'bank' || f.kind === 'raast') && <Field label="Bank name"><Input value={f.bankName} onChange={(e) => setF({ ...f, bankName: e.target.value })} placeholder="e.g. Meezan Bank" /></Field>}
        <Field label="Account title"><Input required value={f.accountTitle} onChange={(e) => setF({ ...f, accountTitle: e.target.value })} /></Field>
        <Field label="Account number / IBAN / mobile number"><Input required value={f.accountNumber} onChange={(e) => setF({ ...f, accountNumber: e.target.value })} className="font-mono" /></Field>
        <Field label="Instructions for patients (optional)"><Textarea maxLength={500} value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-sehat-600" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} /> Active</label>
        {err && <Alert>{err}</Alert>}
        <Button loading={busy} className="w-full">{m ? 'Save' : 'Add method'}</Button>
      </form>
    </Modal>
  );
}

function Content() {
  const { refreshConfig, user: me } = useAuth();
  const isFounder = me?.role === 'founder';
  const { data, loading, error, reload } = useLoad(() => api.get<{ settings: Record<string, string>; founderPhoto: string | null }>('/admin/settings'));
  const [f, setF] = useState<Record<string, string> | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const msgs = useLoad(() => api.get<{ messages: any[] }>('/admin/messages'));
  const log = useLoad(() => api.get<{ log: any[] }>('/admin/audit'));
  if (loading) return <Spinner />;
  if (error) return <Alert>{error}</Alert>;
  const v = f ?? data!.settings;
  const set = (k: string) => (e: React.ChangeEvent<any>) => setF({ ...v, [k]: e.target.value });

  const save = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(''); setMsg('');
    try {
      await api.put('/admin/settings', {
        ai_enabled: v.ai_enabled === 'true', token_grace_minutes: Number(v.token_grace_minutes), unpaid_hold_minutes: Number(v.unpaid_hold_minutes),
        booking_window_days: Number(v.booking_window_days), booking_lead_minutes: Number(v.booking_lead_minutes), cancel_cutoff_hours: Number(v.cancel_cutoff_hours),
        cancel_refund_percent: Number(v.cancel_refund_percent), reschedule_cutoff_hours: Number(v.reschedule_cutoff_hours), max_reschedules: Number(v.max_reschedules),
        allow_government_hospitals: v.allow_government_hospitals === 'true', queue_arrival_buffer_minutes: Number(v.queue_arrival_buffer_minutes),
        hero_title: v.hero_title, hero_subtitle: v.hero_subtitle, about_mission: v.about_mission, contact_email: v.contact_email, contact_phone: v.contact_phone, contact_address: v.contact_address,
      });
      if (photo && isFounder) { await api.post('/admin/founder-photo', toForm({ photo })); setPhoto(null); }
      setMsg('Settings saved'); setF(null); reload(); refreshConfig();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={save} className="card space-y-5 p-6">
        <h2 className="text-lg font-bold">Platform settings & website content</h2>
        {msg && <Alert kind="success">{msg}</Alert>}{err && <Alert>{err}</Alert>}
        <div className="flex items-center justify-between rounded-xl bg-sehat-50 p-4">
          <div><div className="font-bold">AI assistant</div><div className="text-sm text-ink-500">Helps visitors with booking, tokens, plans and navigation. Never gives medical advice.</div></div>
          <label className="relative inline-flex cursor-pointer items-center"><input type="checkbox" className="peer sr-only" checked={v.ai_enabled === 'true'} onChange={(e) => setF({ ...v, ai_enabled: String(e.target.checked) })} aria-label="AI assistant on or off" /><div className="h-7 w-12 rounded-full bg-gray-300 transition peer-checked:bg-sehat-600 peer-focus-visible:ring-2 peer-focus-visible:ring-sehat-300 after:absolute after:left-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-5" /></label>
        </div>
        <div>
          <h3 className="mb-1 font-bold">Booking, token &amp; cancellation policy</h3>
          <p className="mb-3 text-sm text-ink-500">Appointment duration is set by each doctor. Token validity below is a separate rule: how long a token stays usable after the appointment start (1–2 hours).</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Token validity (minutes, 60–120)" hint="Applies to newly issued tokens"><Input type="number" min={60} max={120} value={v.token_grace_minutes} onChange={set('token_grace_minutes')} /></Field>
            <Field label="Payment hold (minutes)" hint="Slot is auto-released after this"><Input type="number" min={5} max={180} value={v.unpaid_hold_minutes} onChange={set('unpaid_hold_minutes')} /></Field>
            <Field label="Booking window (days ahead)"><Input type="number" min={1} max={90} value={v.booking_window_days} onChange={set('booking_window_days')} /></Field>
            <Field label="Minimum lead time (minutes)" hint="Same-day slots closer than this are hidden"><Input type="number" min={0} max={1440} value={v.booking_lead_minutes} onChange={set('booking_lead_minutes')} /></Field>
            <Field label="Cancel until (hours before)"><Input type="number" min={0} max={168} value={v.cancel_cutoff_hours} onChange={set('cancel_cutoff_hours')} /></Field>
            <Field label="Refund on cancellation (%)"><Input type="number" min={0} max={100} value={v.cancel_refund_percent} onChange={set('cancel_refund_percent')} /></Field>
            <Field label="Reschedule until (hours before)"><Input type="number" min={0} max={168} value={v.reschedule_cutoff_hours} onChange={set('reschedule_cutoff_hours')} /></Field>
            <Field label="Max reschedules per booking"><Input type="number" min={0} max={10} value={v.max_reschedules} onChange={set('max_reschedules')} /></Field>
            <Field label="Queue: leave-home buffer (minutes)" hint="Patients are told to leave this long before their estimated turn"><Input type="number" min={0} max={180} value={v.queue_arrival_buffer_minutes} onChange={set('queue_arrival_buffer_minutes')} /></Field>
          </div>
        </div>
        <div className="flex items-center justify-between rounded-xl bg-gray-50 p-4">
          <div><div className="font-bold">Show government hospitals</div><div className="text-sm text-ink-500">SehatSlot currently serves private hospitals and clinics only. Existing government records are kept hidden unless this is enabled.</div></div>
          <label className="relative inline-flex cursor-pointer items-center"><input type="checkbox" className="peer sr-only" checked={v.allow_government_hospitals === 'true'} onChange={(e) => setF({ ...v, allow_government_hospitals: String(e.target.checked) })} aria-label="Show government hospitals" /><div className="h-7 w-12 rounded-full bg-gray-300 transition peer-checked:bg-sehat-600 peer-focus-visible:ring-2 peer-focus-visible:ring-sehat-300 after:absolute after:left-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-5" /></label>
        </div>
        <Field label="Home page title"><Input value={v.hero_title} onChange={set('hero_title')} /></Field>
        <Field label="Home page subtitle"><Textarea value={v.hero_subtitle} onChange={set('hero_subtitle')} /></Field>
        <Field label="About page mission text"><Textarea value={v.about_mission} onChange={set('about_mission')} /></Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Contact email"><Input type="email" value={v.contact_email} onChange={set('contact_email')} /></Field>
          <Field label="Contact phone"><Input value={v.contact_phone} onChange={set('contact_phone')} /></Field>
          <Field label="Address"><Input value={v.contact_address} onChange={set('contact_address')} /></Field>
        </div>
        {isFounder && (
          <Field label="Founder photograph (About page)" hint="Upload a clear portrait of Muhammad Muneeb. JPG, PNG or WEBP up to 4 MB.">
            <div className="flex items-center gap-4">{data!.founderPhoto && <img src={data!.founderPhoto} alt="Current founder" className="h-16 w-16 rounded-xl object-cover" />}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPhoto(e.target.files?.[0] || null)} className="block text-sm" /></div>
          </Field>
        )}
        <Button loading={busy}>Save settings</Button>
      </form>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="card"><div className="border-b border-gray-100 p-5"><h2 className="font-bold">Contact messages</h2></div>
          {msgs.loading ? <Spinner /> : msgs.data!.messages.length === 0 ? <Empty title="No messages" /> : <ul className="max-h-96 divide-y divide-gray-50 overflow-y-auto">{msgs.data!.messages.map((m) => <li key={m.id} className="p-4 text-sm"><div className="font-semibold">{m.name} <span className="font-normal text-ink-500">· {m.email}</span></div><p className="mt-1 whitespace-pre-line text-ink-700">{m.message}</p><div className="mt-1 text-xs text-ink-300">{fmtDateTime(m.createdAt)}</div></li>)}</ul>}
        </div>
        <div className="card"><div className="border-b border-gray-100 p-5"><h2 className="font-bold">Activity log</h2></div>
          {log.loading ? <Spinner /> : log.data!.log.length === 0 ? <Empty title="No activity yet" /> : <ul className="max-h-96 divide-y divide-gray-50 overflow-y-auto">{log.data!.log.map((l) => <li key={l.id} className="p-3 text-sm"><span className="font-semibold">{l.user || 'System'}</span> · {l.action.replace(/_/g, ' ')} {l.detail && <span className="text-ink-500">({l.detail})</span>}<div className="text-xs text-ink-300">{fmtDateTime(l.createdAt)}</div></li>)}</ul>}
        </div>
      </div>
    </div>
  );
}
