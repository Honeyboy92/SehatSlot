import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { CalendarDays, Clock, Copy, Upload } from 'lucide-react';
import { api, toForm } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Container } from '../components/Layout';
import { DoctorSummary, HospitalTypeBadge } from '../components/DoctorCard';
import { Alert, Avatar, Button, Empty, Field, Input, Spinner, useLoad } from '../components/ui';
import { DAYS, fmtDate, fmtTime, karachiDate, rs, timeLeft } from '../lib/format';

/** Hospital -> date -> time slot -> create booking, then go to payment. */
export function Booking() {
  const { doctorId } = useParams();
  const { user, loading: authLoading } = useAuth();
  const nav = useNavigate();
  const doc = useLoad(() => api.get<{ doctor: DoctorSummary }>(`/public/doctors/${doctorId}`), [doctorId]);
  const profile = useLoad(() => (user?.role === 'patient' ? api.get<any>('/patient/profile') : Promise.resolve(null)), [user?.id]);
  const [hospitalId, setHospitalId] = useState<number | null>(null);
  const [date, setDate] = useState(karachiDate(0));
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const d = doc.data?.doctor;
  useEffect(() => { if (d && !hospitalId && d.hospitals[0]) setHospitalId(d.hospitals[0].id); }, [d, hospitalId]);

  const avail = useLoad(
    () => (hospitalId ? api.get<{ slots: { time: string; available: boolean }[]; tokensAvailable: number; tokensTotal: number }>(`/public/doctors/${doctorId}/availability?hospitalId=${hospitalId}&date=${date}`) : Promise.resolve(null)),
    [doctorId, hospitalId, date]
  );
  useEffect(() => { setTime(''); }, [hospitalId, date]);

  const sub = profile.data?.subscription;
  const price = useMemo(() => {
    if (!d) return null;
    const discount = sub ? Math.round((d.consultationFee * sub.discountPercent) / 100) : 0;
    return { fee: d.consultationFee, discount, due: d.consultationFee - discount };
  }, [d, sub]);

  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => { const iso = karachiDate(i); const dt = new Date(iso + 'T00:00:00'); return { iso, label: DAYS[dt.getDay()].slice(0, 3), day: dt.getDate(), month: dt.toLocaleString('en-GB', { month: 'short' }) }; }), []);

  if (authLoading || doc.loading) return <Container className="py-10"><Spinner /></Container>;
  if (!d) return <Container className="py-10"><Alert>{doc.error || 'Doctor not found'}</Alert></Container>;
  if (!user) return <Navigate to="/login" state={{ from: `/book/${doctorId}` }} replace />;
  if (user.role !== 'patient') return <Container className="py-10"><Alert kind="info">Only patient accounts can book appointments. Log in with a patient account.</Alert></Container>;

  const confirm = async () => {
    setBusy(true); setErr('');
    try {
      const r = await api.post<{ appointmentId: number; requiresPayment: boolean }>('/patient/appointments', { doctorId: d.id, hospitalId, date, time });
      nav(r.requiresPayment ? `/payment/${r.appointmentId}` : `/patient?tab=appointments`);
    } catch (e: any) { setErr(e.message); avail.reload(); setTime(''); }
    finally { setBusy(false); }
  };

  const slots = avail.data?.slots || [];
  const hospital = d.hospitals.find((h) => h.id === hospitalId);

  return (
    <Container className="py-10">
      <h1 className="mb-6 text-3xl font-extrabold">Book an appointment token</h1>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="card p-6">
            <h2 className="mb-3 font-bold">1. Choose hospital</h2>
            {d.hospitals.length === 0 ? <Empty title="This doctor has no hospital yet" /> : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {d.hospitals.map((h) => (
                  <button key={h.id} onClick={() => setHospitalId(h.id)} className={`rounded-xl border p-4 text-left transition ${hospitalId === h.id ? 'border-sehat-500 bg-sehat-50 ring-2 ring-sehat-200' : 'border-gray-200 hover:border-sehat-300'}`}>
                    <div className="flex items-center justify-between gap-2"><span className="font-semibold">{h.name}</span><HospitalTypeBadge type={h.type} /></div>
                    <div className="mt-1 text-sm text-ink-500">{h.location}</div>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="card p-6">
            <h2 className="mb-3 flex items-center gap-2 font-bold"><CalendarDays className="h-4 w-4 text-sehat-600" /> 2. Choose date</h2>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
              {days.map((x) => (
                <button key={x.iso} onClick={() => setDate(x.iso)} aria-pressed={date === x.iso} className={`flex w-16 shrink-0 flex-col items-center rounded-xl border py-2.5 transition ${date === x.iso ? 'border-sehat-600 bg-sehat-600 text-white' : 'border-gray-200 hover:border-sehat-300'}`}>
                  <span className="text-xs">{x.label}</span><span className="font-display text-xl font-bold">{x.day}</span><span className="text-xs opacity-80">{x.month}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="card p-6">
            <h2 className="mb-1 flex items-center gap-2 font-bold"><Clock className="h-4 w-4 text-sehat-600" /> 3. Choose time</h2>
            {avail.data && <p className="mb-3 text-sm text-ink-500">{avail.data.tokensAvailable} of {avail.data.tokensTotal} tokens available on {fmtDate(date)}</p>}
            {avail.loading ? <Spinner /> : avail.error ? <Alert>{avail.error}</Alert> : slots.length === 0 ? (
              <Empty title="No timings on this day" hint="This doctor doesn't see patients on this day at this hospital. Try another date." />
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                {slots.map((s) => (
                  <button key={s.time} disabled={!s.available} onClick={() => setTime(s.time)} aria-pressed={time === s.time}
                    className={`rounded-lg border px-2 py-2.5 text-sm font-semibold transition ${time === s.time ? 'border-sehat-600 bg-sehat-600 text-white' : s.available ? 'border-gray-200 hover:border-sehat-400 hover:bg-sehat-50' : 'cursor-not-allowed border-gray-100 bg-gray-50 text-ink-300 line-through'}`}>
                    {fmtTime(s.time)}
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside>
          <div className="card sticky top-24 p-6">
            <div className="flex items-center gap-3">
              <Avatar src={d.profilePicture} name={d.fullName} size={52} />
              <div><div className="font-bold">{d.fullName}</div><div className="text-sm text-sehat-700">{d.specialization}</div></div>
            </div>
            <dl className="mt-5 space-y-2.5 border-t border-gray-100 pt-4 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-ink-500">Hospital</dt><dd className="text-right font-medium">{hospital?.name || '-'}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Date</dt><dd className="font-medium">{fmtDate(date)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Time</dt><dd className="font-medium">{time ? fmtTime(time) : '-'}</dd></div>
            </dl>
            {price && (
              <dl className="mt-4 space-y-2 border-t border-gray-100 pt-4 text-sm">
                <div className="flex justify-between"><dt className="text-ink-500">Consultation</dt><dd>{rs(price.fee)}</dd></div>
                {price.discount > 0 && <div className="flex justify-between text-sehat-700"><dt>{sub.plan} discount ({sub.discountPercent}%)</dt><dd>- {rs(price.discount)}</dd></div>}
                <div className="flex justify-between border-t border-gray-100 pt-2 font-display text-lg font-bold"><dt>Total</dt><dd>{rs(price.due)}</dd></div>
              </dl>
            )}
            {!sub && <p className="mt-3 text-xs text-ink-500"><Link to="/plans" className="font-semibold text-sehat-700 underline">Subscribe</Link> to save on every token.</p>}
            {err && <div className="mt-4"><Alert>{err}</Alert></div>}
            <Button className="mt-5 w-full" disabled={!time || !hospitalId} loading={busy} onClick={confirm}>Continue to payment</Button>
            <p className="mt-3 text-center text-xs text-ink-500">Your slot is held while you pay.</p>
          </div>
        </aside>
      </div>
    </Container>
  );
}

/** Payment instructions + screenshot upload for one appointment. */
export function Payment() {
  const { id } = useParams();
  const nav = useNavigate();
  const appt = useLoad(() => api.get<{ appointment: any }>(`/patient/appointments/${id}`), [id]);
  const methods = useLoad(() => api.get<{ methods: any[] }>('/patient/payment-methods'));
  const [methodId, setMethodId] = useState<number | null>(null);
  const [reference, setReference] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const [, setNow] = useState(0);
  useEffect(() => { const t = setInterval(() => setNow((n) => n + 1), 30000); return () => clearInterval(t); }, []);
  useEffect(() => { if (methods.data?.methods[0] && methodId === null) setMethodId(methods.data.methods[0].id); }, [methods.data, methodId]);

  if (appt.loading || methods.loading) return <Container className="py-10"><Spinner /></Container>;
  if (appt.error || !appt.data) return <Container className="py-10"><Alert>{appt.error || 'Appointment not found'}</Alert></Container>;
  const a = appt.data.appointment;
  const m = methods.data?.methods.find((x) => x.id === methodId);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return setErr('Please upload a screenshot of your payment');
    setBusy(true); setErr('');
    try {
      await api.post(`/patient/appointments/${id}/pay`, toForm({ methodId, reference, screenshot: file }));
      nav('/patient?tab=appointments&paid=1');
    } catch (x: any) { setErr(x.message); }
    finally { setBusy(false); }
  };

  const cancel = async () => {
    if (!confirm('Cancel this booking and release the slot?')) return;
    try { await api.post(`/patient/appointments/${id}/cancel`); nav('/patient?tab=appointments'); } catch (x: any) { setErr(x.message); }
  };

  if (a.status !== 'awaiting_payment') {
    return (
      <Container className="max-w-xl py-12">
        <Alert kind={a.status === 'cancelled' ? 'error' : 'info'}>
          {a.status === 'pending_verification' ? 'Your payment has been submitted and is waiting for verification.' : a.status === 'cancelled' ? 'This booking was cancelled because payment was not completed in time. Please book again.' : `This appointment is ${a.status.replace('_', ' ')}.`}
        </Alert>
        <Link to="/patient?tab=appointments" className="btn-primary mt-4">Go to my appointments</Link>
      </Container>
    );
  }

  return (
    <Container className="max-w-5xl py-10">
      <h1 className="mb-1 text-3xl font-extrabold">Complete your payment</h1>
      {a.holdUntil && <p className="mb-6 text-sm text-amber-700">Your slot is held — {timeLeft(a.holdUntil)}. Unpaid bookings are released automatically.</p>}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <form onSubmit={submit} className="card space-y-5 p-6 lg:col-span-3">
          <div>
            <h2 className="mb-3 font-bold">1. Choose a payment method</h2>
            {methods.data?.methods.length === 0 ? <Alert kind="info">No payment methods are available right now. Please contact support.</Alert> : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {methods.data?.methods.map((x) => (
                  <button type="button" key={x.id} onClick={() => setMethodId(x.id)} aria-pressed={methodId === x.id} className={`rounded-xl border px-4 py-3 text-left font-semibold transition ${methodId === x.id ? 'border-sehat-500 bg-sehat-50 ring-2 ring-sehat-200' : 'border-gray-200 hover:border-sehat-300'}`}>{x.name}</button>
                ))}
              </div>
            )}
          </div>
          {m && (
            <div className="rounded-xl bg-sehat-50 p-4 text-sm">
              <h2 className="mb-2 font-bold text-sehat-900">2. Send {rs(a.amountDue)} to</h2>
              <div className="flex items-center justify-between gap-3">
                <div><div className="text-ink-500">{m.accountTitle}</div><div className="font-mono text-lg font-bold">{m.accountNumber}</div></div>
                <button type="button" className="btn-secondary !px-3 !py-2" onClick={() => { navigator.clipboard?.writeText(m.accountNumber); setCopied(true); setTimeout(() => setCopied(false), 1500); }}><Copy className="h-4 w-4" /> {copied ? 'Copied' : 'Copy'}</button>
              </div>
              {m.instructions && <p className="mt-3 text-ink-700">{m.instructions}</p>}
            </div>
          )}
          <div>
            <h2 className="mb-3 font-bold">3. Upload proof</h2>
            <div className="space-y-4">
              <Field label="Transaction ID / reference number"><Input required minLength={4} maxLength={60} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. 12345678901" /></Field>
              <Field label="Payment screenshot" hint="JPG, PNG or WEBP up to 4 MB">
                <label className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-gray-200 p-4 hover:border-sehat-400">
                  <Upload className="h-5 w-5 text-sehat-600" />
                  <span className="text-sm">{file ? file.name : 'Choose screenshot…'}</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" required className="sr-only" onChange={(e) => setFile(e.target.files?.[0] || null)} />
                </label>
              </Field>
            </div>
          </div>
          {err && <Alert>{err}</Alert>}
          <div className="flex gap-3"><Button loading={busy} disabled={!m} className="flex-1">Submit payment for verification</Button><Button type="button" variant="ghost" onClick={cancel}>Cancel booking</Button></div>
        </form>
        <aside className="lg:col-span-2">
          <div className="card p-6">
            <h2 className="font-bold">Appointment summary</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-ink-500">Doctor</dt><dd className="font-medium">{a.doctorName}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-ink-500">Hospital</dt><dd className="text-right font-medium">{a.hospitalName}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">When</dt><dd className="font-medium">{fmtDate(a.date)}, {fmtTime(a.time)}</dd></div>
              {a.discount > 0 && <div className="flex justify-between text-sehat-700"><dt>Discount</dt><dd>- {rs(a.discount)}</dd></div>}
              <div className="flex justify-between border-t border-gray-100 pt-3 font-display text-xl font-bold"><dt>Amount</dt><dd>{rs(a.amountDue)}</dd></div>
            </dl>
            <p className="mt-4 rounded-lg bg-gray-50 p-3 text-xs text-ink-500">After an accountant verifies your payment, your token and QR code appear in your dashboard. If an issued token expires unused you get a 50% refund.</p>
          </div>
        </aside>
      </div>
    </Container>
  );
}
