import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { backend } from '../lib/backendIndex';
import type { AuthProviders, Profile, ProfilePatch, RegisterInput, RegisterResult } from '../lib/types';
import { useI18n } from '../i18n';
import { useTheme } from './ThemeContext';

interface AuthValue {
  user: Profile | null;
  /** True while checking the initial session. */
  initializing: boolean;
  login: (email: string, password: string) => Promise<Profile>;
  register: (input: RegisterInput) => Promise<RegisterResult>;
  /** Starts Google OAuth (redirects the browser; the session is picked up on return). */
  startGoogle: (next?: string) => Promise<void>;
  /** Creates a session-backed guest account and signs in. */
  continueAsGuest: () => Promise<Profile>;
  /** Which alternate sign-in methods the backend can start. */
  providers: () => Promise<AuthProviders>;
  logout: () => Promise<void>;
  updateProfile: (patch: ProfilePatch) => Promise<Profile>;
  refreshUser: () => Promise<Profile | null>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null);
  const [initializing, setInitializing] = useState(true);
  const { setLang, lang } = useI18n();
  const { setPref, setPalette } = useTheme();
  const mounted = useRef(true);

  const adoptPreferences = useCallback(
    (profile: Profile) => {
      setLang(profile.language, { persist: false });
      setPref(profile.theme);
      setPalette(profile.palette || 'emerald');
    },
    [setLang, setPref, setPalette]
  );

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    (async () => {
      try {
        const me = await backend.auth.me();
        if (cancelled) return;
        setUser(me);
        if (me) adoptPreferences(me);
      } catch {
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setInitializing(false);
      }
    })();
    const unsub = backend.auth.onAuthStateChange?.((next) => {
      if (!mounted.current) return;
      if (next === null) {
        setUser(null);
      } else {
        setUser(next);
        adoptPreferences(next);
      }
    });
    return () => {
      cancelled = true;
      mounted.current = false;
      unsub?.();
    };
  }, [adoptPreferences]);

  const login = useCallback(
    async (email: string, password: string) => {
      const profile = await backend.auth.login(email, password);
      setUser(profile);
      adoptPreferences(profile);
      return profile;
    },
    [adoptPreferences]
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const result = await backend.auth.register(input);
      if (result.user) {
        setUser(result.user);
        adoptPreferences(result.user);
      }
      return result;
    },
    [adoptPreferences]
  );

  const startGoogle = useCallback(
    async (next = '/dashboard') => {
      await backend.auth.startGoogle({ lang, next });
    },
    [lang]
  );

  const continueAsGuest = useCallback(async () => {
    const profile = await backend.auth.guest(lang);
    setUser(profile);
    adoptPreferences(profile);
    return profile;
  }, [lang, adoptPreferences]);

  const providers = useCallback(() => backend.auth.providers(), []);

  const logout = useCallback(async () => {
    try {
      await backend.auth.logout();
    } finally {
      setUser(null);
    }
  }, []);

  const updateProfile = useCallback(async (patch: ProfilePatch) => {
    const updated = await backend.auth.updateProfile(patch);
    setUser(updated);
    return updated;
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const me = await backend.auth.me();
      setUser(me);
      return me;
    } catch {
      return null;
    }
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      user,
      initializing,
      login,
      register,
      startGoogle,
      continueAsGuest,
      providers,
      logout,
      updateProfile,
      refreshUser,
    }),
    [user, initializing, login, register, startGoogle, continueAsGuest, providers, logout, updateProfile, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
