import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Ban, CalendarClock, CheckCircle2, Clock, FileText, Navigation, Printer } from 'lucide-react';
import { api } from '../lib/api';
import { Container } from '../components/Layout';
import { TokenCard } from '../components/TokenCard';
import { SlotPicker } from '../components/SlotPicker';
import { HoldTimer } from './Booking';
import { Alert, Badge, Button, Field, Modal, Spinner, Textarea, useLoad } from '../components/ui';
import { QueueTracker, Tracker } from '../components/QueueTracker';
import { usePoll } from '../lib/poll';
import { fmtDate, fmtDateTime, fmtRange, fmtTime, rs } from '../lib/format';

const EVENT_LABEL: Record<string, string> = {
  slot_reserved: 'Slot reserved while you pay', payment_submitted: 'Payment submitted for verification', payment_rejected: 'Payment was not accepted — slot held again',
  hold_expired: 'Payment hold expired — slot released', confirmed: 'Booking confirmed, token issued', rescheduled: 'Appointment rescheduled', cancelled: 'Booking cancelled',
  token_expired: 'Token expired unused', consultation_started: 'Consultation started', consultation_completed: 'Consultation completed', queue_skipped: 'Marked absent when called', arrived: 'Arrived at the hospital', appointment_delayed: 'Doctor moved your turn back', appointment_delay_cleared: 'Delay cleared', token_extended: 'Token validity extended', token_reissued: 'Token code re-issued', walk_in_registered: 'Registered at the front desk', queue_recalled: 'Called back into the queue',
  queue_delay: 'Doctor reported a delay', queue_break: 'Doctor took a break', queue_resumed: 'Doctor is available again', queue_paused: 'Queue paused by the doctor', queue_closed: 'Queue closed by the doctor', refund_created: 'Refund created', completed: 'Appointment completed',
};

function eventDetail(e: any) {
  const d = e.detail || {};
  if (e.event === 'rescheduled' && d.from && d.to) return `${fmtDate(d.from.date)} ${fmtTime(d.from.time)} → ${fmtDate(d.to.date)} ${fmtTime(d.to.time)}`;
  if (e.event === 'cancelled' && d.refundAmount) return `Refund ${rs(d.refundAmount)} (${d.refundPercent}%)`;
  if (e.event === 'confirmed' && d.tokenNumber) return `Token ${d.tokenNumber}`;
  if (e.event === 'queue_delay') return d.minutes ? `About ${d.minutes} minutes late${d.note ? ` — ${d.note}` : ''}` : '';
  if (e.event === 'queue_break') return `${d.minutes} minutes${d.note ? ` — ${d.note}` : ''}`;
  if ((e.event === 'queue_paused' || e.event === 'queue_closed') && d.note) return d.note;
  return '';
}

/** Booking confirmation + status + token/QR + timeline + policy-based cancel/reschedule. */
export function BookingDetails() {
  const { id } = useParams();
  const { data, loading, error, reload } = useLoad(() => api.get<any>(`/patient/appointments/${id}`), [id]);
  const a = data?.appointment;
  const tokenQ = useLoad(() => (a?.tokenNumber ? api.get<{ token: any }>(`/patient/appointments/${id}/token`) : Promise.resolve(null)), [id, a?.tokenNumber, a?.tokenStatus, a?.date, a?.time]);
  const [modal, setModal] = useState<'cancel' | 'reschedule' | null>(null);
  const showQueue = ['confirmed', 'completed'].includes(a?.status);
  const live = usePoll(() => (showQueue ? api.get<{ tracker: Tracker }>(`/patient/appointments/${id}/queue`) : Promise.resolve(null)), 5000, [id, showQueue, a?.date, a?.time]);

  // While the payment is being reviewed, check for the decision every 8 seconds.
  useEffect(() => {
    if (a?.status !== 'pending_verification') return;
    const t = setInterval(reload, 8000);
    return () => clearInterval(t);
  }, [a?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading && !data) return <Container className="py-10"><Spinner /></Container>;
  if (error || !a) return <Container className="py-10"><Alert>{error || 'Booking not found'}</Alert><Link to="/patient?tab=appointments" className="btn-secondary mt-4">My appointments</Link></Container>;
  const flags = data.flags, policy = data.policy;
  const token = tokenQ.data?.token ? { ...tokenQ.data.token } : null;

  const headline = {
    confirmed: { kind: 'success' as const, text: 'Your appointment is confirmed.' },
    awaiting_payment: { kind: 'info' as const, text: 'Complete the payment to confirm this appointment.' },
    pending_verification: { kind: 'info' as const, text: 'Payment received — waiting for verification. Your booking ID and token appear as soon as it is approved.' },
    cancelled: { kind: 'error' as const, text: 'This booking was cancelled.' },
    completed: { kind: 'success' as const, text: 'This appointment is completed.' },
    expired: { kind: 'error' as const, text: 'This booking has expired.' },
  }[a.status as string] || { kind: 'info' as const, text: `Status: ${a.status}` };

  return (
    <Container className="max-w-5xl py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold">Booking details</h1>
          {a.bookingCode ? <p className="mt-1 text-ink-500">Booking ID <span className="select-all font-mono font-bold text-ink-900">{a.bookingCode}</span></p> : <p className="mt-1 text-ink-500">A booking ID is issued after your payment is verified.</p>}
        </div>
        <Badge status={a.status} />
      </div>
      <div className="mb-6"><Alert kind={headline.kind}>{headline.text}</Alert></div>

      {a.status === 'awaiting_payment' && (
        <div className="card mb-6 flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="text-sm">Slot held for <HoldTimer until={a.holdUntil} onExpire={reload} /> · amount {rs(a.amountDue)}</div>
          <div className="flex gap-2"><Link to={`/payment/${a.id}`} className="btn-primary">Pay now</Link><Button variant="ghost" onClick={() => setModal('cancel')}>Cancel</Button></div>
        </div>
      )}

      {showQueue && live.data?.tracker && <div className="mb-6"><QueueTracker t={live.data.tracker} fetchedAt={live.fetchedAt} /></div>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <section className="card p-6">
            <h2 className="mb-4 font-bold">Appointment</h2>
            <dl className="divide-y divide-gray-50 text-sm">
              {([
                ['Doctor', `${a.doctorName} · ${a.specialization}`],
                ['Hospital', `${a.hospitalName}${a.hospitalLocation ? `, ${a.hospitalLocation}` : ''}`],
                ['Date', fmtDate(a.date)],
                ['Time', `${fmtRange(a.time, a.endTime)} (${a.durationMinutes} min)`],
                ['Fee', rs(a.fee)],
                ...(a.discount > 0 ? [['Subscription discount', `- ${rs(a.discount)}`]] : []),
                ['Total', rs(a.amountDue)],
                ...(a.rescheduleCount ? [['Rescheduled', `${a.rescheduleCount} time(s)`]] : []),
                ...(a.refundStatus ? [['Refund', `${rs(a.refundAmount)} · ${a.refundStatus}`]] : []),
              ] as [string, string][]).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-ink-500">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>
              ))}
            </dl>
          </section>

          {a.status === 'confirmed' && <DepartureCard appointmentId={a.id} />}

          {(a.status === 'confirmed' || a.status === 'awaiting_payment' || a.status === 'pending_verification') && (
            <section className="card p-6">
              <h2 className="mb-3 font-bold">Cancel or reschedule</h2>
              <ul className="mb-4 space-y-1.5 text-sm text-ink-700">
                {flags.cancelNote && <li className="flex gap-2"><Ban className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" /> {flags.cancelNote}</li>}
                {flags.rescheduleNote && <li className="flex gap-2"><CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-ink-500" /> {flags.rescheduleNote}</li>}
              </ul>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" disabled={!flags.canReschedule} onClick={() => setModal('reschedule')}><CalendarClock className="h-4 w-4" /> Reschedule</Button>
                <Button variant="danger" disabled={!flags.canCancel} onClick={() => setModal('cancel')}><Ban className="h-4 w-4" /> Cancel booking</Button>
              </div>
            </section>
          )}

          <section className="card p-6">
            <h2 className="mb-4 font-bold">Timeline</h2>
            <ol className="space-y-4 border-l-2 border-sehat-100 pl-5">
              {data.events.map((e: any, i: number) => (
                <li key={i} className="relative">
                  <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-white bg-sehat-500" />
                  <div className="text-sm font-semibold">{EVENT_LABEL[e.event] || e.event.replace(/_/g, ' ')}</div>
                  {eventDetail(e) && <div className="text-sm text-ink-700">{eventDetail(e)}</div>}
                  <div className="flex items-center gap-1 text-xs text-ink-500"><Clock className="h-3 w-3" /> {fmtDateTime(e.at)}</div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-4 lg:col-span-2">
          {token ? (
            <>
              <TokenCard token={token} />
              <p className="text-center text-xs text-ink-500">Appointment duration ({a.durationMinutes} min) and token validity ({policy.tokenValidityMinutes} min after start) are separate: the token must be verified before it expires.</p>
            </>
          ) : (
            <div className="card flex flex-col items-center gap-2 p-8 text-center text-sm text-ink-500"><CheckCircle2 className="h-8 w-8 text-ink-300" /> Your QR token is created right after payment is verified.</div>
          )}
          {a.bookingCode && <Link to={`/booking/${a.id}/receipt`} className="btn-secondary w-full"><FileText className="h-4 w-4" /> View digital receipt</Link>}
          <Link to="/patient?tab=appointments" className="btn-ghost w-full">Back to my appointments</Link>
        </aside>
      </div>

      {modal === 'cancel' && <CancelModal a={a} flags={flags} onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />}
      {modal === 'reschedule' && <RescheduleModal a={a} onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />}
    </Container>
  );
}

function CancelModal({ a, flags, onClose, onDone }: { a: any; flags: any; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try { await api.post(`/patient/appointments/${a.id}/cancel`, { reason }); onDone(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="Cancel this booking?" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-ink-700">{fmtDate(a.date)}, {fmtTime(a.time)} with {a.doctorName}.</p>
        <Alert kind="info">{flags.cancelNote}</Alert>
        <Field label="Reason (optional)"><Textarea maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        {err && <Alert>{err}</Alert>}
        <div className="flex gap-3"><Button variant="danger" loading={busy} onClick={go}>Yes, cancel booking</Button><Button variant="ghost" onClick={onClose}>Keep booking</Button></div>
      </div>
    </Modal>
  );
}

function RescheduleModal({ a, onClose, onDone }: { a: any; onClose: () => void; onDone: () => void }) {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [key, setKey] = useState(0);
  const go = async () => {
    setBusy(true); setErr('');
    try { await api.post(`/patient/appointments/${a.id}/reschedule`, { date, time }); onDone(); } catch (e: any) { setErr(e.message); setKey((k) => k + 1); setTime(''); } finally { setBusy(false); }
  };
  return (
    <Modal title="Reschedule appointment" onClose={onClose} wide>
      <div className="space-y-4">
        <p className="text-sm text-ink-700">Currently {fmtDate(a.date)}, {fmtTime(a.time)} with {a.doctorName} at {a.hospitalName}. Your token and QR code stay the same; its validity moves with the new time.</p>
        <SlotPicker doctorId={a.doctorId} hospitalId={a.hospitalId} date={date} time={time} onDate={setDate} onTime={setTime} reloadKey={key} />
        {err && <Alert>{err}</Alert>}
        <div className="flex gap-3"><Button disabled={!date || !time} loading={busy} onClick={go}>Confirm new time</Button><Button variant="ghost" onClick={onClose}>Close</Button></div>
      </div>
    </Modal>
  );
}

/** Printable digital receipt. Only exists for genuinely confirmed bookings (the API refuses otherwise). */
export function Receipt() {
  const { id } = useParams();
  const { data, loading, error } = useLoad(() => api.get<{ receipt: any }>(`/patient/appointments/${id}/receipt`), [id]);
  if (loading) return <Container className="py-10"><Spinner /></Container>;
  if (error || !data) return <Container className="max-w-xl py-10"><Alert>{error || 'Receipt not available'}</Alert><Link to={`/booking/${id}`} className="btn-secondary mt-4">Back to booking</Link></Container>;
  const r = data.receipt;
  const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between gap-4 py-2"><dt className="text-ink-500">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>;
  return (
    <Container className="max-w-2xl py-10">
      <div className="mb-4 flex justify-between gap-3 print:hidden">
        <Link to={`/booking/${id}`} className="btn-ghost">← Booking</Link>
        <Button onClick={() => window.print()}><Printer className="h-4 w-4" /> Print / save as PDF</Button>
      </div>
      <article className="card overflow-hidden print:border print:shadow-none">
        <div className="flex items-center justify-between bg-sehat-600 px-6 py-5 text-white">
          <div><div className="text-xs uppercase tracking-wider text-sehat-100">SehatSlot</div><div className="font-display text-xl font-bold">Digital receipt</div></div>
          <div className="text-right text-sm"><div className="font-mono font-bold">{r.receiptNo}</div>{r.issuedAt && <div className="text-sehat-100">{fmtDateTime(r.issuedAt)}</div>}</div>
        </div>
        <div className="grid gap-6 p-6 sm:grid-cols-3">
          <dl className="divide-y divide-gray-50 text-sm sm:col-span-2">
            <Row k="Booking ID" v={r.bookingCode} />
            <Row k="Token number" v={r.tokenNumber || '-'} />
            <Row k="Patient" v={`${r.patient.name} · ${r.patient.code}`} />
            <Row k="Doctor" v={`${r.doctor.name} · ${r.doctor.specialization}`} />
            <Row k="Hospital" v={r.hospital.name} />
            {r.hospital.address && <Row k="Address" v={r.hospital.address} />}
            {r.hospital.phone && <Row k="Phone" v={r.hospital.phone} />}
            <Row k="Date" v={fmtDate(r.appointment.date)} />
            <Row k="Time" v={`${fmtRange(r.appointment.time, r.appointment.endTime)} (${r.appointment.durationMinutes} min)`} />
            {r.tokenValidUntil && <Row k="Token valid until" v={fmtDateTime(r.tokenValidUntil)} />}
            <Row k="Status" v={`${r.bookingStatus}${r.tokenStatus ? ` · token ${r.tokenStatus}` : ''}`} />
          </dl>
          <div className="text-center">
            {r.qr && <img src={r.qr} alt="Token QR code" className="mx-auto h-36 w-36 [image-rendering:pixelated]" />}
            {r.verificationCode && <div className="mt-1 font-mono text-sm font-bold">{r.verificationCode}</div>}
          </div>
        </div>
        <div className="border-t border-gray-100 p-6">
          <dl className="divide-y divide-gray-50 text-sm">
            <Row k="Consultation fee" v={rs(r.payment.fee)} />
            {r.payment.discount > 0 && <Row k="Subscription discount" v={`- ${rs(r.payment.discount)}`} />}
            <Row k="Total" v={rs(r.payment.total)} />
            <Row k="Amount paid" v={rs(r.payment.paid)} />
            {r.payment.method && <Row k="Payment method" v={r.payment.method} />}
            {r.payment.reference && <Row k="Reference" v={r.payment.reference} />}
          </dl>
          <p className="mt-5 text-xs leading-relaxed text-ink-500">
            Cancellation allowed until {r.policy.cancelCutoffHours} h before the appointment ({r.policy.cancelRefundPercent}% refund). Rescheduling up to {r.policy.maxReschedules} time(s), until {r.policy.rescheduleCutoffHours} h before. The token is valid for {r.policy.tokenValidityMinutes} minutes from the appointment start and for one verification only.
          </p>
        </div>
      </article>
    </Container>
  );
}

interface Departure {
  available: boolean;
  source: 'routing' | 'patient' | 'none';
  travelMinutes: number | null;
  bufferMinutes: number;
  seenAt: string | null;
  seenAtBasis: 'live_queue' | 'booked_slot' | null;
  leaveAt: string | null;
  note: string;
}

/** Honest departure-time suggestion: uses the patient's own travel estimate (or live routing, where configured) - never invented. */
function DepartureCard({ appointmentId }: { appointmentId: number }) {
  const [dep, setDep] = useState<Departure | null>(null);
  const [editing, setEditing] = useState(false);
  const [minutes, setMinutes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = async () => {
    try {
      let locQuery = '';
      if ('geolocation' in navigator) {
        try {
          const pos = await new Promise<GeolocationPosition>((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { timeout: 3000, maximumAge: 300000 }));
          locQuery = `?lat=${pos.coords.latitude}&lng=${pos.coords.longitude}`;
        } catch { /* no permission / no location - routing falls back to the manual estimate */ }
      }
      const r = await api.get<{ departure: Departure }>(`/patient/appointments/${appointmentId}/departure${locQuery}`);
      setDep(r.departure);
    } catch { /* best effort */ }
  };
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [appointmentId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!dep) return null;

  const saveMinutes = async () => {
    setBusy(true); setErr('');
    try {
      const n = minutes.trim() === '' ? null : Number(minutes);
      const r = await api.put<{ departure: Departure }>(`/patient/appointments/${appointmentId}/travel`, { minutes: n });
      setDep(r.departure);
      setEditing(false);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <section className="card p-6">
      <h2 className="mb-3 flex items-center gap-2 font-bold"><Navigation className="h-4 w-4 text-sehat-600" /> When to leave</h2>
      {dep.available ? (
        <>
          <p className="text-2xl font-extrabold text-sehat-700">{new Date(dep.leaveAt!).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' })}</p>
          <p className="mt-1 text-sm text-ink-600">{dep.note}</p>
          <p className="mt-1 text-xs text-ink-400">Estimated turn: {new Date(dep.seenAt!).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' })} ({dep.seenAtBasis === 'live_queue' ? 'live queue' : 'booked slot time'})</p>
        </>
      ) : (
        <p className="text-sm text-ink-600">{dep.note}</p>
      )}
      {editing ? (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="min-w-[140px] flex-1">
            <Field label="Your travel time (minutes)">
              <input className="input" type="number" min={0} max={600} value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="e.g. 30" />
            </Field>
          </div>
          <Button loading={busy} onClick={saveMinutes}>Save</Button>
          <Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
        </div>
      ) : (
        <Button variant="secondary" className="mt-3" onClick={() => { setMinutes(dep.travelMinutes != null && dep.source === 'patient' ? String(dep.travelMinutes) : ''); setEditing(true); }}>
          {dep.source === 'patient' ? 'Edit my travel time' : 'Enter my travel time'}
        </Button>
      )}
      {err && <div className="mt-2"><Alert>{err}</Alert></div>}
    </section>
  );
}
