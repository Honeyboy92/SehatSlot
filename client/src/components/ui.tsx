import { Snow } from '../components/Snow';
import { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes, forwardRef, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react';
import { initials } from '../lib/format';

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-ink-500" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> <span className="text-sm">{label}…</span>
    </div>
  );
}

export function Empty({ title, hint, icon }: { title: string; hint?: string; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
      {icon && <div className="text-sehat-500">{icon}</div>}
      <p className="font-display text-base font-semibold text-ink-700">{title}</p>
      {hint && <p className="max-w-sm text-sm text-ink-500">{hint}</p>}
    </div>
  );
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'success' | 'info'; children: ReactNode }) {
  const styles = {
    error: 'border-red-200 bg-red-50 text-red-800',
    success: 'border-sehat-200 bg-sehat-50 text-sehat-800',
    info: 'border-blue-200 bg-blue-50 text-blue-800',
  }[kind];
  const Icon = kind === 'success' ? CheckCircle2 : AlertCircle;
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`flex items-start gap-2 rounded-xl border px-3.5 py-3 text-sm ${styles}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

const BADGE: Record<string, string> = {
  confirmed: 'bg-sehat-100 text-sehat-800', active: 'bg-sehat-100 text-sehat-800', approved: 'bg-sehat-100 text-sehat-800', processed: 'bg-sehat-100 text-sehat-800',
  completed: 'bg-blue-100 text-blue-800', used: 'bg-blue-100 text-blue-800',
  pending: 'bg-amber-100 text-amber-800', pending_verification: 'bg-amber-100 text-amber-800', awaiting_payment: 'bg-amber-100 text-amber-800',
  expired: 'bg-ink-50 text-ink-500', cancelled: 'bg-ink-50 text-ink-500',
  rejected: 'bg-red-100 text-red-800', overdue: 'bg-red-100 text-red-800',
  government: 'bg-sky-100 text-sky-800', private: 'bg-violet-100 text-violet-800', clinic: 'bg-teal-100 text-teal-800',
};
const LABEL: Record<string, string> = { pending_verification: 'payment under review', awaiting_payment: 'awaiting payment' };

export function Badge({ status, children }: { status: string; children?: ReactNode }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${BADGE[status] || 'bg-ink-50 text-ink-500'}`}>
      {children ?? LABEL[status] ?? status.replace(/_/g, ' ')}
    </span>
  );
}

export function Avatar({ src, name, size = 40, className = '' }: { src?: string | null; name: string; size?: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (src && !failed) return <img src={src} alt={name} onError={() => setFailed(true)} className={`shrink-0 rounded-full object-cover ${className}`} style={{ width: size, height: size }} />;
  return (
    <div className={`flex shrink-0 items-center justify-center rounded-full bg-sehat-100 font-display font-bold text-sehat-700 ${className}`} style={{ width: size, height: size, fontSize: size / 2.6 }} aria-label={name}>
      {initials(name)}
    </div>
  );
}

export const Field = ({ label, hint, children }: { label: ReactNode; hint?: string; children: ReactNode }) => (
  <label className="block">
    <span className="label">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs text-ink-500">{hint}</span>}
  </label>
);

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className = '', ...p }, ref) => <input ref={ref} className={`input ${className}`} {...p} />);
export const Select = ({ className = '', ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select className={`input ${className}`} {...p} />;
export const Textarea = ({ className = '', ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className={`input min-h-[90px] ${className}`} {...p} />;

export function Button({ variant = 'primary', loading, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; loading?: boolean }) {
  return (
    <button {...p} disabled={p.disabled || loading} className={`btn-${variant} ${p.className || ''}`}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', h);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', h);
      document.body.style.overflow = '';
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-ink-paper shadow-2xl sm:rounded-2xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}>
        <div className="sticky top-0 flex items-center justify-between border-b border-ink-200 bg-ink-paper px-5 py-4">
          <h3 className="text-lg font-bold">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1.5 text-ink-500 hover:bg-ink-50" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; icon?: ReactNode; count?: number }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="portal-tabs -mx-1 flex gap-1 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Sections">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={`flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${value === t.id ? 'bg-sehat-600 text-white shadow-sm' : 'text-ink-700 hover:bg-ink-paper'}`}
        >
          {t.icon}
          {t.label}
          {!!t.count && <span className={`rounded-full px-1.5 text-xs ${value === t.id ? 'bg-ink-paper/25' : 'bg-amber-100 text-amber-800'}`}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function StatCard({ label, value, icon, tone = 'green' }: { label: string; value: ReactNode; icon?: ReactNode; tone?: 'green' | 'amber' | 'blue' | 'red' | 'slate' }) {
  const t = { green: 'bg-sehat-50 text-sehat-700', amber: 'bg-amber-50 text-amber-700', blue: 'bg-blue-50 text-blue-700', red: 'bg-red-50 text-red-700', slate: 'bg-slate-100 text-slate-700' }[tone];
  return (
    <div className="card portal-stat flex items-center gap-4 p-5">
      {icon && <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${t}`}>{icon}</div>}
      <div className="min-w-0">
        <div className="truncate font-display text-2xl font-bold">{value}</div>
        <div className="text-sm text-ink-500">{label}</div>
      </div>
    </div>
  );
}

export const Table = ({ head, children, density }: { head: string[]; children: ReactNode; density?: "comfortable"|"compact" }) => (
  <div data-density={density} className="overflow-x-auto" tabIndex={0} role="region" aria-label={head.join(", ")}>
    <table className="min-w-full divide-y divide-ink-100">
      <thead><tr>{head.map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-ink-100">{children}</tbody>
    </table>
  </div>
);

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="clinic-hero portal-heading mb-6 flex flex-wrap items-end justify-between gap-3">
      <Snow/>
      <div>
        <h1 className="text-2xl font-extrabold sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-ink-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/** Loads data with loading/error state. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setLoading(true);
    fn()
      .then((d) => live && (setData(d), setError('')))
      .catch((e) => live && setError(e.message || 'Failed to load'))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1) };
}
