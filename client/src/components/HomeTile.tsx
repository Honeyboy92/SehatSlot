import { Link } from 'react-router-dom';

/** Shared rounded icon tile used in each role's app-mode "Home" 3-column grid. */
export function HomeTile({ icon: Icon, label, hint, tone = 'green', onClick, to }: { icon: any; label: string; hint: string; tone?: 'green' | 'light'; onClick?: () => void; to?: string }) {
  const badge = tone === 'green' ? 'bg-sehat-600 text-white' : 'bg-sehat-50 text-sehat-700';
  const body = (
    <div className="card portal-tile flex h-full flex-col items-center gap-2 p-3.5 text-center">
      <span className={`flex h-11 w-11 items-center justify-center rounded-2xl ${badge}`}><Icon className="h-5 w-5" /></span>
      <div><div className="text-sm font-bold leading-tight">{label}</div><div className="mt-0.5 text-[11px] leading-tight text-ink-500">{hint}</div></div>
    </div>
  );
  return to ? <Link to={to} className="block h-full">{body}</Link> : <button onClick={onClick} className="block h-full w-full">{body}</button>;
}
