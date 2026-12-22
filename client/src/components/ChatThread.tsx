import { FormEvent, useState } from 'react';
import { Send } from 'lucide-react';
import { Alert, Button, Textarea } from './ui';
import { fmtDateTime } from '../lib/format';

interface ChatMsg { id: number; senderRole: 'patient' | 'doctor'; body: string; createdAt: string }

/** Two-party doctor<->patient message thread. `mine` is the viewer's own role so their messages align right. */
export function ChatThread({ messages, mine, onSend, placeholder = 'Write a message…' }: {
  messages: ChatMsg[]; mine: 'patient' | 'doctor'; onSend: (body: string) => Promise<void>; placeholder?: string;
}) {
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (!body.trim()) return; setBusy(true); setErr('');
    try { await onSend(body.trim()); setBody(''); } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="flex h-full flex-col gap-3">
      <ul className="flex-1 space-y-2 overflow-y-auto rounded-xl bg-gray-50 p-3">
        {messages.length === 0 && <li className="text-sm text-ink-500">No messages yet. Say hello!</li>}
        {messages.map((m) => {
          const own = m.senderRole === mine;
          return (
            <li key={m.id} className={`flex ${own ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[88%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${own ? 'bg-sehat-600 text-white' : 'bg-white'}`}>
                <div className="whitespace-pre-wrap">{m.body}</div>
                <div className={`mt-1 text-[10px] ${own ? 'text-white/70' : 'text-ink-400'}`}>{fmtDateTime(m.createdAt)}</div>
              </div>
            </li>
          );
        })}
      </ul>
      <form onSubmit={submit} className="flex gap-2">
        <Textarea required minLength={1} maxLength={3000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={placeholder} className="!min-h-[48px] flex-1" />
        {err && <Alert>{err}</Alert>}
        <Button loading={busy} className="!px-4 self-end"><Send className="h-4 w-4" /></Button>
      </form>
    </div>
  );
}
