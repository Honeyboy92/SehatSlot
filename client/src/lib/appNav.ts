import { Calendar, ClipboardList, Home, MessageSquare, QrCode, ScanLine, User, UserPlus, Users, Wallet } from 'lucide-react';
import type { Role } from './auth';

export interface AppTab { to: string; label: string; icon: typeof Home; match: (search: string) => boolean }
export interface AppFab { icon: typeof Home; kind: 'patient-qr' | 'scanner' }

const patientTab = (tab: string) => (search: string) => new URLSearchParams(search).get('tab') === tab || (tab === 'home' && !search);

/** Bottom tab bar per role. Roles not listed here (accountant/refund_team/founder/admin, for now) keep
 *  their existing in-page horizontal Tabs pills instead - they have too many tabs for an icon bar and
 *  are slated for a bespoke redesign in a later round. */
export function getBottomTabs(role: Role): AppTab[] | null {
  switch (role) {
    case 'patient':
      return [
        { to: '/patient?tab=home', label: 'Home', icon: Home, match: patientTab('home') },
        { to: '/patient?tab=appointments', label: 'Bookings', icon: Calendar, match: patientTab('appointments') },
        { to: '/patient?tab=chat', label: 'Chat', icon: MessageSquare, match: patientTab('chat') },
        { to: '/patient?tab=refunds', label: 'Refunds', icon: Wallet, match: (s) => ['refunds', 'support'].includes(new URLSearchParams(s).get('tab') || '') },
        { to: '/patient?tab=profile', label: 'Profile', icon: User, match: patientTab('profile') },
      ];
    case 'doctor':
      return [
        { to: '/doctor?tab=today', label: 'Today', icon: ClipboardList, match: (s) => (new URLSearchParams(s).get('tab') || 'today') === 'today' },
        { to: '/doctor?tab=appointments', label: 'Patients', icon: Users, match: (s) => new URLSearchParams(s).get('tab') === 'appointments' },
        { to: '/doctor?tab=chat', label: 'Chat', icon: MessageSquare, match: (s) => new URLSearchParams(s).get('tab') === 'chat' },
        { to: '/doctor?tab=schedule', label: 'Schedule', icon: Calendar, match: (s) => new URLSearchParams(s).get('tab') === 'schedule' },
        { to: '/doctor?tab=profile', label: 'Profile', icon: User, match: (s) => new URLSearchParams(s).get('tab') === 'profile' },
      ];
    case 'receptionist':
      return [
        { to: '/reception?tab=checkin', label: 'Scanner', icon: ScanLine, match: (s) => (new URLSearchParams(s).get('tab') || 'checkin') === 'checkin' },
        { to: '/reception?tab=queue', label: 'Queue', icon: Users, match: (s) => new URLSearchParams(s).get('tab') === 'queue' },
        { to: '/reception?tab=walkin', label: 'Walk-in', icon: UserPlus, match: (s) => new URLSearchParams(s).get('tab') === 'walkin' },
        { to: '/reception?tab=profile', label: 'Profile', icon: User, match: (s) => new URLSearchParams(s).get('tab') === 'profile' },
      ];
    default:
      return null;
  }
}

/** Floating center button overlapping the bottom bar - role-aware, hidden entirely for roles with no quick QR action. */
export function getFab(role: Role): AppFab | null {
  if (role === 'patient') return { icon: QrCode, kind: 'patient-qr' };
  if (role === 'receptionist') return { icon: ScanLine, kind: 'scanner' };
  return null;
}

export const DASHBOARD_ROOTS = ['/patient', '/doctor', '/reception', '/accountant', '/refunds', '/founder'];

const TAB_TITLES: Record<string, Record<string, string>> = {
  '/patient': { home: 'SehatSlot', appointments: 'My Bookings', chat: 'Chat', refunds: 'Refunds', support: 'Contact Us', payments: 'Payments', prescriptions: 'Prescriptions', subscription: 'Subscription', profile: 'Profile', queue: 'Live Queue' },
  '/doctor': { today: 'Today', appointments: 'Patients', chat: 'Chat', schedule: 'Schedule', hospitals: 'My Hospitals', prescriptions: 'Prescriptions', profile: 'Profile', queue: 'Live Queue' },
  '/reception': { checkin: 'Scanner', queue: 'Queue', walkin: 'Walk-in', profile: 'Profile' },
  '/accountant': { queues: 'Queues', tokens: 'Tokens', verify: 'Verify Payments', payments: 'Payments', subscriptions: 'Subscriptions', refunds: 'Refunds', reports: 'Reports' },
  '/refunds': { refunds: 'Refunds', complaints: 'Complaints' },
  '/founder': {},
};

const PAGE_TITLES: Record<string, string> = {
  '/': 'SehatSlot', '/login': 'Log in', '/register': 'Create account', '/doctors': 'Find Doctors', '/hospitals': 'Hospitals',
  '/plans': 'Plans', '/about': 'About', '/contact': 'Contact', '/refund-policy': 'Refund Policy',
};

/** Screens that draw their own big hero header (avatar, name, bell) instead of AppShell's slim top bar. */
export function hasCustomHeader(pathname: string, search: string): boolean {
  const tab = new URLSearchParams(search).get('tab') || '';
  if (pathname === '/patient') return (tab || 'home') === 'home';
  if (pathname === '/doctor') return (tab || 'today') === 'today';
  if (pathname === '/reception') return (tab || 'checkin') === 'checkin';
  return false;
}

export function appTitle(pathname: string, search: string): string {
  const root = DASHBOARD_ROOTS.find((r) => pathname === r);
  if (root) {
    const tab = new URLSearchParams(search).get('tab') || Object.keys(TAB_TITLES[root] || {})[0] || '';
    return TAB_TITLES[root]?.[tab] || (root === '/founder' ? 'Control Panel' : 'SehatSlot');
  }
  if (pathname.startsWith('/booking/') && pathname.endsWith('/receipt')) return 'Receipt';
  if (pathname.startsWith('/booking/')) return 'Booking';
  if (pathname.startsWith('/doctors/')) return 'Doctor';
  if (pathname.startsWith('/hospitals/') && pathname.endsWith('/queue')) return 'Live Queue';
  if (pathname.startsWith('/hospitals/')) return 'Hospital';
  if (pathname.startsWith('/book/')) return 'Book Appointment';
  if (pathname.startsWith('/payment/')) return 'Payment';
  return PAGE_TITLES[pathname] || 'SehatSlot';
}
