import { FormEvent, useRef, useState } from 'react';
import { CheckCircle2, Eye, Keyboard, ScanLine, XCircle } from 'lucide-react';
import { api, qs } from '../lib/api';
import { Alert, Badge, Button, Empty, Field, Input, Modal, Spinner, Table, Textarea, useLoad } from './ui';
import { QrScanner } from './QrScanner';
import { fmtDate, fmtDateTime, fmtTime, rs, timeLeft } from '../lib/format';

type StatusFilter = 'pending' | 'approved' | 'rejected';

function FilterPills<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: T[] }) {
  return (
    <div className="flex gap-1 rounded-xl bg-ink-50 p-1">
      {options.map((o) => (
        <button key={o} onClick={() => onChange(o)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold capitalize transition ${value === o ? 'bg-ink-paper text-sehat-700 shadow-sm' : 'text-ink-500'}`}>{o}</button>
      ))}
    </div>
  );
}

// ---------- Payments ----------
export function PaymentsPanel({ onChange }: { onChange?: () => void }) {
  const [status, setStatus] = useState<StatusFilter>('pending');
  const { data, loading, error, reload } = useLoad(() => api.get<{ payments: any[] }>(`/staff/payments?status=${status}`), [status]);
  const [view, setView] = useState<any | null>(null);
  const [rejecting, setRejecting] = useState<any | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [received, setReceived] = useState('');
  const [checked, setChecked] = useState(false);

  const decide = async (p: any, decision: 'approve' | 'reject', n = '') => {
    setBusy(true); setErr('');
    try {
      await api.post(`/staff/payments/${p.id}/decision`, decision === 'approve' ? { decision, note: n, verifiedInProvider: checked, receivedAmount: received === '' ? undefined : Number(received) } : { decision, note: n });
      setReceived(''); setChecked(false);
      setView(null); setRejecting(null); setNote('');
      reload(); onChange?.();
    } catch (e: any) { setErr(e.message); reload(); }
    finally { setBusy(false); }
  };

  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-200 p-5">
        <div><h2 className="text-lg font-bold">Appointment payments</h2><p className="text-sm text-ink-500">A screenshot is never proof. Find the transaction ID in the JazzCash / EasyPaisa / bank account, confirm the amount, then approve.</p></div>
        <FilterPills value={status} onChange={setStatus} options={['pending', 'approved', 'rejected']} />
      </div>
      {err && <div className="p-4"><Alert>{err}</Alert></div>}
      {loading ? <Spinner /> : error ? <div className="p-4"><Alert>{error}</Alert></div> : data!.payments.length === 0 ? <Empty title={`No ${status} payments`} /> : (
        <Table head={['Patient', 'Appointment', 'Amount', 'Method / Ref', 'Submitted', 'Status', '']}>
          {data!.payments.map((p) => (
            <tr key={p.id}>
              <td className="td"><div className="font-semibold">{p.patientName}</div><div className="text-xs text-ink-500">{p.patientCode}</div></td>
              <td className="td"><div>{p.doctorName}</div><div className="text-xs text-ink-500">{p.hospitalName} · {fmtDate(p.date)} {fmtTime(p.time)}</div></td>
              <td className="td font-semibold">{rs(p.amount)}</td>
              <td className="td"><div>{p.method}</div><div className="font-mono text-xs text-ink-500">{p.reference}</div></td>
              <td className="td text-xs text-ink-500">{fmtDateTime(p.createdAt)}</td>
              <td className="td"><Badge status={p.status} /></td>
              <td className="td"><button className="btn-secondary !px-3 !py-1.5" onClick={() => { setErr(''); setReceived(''); setChecked(false); setView(p); }}><Eye className="h-4 w-4" /> Review</button></td>
            </tr>
          ))}
        </Table>
      )}
      {view && (
        <Modal title="Review payment" onClose={() => setView(null)} wide>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <a href={`/api/files/payments/${view.id}/screenshot`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-ink-200 bg-ink-50">
              <img src={`/api/files/payments/${view.id}/screenshot`} alt="Payment screenshot" className="max-h-96 w-full object-contain" />
            </a>
            <dl className="space-y-2.5 text-sm">
              {([['Patient', `${view.patientName} (${view.patientCode})`], ['Expected amount', rs(view.amountDue)], ['Amount submitted', rs(view.amount)], ['Method', view.method], ['Transaction ID', view.reference], ['Paid to account', `${view.method || ''} ${view.methodAccount || ''}${view.bankName ? ` (${view.bankName})` : ''}`], ['Sender account', view.payerAccount || 'not given'], ['Paid at (patient says)', view.paidAt ? fmtDateTime(view.paidAt) : 'not given'], view.receiptNo ? ['Receipt no.', view.receiptNo] : ['Submitted', fmtDateTime(view.createdAt)], ['Doctor', view.doctorName], ['Appointment', `${fmtDate(view.date)} ${fmtTime(view.time)}`]] as [string, string][]).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3"><dt className="text-ink-500">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>
              ))}
              {view.reviewNote && <Alert kind="info">Note: {view.reviewNote}</Alert>}
            </dl>
          </div>
          {err && <div className="mt-4"><Alert>{err}</Alert></div>}
          {view.status === 'pending' && (
            <div className="mt-6 space-y-4 border-t border-ink-200 pt-4">
              {view.appointmentStatus === 'cancelled' && <Alert kind="info">This booking was cancelled by the doctor/hospital. Verifying the payment here only confirms the money was received so the Refund Team can refund it - no token is issued.</Alert>}
              <div className="rounded-xl bg-amber-50 p-4">
                <div className="mb-2 text-sm font-bold text-amber-900">Independent verification</div>
                <Field label="Amount you actually received (Rs)"><Input type="number" min={0} value={received} onChange={(e) => setReceived(e.target.value)} placeholder={String(view.amount)} /></Field>
                <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={checked} onChange={(e) => setChecked(e.target.checked)} /> I found this transaction ID in the receiving account / statement and the details match. I am not relying on the screenshot.</label>
              </div>
              <div className="flex justify-end gap-3">
                <Button variant="danger" disabled={busy} onClick={() => { setRejecting(view); setView(null); }}><XCircle className="h-4 w-4" /> Reject</Button>
                <Button loading={busy} disabled={!checked || received === ''} onClick={() => decide(view, 'approve')}><CheckCircle2 className="h-4 w-4" /> Approve payment</Button>
              </div>
            </div>
          )}
        </Modal>
      )}
      {rejecting && (
        <Modal title="Reject payment" onClose={() => setRejecting(null)}>
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); decide(rejecting, 'reject', note); }} className="space-y-4">
            <Field label="Reason (shown to the patient)"><Textarea required minLength={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Amount does not match, or transaction ID not found" /></Field>
            {err && <Alert>{err}</Alert>}
            <div className="flex justify-end gap-3"><Button type="button" variant="secondary" onClick={() => setRejecting(null)}>Back</Button><Button variant="danger" loading={busy}>Reject payment</Button></div>
          </form>
        </Modal>
      )}
    </div>
  );
}

// ---------- Subscription payments ----------
export function SubscriptionsPanel({ onChange }: { onChange?: () => void }) {
  const [status, setStatus] = useState<'pending' | 'active' | 'rejected'>('pending');
  const { data, loading, error, reload } = useLoad(() => api.get<{ subscriptions: any[] }>(`/staff/subscriptions?status=${status}`), [status]);
  const [err, setErr] = useState('');
  const decide = async (id: number, decision: 'approve' | 'reject') => {
    setErr('');
    const verifiedAmount = decision === 'approve' ? Number(window.prompt('Enter the amount received after verifying the reference in the provider statement')) : undefined;
    if (decision === 'approve' && (!verifiedAmount || !Number.isInteger(verifiedAmount))) return;
    try { await api.post(`/staff/subscriptions/${id}/decision`, { decision, verifiedAmount }); reload(); onChange?.(); } catch (e: any) { setErr(e.message); reload(); }
  };
  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-200 p-5">
        <div><h2 className="text-lg font-bold">Subscription payments</h2><p className="text-sm text-ink-500">Approving activates the plan for the patient immediately.</p></div>
        <FilterPills value={status} onChange={setStatus} options={['pending', 'active', 'rejected']} />
      </div>
      {err && <div className="p-4"><Alert>{err}</Alert></div>}
      {loading ? <Spinner /> : error ? <div className="p-4"><Alert>{error}</Alert></div> : data!.subscriptions.length === 0 ? <Empty title={`No ${status} subscriptions`} /> : (
        <Table head={['Patient', 'Plan', 'Amount', 'Method / Ref', 'Submitted', 'Screenshot', status === 'pending' ? 'Action' : 'Status']}>
          {data!.subscriptions.map((s) => (
            <tr key={s.id}>
              <td className="td"><div className="font-semibold">{s.patientName}</div><div className="text-xs text-ink-500">{s.patientCode}</div></td>
              <td className="td">{s.plan} <span className="text-xs text-ink-500">({s.durationDays} days)</span></td>
              <td className="td font-semibold">{rs(s.amount)}</td>
              <td className="td"><div>{s.method}</div><div className="font-mono text-xs text-ink-500">{s.reference}</div></td>
              <td className="td text-xs text-ink-500">{fmtDateTime(s.createdAt)}</td>
              <td className="td"><a className="font-semibold text-sehat-700 underline" target="_blank" rel="noreferrer" href={`/api/files/subscriptions/${s.id}/screenshot`}>View</a></td>
              <td className="td">
                {s.status === 'pending' ? (
                  <div className="flex gap-2"><Button className="!px-3 !py-1.5" onClick={() => decide(s.id, 'approve')}>Approve</Button><Button variant="danger" className="!px-3 !py-1.5" onClick={() => decide(s.id, 'reject')}>Reject</Button></div>
                ) : <Badge status={s.status} />}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

// ---------- Token verification ----------
const STATE_INFO: Record<string, { kind: 'success' | 'error' | 'info'; text: string }> = {
  active: { kind: 'success', text: 'Valid token - ready to verify.' },
  used: { kind: 'error', text: 'ALREADY USED - this token has already been verified. Do not admit again.' },
  expired: { kind: 'error', text: 'EXPIRED - this token can no longer be used.' },
  rejected: { kind: 'error', text: 'REJECTED - this token was rejected earlier.' },
};

export function VerifyPanel({ onChange }: { onChange?: () => void }) {
  const [mode, setMode] = useState<'scan' | 'manual'>('scan');
  const [code, setCode] = useState('');
  const [token, setToken] = useState<any | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const [rejecting, setRejecting] = useState(false);

  const lock=useRef(false);
  const lookup = async (c: string, refresh=false) => {
    if (lock.current && !refresh) return;
    setErr(''); setMsg(''); setToken(null); setRejecting(false);
    if (!c.trim()) return;
    lock.current=true;setRejectNote('');
    setBusy(true);
    try { setToken((await api.get<{ token: any }>(`/staff/verify/lookup${qs({ code: c.trim() })}`)).token); }
    catch (e: any) { setErr(e.message); }
    finally { if(!refresh){lock.current=false;setBusy(false)} }
  };

  const decide = async (decision: 'approve' | 'reject') => {
    if(lock.current || token?.state!=='active') return;
    lock.current=true;
    setBusy(true); setErr('');
    try {
      await api.post('/staff/verify/decision', { code: token.verificationCode, decision, note: rejectNote });
      setMsg(decision === 'approve' ? 'Token verified. Patient may proceed.' : 'Token rejected.');
      setToken(null); setCode(''); setRejecting(false); setRejectNote('');
      onChange?.();
    } catch (e: any) { await lookup(token.verificationCode,true);setErr(e.message); }
    finally { lock.current=false;setBusy(false); }
  };

  const info = token ? STATE_INFO[token.state] : null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="card p-6">
        <h2 className="text-lg font-bold">Verify a token</h2>
        <div className="my-4 grid grid-cols-2 gap-1 rounded-xl bg-ink-100 p-1">
          <button onClick={() => setMode('scan')} className={`flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold ${mode === 'scan' ? 'bg-ink-paper text-sehat-700 shadow-sm' : 'text-ink-500'}`}><ScanLine className="h-4 w-4" /> Scan QR</button>
          <button onClick={() => setMode('manual')} className={`flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold ${mode === 'manual' ? 'bg-ink-paper text-sehat-700 shadow-sm' : 'text-ink-500'}`}><Keyboard className="h-4 w-4" /> Enter code</button>
        </div>
        {mode === 'scan' && token ? <button className="btn-secondary" disabled={busy} onClick={()=>{setToken(null);setCode('');setRejecting(false)}}>Scan another token</button> : mode === 'scan' ? (
          <QrScanner onScan={(t) => { if(lock.current || token)return; setCode(t.replace(/^SEHATSLOT:/, '')); lookup(t); }} />
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); lookup(code); }} className="space-y-3">
            <Field label="Verification code" hint="Printed above the QR code, e.g. K7M2P-9XQ4R"><Input autoFocus disabled={busy} value={code} onChange={e=>{setToken(null);setCode(e.target.value.toUpperCase())}} placeholder="XXXXX-XXXXX" className="font-mono text-lg tracking-wider" maxLength={20} /></Field>
            <Button loading={busy} className="w-full">Check token</Button>
          </form>
        )}
      </div>
      <div className="card p-6">
        <h2 className="mb-4 text-lg font-bold">Result</h2>
        {msg && <div className="mb-4"><Alert kind="success">{msg}</Alert></div>}
        {err && <div className="mb-4"><Alert>{err}</Alert></div>}
        {!token && !msg && !err && <Empty title="Waiting for a token" hint="Scan a QR code or type the verification code to see the details." />}
        {token && info && (
          <div className="space-y-4">
            <h3 role="status" className="text-2xl font-bold text-sehat-800">{token.state==='active'?'VALID':String(token.state).toUpperCase()}</h3>
            <Alert kind={info.kind}>{info.text}{token.state === 'used' && token.verifiedAt && <> Verified {fmtDateTime(token.verifiedAt)}.</>}</Alert>
            <div className="text-center">
              <div className="font-mono text-2xl font-extrabold tracking-wider">{token.verificationCode}</div>
              <div className="text-xs text-ink-500">{token.tokenNumber}</div>
            </div>
            <dl className="divide-y divide-ink-50 text-sm">
              {([['Patient', `${token.patientName} · ${token.patientCode}`], ['Doctor', token.doctorName], ['Hospital', token.hospitalName], ['Appointment', `${fmtDate(token.date)} · ${fmtTime(token.time)}`], ['Expires', `${fmtDateTime(token.expiresAt)}${token.state === 'active' ? ` (${timeLeft(token.expiresAt)})` : ''}`]] as [string, string][]).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-ink-500">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>
              ))}
            </dl>
            {token.state === 'active' && !rejecting && (
              <div className="flex gap-3"><Button className="flex-1" loading={busy} onClick={() => decide('approve')}><CheckCircle2 className="h-4 w-4" /> Approve</Button><Button variant="danger" onClick={() => setRejecting(true)}><XCircle className="h-4 w-4" /> Reject</Button></div>
            )}
            {rejecting && (
              <div className="space-y-3">
                <Field label="Reason for rejecting"><Textarea value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} minLength={3} /></Field>
                <div className="flex gap-3"><Button variant="secondary" onClick={() => setRejecting(false)}>Back</Button><Button variant="danger" className="flex-1" loading={busy} disabled={rejectNote.trim().length < 3} onClick={() => decide('reject')}>Confirm rejection</Button></div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- Refunds ----------
export function RefundsPanel({ onChange: _onChange }: { onChange?: () => void }) {
  const [status, setStatus] = useState<'pending' | 'approved' | 'processing' | 'processed' | 'rejected'>('pending');
  const { data, loading, error } = useLoad(() => api.get<{ refunds: any[] }>(`/staff/refunds?status=${status}`), [status]);
  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-200 p-5">
        <div><h2 className="text-lg font-bold">Refund requests (read-only)</h2><p className="text-sm text-ink-500">Refunds are approved, paid and verified by the Refund Team. Expired tokens refund 50%; doctor absence and hospital cancellation refund 100%.</p></div>
        <FilterPills value={status} onChange={setStatus} options={['pending', 'approved', 'processing', 'processed', 'rejected']} />
      </div>
      {loading ? <Spinner /> : error ? <div className="p-4"><Alert>{error}</Alert></div> : data!.refunds.length === 0 ? <Empty title={`No ${status} refunds`} /> : (
        <Table head={['Patient', 'Token', 'Paid', 'Refund', 'Age', 'Due', 'Status']}>
          {data!.refunds.map((r) => (
            <tr key={r.id}>
              <td className="td"><div className="font-semibold">{r.patientName}</div><div className="text-xs text-ink-500">{r.patientCode}</div></td>
              <td className="td"><div className="font-mono text-xs">{r.tokenNumber}</div><div className="text-xs text-ink-500">{fmtDate(r.date)}</div></td>
              <td className="td">{rs(r.originalAmount)}</td>
              <td className="td font-bold text-sehat-700">{rs(r.refundAmount)} <span className="text-xs font-normal text-ink-500">({r.refundPercent}%)</span></td>
              <td className="td text-xs">{r.createdAt && ['pending','approved','processing'].includes(r.status)
                ? <time dateTime={r.createdAt} title={fmtDateTime(r.createdAt)}>{Math.max(0,Math.floor((Date.now()-Date.parse(r.createdAt))/3600000))} h</time>
                : '-'}</td>
              <td className="td text-xs">{['pending', 'approved', 'processing'].includes(r.status) ? <span className={r.overdue ? 'font-bold text-red-600' : ''}>{timeLeft(r.dueBy)}</span> : r.processedAt ? fmtDateTime(r.processedAt) : '-'}</td>
              <td className="td"><Badge status={r.overdue ? 'overdue' : r.status} />{r.refundReference && <div className="mt-1 font-mono text-xs text-ink-500">{r.refundReference}</div>}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

// ---------- Financial reports ----------
export function ReportsPanel() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { data, loading, error } = useLoad(() => api.get<{ summary: any; transactions: any[] }>(`/staff/reports${qs({ from, to })}`), [from, to]);
  const s = data?.summary;
  const net = s ? s.appointmentRevenue + s.subscriptionRevenue - s.refundsPaid : 0;

  const csv = () => {
    if (!data) return;
    const rows = [['Type', 'ID', 'Date', 'Amount (PKR)', 'Status', 'Patient', 'Reference'], ...data.transactions.map((t) => [t.type, t.id, new Date(t.at).toISOString(), t.amount, t.status, t.patientName, t.reference || ''])];
    const text = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    a.download = 'sehatslot-transactions.csv';
    a.click();
  };

  return (
    <div className="space-y-6">
      <div className="card flex flex-wrap items-end gap-4 p-5">
        <Field label="From"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Button variant="secondary" onClick={() => { setFrom(''); setTo(''); }}>All time</Button>
        <Button variant="secondary" className="ml-auto" onClick={csv} disabled={!data?.transactions.length}>Export CSV</Button>
      </div>
      {loading ? <Spinner /> : error ? <Alert>{error}</Alert> : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[['Appointment revenue', s.appointmentRevenue], ['Subscription revenue', s.subscriptionRevenue], ['Refunds paid', -s.refundsPaid], ['Net revenue', net]].map(([k, v]) => (
              <div key={k as string} className="card p-5"><div className="text-sm text-ink-500">{k}</div><div className={`font-display text-2xl font-bold ${(v as number) < 0 ? 'text-red-600' : ''}`}>{rs(v as number)}</div></div>
            ))}
          </div>
          <p className="text-sm text-ink-500">Refunds still owed: <strong>{rs(s.refundsPending)}</strong> · Payments awaiting review: <strong>{s.paymentsPending}</strong></p>
          <div className="card">
            <div className="border-b border-ink-200 p-5"><h2 className="text-lg font-bold">Transactions</h2></div>
            {data!.transactions.length === 0 ? <Empty title="No transactions in this period" /> : (
              <Table head={['Date', 'Type', 'Patient', 'Reference', 'Amount', 'Status']}>
                {data!.transactions.map((t) => (
                  <tr key={`${t.type}-${t.id}`}>
                    <td className="td text-xs text-ink-500">{fmtDateTime(t.at)}</td>
                    <td className="td capitalize">{t.type}</td>
                    <td className="td">{t.patientName}</td>
                    <td className="td font-mono text-xs">{t.reference || '-'}</td>
                    <td className={`td font-semibold ${t.amount < 0 ? 'text-red-600' : ''}`}>{rs(t.amount)}</td>
                    <td className="td"><Badge status={t.status} /></td>
                  </tr>
                ))}
              </Table>
            )}
          </div>
        </>
      )}
    </div>
  );
}
