import { ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { getBottomTabs, DASHBOARD_ROOTS, appTitle, hasCustomHeader } from '../lib/appNav';
import { NotificationBell } from './NotificationBell';
import { Logo } from './Logo';

/** Compact native-style chrome used instead of the website Navbar/Footer when useIsAppMode() is true. */
export function AppShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const loc = useLocation();
  const nav = useNavigate();
  const isRoot = DASHBOARD_ROOTS.some((r) => loc.pathname === r) || loc.pathname === '/';
  const tabs = user ? getBottomTabs(user.role) : null;
  const title = appTitle(loc.pathname, loc.search);
  const customHeader = hasCustomHeader(loc.pathname, loc.search);

  return (
    <div className="flex min-h-screen flex-col bg-[#f6f8f7]">
      {!customHeader && (
        <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-gray-100 bg-white px-3" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          {!isRoot ? (
            <button className="btn-ghost !p-2" aria-label="Back" onClick={() => nav(-1)}><ChevronLeft className="h-5 w-5" /></button>
          ) : (
            <Link to="/" aria-label="SehatSlot home" className="flex shrink-0 items-center"><Logo /></Link>
          )}
          <h1 className="min-w-0 flex-1 truncate text-center font-display text-base font-bold text-ink-900">{title}</h1>
          <div className="flex shrink-0 items-center">{user && <NotificationBell />}</div>
        </header>
      )}
      <main className="flex-1 pb-20">{children}</main>
      {tabs && (
        <nav className="fixed inset-x-0 bottom-0 z-40 flex items-end border-t border-gray-100 bg-white pb-[env(safe-area-inset-bottom)]" aria-label="Main">
          {tabs.map((t) => {
            const active = loc.pathname === t.to.split('?')[0] && t.match(loc.search);
            const Icon = t.icon;
            if (t.raised) {
              return (
                <Link key={t.to} to={t.to} className="relative flex flex-1 flex-col items-center gap-1 pb-1.5 text-[11px] font-medium text-sehat-700">
                  <span className={`-mt-6 flex h-12 w-12 items-center justify-center rounded-full shadow-lg ring-4 ring-white ${active ? 'bg-sehat-800' : 'bg-sehat-600'}`}>
                    <Icon className="h-5.5 w-5.5 text-white" strokeWidth={2.25} />
                  </span>
                  {t.label}
                </Link>
              );
            }
            return (
              <Link key={t.to} to={t.to} className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active ? 'text-sehat-700' : 'text-ink-400'}`}>
                <Icon className="h-5 w-5" strokeWidth={active ? 2.5 : 2} />
                {t.label}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
