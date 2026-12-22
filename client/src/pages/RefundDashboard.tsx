import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Inbox, LifeBuoy, RotateCcw, Search, Wallet } from 'lucide-react';
import { api, qs } from '../lib/api';
import { usePoll } from '../lib/poll';
import { Container } from '../components/Layout';
import { Thread } from '../components/Thread';
import { Alert, Badge, Button, Empty, Field, Input, Modal, PageHeader, Select, Spinner, StatCard, Table, Tabs, Textarea, useLoad } from '../components/ui';
import { useAuth } from '../lib/auth';
import { fmtDate, fmtDateTime, fmtTime, rs, timeLeft } from '../lib/format';

type Tab = 'refunds' | 'complaints';
const STATUSES = ['pending', 'approved', 'processing', 'processed', 'rejected'];
const STATUS_HELP: Record<string, string> = { pending: 'Requested', approved: 'Approved, payout not sent', processing: 'Payout sent, awaiting verification', processed: 'Verified & processed', rejected: 'Rejected' };
const METHODS = [['jazzcash', 'JazzCash'], ['easypaisa', 'EasyPaisa'], ['nayapay', 'NayaPay'], ['sadapay', 'SadaPay'], ['raast', 'Raast ID'], ['bank', 'Bank account']];

export default function RefundDashboard() {
  const [tab, setTab] = useState<Tab>('refunds');
  const summary = usePoll(() => api.get<any>('/refund-team/summary'), 15000);
  const s = summary.data;
  const by = (k: string) => s?.byStatus?.[k] ?? { count: 0, amount: 0 };
  return (
    <Container className="py-8">
      <PageHeader title="Refund Team" subtitle="Verify, approve and pay refunds, and answer patients. A refund is only marked processed after the transfer is confirmed." />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Waiting for approval" value={s ? `${by('pending').count} · ${rs(by('pending').amount)}` : '-'} tone="amber" icon={<Inbox className="h-5 w-5" />} />
        <StatCard label="Approved / payout in progress" value={s ? by('approved').count + by('processing').count : '-'} tone="blue" icon={<Wallet className="h-5 w-5" />} />
        <StatCard label="Overdue (past 48 h)" value={s?.overdue ?? '-'} tone="red" icon={<AlertTriangle className="h-5 w-5" />} />
        <StatCard label="Open complaints" value={s?.openComplaints ?? '-'} icon={<LifeBuoy className="h-5 w-5" />} />
      </div>
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: 'refunds', label: 'Refund requests', icon: <RotateCcw className="h-4 w-4" />, count: by('pending').count },
        { id: 'complaints', label: 'Complaints', icon: <LifeBuoy className="h-4 w-4" />, count: s?.openComplaints },
      ]} />
      <div className="mt-5">
        {tab === 'refunds' ? <RefundList onChange={summary.refresh} /> : <ComplaintList onChange={summary.refresh} />}
      </div>
    </Container>
  );
}

function RefundList({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState('pending');
  const [kind, setKind] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const list = usePoll(() => api.get<{ refunds: any[] }>(`/refund-team/refunds${qs({ status, kind, search: search.trim() })}`), 10000, [status, kind, search]);
  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-3 border-b border-gray-100 p-4">
        <div className="flex flex-wrap gap-1 rounded-xl bg-gray-100 p-1">
          {['', ...STATUSES].map((o) => <button key={o} onClick={() => setStatus(o)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold capitalize ${status === o ? 'bg-white text-sehat-700 shadow-sm' : 'text-ink-500'}`}>{o || 'All'}</button>)}
        </div>
        <Select className="!w-auto" aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">All types</option><option value="doctor_absent">Doctor absent (100%)</option><option value="hospital_cancelled">Hospital cancelled (100%)</option><option value="doctor_cancelled">Doctor cancelled (100%)</option><option value="expired">Expired token (50%)</option><option value="cancelled">Patient cancelled</option>
        </Select>
        <div className="relative min-w-[12rem] flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" /><Input className="!pl-9" placeholder="Patient, booking, token or transaction ID" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
      </div>
      {list.loading && !list.data ? <Spinner /> : list.error && !list.data ? <div className="p-4"><Alert>{list.error}</Alert></div> : list.data!.refunds.length === 0 ? <Empty icon={<RotateCcw className="h-8 w-8" />} title="No refund requests here" /> : (
        <Table head={['Patient', 'Type / reason', 'Transaction refs', 'Refund', 'Requested', 'Status', '']}>
          {list.data!.refunds.map((r) => (
            <tr key={r.id}>
              <td className="td"><div className="font-semibold">{r.patientName}</div><div className="text-xs text-ink-500">{r.patientCode}</div></td>
              <td className="td"><div className="text-sm font-semibold">{r.kindLabel}</div><div className="max-w-[16rem] truncate text-xs text-ink-500" title={r.causeNote || ''}>{r.causeNote || `${r.tokenNumber || ''} · ${fmtDate(r.date)}`}</div></td>
              <td className="td font-mono text-xs">{r.transactionRefs || '-'}{r.pendingPayments > 0 && <div className="font-sans font-semibold text-amber-700">payment unverified</div>}</td>
              <td className="td"><div className="font-bold text-sehat-700">{rs(r.refundAmount)}</div><div className="text-xs text-ink-500">{r.refundPercent}% of {rs(r.originalAmount)}</div></td>
              <td className="td text-xs">{fmtDateTime(r.createdAt)}{['pending', 'approved', 'processing'].includes(r.status) && <div className={r.overdue ? 'font-bold text-red-600' : 'text-ink-500'}>due {timeLeft(r.dueBy)}</div>}</td>
              <td className="td"><Badge status={r.overdue ? 'overdue' : r.status}>{STATUS_HELP[r.status]}</Badge>{r.patientMessages > 0 && <div className="mt-1 text-xs text-ink-500">{r.patientMessages} patient msg</div>}</td>
              <td className="td"><Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setOpen(r.id)}>Open</Button></td>
            </tr>
          ))}
        </Table>
      )}
      {open && <RefundModal id={open} onClose={() => { setOpen(null); list.refresh(); onChange(); }} onChanged={() => { list.refresh(); onChange(); }} />}
    </div>
  );
}

function RefundModal({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const { user } = useAuth();
  const d = useLoad(() => api.get<any>(`/refund-team/refunds/${id}`), [id]);
  const [note, setNote] = useState('');
  const [f, setF] = useState({ method: '', account: '', title: '', reference: '' });
  const [verified, setVerified] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  if (d.loading && !d.data) return <Modal title="Refund" onClose={onClose}><Spinner /></Modal>;
  if (!d.data) return <Modal title="Refund" onClose={onClose}><Alert>{d.error}</Alert></Modal>;
  const r = d.data.refund;
  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(action); setErr('');
    try { await api.post(`/refund-team/refunds/${id}/action`, { action, note, ...extra }); setNote(''); setRejecting(false); setVerified(false); d.reload(); onChanged(); }
    catch (x: any) { setErr(x.message); } finally { setBusy(''); }
  };
  const method = f.method || r.payoutMethod || '', account = f.account || r.payoutAccount || '', title = f.title || r.payoutTitle || '';
  return (
    <Modal title={`Refund #${r.id} · ${r.kindLabel}`} onClose={onClose} wide>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-3"><Badge status={r.overdue ? 'overdue' : r.status}>{STATUS_HELP[r.status]}</Badge><span className="font-display text-2xl font-extrabold text-sehat-700">{rs(r.refundAmount)}</span><span className="text-sm text-ink-500">{r.refundPercent}% of {rs(r.originalAmount)}</span></div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          {([['Patient', `${r.patientName} (${r.patientCode})`], ['Contact', `${r.patientEmail}${r.patientPhone ? ` · ${r.patientPhone}` : ''}`], ['Booking', `${r.bookingCode || '-'} · ${r.tokenNumber || '-'}`], ['Appointment', `${fmtDate(r.date)} ${fmtTime(r.time)} · ${r.doctorName}`], ['Hospital', r.hospitalName], ['Requested', fmtDateTime(r.createdAt)], ['Reason', r.causeNote || r.kindLabel], ['Refund account', r.payoutAccount ? `${r.payoutMethod} ${r.payoutAccount} (${r.payoutTitle})` : 'not provided yet']] as [string, string][]).map(([k, v]) => (
            <div key={k}><dt className="text-xs text-ink-500">{k}</dt><dd className="font-semibold">{v}</dd></div>
          ))}
        </dl>

        <div>
          <h4 className="mb-2 text-sm font-bold">Original payments</h4>
          {d.data.payments.length === 0 ? <p className="text-sm text-ink-500">No payments recorded.</p> : (
            <div className="overflow-x-auto rounded-xl border border-gray-100"><table className="min-w-full text-sm"><thead><tr className="text-left text-xs text-ink-500"><th className="p-2">Method</th><th className="p-2">Transaction ID</th><th className="p-2">Amount</th><th className="p-2">Status</th><th className="p-2">Receipt / verified</th></tr></thead><tbody>
              {d.data.payments.map((p: any) => <tr key={p.id} className="border-t border-gray-50"><td className="p-2">{p.method}</td><td className="p-2 font-mono text-xs">{p.reference}</td><td className="p-2">{rs(p.amount)}</td><td className="p-2"><Badge status={p.status} /></td><td className="p-2 text-xs">{p.receiptNo ? `${p.receiptNo} · ${fmtDateTime(p.reviewedAt)} by ${p.reviewedBy}` : '-'}</td></tr>)}
            </tbody></table></div>
          )}
        </div>

        {err && <Alert>{err}</Alert>}
        {r.status === 'pending' && (<div className="rounded-xl bg-amber-50 p-4 text-sm"><p className="mb-3">Approve only after you have checked the cancellation reason and that the original payment was verified. The amount is recalculated from verified payments.</p>
          <div className="flex gap-3"><Button loading={busy === 'approve'} onClick={() => act('approve')}><CheckCircle2 className="h-4 w-4" /> Approve {r.refundPercent}% refund</Button><Button variant="danger" onClick={() => setRejecting(true)}>Reject…</Button></div></div>)}
        {r.status === 'approved' && (
          <div className="space-y-3 rounded-xl bg-blue-50 p-4 text-sm">
            <p className="font-semibold">Send {rs(r.refundAmount)} to the patient, then record the transfer.</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Method"><Select value={method} onChange={(e) => setF({ ...f, method: e.target.value })}><option value="">Select</option>{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
              <Field label="Account number / IBAN"><Input value={account} onChange={(e) => setF({ ...f, account: e.target.value })} /></Field>
              <Field label="Account title"><Input value={title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
              <Field label="Transfer reference (from your sending app)"><Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
            </div>
            <div className="flex gap-3"><Button loading={busy === 'start_processing'} disabled={!method || !account || !title || f.reference.trim().length < 4} onClick={() => act('start_processing', { payoutMethod: method, payoutAccount: account, payoutTitle: title, payoutReference: f.reference.trim() })}>Record payout sent</Button><Button variant="danger" onClick={() => setRejecting(true)}>Reject…</Button></div>
          </div>
        )}
        {r.status === 'processing' && (
          <div className="space-y-3 rounded-xl bg-blue-50 p-4 text-sm">
            <p>Payout reference <span className="font-mono font-semibold">{r.refundReference}</span> sent {fmtDateTime(r.payoutStartedAt)}. The patient currently sees "payout sent - not final".</p>
            <label className="flex cursor-pointer items-start gap-2"><input type="checkbox" className="mt-1" checked={verified} onChange={(e) => setVerified(e.target.checked)} /> I confirmed this transfer in the sending account / statement (amount, receiver and reference match).</label>
            <Button loading={busy === 'mark_processed'} disabled={!verified} onClick={() => act('mark_processed', { payoutVerified: true })}><CheckCircle2 className="h-4 w-4" /> Mark as processed</Button>
          </div>
        )}
        {rejecting && (
          <div className="space-y-3 rounded-xl bg-red-50 p-4"><Field label="Reason for rejection (shown to the patient)"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            <div className="flex gap-3"><Button variant="secondary" onClick={() => setRejecting(false)}>Back</Button><Button variant="danger" loading={busy === 'reject'} disabled={note.trim().length < 5} onClick={() => act('reject')}>Reject refund</Button></div></div>
        )}
        {r.status === 'processed' && <Alert kind="success">Processed and verified {fmtDateTime(r.processedAt)} · reference {r.refundReference}.</Alert>}
        {r.status === 'rejected' && <Alert>Rejected: {r.note}</Alert>}
        {['pending', 'approved', 'processing'].includes(r.status) && !rejecting && <Field label="Optional note for the log"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>}

        <div>
          <h4 className="mb-2 flex items-center gap-1.5 text-sm font-bold"><Clock className="h-4 w-4" /> Booking timeline</h4>
          <ul className="space-y-1 text-sm">{d.data.events.map((e: any, i: number) => <li key={i} className="flex justify-between gap-3"><span>{e.event.replace(/_/g, ' ')}{e.detail?.reason ? ` — ${e.detail.reason}` : ''}</span><span className="shrink-0 text-xs text-ink-500">{fmtDateTime(e.at)}</span></li>)}</ul>
        </div>
        <div>
          <h4 className="mb-2 text-sm font-bold">Communication history</h4>
          <Thread messages={d.data.messages} mine={(user?.role === 'founder' || user?.role === 'admin') ? 'founder' : 'refund_team'} internalToggle placeholder="Message the patient…" onSend={async (body, internal) => { await api.post(`/refund-team/refunds/${id}/messages`, { body, internal }); d.reload(); }} />
        </div>
      </div>
    </Modal>
  );
}

function ComplaintList({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState('open');
  const [open, setOpen] = useState<number | null>(null);
  const list = usePoll(() => api.get<{ complaints: any[] }>(`/refund-team/complaints${qs({ status })}`), 10000, [status]);
  return (
    <div className="card">
      <div className="flex gap-1 border-b border-gray-100 p-4">
        <div className="flex gap-1 rounded-xl bg-gray-100 p-1">{['open', 'in_progress', 'resolved', ''].map((o) => <button key={o} onClick={() => setStatus(o)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold capitalize ${status === o ? 'bg-white text-sehat-700 shadow-sm' : 'text-ink-500'}`}>{o ? o.replace('_', ' ') : 'All'}</button>)}</div>
      </div>
      {list.loading && !list.data ? <Spinner /> : list.data!.complaints.length === 0 ? <Empty icon={<LifeBuoy className="h-8 w-8" />} title="No complaints" /> : (
        <Table head={['Ticket', 'Patient', 'Subject', 'Updated', 'Status', '']}>
          {list.data!.complaints.map((c) => (
            <tr key={c.id}><td className="td font-mono text-xs">{c.ticketCode}<div className="font-sans text-ink-500">{c.category}</div></td><td className="td"><div className="font-semibold">{c.patientName}</div><div className="text-xs text-ink-500">{c.patientCode}</div></td><td className="td max-w-xs truncate">{c.subject}{c.lastSender === 'patient' && c.status !== 'resolved' && <div className="text-xs font-semibold text-amber-700">patient waiting for reply</div>}</td><td className="td text-xs">{fmtDateTime(c.updatedAt)}</td><td className="td"><Badge status={c.status === 'open' ? 'pending' : c.status === 'resolved' ? 'approved' : 'confirmed'}>{c.status.replace('_', ' ')}</Badge></td><td className="td"><Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setOpen(c.id)}>Open</Button></td></tr>
          ))}
        </Table>
      )}
      {open && <ComplaintModal id={open} onClose={() => { setOpen(null); list.refresh(); onChange(); }} />}
    </div>
  );
}

function ComplaintModal({ id, onClose }: { id: number; onClose: () => void }) {
  const { user } = useAuth();
  const d = useLoad(() => api.get<any>(`/refund-team/complaints/${id}`), [id]);
  const [resolve, setResolve] = useState(false);
  if (d.loading && !d.data) return <Modal title="Complaint" onClose={onClose}><Spinner /></Modal>;
  if (!d.data) return <Modal title="Complaint" onClose={onClose}><Alert>{d.error}</Alert></Modal>;
  const c = d.data.complaint;
  return (
    <Modal title={`${c.ticketCode} · ${c.subject}`} onClose={onClose} wide>
      <p className="mb-3 text-sm text-ink-500">{c.patientName} ({c.patientCode}) · {c.patientEmail}{c.patientPhone ? ` · ${c.patientPhone}` : ''} · {c.category}{c.refundId ? ` · refund #${c.refundId}` : ''}</p>
      <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={resolve} onChange={(e) => setResolve(e.target.checked)} /> Mark as resolved with my reply</label>
      <Thread messages={d.data.messages} mine={(user?.role === 'founder' || user?.role === 'admin') ? 'founder' : 'refund_team'} placeholder="Reply to the patient…" onSend={async (body) => { await api.post(`/refund-team/complaints/${id}/messages`, { body, status: resolve ? 'resolved' : 'in_progress' }); setResolve(false); d.reload(); }} />
    </Modal>
  );
}
