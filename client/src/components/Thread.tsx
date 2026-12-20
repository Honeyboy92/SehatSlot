import { FormEvent, useState } from 'react';
import { Send } from 'lucide-react';
import { Alert, Button, Textarea } from './ui';
import { fmtDateTime } from '../lib/format';

const WHO: Record<string, string> = { patient: 'You', refund_team: 'Refund Team', founder: 'SehatSlot admin', accountant: 'Accountant', system: 'SehatSlot (automatic)' };

/** Conversation history + reply box. `mine` is the role of the viewer so their own messages align right. */
export function Thread({ messages, mine, onSend, internalToggle, placeholder = 'Write a message…' }: {
  messages: any[]; mine: string; onSend: (body: string, internal: boolean) => Promise<void>; internalToggle?: boolean; placeholder?: string;
}) {
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await onSend(body, internal); setBody(''); setInternal(false); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  const who = (m: any) => (mine !== 'patient' && m.senderRole === 'patient' ? 'Patient' : mine === 'patient' ? WHO[m.senderRole] || m.senderRole : m.senderName || WHO[m.senderRole] || m.senderRole);
  return (
    <div className="space-y-3">
      <ul className="max-h-72 space-y-2 overflow-y-auto rounded-xl bg-gray-50 p-3">
        {messages.length === 0 && <li className="text-sm text-ink-500">No messages yet.</li>}
        {messages.map((m) => {
          const own = m.senderRole === mine || (mine === 'founder' && m.senderRole === 'refund_team');
          return (
            <li key={m.id} className={`flex ${own ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[88%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${m.internal ? 'border border-dashed border-amber-300 bg-amber-50' : m.senderRole === 'system' ? 'bg-blue-50 text-blue-900' : own ? 'bg-sehat-600 text-white' : 'bg-white'}`}>
                <div className={`mb-0.5 text-[11px] font-semibold uppercase tracking-wide ${own && !m.internal && m.senderRole !== 'system' ? 'text-white/80' : 'text-ink-500'}`}>{who(m)}{m.internal ? ' · internal note' : ''} · {fmtDateTime(m.at)}</div>
                <div className="whitespace-pre-wrap">{m.body}</div>
              </div>
            </li>
          );
        })}
      </ul>
      <form onSubmit={submit} className="space-y-2">
        <Textarea required minLength={2} maxLength={3000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={placeholder} className="!min-h-[70px]" />
        {internalToggle && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Internal note (the patient will not see it)</label>}
        {err && <Alert>{err}</Alert>}
        <Button loading={busy} className="ml-auto"><Send className="h-4 w-4" /> Send</Button>
      </form>
    </div>
  );
}
