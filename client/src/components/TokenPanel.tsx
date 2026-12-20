import { useState } from 'react';
import { Clock, KeyRound, Search, Ticket } from 'lucide-react';
import { api, qs } from '../lib/api';
import { usePoll } from '../lib/poll';
import { Alert, Button, Empty, Field, Input, Modal, Select, Spinner, Table } from './ui';
import { fmtClock, fmtDate, fmtTime, karachiDate } from '../lib/format';

const TONE: Record<string, string> = { active: 'bg-blue-50 text-blue-800', used: 'bg-sehat-100 text-sehat-800', expired: 'bg-gray-200 text-gray-700', cancelled: 'bg-red-50 text-red-700', rejected: 'bg-red-50 text-red-700' };

/** Accountant token management: see every token of a day, extend an active one (capped) or re-issue a lost code. */
export function TokenPanel({ onChange }: { onChange?: () => void }) {
  const [date, setDate] = useState(karachiDate());
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<{ kind: 'extend' | 'reissue'; t: any } | null>(null);
  const [msg, setMsg] = useState('');
  const list = usePoll(() => api.get<any>(`/staff/tokens${qs({ date, status, search: search.trim() })}`), 8000, [date, status, search]);
  const d = list.data;
  const done = (m: string) => { setModal(null); setMsg(m); list.refresh(); onChange?.(); };

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-3 p-4">
        <Input type="date" className="!w-auto" aria-label="Date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <Select className="!w-auto" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All states</option>
          {['active', 'used', 'expired', 'cancelled', 'rejected'].map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
        </Select>
        <div className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500" />
          <Input className="!pl-9" placeholder="Token, code, patient or booking ID" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {d && <div className="flex flex-wrap gap-1.5 text-xs font-semibold">{Object.entries(d.counts as Record<string, number>).filter(([, n]) => n > 0).map(([k, n]) => <span key={k} className={`rounded-full px-2.5 py-0.5 ${TONE[k]}`}>{n} {k}</span>)}</div>}
      </div>
      {msg && <Alert kind="success">{msg}</Alert>}
      <div className="card">
        {list.loading && !d ? <Spinner /> : list.error && !d ? <Alert>{list.error}</Alert> : d.tokens.length === 0 ? <Empty icon={<Ticket className="h-8 w-8" />} title="No tokens match" hint={`Nothing for ${fmtDate(date)} with these filters.`} /> : (
          <Table head={['Time', 'Token', 'Patient', 'Doctor', 'State', 'Valid until', '']}>
            {d.tokens.map((t: any) => (
              <tr key={t.tokenId}>
                <td className="td font-semibold">{fmtTime(t.time)}</td>
                <td className="td"><div className="font-mono text-sm">{t.tokenNumber}</div><div className="font-mono text-xs text-ink-500">{t.verificationCode}</div></td>
                <td className="td"><div className="font-semibold">{t.patientName}</div><div className="text-xs text-ink-500">{t.patientCode}{t.source === 'walk_in' ? ' · Walk-in' : ''}</div></td>
                <td className="td"><div>{t.doctorName}</div><div className="text-xs text-ink-500">{t.hospitalName}</div></td>
                <td className="td"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[t.state]}`}>{t.state}</span>{t.arrivedAt && <div className="mt-1 text-xs text-ink-500">Arrived {fmtClock(t.arrivedAt)}</div>}</td>
                <td className="td text-sm">{fmtClock(t.expiresAt)}{t.extendedMinutes > 0 && <div className="text-xs text-ink-500">+{t.extendedMinutes} min extended</div>}</td>
                <td className="td">
                  {t.state === 'active' && (
                    <div className="flex gap-2">
                      <Button variant="secondary" className="!px-3 !py-1.5" onClick={() => setModal({ kind: 'extend', t })}><Clock className="h-4 w-4" /> Extend</Button>
                      <Button variant="ghost" className="!px-3 !py-1.5" onClick={() => setModal({ kind: 'reissue', t })}><KeyRound className="h-4 w-4" /> New code</Button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </div>
      {modal?.kind === 'extend' && <ExtendModal t={modal.t} onClose={() => setModal(null)} onDone={(m) => done(m)} />}
      {modal?.kind === 'reissue' && <ReissueModal t={modal.t} onClose={() => setModal(null)} onDone={(m) => done(m)} />}
    </div>
  );
}

function ExtendModal({ t, onClose, onDone }: { t: any; onClose: () => void; onDone: (m: string) => void }) {
  const [minutes, setMinutes] = useState('15');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => { setBusy(true); setErr(''); try { await api.post(`/staff/tokens/${t.tokenId}/extend`, { minutes: Number(minutes), reason }); onDone(`${t.tokenNumber} extended.`); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <Modal title={`Extend ${t.tokenNumber}`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-ink-700">Currently valid until {fmtClock(t.expiresAt)}. A token can never be valid for more than 120 minutes after the slot starts.</p>
        {err && <Alert>{err}</Alert>}
        <Field label="Add minutes"><Select value={minutes} onChange={(e) => setMinutes(e.target.value)}>{[5, 10, 15, 30, 45, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}</Select></Field>
        <Field label="Reason (recorded)"><Input value={reason} maxLength={160} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="flex gap-3"><Button variant="secondary" onClick={onClose}>Back</Button><Button className="flex-1" loading={busy} disabled={reason.trim().length < 3} onClick={submit}>Extend token</Button></div>
      </div>
    </Modal>
  );
}

function ReissueModal({ t, onClose, onDone }: { t: any; onClose: () => void; onDone: (m: string) => void }) {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const submit = async () => { setBusy(true); setErr(''); try { const r = await api.post<{ verificationCode: string }>(`/staff/tokens/${t.tokenId}/reissue`, {}); setCode(r.verificationCode); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <Modal title={`New code for ${t.tokenNumber}`} onClose={code ? () => onDone(`New code issued for ${t.tokenNumber}.`) : onClose}>
      <div className="space-y-4">
        {!code ? (
          <>
            <Alert kind="info">The old code and its QR stop working immediately. The patient finds the new code on their booking page.</Alert>
            {err && <Alert>{err}</Alert>}
            <div className="flex gap-3"><Button variant="secondary" onClick={onClose}>Back</Button><Button className="flex-1" loading={busy} onClick={submit}>Issue new code</Button></div>
          </>
        ) : (
          <>
            <Alert kind="success">New code issued.</Alert>
            <div className="text-center font-mono text-3xl font-extrabold tracking-wider">{code}</div>
            <Button className="w-full" onClick={() => onDone(`New code issued for ${t.tokenNumber}: ${code}`)}>Done</Button>
          </>
        )}
      </div>
    </Modal>
  );
}
