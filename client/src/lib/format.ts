export const TZ = 'Asia/Karachi';

export const rs = (n: number | null | undefined) => `Rs ${(n ?? 0).toLocaleString('en-PK')}`;

export const fmtDate = (d: string | Date) =>
  new Date(typeof d === 'string' && d.length === 10 ? d + 'T00:00:00' : d).toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });

export const fmtDateTime = (d: string | Date) =>
  new Date(d).toLocaleString('en-GB', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });

export const fmtTime = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DAYS_SHORT = DAYS.map((d) => d.slice(0, 3));

/** Today (and offsets) as YYYY-MM-DD in Karachi time. */
export function karachiDate(offsetDays = 0): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + offsetDays * 86400000));
  return parts;
}

export const timeLeft = (iso: string) => {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'overdue';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h left` : `${h}h ${m}m left`;
};

export const imgUrl = (p?: string | null) => p || undefined;
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join('');

export const fmtRange = (a: string, b?: string | null) => (b ? `${fmtTime(a)} – ${fmtTime(b)}` : fmtTime(a));

/** mm:ss until an ISO time (never negative). */
export const countdown = (iso: string) => {
  const sec = Math.max(0, Math.floor((new Date(iso).getTime() - Date.now()) / 1000));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
};

export const fmtWait = (min: number | null | undefined) => {
  if (min == null) return '—';
  if (min <= 0) return 'Any moment now';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
};

/** Clock time (e.g. 10:15 AM) of an ISO instant in Karachi. */
export const fmtClock = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleTimeString('en-GB', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase() : '—';

/** Masks a transaction/account reference, keeping the last 4 characters visible (e.g. "•••• 4821"). */
export const maskRef = (ref?: string | null) => {
  if (!ref) return '—';
  const tail = ref.replace(/\s+/g, '').slice(-4);
  return tail.length < ref.replace(/\s+/g, '').length ? `•••• ${tail}` : ref;
};

/** Receipt number shown on printable/shareable receipts, e.g. "PR-000182". */
export const receiptNo = (id: number | string) => `PR-${String(id).padStart(6, '0')}`;

/** Hospital/clinic code fallback for records created before the `code` column existed. */
export const hospitalCode = (id: number | string) => `HC-${String(id).padStart(5, '0')}`;
