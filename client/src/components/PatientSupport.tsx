import { FormEvent, useState } from 'react';
import { CheckCircle2, Circle, Clock, LifeBuoy, MessageSquare, RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { Alert, Badge, Button, Empty, Field, Input, Modal, Select, Spinner, Textarea, useLoad } from './ui';
import { Thread } from './Thread';
import { fmtDate, fmtDateTime, fmtTime, rs, timeLeft } from '../lib/format';

const KIND: Record<string, string> = {
  expired: 'Token expired unused', cancelled: 'You cancelled', doctor_cancelled: 'Doctor cancelled', doctor_absent: 'Doctor absent', hospital_cancelled: 'Hospital cancelled',
};
const METHODS = [['jazzcash', 'JazzCash'], ['easypaisa', 'EasyPaisa'], ['nayapay', 'NayaPay'], ['sadapay', 'SadaPay'], ['raast', 'Raast ID'], ['bank', 'Bank account (IBAN)']];

const STEPS = ['Requested', 'Approved', 'Payout sent', 'Processed'];
const stepIndex = (s: string) => ({ pending: 0, approved: 1, processing: 2, processed: 3 } as Record<string, number>)[s] ?? 0;

const STATUS_TEXT: Record<string, string> = {
  pending: 'Requested - waiting for the Refund Team to verify it. Nothing has been paid yet.',
  approved: 'Approved - the payout has not been sent yet.',
  processing: 'Payout sent - waiting for the Refund Team to confirm it. Not final until it shows Processed.',
  processed: 'Processed - the Refund Team confirmed the transfer.',
  rejected: 'Not approved.',
};

export function PatientRefunds() {
  const { data, loading, error, reload } = useLoad(() => api.get<{ refunds: any[] }>('/patient/refunds'));
  const [open, setOpen] = useState<any | null>(null);
  if (loading) return <Spinner />;
  if (error) return <Alert>{error}</Alert>;
  return (
    <div className="space-y-4">
      <Alert kind="info">Expired, unused tokens are refunded 50%. If a doctor is absent or the hospital cancels, your booking is cancelled automatically and you get a full 100% refund. A refund is only shown as <strong>Processed</strong> after our team has confirmed the transfer. <Link to="/refund-policy" className="font-semibold underline">Read the policy</Link></Alert>
      {data!.refunds.length === 0 ? <div className="card"><Empty icon={<RotateCcw className="h-8 w-8" />} title="No refunds" hint="Refund requests appear here automatically when a booking is cancelled by the doctor or hospital, or a paid token expires unused." /></div> : data!.refunds.map((r) => (
        <article key={r.id} className="card p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-ink-500">{KIND[r.reason] || r.reason} · {r.refundPercent}% refund</div>
              <div className="mt-0.5 font-bold">{r.doctorName} · {r.hospitalName}</div>
              <div className="text-sm text-ink-500">{fmtDate(r.date)} {fmtTime(r.time)}{r.bookingCode ? ` · ${r.bookingCode}` : ''}</div>
            </div>
            <div className="text-right"><div className="font-display text-2xl font-extrabold text-sehat-700">{rs(r.refundAmount)}</div><div className="text-xs text-ink-500">of {rs(r.originalAmount)} paid</div></div>
          </div>
          {r.causeNote && <p className="mt-3 rounded-xl bg-gray-50 p-3 text-sm">Reason: {r.causeNote}</p>}
          {r.status !== 'rejected' ? (
            <ol className="mt-4 grid grid-cols-4 gap-2 text-center text-xs">
              {STEPS.map((s, i) => { const done = i <= stepIndex(r.status); return (
                <li key={s} className={done ? 'font-semibold text-sehat-700' : 'text-ink-500'}>{done ? <CheckCircle2 className="mx-auto mb-1 h-5 w-5" /> : <Circle className="mx-auto mb-1 h-5 w-5" />}{s}</li>
              ); })}
            </ol>
          ) : <div className="mt-4"><Alert>Not approved: {r.rejectReason}</Alert></div>}
          <p className="mt-3 text-sm text-ink-700"><Badge status={r.status} /> <span className="ml-1">{STATUS_TEXT[r.status]}</span></p>
          {['pending', 'approved', 'processing'].includes(r.status) && <p className="mt-1 flex items-center gap-1 text-xs text-ink-500"><Clock className="h-3.5 w-3.5" /> Target: within 24-48 hours of the request ({timeLeft(r.dueBy)})</p>}
          {r.refundReference && <p className="mt-1 text-xs text-ink-500">Transfer reference: <span className="font-mono">{r.refundReference}</span>{r.processedAt ? ` · confirmed ${fmtDateTime(r.processedAt)}` : ''}</p>}
          {['pending', 'approved'].includes(r.status) && !r.payoutAccount && <div className="mt-3"><Alert kind="info">Add the account where we should send your refund so we can pay it as soon as it is approved.</Alert></div>}
          {r.payoutAccount && <p className="mt-2 text-sm">Refund account: <strong>{r.payoutMethod} {r.payoutAccount}</strong> ({r.payoutTitle})</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            {['pending', 'approved'].includes(r.status) && <Button variant="secondary" onClick={() => setOpen({ kind: 'payout', r })}>{r.payoutAccount ? 'Change refund account' : 'Add refund account'}</Button>}
            <Button variant="ghost" onClick={() => setOpen({ kind: 'thread', r })}><MessageSquare className="h-4 w-4" /> Messages &amp; follow-up</Button>
          </div>
        </article>
      ))}
      {open?.kind === 'payout' && <PayoutModal r={open.r} onClose={() => setOpen(null)} onDone={() => { setOpen(null); reload(); }} />}
      {open?.kind === 'thread' && <RefundThread r={open.r} onClose={() => setOpen(null)} />}
    </div>
  );
}

function PayoutModal({ r, onClose, onDone }: { r: any; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ method: r.payoutMethod || 'jazzcash', account: r.payoutAccount || '', title: r.payoutTitle || '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { await api.post(`/patient/refunds/${r.id}/payout-details`, f); onDone(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); } };
  return (
    <Modal title="Where should we send your refund?" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-ink-700">Only enter an account in your own name. SehatSlot staff will never ask for your PIN, password or card details.</p>
        {err && <Alert>{err}</Alert>}
        <Field label="Method"><Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
        <Field label={f.method === 'bank' ? 'IBAN / account number' : 'Mobile account number'}><Input required minLength={6} maxLength={40} value={f.account} onChange={(e) => setF({ ...f, account: e.target.value })} /></Field>
        <Field label="Account title (name on the account)"><Input required minLength={2} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Button className="w-full" loading={busy}>Save refund account</Button>
      </form>
    </Modal>
  );
}

function RefundThread({ r, onClose }: { r: any; onClose: () => void }) {
  const { data, loading, reload } = useLoad(() => api.get<{ messages: any[] }>(`/patient/refunds/${r.id}`), [r.id]);
  return (
    <Modal title={`Refund ${rs(r.refundAmount)} · messages`} onClose={onClose} wide>
      {loading ? <Spinner /> : <Thread messages={data!.messages} mine="patient" placeholder="Ask about your refund…" onSend={async (body) => { await api.post(`/patient/refunds/${r.id}/messages`, { body }); reload(); }} />}
    </Modal>
  );
}

// ---------- Contact us / complaints ----------
const CATS: [string, string][] = [['refund', 'A refund'], ['payment', 'A payment'], ['appointment', 'An appointment'], ['doctor', 'A doctor'], ['hospital', 'A hospital'], ['other', 'Something else']];

export function PatientSupport() {
  const list = useLoad(() => api.get<{ complaints: any[] }>('/patient/complaints'));
  const refunds = useLoad(() => api.get<{ refunds: any[] }>('/patient/refunds'));
  const [f, setF] = useState({ category: 'refund', subject: '', message: '', refundId: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [open, setOpen] = useState<any | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(''); setOk('');
    try {
      await api.post('/patient/complaints', { ...f, refundId: f.refundId ? Number(f.refundId) : null });
      setF({ category: 'refund', subject: '', message: '', refundId: '' }); setOk('Your complaint was sent. You can follow the replies below.'); list.reload();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
      <form onSubmit={submit} className="card space-y-4 p-6 lg:col-span-2">
        <h2 className="flex items-center gap-2 text-lg font-bold"><LifeBuoy className="h-5 w-5 text-sehat-600" /> Contact us</h2>
        <p className="text-sm text-ink-500">Report a problem or follow up on a refund. Our Refund Team replies here and by email.</p>
        {err && <Alert>{err}</Alert>}{ok && <Alert kind="success">{ok}</Alert>}
        <Field label="About"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
        {(f.category === 'refund') && (refunds.data?.refunds.length ?? 0) > 0 && (
          <Field label="Which refund? (optional)"><Select value={f.refundId} onChange={(e) => setF({ ...f, refundId: e.target.value })}><option value="">Not sure / general</option>{refunds.data!.refunds.map((r) => <option key={r.id} value={r.id}>{fmtDate(r.date)} · {rs(r.refundAmount)} · {r.status}</option>)}</Select></Field>
        )}
        <Field label="Subject"><Input required minLength={4} maxLength={120} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></Field>
        <Field label="Details" hint="Include the transaction ID or booking ID if you have it."><Textarea required minLength={10} maxLength={3000} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></Field>
        <Button className="w-full" loading={busy}>Send complaint</Button>
      </form>
      <section className="card lg:col-span-3">
        <div className="border-b border-gray-100 p-5"><h2 className="text-lg font-bold">Your complaints</h2></div>
        {list.loading ? <Spinner /> : list.data!.complaints.length === 0 ? <Empty icon={<MessageSquare className="h-8 w-8" />} title="No complaints yet" /> : (
          <ul className="divide-y divide-gray-50">
            {list.data!.complaints.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-0 flex-1"><div className="truncate font-semibold">{c.subject}</div><div className="text-xs text-ink-500">{c.ticketCode} · {c.category} · {fmtDateTime(c.updatedAt)}</div></div>
                <Badge status={c.status === 'open' ? 'pending' : c.status === 'resolved' ? 'approved' : 'confirmed'}>{c.status.replace('_', ' ')}</Badge>
                <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setOpen(c)}>Open</Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {open && <ComplaintThread c={open} onClose={() => { setOpen(null); list.reload(); }} />}
    </div>
  );
}

function ComplaintThread({ c, onClose }: { c: any; onClose: () => void }) {
  const { data, loading, reload } = useLoad(() => api.get<any>(`/patient/complaints/${c.id}`), [c.id]);
  return (
    <Modal title={`${c.ticketCode} · ${c.subject}`} onClose={onClose} wide>
      {loading ? <Spinner /> : <>
        <p className="mb-3 text-sm text-ink-500">Status: <strong>{data.complaint.status.replace('_', ' ')}</strong>{data.complaint.status === 'resolved' ? ' - reply below to re-open it.' : ''}</p>
        <Thread messages={data.messages} mine="patient" onSend={async (body) => { await api.post(`/patient/complaints/${c.id}/messages`, { body }); reload(); }} />
      </>}
    </Modal>
  );
}
