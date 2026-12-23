import { useEffect, useRef, useState } from 'react';
import { Bell, Calendar, CheckCircle2, Clock, Wallet, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { usePoll } from '../lib/poll';
import { useAuth } from '../lib/auth';

interface Notif {
  id: number;
  kind: 'booking_confirmed' | 'turn_approaching' | 'turn_now' | 'cancelled' | 'refund' | 'payment' | 'reminder' | 'system';
  title: string;
  body: string;
  appointmentId: number | null;
  refundId: number | null;
  read: boolean;
  createdAt: string;
}

const ICONS: Record<Notif['kind'], typeof Bell> = {
  booking_confirmed: CheckCircle2, turn_approaching: Clock, turn_now: Bell, cancelled: XCircle, refund: Wallet, payment: Wallet, reminder: Clock, system: Calendar,
};

/** Asks for permission once per session and shows a native OS notification for brand-new unread items, best-effort only. */
function pushBrowserNotification(n: Notif) {
  try {
    if (!('Notification' in window)) return;
    if (Notification.permission === 'granted') new Notification(n.title, { body: n.body, tag: `sehatslot-${n.id}` });
  } catch { /* unsupported or blocked - the in-app bell is the reliable channel */ }
}

export function NotificationBell({ light }: { light?: boolean } = {}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const seen = useRef<Set<number>>(new Set());
  const asked = useRef(false);
  const ref = useRef<HTMLDivElement>(null);

  const { data } = usePoll(() => api.get<{ unread: number; items: Notif[] }>('/notifications'), 10000, [user?.id]);

  useEffect(() => {
    if (!data) return;
    if (!asked.current && 'Notification' in window && Notification.permission === 'default') {
      asked.current = true;
      Notification.requestPermission().catch(() => undefined);
    }
    for (const n of data.items) {
      if (!n.read && !seen.current.has(n.id)) pushBrowserNotification(n);
      seen.current.add(n.id);
    }
  }, [data]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => { if (open && ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  if (!user) return null;
  const unread = data?.unread ?? 0;

  const markAll = async () => { await api.post('/notifications/read', {}); };
  const markOne = async (id: number) => { await api.post('/notifications/read', { id }); };

  return (
    <div className="relative" ref={ref}>
      <button
        className={`relative !p-2 ${light ? 'rounded-full p-2 text-white hover:bg-white/10' : 'btn-ghost'}`}
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        onClick={() => setOpen((o) => !o)}
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-[22rem] max-w-[90vw] overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-2xl" role="dialog" aria-label="Notifications">
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
            <span className="font-display font-bold text-ink-900">Notifications</span>
            {unread > 0 && (
              <button className="text-xs font-semibold text-sehat-700 hover:underline" onClick={markAll}>Mark all read</button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {!data?.items.length && <p className="px-4 py-8 text-center text-sm text-ink-500">No notifications yet.</p>}
            {data?.items.map((n) => {
              const Icon = ICONS[n.kind] ?? Bell;
              const inner = (
                <div className={`flex gap-3 border-b border-gray-50 px-4 py-3 text-left transition hover:bg-gray-50 ${!n.read ? 'bg-sehat-50/60' : ''}`}>
                  <Icon className={`mt-0.5 h-4.5 w-4.5 shrink-0 ${n.kind === 'cancelled' ? 'text-rose-600' : n.kind === 'turn_now' ? 'text-emerald-600' : 'text-sehat-600'}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink-900">{n.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-ink-600">{n.body}</p>
                    <p className="mt-1 text-[11px] text-ink-400">{new Date(n.createdAt).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' })}</p>
                  </div>
                  {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-sehat-600" />}
                </div>
              );
              const to = n.appointmentId ? `/booking/${n.appointmentId}` : n.refundId ? '/patient?tab=refunds' : null;
              return to ? (
                <Link key={n.id} to={to} onClick={() => { setOpen(false); if (!n.read) markOne(n.id); }}>{inner}</Link>
              ) : (
                <button key={n.id} className="block w-full" onClick={() => !n.read && markOne(n.id)}>{inner}</button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
