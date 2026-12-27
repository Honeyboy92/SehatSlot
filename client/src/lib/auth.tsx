import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api';

export type Role = 'patient' | 'doctor' | 'accountant' | 'receptionist' | 'refund_team' | 'founder' | 'admin' | 'hospital_admin';
export interface User {
  id: number;
  role: Role;
  fullName: string;
  email: string;
  profilePicture?: string | null;
  patientCode?: string;
  doctorCode?: string;
  verified?: boolean;
  age?: number | null;
}

export interface SiteConfig {
  aiEnabled: boolean;
  emailVerification?: boolean;
  googleClientId: string | null;
  refundPercent: number;
  refundWindowHours: number;
  tokenGraceMinutes: number;
  policy?: {
    tokenValidityMinutes: number; holdMinutes: number; bookingWindowDays: number; leadMinutes: number;
    cancelCutoffHours: number; cancelRefundPercent: number; rescheduleCutoffHours: number; maxReschedules: number;
  };
  content: {
    heroTitle: string; heroSubtitle: string; aboutMission: string;
    contactEmail: string; contactPhone: string; contactAddress: string; founderPhoto: string | null;
  };
}

interface Ctx {
  user: User | null;
  loading: boolean;
  config: SiteConfig | null;
  refresh: () => Promise<void>;
  refreshConfig: () => Promise<void>;
  logout: () => Promise<void>;
  setUser: (u: User | null) => void;
}

const AuthCtx = createContext<Ctx>(null as unknown as Ctx);
export const useAuth = () => useContext(AuthCtx);

export const dashboardPath = (role: Role) =>
  role === 'patient' ? '/patient' : role === 'doctor' ? '/doctor' : role === 'accountant' ? '/accountant' : role === 'receptionist' ? '/reception' : role === 'hospital_admin' ? '/hospital-admin' : role === 'refund_team' ? '/refunds' : '/founder';
// 'admin' and 'founder' both land on '/founder' (same control panel; the panel itself hides founder-only controls for admins).

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<SiteConfig | null>(null);

  const refresh = useCallback(async () => {
    try {
      const { user } = await api.get<{ user: User | null }>('/auth/me');
      setUser(user);
    } catch {
      setUser(null);
    }
  }, []);

  const refreshConfig = useCallback(async () => {
    try {
      setConfig(await api.get<SiteConfig>('/public/config'));
    } catch {
      /* site still works with defaults */
    }
  }, []);

  useEffect(() => {
    Promise.all([refresh(), refreshConfig()]).finally(() => setLoading(false));
  }, [refresh, refreshConfig]);

  const logout = async () => {
    await api.post('/auth/logout');
    setUser(null);
  };

  return <AuthCtx.Provider value={{ user, loading, config, refresh, refreshConfig, logout, setUser }}>{children}</AuthCtx.Provider>;
}
