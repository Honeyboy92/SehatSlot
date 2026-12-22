import { useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { api } from '../lib/api';
import { useLoad } from './ui';
import { Alert, Avatar, Empty, Spinner } from './ui';
import { fmtDateTime } from '../lib/format';
import { ChatThread } from './ChatThread';

interface ChatSummary {
  doctorId?: number; doctorName?: string; doctorPhoto?: string; doctorCode?: string; specialization?: string;
  patientId?: number; patientName?: string; patientPhoto?: string; patientCode?: string;
  lastMessage: string | null; lastAt: string | null; unread: number;
}

function ChatListShell({ mine, base }: { mine: 'patient' | 'doctor'; base: string }) {
  const { data, loading, error, reload } = useLoad(() => api.get<{ chats: ChatSummary[] }>(`${base}/chats`));
  const [openId, setOpenId] = useState<number | null>(null);

  if (loading) return <Spinner />;
  if (error) return <Alert>{error}</Alert>;
  const chats = data!.chats;

  if (openId) {
    const row = chats.find((c) => (mine === 'patient' ? c.doctorId : c.patientId) === openId)!;
    return <ChatThreadView mine={mine} base={base} id={openId} name={mine === 'patient' ? row.doctorName! : row.patientName!} photo={mine === 'patient' ? row.doctorPhoto : row.patientPhoto} code={mine === 'patient' ? row.doctorCode : row.patientCode} onBack={() => { setOpenId(null); reload(); }} />;
  }

  if (chats.length === 0) return <div className="card"><Empty icon={<MessageSquare className="h-8 w-8" />} title="No conversations yet" hint={mine === 'patient' ? 'Once you book an appointment, you can message your doctor here.' : 'Once a patient books with you, you can message them here.'} /></div>;

  return (
    <ul className="space-y-2">
      {chats.map((c) => {
        const id = mine === 'patient' ? c.doctorId! : c.patientId!;
        const name = mine === 'patient' ? c.doctorName! : c.patientName!;
        const photo = mine === 'patient' ? c.doctorPhoto : c.patientPhoto;
        const code = mine === 'patient' ? c.doctorCode : c.patientCode;
        return (
          <li key={id}>
            <button onClick={() => setOpenId(id)} className="card flex w-full items-center gap-3 p-3.5 text-left">
              <Avatar src={photo} name={name} size={44} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold">{name}</span>
                  {c.lastAt && <span className="shrink-0 text-[11px] text-ink-400">{fmtDateTime(c.lastAt)}</span>}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm text-ink-500">{c.lastMessage || (mine === 'patient' ? c.specialization : `Patient ${code || ''}`)}</span>
                  {c.unread > 0 && <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-sehat-600 px-1 text-[11px] font-bold text-white">{c.unread}</span>}
                </div>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ChatThreadView({ mine, base, id, name, photo, code, onBack }: { mine: 'patient' | 'doctor'; base: string; id: number; name: string; photo?: string; code?: string; onBack: () => void }) {
  const { data, loading, error } = useLoad(() => api.get<{ messages: any[] }>(`${base}/chats/${id}`));
  const [messages, setMessages] = useState<any[] | null>(null);
  const list = messages ?? data?.messages ?? [];
  const send = async (body: string) => {
    const r = await api.post<{ id: number; createdAt: string }>(`${base}/chats/${id}/messages`, { body });
    setMessages([...list, { id: r.id, senderRole: mine, body, createdAt: r.createdAt }]);
  };
  return (
    <div className="flex h-[70vh] flex-col gap-3">
      <button onClick={onBack} className="flex items-center gap-2 text-sm font-semibold text-sehat-700">&larr; All conversations</button>
      <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
        <Avatar src={photo} name={name} size={36} />
        <div><div className="font-bold">{name}</div>{code && <div className="font-mono text-xs text-ink-500">{code}</div>}</div>
      </div>
      {loading ? <Spinner /> : error ? <Alert>{error}</Alert> : <ChatThread messages={list} mine={mine} onSend={send} placeholder={mine === 'patient' ? 'Message your doctor…' : 'Message your patient…'} />}
    </div>
  );
}

export const PatientChats = () => <ChatListShell mine="patient" base="/patient" />;
export const DoctorChats = () => <ChatListShell mine="doctor" base="/doctor" />;
