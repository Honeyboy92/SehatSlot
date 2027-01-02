import { Snow } from '../components/Snow';
import { WorkspaceTools } from './WorkspaceTools';
import { ContactLinks } from './ContactLinks';
import { ThemeSwitch } from './ThemeSwitch';
import { FormEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Bot, LogOut, Menu, Send, X, LayoutDashboard } from 'lucide-react';
import { dashboardPath, useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { Avatar, Spinner } from './ui';
import { NotificationBell } from './NotificationBell';
import { useIsAppMode } from '../lib/appMode';
import { AppShell } from './AppShell';
import { Logo } from './Logo';

export { Logo } from './Logo';

const links = [
  { to: '/', label: 'Home', end: true },
  { to: '/doctors', label: 'Find Doctors' },
  { to: '/hospitals', label: 'Hospitals' },
  { to: '/plans', label: 'Plans' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
];

function Navbar() {
  const { user, logout } = useAuth();
  async function signOut(){await logout();nav('/')}
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const loc = useLocation();
  const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { setOpen(false); }, [loc.key]);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); menuButton.current?.focus(); }
    };
    const desktop = matchMedia('(min-width: 1280px)');
    const resize = () => setOpen(false);
    desktop.addEventListener('change', resize);
    document.addEventListener('keydown', close);
    return () => {
      desktop.removeEventListener('change', resize);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const destinations = links.map(link => (
    <NavLink key={link.to} to={link.to} end={link.end} className="site-link" onClick={() => setOpen(false)}>
      {link.label}
    </NavLink>
  ));

  return (
    <header className="print:hidden sticky top-0 z-40 border-b border-ink-100 bg-ink-paper">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link to="/" aria-label="SehatSlot home"><Logo /></Link>
        <nav className="hidden items-center gap-1 xl:flex" aria-label="Main">{destinations}</nav>
        <div className="hidden items-center gap-2 xl:flex">
          <ThemeSwitch/>
          {user ? (
            <>
              <Link to={dashboardPath(user.role)} className="btn-secondary !py-2"><LayoutDashboard className="h-4 w-4" /> Dashboard</Link>
              {user.role === 'patient' && <NotificationBell />}
              <Link to="/account-security" aria-label="Account security"><Avatar src={user.profilePicture} name={user.fullName} size={36} /></Link>
              <button className="btn-ghost !p-2" aria-label="Log out" onClick={signOut}><LogOut className="h-4 w-4" /></button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn-ghost">Log in</Link>
              <Link to="/register" className="btn-primary">Get started</Link>
            </>
          )}
        </div>
        <div className="flex items-center gap-1 xl:hidden">
          <ThemeSwitch/>
          {user?.role === 'patient' && <NotificationBell />}
          <button className="btn-ghost !p-2" ref={menuButton} aria-label="Menu" aria-controls={open ? "mobile-navigation" : undefined} aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
      </div>
      {open && (
        <div id="mobile-navigation" className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-ink-100 bg-ink-paper px-4 pb-4 pt-2 xl:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile">{destinations}</nav>
          <div className="mt-3 flex flex-wrap gap-2 border-t border-ink-100 pt-3">
            {user ? (
              <>
                <Link to={dashboardPath(user.role)} className="btn-primary flex-1">Dashboard</Link>
                <Link to="/account-security" className="btn-secondary">Security</Link>
                <button className="btn-secondary" onClick={signOut}>Log out</button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn-secondary flex-1">Log in</Link>
                <Link to="/register" className="btn-primary flex-1">Get started</Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

function Footer() {
  const { config } = useAuth();
  return (
    <footer className="clinic-hero print:hidden mt-20 bg-[color:var(--hover)] text-white [overflow-wrap:anywhere]">
      <Snow/>
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[2fr_1fr_minmax(13rem,1fr)]">
        <div className="min-w-0">
          <Logo light />
          <p className="mt-4 max-w-sm text-sm leading-relaxed">
            Book your appointment and spend less time in line.
          </p>
          <ContactLinks footer/>
        </div>
        <div>
          <h2 className="mb-3 text-sm font-semibold text-white">Platform</h2>
          <ul className="space-y-2 text-sm">
            <li><Link className="hover:underline underline-offset-4 focus-visible:outline-white" to="/doctors">Find Doctors</Link></li>
            <li><Link className="hover:underline underline-offset-4 focus-visible:outline-white" to="/hospitals">Hospitals</Link></li>
            <li><Link className="hover:underline underline-offset-4 focus-visible:outline-white" to="/plans">Subscription Plans</Link></li>
            <li><Link className="hover:underline underline-offset-4 focus-visible:outline-white" to="/refund-policy">Refund Policy</Link></li>
            <li><Link className="hover:underline underline-offset-4 focus-visible:outline-white" to="/privacy-policy">Privacy Policy</Link></li>
          </ul>
        </div>
        <div>
          <h2 className="mb-3 text-sm font-semibold text-white">Company</h2>
          <ul className="space-y-2 text-sm">
            <li><Link className="hover:underline underline-offset-4 focus-visible:outline-white" to="/about">About Us</Link></li>
            <li><Link className="hover:underline underline-offset-4 focus-visible:outline-white" to="/contact">Contact Us</Link></li>
            {config?.content.contactEmail && <li>{config.content.contactEmail}</li>}
          </ul>
        </div>
      </div>
      <div className="border-t border-white/25 px-4 py-5 max-sm:pb-24 text-center text-xs">
        © {new Date().getFullYear()} SehatSlot · Karachi, Pakistan. For emergencies call 1122 or go to the nearest emergency department.
      </div>
    </footer>
  );
}

interface Msg { role: 'user' | 'assistant'; content: string }

function AssistantWidget() {
  const { config } = useAuth();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([
    { role: 'assistant', content: 'Hi! I can help you find your way around SehatSlot: booking, payments, QR tokens, refunds and plans. I cannot give medical advice.' },
  ]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, open]);

  if (!config?.aiEnabled) return null;

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const message = text.trim();
    if (!message || busy) return;
    const history = msgs.slice(1).slice(-8);
    setMsgs((m) => [...m, { role: 'user', content: message }]);
    setText('');
    setBusy(true);
    try {
      const r = await api.post<{ reply: string }>('/assistant', { message, history });
      setMsgs((m) => [...m, { role: 'assistant', content: r.reply }]);
    } catch (err: any) {
      setMsgs((m) => [...m, { role: 'assistant', content: err.message }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {open && (
        <div onKeyDown={e=>{if(e.key==="Escape")setOpen(false)}} className="fixed bottom-24 right-4 z-50 flex h-[28rem] max-h-[70vh] w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-ink-100 bg-ink-paper shadow-2xl sm:right-6" role="dialog" aria-label="SehatSlot assistant">
          <div className="flex items-center gap-2 bg-sehat-600 px-4 py-3 text-white">
            <Bot className="h-5 w-5" /> <span className="font-display font-bold">SehatSlot Assistant</span>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto bg-ink-50 p-4">
            {msgs.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm ${m.role === 'user' ? 'bg-sehat-600 text-white' : 'bg-ink-paper text-ink-700 shadow-sm'}`}>{m.content}</div>
              </div>
            ))}
            {busy && <div role="status" className="text-sm text-ink-500 motion-safe:animate-pulse">Thinking...</div>}
            <div ref={end} />
          </div>
          <form onSubmit={send} className="flex gap-2 border-t border-ink-100 p-3">
            <input className="input" placeholder="Ask about booking, tokens, plans…" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} aria-label="Your question" />
            <button className="btn-primary !px-3" disabled={busy || !text.trim()} aria-label="Send"><Send className="h-4 w-4" /></button>
          </form>
        </div>
      )}
      <button aria-expanded={open} onClick={() => setOpen(!open)} aria-label={open ? 'Close assistant' : 'Open assistant'} className="fixed bottom-5 right-4 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-sehat-600 text-white shadow-lg transition hover:bg-sehat-700 sm:right-6">
        {open ? <X className="h-6 w-6" /> : <Bot className="h-6 w-6" />}
      </button>
    </>
  );
}


export function Layout() {
  const { pathname,search } = useLocation();
  useEffect(()=>{
    if(!window.matchMedia('(prefers-reduced-motion: no-preference)').matches)return;
    const main=document.querySelector('main');
    const panel=main?.querySelector<HTMLElement>('[role="tabpanel"]') ?? main;
    const animation=panel?.animate?.([{opacity:.65,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:180,easing:'ease-out'});
    return ()=>animation?.cancel();
  },[pathname,new URLSearchParams(search).get('tab')]);
  const { user, loading } = useAuth();
  const appMode = useIsAppMode();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  const portal = /^\/(patient|doctor|accountant|reception|refunds|hospital-admin|founder)\/?$/.test(pathname)
  if (appMode && (user || window.Capacitor?.isNativePlatform?.())) {
    if (loading) return <div className="flex min-h-screen items-center justify-center"><Spinner /></div>;
    return <AppShell><div className={portal ? "portal" : ""}><Outlet /></div></AppShell>;
  }

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main-content" className="skip-content">Skip to content</a>
      <Navbar />
      <WorkspaceTools portal={portal} />
      <main id="main-content" tabIndex={-1} className={portal ? 'portal flex-1' : 'flex-1'}><Outlet /></main>
      <Footer />
      <AssistantWidget />
    </div>
  );
}

export function Container({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto max-w-7xl px-4 sm:px-6 ${className}`}>{children}</div>;
}
