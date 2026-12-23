import { ReactNode } from 'react';
import { Avatar } from './ui';
import { NotificationBell } from './NotificationBell';

/**
 * Big rounded-bottom green hero header used at the top of each role's "Home" tab in app mode -
 * replaces AppShell's slim white top bar on that one screen (see appNav.hasCustomHeader).
 */
export function HeroHeader({ name, idLabel, idValue, photo, extra }: { name: string; idLabel: string; idValue?: string | null; photo?: string | null; extra?: ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-b-[28px] bg-gradient-to-br from-sehat-600 via-sehat-700 to-sehat-800 px-5 pb-6 text-white" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 18px)' }}>
      <svg className="pointer-events-none absolute -right-8 -top-8 h-40 w-40 opacity-10" viewBox="0 0 100 100" fill="none"><circle cx="50" cy="50" r="50" fill="white" /></svg>
      <svg className="pointer-events-none absolute -bottom-10 left-10 h-28 w-28 opacity-10" viewBox="0 0 100 100" fill="none"><circle cx="50" cy="50" r="50" fill="white" /></svg>
      <div className="relative z-10 flex items-center justify-end">
        <NotificationBell light />
      </div>
      <div className="relative z-10 mt-3 flex items-center gap-3">
        <Avatar src={photo || undefined} name={name} size={56} className="ring-2 ring-white/40" />
        <div className="min-w-0">
          <div className="truncate text-lg font-bold leading-tight">{name}</div>
          {idValue && <div className="mt-0.5 text-xs font-medium text-white/75">{idLabel}: <span className="font-mono">{idValue}</span></div>}
        </div>
      </div>
      {extra && <div className="relative z-10 mt-4">{extra}</div>}
    </div>
  );
}
