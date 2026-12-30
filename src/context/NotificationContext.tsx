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
import type { NotificationItem } from '../lib/types';
import { describeNotification } from '../lib/notify';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { useI18n } from '../i18n';

interface NotificationValue {
  items: NotificationItem[];
  unread: number;
  loading: boolean;
  refresh: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  ensureDailyReminder: () => Promise<void>;
}

const NotificationContext = createContext<NotificationValue | null>(null);

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { t, lang } = useI18n();
  const toast = useToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const seenIds = useRef<Set<string>>(new Set());
  const initialisedFor = useRef<string | null>(null);
  const tRef = useRef(t);
  const langRef = useRef(lang);
  tRef.current = t;
  langRef.current = lang;

  const announce = useCallback(
    (item: NotificationItem) => {
      const tr = tRef.current;
      const text = describeNotification(item, tr, langRef.current);
      toast.info(`${text.title} — ${text.body}`);
      try {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          const n = new Notification(text.title, { body: text.body, icon: '/favicon.svg', tag: item.id });
          n.onclick = () => {
            window.focus();
            if (text.link) window.location.assign(text.link);
            n.close();
          };
        }
      } catch {
        /* browser notifications unavailable */
      }
    },
    [toast]
  );

  const refresh = useCallback(async () => {
    if (!user) return;
    try {
      const res = await backend.notifications.list();
      const fresh = res.items.filter((it) => !it.readAt && !seenIds.current.has(it.id));
      for (const it of res.items) seenIds.current.add(it.id);
      setItems(res.items);
      setUnread(res.unread);
      if (initialisedFor.current === user.id) {
        fresh.slice(0, 2).forEach(announce);
      }
    } catch {
      /* keep previous state on transient errors */
    }
  }, [user, announce]);

  // Reset state when the signed-in user changes.
  useEffect(() => {
    seenIds.current = new Set();
    initialisedFor.current = null;
    setItems([]);
    setUnread(0);
    if (!user) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const res = await backend.notifications.list();
        if (cancelled) return;
        for (const it of res.items) seenIds.current.add(it.id);
        initialisedFor.current = user.id;
        setItems(res.items);
        setUnread(res.unread);
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Realtime notifications + polling fallback.
  useEffect(() => {
    if (!user) return;
    const unsub = backend.realtime.subscribeUser(() => {
      void refresh();
    });
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    const timer = window.setInterval(() => void refresh(), 60000);
    return () => {
      unsub();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.clearInterval(timer);
    };
  }, [user, refresh]);

  // Daily reminder: the server decides whether it is time and guarantees one per day.
  const ensureDailyReminder = useCallback(async () => {
    if (!user?.reminderEnabled) return;
    try {
      const item = await backend.notifications.ensureDailyReminder();
      if (item) await refresh();
    } catch {
      /* ignore */
    }
  }, [user, refresh]);

  useEffect(() => {
    if (!user?.reminderEnabled) return;
    void ensureDailyReminder();
    const timer = window.setInterval(() => void ensureDailyReminder(), 60000);
    return () => window.clearInterval(timer);
  }, [user?.reminderEnabled, user?.reminderTime, user?.id, ensureDailyReminder]);

  const markRead = useCallback(
    async (id: string) => {
      const target = items.find((it) => it.id === id);
      setItems((list) => list.map((it) => (it.id === id ? { ...it, readAt: it.readAt || new Date().toISOString() } : it)));
      setUnread((u) => Math.max(0, u - (target && !target.readAt ? 1 : 0)));
      try {
        await backend.notifications.markRead(id);
      } catch {
        /* refresh will reconcile */
      }
    },
    [items]
  );

  const markAllRead = useCallback(async () => {
    const now = new Date().toISOString();
    setItems((list) => list.map((it) => (it.readAt ? it : { ...it, readAt: now })));
    setUnread(0);
    await backend.notifications.markAllRead();
  }, []);

  const value = useMemo<NotificationValue>(
    () => ({ items, unread, loading, refresh, markRead, markAllRead, ensureDailyReminder }),
    [items, unread, loading, refresh, markRead, markAllRead, ensureDailyReminder]
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications(): NotificationValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used within NotificationProvider');
  return ctx;
}
