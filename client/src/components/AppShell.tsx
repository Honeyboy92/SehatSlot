import { ReactNode, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { getBottomTabs, getFab, DASHBOARD_ROOTS, appTitle, hasCustomHeader, AppTab } from '../lib/appNav';
import { NotificationBell } from './NotificationBell';
import { Logo } from './Logo';
import { ThemeSwitch } from './ThemeSwitch';
import { PatientQrSheet } from './PatientQrSheet';

/** Compact native-style chrome used instead of the website Navbar/Footer when useIsAppMode() is true. */
export function AppShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const loc = useLocation();
  const nav = useNavigate();
  const [qrOpen, setQrOpen] = useState(false);
  const isRoot = DASHBOARD_ROOTS.some((r) => loc.pathname === r) || loc.pathname === '/';
  const tabs = user ? getBottomTabs(user.role) : null;
  const fab = user ? getFab(user.role) : null;
  const title = appTitle(loc.pathname, loc.search);
  const customHeader = hasCustomHeader(loc.pathname, loc.search);

  return (
    <div className="flex min-h-screen flex-col bg-ink-paper">
      {!customHeader && (
        <header className="sticky top-0 z-40 flex min-h-[calc(56px+env(safe-area-inset-top))] items-center gap-2 border-b border-ink-100 bg-ink-paper px-3" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          {!isRoot ? (
            <button className="btn-ghost !p-2" aria-label="Back" onClick={() => nav(-1)}><ChevronLeft className="h-5 w-5" /></button>
          ) : (
            <Link to="/" aria-label="SehatSlot home" className="flex shrink-0 items-center"><Logo /></Link>
          )}
          <h1 className="min-w-0 flex-1 truncate text-center font-display text-base font-bold text-ink-900">{title}</h1>
          <div className="flex shrink-0 items-center"><ThemeSwitch/>{user && <NotificationBell />}</div>
        </header>
      )}
      <main className="flex-1 pb-[calc(104px+env(safe-area-inset-bottom))]">{children}</main>
      {tabs && (() => {
        const renderTab = (t: AppTab) => {
          const active = loc.pathname === t.to.split('?')[0] && t.match(loc.search);
          const Icon = t.icon;
          return (
            <Link key={t.to} aria-current={active ? 'page' : undefined} to={t.to} className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 py-2 text-[11px] min-h-12 justify-center font-medium ${active ? 'text-sehat-700' : 'text-ink-500'}`}>
              <Icon className="h-5 w-5" strokeWidth={active ? 2.5 : 2} />
              {t.label}
            </Link>
          );
        };
        // With a center FAB, a spacer tab-width slot is left empty under it so no real tab is ever covered.
        const mid = Math.ceil(tabs.length / 2);
        const left = fab ? tabs.slice(0, mid) : tabs;
        const right = fab ? tabs.slice(mid) : [];
        return (
          <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-ink-100 bg-ink-paper pb-[env(safe-area-inset-bottom)]" aria-label="Main">
            {left.map(renderTab)}
            {fab && <div className="relative w-14 shrink-0">{(
              fab.kind === 'scanner' ? (
                <Link to="/reception?tab=checkin" aria-label="Scan QR" className="absolute left-1/2 top-0 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-sehat-600 text-white shadow-lg ring-4 ring-ink-paper">
                  <fab.icon className="h-6 w-6" strokeWidth={2.25} />
                </Link>
              ) : (
                <button onClick={() => setQrOpen(true)} aria-label="My appointment QR" className="absolute left-1/2 top-0 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-sehat-600 text-white shadow-lg ring-4 ring-ink-paper">
                  <fab.icon className="h-6 w-6" strokeWidth={2.25} />
                </button>
              )
            )}</div>}
            {right.map(renderTab)}
          </nav>
        );
      })()}
      {qrOpen && <PatientQrSheet onClose={() => setQrOpen(false)} />}
    </div>
  );
}
