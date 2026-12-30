import { ApiError } from './errors';
import type { Backend } from './backend';
import type {
  ActivityItem,
  Announcement,
  AuthProviders,
  Bookmark,
  BookmarkInput,
  CreateKhatmaInput,
  ExploreItem,
  HistoryItem,
  InvitePreview,
  KhatmaDetail,
  KhatmaSummary,
  Lang,
  NotificationItem,
  Profile,
  ProfilePatch,
  ReadingInput,
  ReadingProgress,
  RegisterInput,
  RegisterResult,
  Stats,
  UpdateKhatmaPatch,
} from './types';

interface RequestOptions {
  method?: string;
  body?: unknown;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: options.method || 'GET',
      credentials: 'same-origin',
      headers: options.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError('network', 0);
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* empty / non-JSON body */
  }
  if (!res.ok) {
    const code = (data as { error?: { code?: string } } | null)?.error?.code;
    throw new ApiError(code && typeof code === 'string' ? code : 'unknown', res.status);
  }
  return data as T;
}

/* ───────────── Realtime: one shared EventSource per tab ───────────── */
const khatmaListeners = new Map<string, Set<() => void>>();
const userListeners = new Set<() => void>();
let eventSource: EventSource | null = null;

function ensureEventSource(): void {
  if (eventSource || typeof window === 'undefined' || typeof EventSource === 'undefined') return;
  eventSource = new EventSource('/api/realtime', { withCredentials: true });
  eventSource.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data) as { type?: string; khatmaId?: string };
      if (msg.type === 'khatma' && msg.khatmaId) {
        const set = khatmaListeners.get(msg.khatmaId);
        if (set) for (const cb of set) cb();
      } else if (msg.type === 'notifications') {
        for (const cb of userListeners) cb();
      }
    } catch {
      /* ignore malformed events */
    }
  };
  eventSource.onerror = () => {
    // EventSource reconnects automatically; nothing else to do.
  };
}

function closeEventSourceIfIdle(): void {
  if (eventSource && khatmaListeners.size === 0 && userListeners.size === 0) {
    eventSource.close();
    eventSource = null;
  }
}

function resetRealtime(): void {
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
}

export function createLocalBackend(): Backend {
  return {
    mode: 'local',
    auth: {
      async register(input: RegisterInput): Promise<RegisterResult> {
        const data = await request<{ user: Profile }>('/auth/register', { method: 'POST', body: input });
        return { user: data.user, needsEmailConfirmation: false };
      },
      async login(email: string, password: string): Promise<Profile> {
        const data = await request<{ user: Profile }>('/auth/login', { method: 'POST', body: { email, password } });
        return data.user;
      },
      async startGoogle(input: { lang: Lang; next: string }): Promise<void> {
        const params = new URLSearchParams({ lang: input.lang, next: input.next || '/dashboard' });
        window.location.assign(`/api/auth/google?${params.toString()}`);
      },
      async guest(language: Lang): Promise<Profile> {
        const data = await request<{ user: Profile }>('/auth/guest', { method: 'POST', body: { language } });
        return data.user;
      },
      async providers(): Promise<AuthProviders> {
        return request<AuthProviders>('/auth/providers');
      },
      async logout(): Promise<void> {
        await request('/auth/logout', { method: 'POST', body: {} });
        resetRealtime();
      },
      async me(): Promise<Profile | null> {
        const data = await request<{ user: Profile | null }>('/auth/me');
        return data.user;
      },
      async updateProfile(patch: ProfilePatch): Promise<Profile> {
        const data = await request<{ user: Profile }>('/me', { method: 'PATCH', body: patch });
        return data.user;
      },
    },
    khatmas: {
      async listMine(): Promise<KhatmaSummary[]> {
        return (await request<{ items: KhatmaSummary[] }>('/khatmas')).items;
      },
      async explore(): Promise<ExploreItem[]> {
        return (await request<{ items: ExploreItem[] }>('/explore')).items;
      },
      async detail(id: string): Promise<KhatmaDetail> {
        return (await request<{ detail: KhatmaDetail }>(`/khatmas/${encodeURIComponent(id)}`)).detail;
      },
      async invite(code: string): Promise<InvitePreview> {
        return (await request<{ preview: InvitePreview }>(`/invites/${encodeURIComponent(code)}`)).preview;
      },
      async create(input: CreateKhatmaInput): Promise<KhatmaDetail> {
        return (await request<{ detail: KhatmaDetail }>('/khatmas', { method: 'POST', body: input })).detail;
      },
      async update(id: string, patch: UpdateKhatmaPatch): Promise<KhatmaDetail> {
        return (await request<{ detail: KhatmaDetail }>(`/khatmas/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch })).detail;
      },
      async remove(id: string): Promise<void> {
        await request(`/khatmas/${encodeURIComponent(id)}`, { method: 'DELETE' });
      },
      async joinByCode(code: string): Promise<string> {
        return (await request<{ khatmaId: string }>('/khatmas/join', { method: 'POST', body: { code } })).khatmaId;
      },
      async joinPublic(id: string): Promise<string> {
        return (await request<{ khatmaId: string }>(`/khatmas/${encodeURIComponent(id)}/join`, { method: 'POST', body: {} })).khatmaId;
      },
      async leave(id: string): Promise<void> {
        await request(`/khatmas/${encodeURIComponent(id)}/leave`, { method: 'POST', body: {} });
      },
      async removeMember(id: string, userId: string): Promise<KhatmaDetail> {
        return (await request<{ detail: KhatmaDetail }>(`/khatmas/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`, { method: 'DELETE' })).detail;
      },
      async transferOwnership(id: string, userId: string): Promise<KhatmaDetail> {
        return (await request<{ detail: KhatmaDetail }>(`/khatmas/${encodeURIComponent(id)}/transfer`, { method: 'POST', body: { userId } })).detail;
      },
      async claimPart(partId: string): Promise<KhatmaDetail> {
        return (await request<{ detail: KhatmaDetail }>(`/parts/${encodeURIComponent(partId)}/claim`, { method: 'POST', body: {} })).detail;
      },
      async releasePart(partId: string): Promise<KhatmaDetail> {
        return (await request<{ detail: KhatmaDetail }>(`/parts/${encodeURIComponent(partId)}/release`, { method: 'POST', body: {} })).detail;
      },
      async assignPart(partId: string, userId: string | null): Promise<KhatmaDetail> {
        return (await request<{ detail: KhatmaDetail }>(`/parts/${encodeURIComponent(partId)}/assign`, { method: 'POST', body: { userId } })).detail;
      },
      async completePart(partId: string): Promise<KhatmaDetail> {
        return (await request<{ detail: KhatmaDetail }>(`/parts/${encodeURIComponent(partId)}/complete`, { method: 'POST', body: {} })).detail;
      },
      async uncompletePart(partId: string): Promise<KhatmaDetail> {
        return (await request<{ detail: KhatmaDetail }>(`/parts/${encodeURIComponent(partId)}/uncomplete`, { method: 'POST', body: {} })).detail;
      },
      async activity(id: string): Promise<ActivityItem[]> {
        return (await request<{ items: ActivityItem[] }>(`/khatmas/${encodeURIComponent(id)}/activity`)).items;
      },
      async announcements(id: string): Promise<Announcement[]> {
        return (await request<{ items: Announcement[] }>(`/khatmas/${encodeURIComponent(id)}/announcements`)).items;
      },
      async postAnnouncement(id: string, body: string): Promise<Announcement> {
        return (await request<{ item: Announcement }>(`/khatmas/${encodeURIComponent(id)}/announcements`, { method: 'POST', body: { body } })).item;
      },
      async deleteAnnouncement(id: string): Promise<void> {
        await request(`/announcements/${encodeURIComponent(id)}`, { method: 'DELETE' });
      },
    },
    reading: {
      async getProgress(): Promise<ReadingProgress | null> {
        return (await request<{ progress: ReadingProgress | null }>('/reading/progress')).progress;
      },
      async saveProgress(input: ReadingInput): Promise<ReadingProgress> {
        return (await request<{ progress: ReadingProgress }>('/reading/progress', { method: 'PUT', body: input })).progress;
      },
      async listBookmarks(): Promise<Bookmark[]> {
        return (await request<{ items: Bookmark[] }>('/bookmarks')).items;
      },
      async addBookmark(input: BookmarkInput): Promise<Bookmark> {
        return (await request<{ item: Bookmark }>('/bookmarks', { method: 'POST', body: input })).item;
      },
      async removeBookmark(id: string): Promise<void> {
        await request(`/bookmarks/${encodeURIComponent(id)}`, { method: 'DELETE' });
      },
      async history(): Promise<HistoryItem[]> {
        return (await request<{ items: HistoryItem[] }>('/history')).items;
      },
      async stats(): Promise<Stats> {
        return (await request<{ stats: Stats }>('/stats')).stats;
      },
    },
    notifications: {
      async list(): Promise<{ items: NotificationItem[]; unread: number }> {
        return request<{ items: NotificationItem[]; unread: number }>('/notifications');
      },
      async markRead(id: string): Promise<void> {
        await request(`/notifications/${encodeURIComponent(id)}/read`, { method: 'POST', body: {} });
      },
      async markAllRead(): Promise<void> {
        await request('/notifications/read-all', { method: 'POST', body: {} });
      },
      async ensureDailyReminder(): Promise<NotificationItem | null> {
        return (await request<{ item: NotificationItem | null }>('/notifications/daily-reminder', { method: 'POST', body: {} })).item;
      },
    },
    realtime: {
      subscribeKhatma(id: string, cb: () => void): () => void {
        let set = khatmaListeners.get(id);
        if (!set) {
          set = new Set();
          khatmaListeners.set(id, set);
        }
        set.add(cb);
        ensureEventSource();
        return () => {
          const s = khatmaListeners.get(id);
          if (s) {
            s.delete(cb);
            if (s.size === 0) khatmaListeners.delete(id);
          }
          closeEventSourceIfIdle();
        };
      },
      subscribeUser(cb: () => void): () => void {
        userListeners.add(cb);
        ensureEventSource();
        return () => {
          userListeners.delete(cb);
          closeEventSourceIfIdle();
        };
      },
    },
  };
}
