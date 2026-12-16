'use client';

import * as React from 'react';
import {
  clearSession,
  getUserInfo,
  logout as apiLogout,
  restoreSession,
  type UserInfo
} from './api';
import { clearLegacyLoginCredentials } from './account-history';
import {
  destination,
  offerEmailBinding,
  rememberReturn,
  requiredStep,
  resolveRequirements,
  type Requirements,
  type Step
} from './navigation';
import { loadOptions } from './public-options';
import { readRequirements, skipStep } from './verification';

interface AuthValue {
  loading: boolean;
  synchronizing: boolean;
  step?: Step;
  requirements?: Requirements;
  user: UserInfo | null;
  synchronize: (offerEmail?: boolean) => Promise<'app' | Step | 'error'>;
  reload: (refreshPreferences?: boolean, fresh?: boolean) => Promise<UserInfo>;
  signOut: (preserveRedirect?: boolean) => Promise<void>;
  sessionError: string;
  retrySession: () => Promise<void>;
}

const AuthContext = React.createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = React.useState(true);
  const [synchronizing, setSynchronizing] = React.useState(false);
  const [user, setUser] = React.useState<UserInfo | null>(null);
  const [step, setStep] = React.useState<Step>();
  const [requirements, setRequirements] = React.useState<Requirements>();
  const [sessionError, setSessionError] = React.useState('');
  const epoch = React.useRef(0);
  const emailEnabled = React.useRef(false);
  const reload = React.useCallback(async (refreshPreferences = false, fresh = true) => {
    const owner = epoch.current;
    const next = await getUserInfo(emailEnabled.current, refreshPreferences, fresh);
    if (owner === epoch.current)
      setUser((current) => {
        const merged =
          current?.id === next.id ? { ...next, ui_preferences: next.ui_preferences ?? current.ui_preferences } : next;
        return JSON.stringify(current) === JSON.stringify(merged) ? current : merged;
      });
    return next;
  }, []);
  const synchronize = React.useCallback(async (offerEmail = true): Promise<'app' | Step | 'error'> => {
    const owner = ++epoch.current;
    const current = () => owner === epoch.current;
    setSynchronizing(true);
    setSessionError('');
    try {
      const status = await resolveRequirements(readRequirements, async (pending) => {
        if (!current()) throw new Error('Session changed');
        await skipStep(pending);
      });
      if (!current()) return 'error';
      const nextStep = requiredStep(status);
      setRequirements(status);
      if (nextStep) {
        setUser(null);
        setStep(nextStep);
        return nextStep;
      }
      const options = await loadOptions().catch(() => null);
      if (!current()) return 'error';
      emailEnabled.current = options?.email_enabled === true;
      const info = await getUserInfo(emailEnabled.current, !!options?.ui_preferences?.shadcn_pc);
      if (!current()) return 'error';
      setUser(info);
      const emailStep =
        offerEmail && offerEmailBinding(info, status, emailEnabled.current) ? 'email' : undefined;
      setStep(emailStep);
      return emailStep ?? 'app';
    } catch (error) {
      if (current()) {
        setUser(null);
        setStep(undefined);
        setSessionError(error instanceof Error ? error.message : String(error));
      }
      return 'error';
    } finally {
      if (current()) {
        setLoading(false);
        setSynchronizing(false);
      }
    }
  }, []);
  const retrySession = React.useCallback(async () => {
    const owner = ++epoch.current;
    setLoading(true);
    setSessionError('');
    try {
      await restoreSession();
      if (epoch.current === owner)
        await synchronize(typeof window !== 'undefined' && window.location.pathname === '/auth/bind-email');
    } catch (error) {
      if (epoch.current !== owner) return;
      const e = error as Error & { status?: number };
      setUser(null);
      setStep(undefined);
      if (e.message !== 'No session' && e.status !== 401) setSessionError('restore');
      setLoading(false);
    }
  }, [synchronize]);
  React.useEffect(() => {
    clearLegacyLoginCredentials();
    const path = typeof window === 'undefined' ? '' : window.location.pathname;
    if (path === '/auth/unbind-email' || path === '/auth/recover-email') {
      setLoading(false);
      return;
    }
    // oxlint-disable-next-line react/set-state-in-effect -- Restore the persisted session when this provider mounts.
    void retrySession();
    return () => {
      epoch.current++;
    };
  }, [retrySession]);
  React.useEffect(() => {
    const unavailable = () => {
      setSessionError('restore');
      setLoading(false);
    };
    window.addEventListener('go-cinch-session-unavailable', unavailable);
    const restricted = () => {
      void synchronize();
    };
    const expired = () => {
      epoch.current++;
      setUser(null);
      setRequirements(undefined);
      setStep(undefined);
      setSessionError('');
      setLoading(false);
      setSynchronizing(false);
    };
    window.addEventListener('go-cinch-password-reset-required', restricted);
    window.addEventListener('go-cinch-session-expired', expired);
    return () => {
      window.removeEventListener('go-cinch-session-unavailable', unavailable);
      window.removeEventListener('go-cinch-password-reset-required', restricted);
      window.removeEventListener('go-cinch-session-expired', expired);
    };
  }, [synchronize]);
  React.useEffect(() => {
    if (!user || step) return;
    const refresh = (event?: Event) => {
      const fresh = event?.type === 'auth-permissions-changed';
      if (fresh || document.visibilityState !== 'hidden')
        void reload(false, fresh).catch(() => undefined);
    };
    window.addEventListener('focus', refresh);
    window.addEventListener('auth-permissions-changed', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('auth-permissions-changed', refresh);
    };
  }, [user?.id, step, reload]);
  const signOut = React.useCallback(
    async (preserve = true) => {
      const path = window.location.pathname + window.location.search + window.location.hash;
      if (preserve && user) rememberReturn(sessionStorage, user.id, path);
      epoch.current++;
      await apiLogout();
      clearSession();
      setUser(null);
      window.location.replace('/auth/login');
    },
    [user]
  );
  return (
    <AuthContext.Provider
      value={{
        loading,
        synchronizing,
        requirements,
        step,
        user,
        reload,
        synchronize,
        signOut,
        sessionError,
        retrySession
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function resolveHomePath(user: UserInfo) {
  return destination(user.permission);
}

export function useAuth() {
  const value = React.useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
