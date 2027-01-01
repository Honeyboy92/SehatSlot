import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Copy, MapPin, Upload } from 'lucide-react';
import { api, toForm } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Container } from '../components/Layout';
import { DoctorSummary, HospitalTypeBadge, timingSummary } from '../components/DoctorCard';
import { SlotPicker } from '../components/SlotPicker';
import { Alert, Avatar, Button, Empty, Field, Input, Spinner, useLoad } from '../components/ui';
import { karachiDate, countdown, fmtDate, fmtRange, fmtTime, rs } from '../lib/format';

/** Hospital -> date -> exact time slot -> create booking (slot is held), then go to payment. */
export function Booking() {
  const { doctorId } = useParams();
  const [sp] = useSearchParams();
  const { user, loading: authLoading, config } = useAuth();
  const nav = useNavigate();
  const doc = useLoad(() => api.get<{ doctor: DoctorSummary }>(`/public/doctors/${doctorId}`), [doctorId]);
  const profile = useLoad(() => (user?.role === 'patient' ? api.get<any>('/patient/profile') : Promise.resolve(null)), [user?.id]);
  const [hospitalId, setHospitalId] = useState<number | null>(sp.get('hospitalId') ? Number(sp.get('hospitalId')) : null);
  const requested = sp.get('date') || '';
  const preferredDate = /^\d{4}-\d{2}-\d{2}$/.test(requested) && requested >= karachiDate() ? requested : '';
  const [date, setDate] = useState(preferredDate);
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const d = doc.data?.doctor;
  useEffect(() => {
    if (!d) return;
    if (!hospitalId || !d.hospitals.some((h) => h.id === hospitalId)) setHospitalId(d.nextAvailable?.hospitalId ?? d.hospitals[0]?.id ?? null);
  }, [d, hospitalId]);
  useEffect(() => { setDate(preferredDate); }, [hospitalId, preferredDate]);

  const hospital = d?.hospitals.find((h) => h.id === hospitalId);
  const sub = profile.data?.subscription;
  const price = useMemo(() => {
    if (!d || !hospital) return null;
    const fee = hospital.fee ?? d.consultationFee;
    const discount = sub ? Math.round((fee * sub.discountPercent) / 100) : 0;
    return { fee, tokenBase:hospital.tokenBase, discount, due: fee - discount };
  }, [d, hospital, sub]);
  const sched = d?.schedules.filter((x) => x.hospitalId === hospitalId) || [];
  const slotMinutes = sched.find((x) => x.slotMinutes)?.slotMinutes;

  if (authLoading || doc.loading) return <Container className="py-10"><Spinner /></Container>;
  if (!d) return <Container className="py-10"><Alert>{doc.error || 'Doctor not found'}</Alert></Container>;
  if (!user) return <Navigate to="/login" state={{ from: `/book/${doctorId}?${sp.toString()}` }} replace />;
  if (user.role !== 'patient') return <Container className="py-10"><Alert kind="info">Only patient accounts can book appointments. Log in with a patient account.</Alert></Container>;

  const confirm = async () => {
    setBusy(true); setErr('');
    try {
      const r = await api.post<{ appointmentId: number; requiresPayment: boolean }>('/patient/appointments', { doctorId: d.id, hospitalId, date, time, expectedTotal:price?.due });
      nav(r.requiresPayment ? `/payment/${r.appointmentId}` : `/booking/${r.appointmentId}`);
    } catch (e: any) { setErr(e.message); setReloadKey((k) => k + 1); setTime(''); }
    finally { setBusy(false); }
  };
  const holdMin = config?.policy?.holdMinutes ?? 30;

  return (
    <Container className="py-10">
      <h1 className="mb-1 text-3xl font-extrabold">Book an appointment</h1>
      <ol className="booking-track">{['Hospital','Date','Time','Payment'].map((label,i)=><li key={label} aria-current={i===(!hospitalId?0:!date?1:!time?2:3)?'step':undefined}>{i+1}. {label}</li>)}</ol>
      <p className="mb-6 text-ink-500">Pick a hospital or clinic, a date and an exact time. Your slot is reserved for {holdMin} minutes while you pay.</p>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="card p-6">
            <h2 className="mb-3 font-bold">Choose hospital / clinic</h2>
            {d.hospitals.length === 0 ? <Empty title="This doctor has no hospital yet" /> : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {d.hospitals.map((h) => (
                  <button key={h.id} onClick={() => setHospitalId(h.id)} aria-pressed={hospitalId === h.id} className={`rounded-xl border p-4 text-left transition ${hospitalId === h.id ? 'border-sehat-500 bg-sehat-50 ring-2 ring-sehat-200' : 'border-ink-200 hover:border-sehat-300'}`}>
                    <div className="flex items-center justify-between gap-2"><span className="font-semibold">{h.name}</span><HospitalTypeBadge type={h.type} /></div>
                    <div className="mt-1 flex items-start gap-1.5 text-sm text-ink-500"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {[h.address, h.location].filter(Boolean).join(', ')}</div>
                    <div className="mt-2 text-sm font-semibold text-sehat-700">{rs(h.fee ?? d.consultationFee)}</div>
                  </button>
                ))}
              </div>
            )}
            {hospital && sched.length > 0 && (
              <p className="mt-4 rounded-lg bg-ink-50 p-3 text-sm text-ink-700">
                <span className="font-semibold">Regular timings:</span> {timingSummary(d.schedules, hospital.id).join(' | ')}{slotMinutes ? ` · ${slotMinutes} min per patient` : ''}
              </p>
            )}
          </section>
          {hospitalId && <SlotPicker preferredTime={date===preferredDate && hospitalId===Number(sp.get('hospitalId')) ? sp.get('time') || undefined : undefined} doctorId={d.id} hospitalId={hospitalId} date={date} time={time} onDate={setDate} onTime={setTime} reloadKey={reloadKey} />}
        </div>

        <aside>
          <div className="card sticky top-24 p-6">
            <div className="flex items-center gap-3">
              <Avatar src={d.profilePicture} name={d.fullName} size={52} />
              <div><div className="font-bold">{d.fullName}</div><div className="text-sm text-sehat-700">{d.specialization}</div></div>
            </div>
            <dl className="mt-5 space-y-2.5 border-t border-ink-100 pt-4 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-ink-500">Hospital</dt><dd className="text-right font-medium">{hospital?.name || '-'}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Date</dt><dd className="font-medium">{date ? fmtDate(date) : '-'}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Time</dt><dd className="font-medium">{time ? fmtTime(time) : '-'}</dd></div>
              {slotMinutes && <div className="flex justify-between"><dt className="text-ink-500">Consultation</dt><dd className="font-medium">{slotMinutes} min</dd></div>}
            </dl>
            {price && (
              <dl className="mt-4 space-y-2 border-t border-ink-100 pt-4 text-sm">
                <div className="flex justify-between"><dt>Doctor token</dt><dd>{rs(price.tokenBase ?? price.fee)}</dd></div>
                {price.tokenBase != null && <div className="flex justify-between"><dt>Platform fee (30%)</dt><dd>{rs(price.fee-price.tokenBase)}</dd></div>}
                {price.discount > 0 && <div className="flex justify-between text-sehat-700"><dt>{sub.plan} discount ({sub.discountPercent}%)</dt><dd>- {rs(price.discount)}</dd></div>}
                <div className="flex justify-between border-t border-ink-100 pt-2 font-display text-lg font-bold"><dt>Total</dt><dd>{rs(price.due)}</dd></div>
              </dl>
            )}
            {!sub && <p className="mt-3 text-xs text-ink-500"><Link to="/plans" className="font-semibold text-sehat-700 underline">Subscribe</Link> to save on every token.</p>}
            {err && <div className="mt-4"><Alert>{err}</Alert></div>}
            <Button className="mt-5 w-full" disabled={!time || !date || !hospitalId || !price || profile.loading} loading={busy} onClick={confirm}>Reserve slot &amp; continue</Button>
            {config?.policy && (
              <p className="mt-3 text-xs leading-relaxed text-ink-500">
                Free cancellation of an unpaid slot anytime. After payment: cancel up to {config.policy.cancelCutoffHours}h before ({config.policy.cancelRefundPercent}% refund) or reschedule up to {config.policy.maxReschedules}×. Your token stays valid {config.policy.tokenValidityMinutes} min from the appointment start.
              </p>
            )}
          </div>
        </aside>
      </div>
    </Container>
  );
}

/** Live mm:ss countdown; calls onExpire once when it reaches zero. */
export function HoldTimer({ until, onExpire }: { until: string; onExpire: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const left = new Date(until).getTime() - Date.now();
  useEffect(() => { if (left <= 0) onExpire(); }, [left <= 0]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span className={`font-mono font-bold ${left < 120000 ? 'text-red-700' : ''}`}>{countdown(until)}</span>;
}

/** Payment instructions + screenshot upload for one appointment. */
export function Payment() {
  const { id } = useParams();
  const nav = useNavigate();
  const appt = useLoad(() => api.get<{ appointment: any }>(`/patient/appointments/${id}`), [id]);
  const methods = useLoad(() => api.get<{ methods: any[] }>('/patient/payment-methods'));
  const [methodId, setMethodId] = useState<number | null>(null);
  const [reference, setReference] = useState('');
  const [referenceError,setReferenceError]=useState('');
  const [payerAccount, setPayerAccount] = useState('');
  const [paidAt, setPaidAt] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview,setPreview]=useState('');
  const [preparing,setPreparing]=useState(false);
  const selection=useRef(0);
  useEffect(()=>{
    if(!file){setPreview('');return}
    const url=URL.createObjectURL(file);
    setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  async function chooseProof(image?:File){
    const id=++selection.current;
    setErr('');setFile(null);setPreparing(true);
    try {
      if(!image)return;
      const mb=1024*1024;
      if(!['image/png','image/jpeg','image/webp'].includes(image.type)||image.size>5*mb)
        throw Error('Choose a JPG, PNG or WebP image up to 5 MB.');
      if(image.size<=4*mb){setFile(image);return}
      const bitmap=await createImageBitmap(image);
      try {
        const scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));
        const canvas=document.createElement('canvas');
        canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
        const ctx=canvas.getContext('2d')!;
        ctx.fillStyle='#faf9f7';ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
        const blob=await new Promise<Blob|null>(done=>canvas.toBlob(done,'image/jpeg',.9));
        if(!blob||blob.size>4*mb)throw Error('Choose a smaller image under 4 MB.');
        if(id===selection.current)setFile(new File([blob],'payment-proof.jpg',{type:blob.type}));
      } finally {bitmap.close()}
    } catch(error){
      if(id===selection.current)setErr(error instanceof Error ? error.message : 'Choose another image.');
    } finally {if(id===selection.current)setPreparing(false)}
  }
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const { config } = useAuth();
  useEffect(() => { if (methods.data?.methods[0] && methodId === null) setMethodId(methods.data.methods[0].id); }, [methods.data, methodId]);

  if (appt.loading || methods.loading) return <Container className="py-10"><Spinner /></Container>;
  if (appt.error || !appt.data) return <Container className="py-10"><Alert>{appt.error || 'Appointment not found'}</Alert></Container>;
  const a = appt.data.appointment;
  const m = methods.data?.methods.find((x) => x.id === methodId);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || preparing || referenceError) return;
    if (!file) return setErr('Please upload a screenshot of your payment');
    setBusy(true); setErr('');
    try {
      await api.post(`/patient/appointments/${id}/pay`, toForm({ methodId, reference, payerAccount, paidAt: paidAt ? new Date(paidAt).toISOString() : '', screenshot: file }));
      nav(`/booking/${id}`);
    } catch (x: any) {
      if(/transaction ID|payment reference/i.test(x.message))setReferenceError(x.message);
      else setErr(x.message);
    }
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
          {a.status === 'pending_verification' ? 'Your payment has been submitted and is waiting for verification.' : a.status === 'cancelled' ? 'This booking was cancelled (for example, because the payment hold expired). The slot was released — please book again.' : `This appointment is ${a.status.replace('_', ' ')}.`}
        </Alert>
        <div className="mt-4 flex gap-3"><Link to={`/booking/${id}`} className="btn-primary">View booking</Link><Link to="/patient?tab=appointments" className="btn-secondary">My appointments</Link></div>
      </Container>
    );
  }

  return (
    <Container className="max-w-5xl py-10">
      <h1 className="mb-1 text-3xl font-extrabold">Complete your payment</h1>
      {a.holdUntil && <div className="mb-6"><Alert kind="info">Your slot is reserved for <HoldTimer until={a.holdUntil} onExpire={() => appt.reload()} />. If payment is not submitted in time the slot is released automatically.</Alert></div>}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <form onSubmit={submit} className="card space-y-5 p-6 lg:col-span-3">
          <div>
            <h2 className="mb-3 font-bold">1. Choose a payment method</h2>
            {methods.data?.methods.length === 0 ? <Alert kind="info">No payment methods are available right now. Please contact support.</Alert> : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {methods.data?.methods.map((x) => (
                  <button type="button" key={x.id} onClick={() => setMethodId(x.id)} aria-pressed={methodId === x.id} className={`rounded-xl border px-4 py-3 text-left font-semibold transition ${methodId === x.id ? 'border-sehat-500 bg-sehat-50 ring-2 ring-sehat-200' : 'border-ink-200 hover:border-sehat-300'}`}>{x.name}</button>
                ))}
              </div>
            )}
          </div>
          {m && (
            <div className="rounded-xl bg-sehat-50 p-4 text-sm">
              <h2 className="mb-2 font-bold text-sehat-900">2. Send {rs(a.amountDue)} to</h2>
              <div className="flex items-center justify-between gap-3">
                <div><div className="text-ink-500">{m.accountTitle}{m.bankName ? ` · ${m.bankName}` : ''}</div><div className="font-mono text-lg font-bold">{m.accountNumber}</div></div>
                <button type="button" className="btn-secondary !px-3 !py-2" onClick={() => { navigator.clipboard?.writeText(m.accountNumber); setCopied(true); setTimeout(() => setCopied(false), 1500); }}><Copy className="h-4 w-4" /> {copied ? 'Copied' : 'Copy'}</button>
              </div>
              {m.instructions && <p className="mt-3 text-ink-700">{m.instructions}</p>}
            </div>
          )}
          <div>
            <h2 className="mb-3 font-bold">3. Upload proof</h2>
            <div className="space-y-4">
              <Field label="Transaction ID / reference number"><Input required minLength={4} maxLength={60} aria-invalid={!!referenceError} aria-describedby={referenceError?'reference-error':undefined} value={reference} onChange={e=>{setReference(e.target.value);setReferenceError('')}} placeholder="e.g. 12345678901" />{referenceError&&<p role="alert" id="reference-error">{referenceError}</p>}</Field>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Your sending account (optional)" hint="Number or last digits you paid from"><Input maxLength={40} value={payerAccount} onChange={(e) => setPayerAccount(e.target.value)} /></Field>
                <Field label="Time you paid (optional)"><Input type="datetime-local" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} /></Field>
              </div>
              <Field label="Payment screenshot" hint="JPG, PNG or WebP up to 5 MB. Larger images are compressed locally.">
                <label onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void chooseProof(e.dataTransfer.files[0])}} className="flex cursor-pointer items-center gap-3 rounded-xl border-2 focus-within:ring-2 focus-within:ring-sehat-600 border-dashed border-ink-200 p-4 hover:border-sehat-400">
                  <Upload className="h-5 w-5 text-sehat-600" />
                  <span className="text-sm">{file ? file.name : 'Choose screenshot…'}</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={e=>{void chooseProof(e.target.files?.[0]);e.target.value=''}} />
                </label>
                {preparing && <p role="status">Preparing image...</p>}
                {preview && <img className="mt-3 max-h-56 w-full rounded-lg object-contain" src={preview} alt="Selected payment proof. Check the amount and reference before submitting." />}
              </Field>
            </div>
          </div>
          {err && <Alert>{err}</Alert>}
          <div className="flex gap-3"><Button loading={busy} disabled={!m || preparing || !!referenceError} className="flex-1">Submit payment for verification</Button><Button type="button" variant="ghost" onClick={cancel}>Cancel booking</Button></div>
        </form>
        <aside className="lg:col-span-2">
          <div className="card p-6">
            <h2 className="font-bold">Appointment summary</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-ink-500">Doctor</dt><dd className="font-medium">{a.doctorName}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-ink-500">Hospital</dt><dd className="text-right font-medium">{a.hospitalName}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">When</dt><dd className="font-medium">{fmtDate(a.date)}, {fmtRange(a.time, a.endTime)}</dd></div>
              {a.discount > 0 && <div className="flex justify-between text-sehat-700"><dt>Discount</dt><dd>- {rs(a.discount)}</dd></div>}
              <div className="flex justify-between border-t border-ink-100 pt-3 font-display text-xl font-bold"><dt>Amount</dt><dd>{rs(a.amountDue)}</dd></div>
            </dl>
            <p className="mt-4 rounded-lg bg-ink-50 p-3 text-xs text-ink-500">After an accountant verifies your payment, your token and QR code appear in your dashboard. If an issued token expires unused you get a {config?.refundPercent ?? 50}% refund.</p>
          </div>
        </aside>
      </div>
    </Container>
  );
}
