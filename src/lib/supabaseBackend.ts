import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ApiError, KNOWN_CODES } from './errors';
import type { Backend } from './backend';
import type {
  ActivityItem,
  Announcement,
  AuthProviders,
  AvatarColor,
  Bookmark,
  BookmarkInput,
  CreateKhatmaInput,
  ExploreItem,
  HistoryItem,
  InvitePreview,
  KhatmaDetail,
  KhatmaPart,
  KhatmaSummary,
  Lang,
  Member,
  MemberRole,
  NotificationItem,
  Palette,
  PartDescriptor,
  Profile,
  ProfilePatch,
  ReadingInput,
  ReadingProgress,
  RegisterInput,
  RegisterResult,
  Stats,
  ThemePref,
  UpdateKhatmaPatch,
} from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

function toApiError(error: unknown): ApiError {
  const e = (error || {}) as { message?: string; code?: string; status?: number };
  const msg = String(e.message || '').toLowerCase();
  for (const code of KNOWN_CODES) {
    if (msg.includes(code)) return new ApiError(code, e.status || 400, e.message);
  }
  if (msg.includes('invalid login credentials')) return new ApiError('invalid_credentials', 401);
  if (msg.includes('email not confirmed')) return new ApiError('email_not_confirmed', 403);
  if (msg.includes('already registered') || msg.includes('already been registered')) return new ApiError('email_taken', 409);
  if (msg.includes('password should be')) return new ApiError('weak_password', 422);
  if (msg.includes('unable to validate email') || msg.includes('invalid email')) return new ApiError('invalid_email', 422);
  if (msg.includes('rate limit') || msg.includes('too many')) return new ApiError('rate_limited', 429);
  if (msg.includes('anonymous') && (msg.includes('disabled') || msg.includes('not enabled') || msg.includes('unsupported'))) {
    return new ApiError('guest_unavailable', 403);
  }
  if (msg.includes('provider is not enabled') || msg.includes('unsupported provider')) {
    return new ApiError('google_not_configured', 400);
  }
  if (msg.includes('failed to fetch') || msg.includes('networkerror')) return new ApiError('network', 0);
  return new ApiError('unknown', e.status || 500, e.message);
}

function mapProfile(r: Row): Profile {
  return {
    id: r.id,
    email: r.email || '',
    name: r.name || '',
    avatarColor: (r.avatar_color || 'emerald') as AvatarColor,
    language: (r.language || 'ar') as Lang,
    theme: (r.theme || 'light') as ThemePref,
    palette: (r.palette || 'emerald') as Palette,
    reminderEnabled: !!r.reminder_enabled,
    reminderTime: r.reminder_time || '20:00',
    isGuest: !!r.is_guest,
    createdAt: r.created_at,
  };
}

function mapKhatma(r: Row) {
  return {
    id: r.id,
    ownerId: r.owner_id,
    title: r.title,
    description: r.description || '',
    type: r.type,
    visibility: r.visibility,
    durationDays: r.duration_days,
    startDate: r.start_date,
    divisionMode: r.division_mode,
    inviteCode: r.invite_code,
    createdAt: r.created_at,
    completedAt: r.completed_at || null,
  };
}

function mapPart(r: Row): KhatmaPart {
  return {
    id: r.id,
    khatmaId: r.khatma_id,
    partIndex: r.part_index,
    kind: r.kind,
    juzNumber: r.juz_number ?? null,
    hizbNumber: r.hizb_number ?? null,
    surahNumber: r.surah_number ?? null,
    dayNumber: r.day_number ?? null,
    startPage: r.start_page,
    endPage: r.end_page,
    assignedTo: r.assigned_to ?? null,
    completedAt: r.completed_at ?? null,
    completedBy: r.completed_by ?? null,
  };
}

function mapNotification(r: Row): NotificationItem {
  return {
    id: r.id,
    userId: r.user_id,
    type: r.type,
    data: r.data || {},
    link: r.link ?? null,
    readAt: r.read_at ?? null,
    createdAt: r.created_at,
  };
}

function mapBookmark(r: Row): Bookmark {
  const ayahNumber = r.ayah_number ?? null;
  const kind = r.kind === 'page' || r.kind === 'surah' || r.kind === 'verse' ? r.kind : ayahNumber === null ? 'surah' : 'verse';
  return {
    id: r.id,
    kind,
    surahNumber: r.surah_number,
    ayahNumber,
    pageNumber: r.page_number,
    createdAt: r.created_at,
  };
}

function partDesc(p: Row): PartDescriptor {
  return {
    partIndex: p.partIndex ?? p.part_index,
    kind: p.kind,
    juzNumber: p.juzNumber ?? p.juz_number ?? null,
    hizbNumber: p.hizbNumber ?? p.hizb_number ?? null,
    surahNumber: p.surahNumber ?? p.surah_number ?? null,
    dayNumber: p.dayNumber ?? p.day_number ?? null,
    startPage: p.startPage ?? p.start_page,
    endPage: p.endPage ?? p.end_page,
  };
}

export function createSupabaseBackend(url: string, anonKey: string): Backend {
  const sb: SupabaseClient = createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });

  async function currentUserId(): Promise<string | null> {
    const { data } = await sb.auth.getUser();
    return data.user?.id ?? null;
  }

  async function fetchProfile(userId: string): Promise<Profile> {
    const { data, error } = await sb.from('profiles').select('*').eq('id', userId).maybeSingle();
    if (error) throw toApiError(error);
    if (data) return mapProfile(data);
    // The on_auth_user_created trigger normally creates the profile. If it is missing
    // (e.g. accounts created before the migration), create a minimal one for the owner.
    const { data: authUser } = await sb.auth.getUser();
    const meta = (authUser.user?.user_metadata || {}) as Row;
    const { data: created, error: insertError } = await sb
      .from('profiles')
      .upsert({
        id: userId,
        email: authUser.user?.email || '',
        name: meta.name || (authUser.user?.email || 'User').split('@')[0],
        avatar_color: meta.avatar_color || 'emerald',
        language: meta.language || 'ar',
        is_guest: !!meta.is_guest,
      })
      .select('*')
      .single();
    if (insertError) throw toApiError(insertError);
    return mapProfile(created);
  }

  async function getDetail(id: string): Promise<KhatmaDetail> {
    const { data: kRow, error: kErr } = await sb.from('khatmas').select('*').eq('id', id).maybeSingle();
    if (kErr) throw toApiError(kErr);
    if (!kRow) throw new ApiError('not_found', 404);
    const [partsRes, membersRes] = await Promise.all([
      sb.from('khatma_parts').select('*').eq('khatma_id', id).order('part_index', { ascending: true }),
      sb.rpc('get_khatma_members', { p_khatma_id: id }),
    ]);
    if (partsRes.error) throw toApiError(partsRes.error);
    if (membersRes.error) throw toApiError(membersRes.error);
    const members = ((membersRes.data || []) as Row[]).map(
      (m): Member => ({
        userId: m.userId ?? m.user_id,
        name: m.name || '',
        email: m.email || undefined,
        avatarColor: (m.avatarColor || m.avatar_color || 'emerald') as AvatarColor,
        role: (m.role || 'member') as MemberRole,
        joinedAt: m.joinedAt ?? m.joined_at,
      })
    );
    const me = await currentUserId();
    const mine = members.find((m) => m.userId === me);
    const owner = members.find((m) => m.userId === kRow.owner_id);
    const khatma = mapKhatma(kRow);
    return {
      khatma,
      parts: ((partsRes.data || []) as Row[]).map(mapPart),
      members,
      myRole: mine?.role || 'member',
      isMember: !!mine,
      isOwner: !!mine && khatma.ownerId === me,
      ownerName: owner?.name || '',
    };
  }

  const backend: Backend = {
    mode: 'supabase',
    auth: {
      async register(input: RegisterInput): Promise<RegisterResult> {
        const { data, error } = await sb.auth.signUp({
          email: input.email.trim().toLowerCase(),
          password: input.password,
          options: { data: { name: input.name.trim(), language: input.language || 'ar' } },
        });
        if (error) throw toApiError(error);
        if (!data.session || !data.user) return { user: null, needsEmailConfirmation: true };
        const profile = await fetchProfile(data.user.id);
        return { user: profile, needsEmailConfirmation: false };
      },
      async login(email: string, password: string): Promise<Profile> {
        const { data, error } = await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
        if (error) throw toApiError(error);
        if (!data.user) throw new ApiError('invalid_credentials', 401);
        return fetchProfile(data.user.id);
      },
      async startGoogle(input: { lang: Lang; next: string }): Promise<void> {
        const next = input.next && input.next.startsWith('/') && !input.next.startsWith('//') ? input.next : '/dashboard';
        const redirectTo = typeof window !== 'undefined' ? `${window.location.origin}${next}` : undefined;
        const { error } = await sb.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo,
            queryParams: { prompt: 'select_account' },
          },
        });
        if (error) throw toApiError(error);
      },
      async guest(language: Lang): Promise<Profile> {
        const names: Record<Lang, string> = { ar: 'ضيف', fr: 'Invité', en: 'Guest' };
        const { data, error } = await sb.auth.signInAnonymously({
          options: { data: { name: names[language] || names.ar, language, is_guest: true } },
        });
        if (error) throw toApiError(error);
        const uid = data.user?.id;
        if (!uid) throw new ApiError('guest_unavailable', 403);
        // Ensure the profile is flagged as a guest even on projects where 0003 was not applied yet.
        const { data: updated, error: updateError } = await sb
          .from('profiles')
          .update({ is_guest: true })
          .eq('id', uid)
          .select('*')
          .single();
        if (!updateError && updated) return mapProfile(updated);
        return fetchProfile(uid);
      },
      async providers(): Promise<AuthProviders> {
        // Both are project-configurable in Supabase; attempts fail with clear codes when disabled.
        return { google: true, guest: true };
      },
      async logout(): Promise<void> {
        await sb.auth.signOut();
      },
      async me(): Promise<Profile | null> {
        const { data } = await sb.auth.getSession();
        const uid = data.session?.user?.id;
        if (!uid) return null;
        return fetchProfile(uid);
      },
      async updateProfile(patch: ProfilePatch): Promise<Profile> {
        const uid = await currentUserId();
        if (!uid) throw new ApiError('not_authenticated', 401);
        const row: Row = {};
        if (patch.name !== undefined) row.name = patch.name;
        if (patch.avatarColor !== undefined) row.avatar_color = patch.avatarColor;
        if (patch.language !== undefined) row.language = patch.language;
        if (patch.theme !== undefined) row.theme = patch.theme;
        if (patch.palette !== undefined) row.palette = patch.palette;
        if (patch.reminderEnabled !== undefined) row.reminder_enabled = patch.reminderEnabled;
        if (patch.reminderTime !== undefined) row.reminder_time = patch.reminderTime;
        const { data, error } = await sb.from('profiles').update(row).eq('id', uid).select('*').single();
        if (error) throw toApiError(error);
        return mapProfile(data);
      },
      onAuthStateChange(cb: (user: Profile | null) => void): () => void {
        const { data } = sb.auth.onAuthStateChange((event, session) => {
          if (event === 'SIGNED_OUT' || !session) {
            cb(null);
            return;
          }
          if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
            // Defer to avoid deadlocks with supabase-js auth callbacks.
            setTimeout(() => {
              fetchProfile(session.user.id)
                .then((p) => cb(p))
                .catch(() => cb(null));
            }, 0);
          }
        });
        return () => data.subscription.unsubscribe();
      },
    },
    khatmas: {
      async listMine(): Promise<KhatmaSummary[]> {
        const uid = await currentUserId();
        if (!uid) return [];
        const { data, error } = await sb
          .from('khatma_members')
          .select('role, joined_at, khatma:khatmas(*)')
          .eq('user_id', uid);
        if (error) throw toApiError(error);
        const rows = (data || []) as Row[];
        const khatmas = rows.map((r) => r.khatma).filter(Boolean) as Row[];
        if (!khatmas.length) return [];
        const ids = khatmas.map((k) => k.id);
        const [partsRes, membersRes] = await Promise.all([
          sb.from('khatma_parts').select('khatma_id, completed_at, assigned_to').in('khatma_id', ids),
          sb.from('khatma_members').select('khatma_id').in('khatma_id', ids),
        ]);
        if (partsRes.error) throw toApiError(partsRes.error);
        if (membersRes.error) throw toApiError(membersRes.error);
        const parts = (partsRes.data || []) as Row[];
        const counts = new Map<string, { total: number; done: number; mine: number; members: number }>();
        for (const id of ids) counts.set(id, { total: 0, done: 0, mine: 0, members: 0 });
        for (const p of parts) {
          const c = counts.get(p.khatma_id)!;
          c.total++;
          if (p.completed_at) c.done++;
          if (p.assigned_to === uid && !p.completed_at) c.mine++;
        }
        for (const m of (membersRes.data || []) as Row[]) {
          const c = counts.get(m.khatma_id);
          if (c) c.members++;
        }
        return rows
          .filter((r) => r.khatma)
          .map((r) => {
            const c = counts.get(r.khatma.id)!;
            return {
              ...mapKhatma(r.khatma),
              myRole: (r.role || 'member') as MemberRole,
              memberCount: c.members,
              partsTotal: c.total,
              partsCompleted: c.done,
              myOpenParts: c.mine,
            };
          })
          .sort((a, b) => {
            const ac = a.completedAt ? 1 : 0;
            const bc = b.completedAt ? 1 : 0;
            if (ac !== bc) return ac - bc;
            return a.createdAt < b.createdAt ? 1 : -1;
          });
      },
      async explore(): Promise<ExploreItem[]> {
        const { data, error } = await sb.rpc('explore_khatmas');
        if (error) throw toApiError(error);
        return ((data || []) as ExploreItem[]).map((i) => ({ ...i, isMember: !!i.isMember }));
      },
      detail: getDetail,
      async invite(code: string): Promise<InvitePreview> {
        const { data, error } = await sb.rpc('get_invite_preview', { p_code: code.trim().toUpperCase() });
        if (error) throw toApiError(error);
        if (!data) throw new ApiError('not_found', 404);
        return data as InvitePreview;
      },
      async create(input: CreateKhatmaInput): Promise<KhatmaDetail> {
        const { data, error } = await sb.rpc('create_khatma', {
          p_title: input.title,
          p_description: input.description,
          p_type: input.type,
          p_visibility: input.visibility,
          p_duration_days: input.durationDays,
          p_start_date: input.startDate,
          p_division_mode: input.divisionMode,
        });
        if (error) throw toApiError(error);
        return getDetail(String(data));
      },
      async update(id: string, patch: UpdateKhatmaPatch): Promise<KhatmaDetail> {
        const { error } = await sb.rpc('update_khatma', {
          p_khatma_id: id,
          p_title: patch.title ?? null,
          p_description: patch.description ?? null,
          p_visibility: patch.visibility ?? null,
          p_start_date: patch.startDate ?? null,
        });
        if (error) throw toApiError(error);
        return getDetail(id);
      },
      async remove(id: string): Promise<void> {
        const { error } = await sb.rpc('delete_khatma', { p_khatma_id: id });
        if (error) throw toApiError(error);
      },
      async joinByCode(code: string): Promise<string> {
        const { data, error } = await sb.rpc('join_khatma_by_code', { p_code: code.trim().toUpperCase() });
        if (error) throw toApiError(error);
        return String(data);
      },
      async joinPublic(id: string): Promise<string> {
        const { error } = await sb.rpc('join_public_khatma', { p_khatma_id: id });
        if (error) throw toApiError(error);
        return id;
      },
      async leave(id: string): Promise<void> {
        const { error } = await sb.rpc('leave_khatma', { p_khatma_id: id });
        if (error) throw toApiError(error);
      },
      async removeMember(id: string, userId: string): Promise<KhatmaDetail> {
        const { error } = await sb.rpc('remove_member', { p_khatma_id: id, p_user_id: userId });
        if (error) throw toApiError(error);
        return getDetail(id);
      },
      async transferOwnership(id: string, userId: string): Promise<KhatmaDetail> {
        const { error } = await sb.rpc('transfer_ownership', { p_khatma_id: id, p_user_id: userId });
        if (error) throw toApiError(error);
        return getDetail(id);
      },
      async claimPart(partId: string): Promise<KhatmaDetail> {
        const { error } = await sb.rpc('claim_part', { p_part_id: partId });
        if (error) throw toApiError(error);
        return detailForPart(partId);
      },
      async releasePart(partId: string): Promise<KhatmaDetail> {
        const { error } = await sb.rpc('release_part', { p_part_id: partId });
        if (error) throw toApiError(error);
        return detailForPart(partId);
      },
      async assignPart(partId: string, userId: string | null): Promise<KhatmaDetail> {
        const { error } = await sb.rpc('assign_part', { p_part_id: partId, p_user_id: userId });
        if (error) throw toApiError(error);
        return detailForPart(partId);
      },
      async completePart(partId: string): Promise<KhatmaDetail> {
        const { error } = await sb.rpc('complete_part', { p_part_id: partId });
        if (error) throw toApiError(error);
        return detailForPart(partId);
      },
      async uncompletePart(partId: string): Promise<KhatmaDetail> {
        const { error } = await sb.rpc('uncomplete_part', { p_part_id: partId });
        if (error) throw toApiError(error);
        return detailForPart(partId);
      },
      async activity(id: string): Promise<ActivityItem[]> {
        const { data, error } = await sb
          .from('khatma_activity')
          .select('*')
          .eq('khatma_id', id)
          .order('created_at', { ascending: false })
          .limit(60);
        if (error) throw toApiError(error);
        return ((data || []) as Row[]).map((r) => ({
          id: r.id,
          khatmaId: r.khatma_id,
          actorId: r.actor_id ?? null,
          actorName: r.actor_name ?? null,
          type: r.type,
          data: r.data || {},
          createdAt: r.created_at,
        }));
      },
      async announcements(id: string): Promise<Announcement[]> {
        const { data, error } = await sb
          .from('announcements')
          .select('*')
          .eq('khatma_id', id)
          .order('created_at', { ascending: false })
          .limit(50);
        if (error) throw toApiError(error);
        return ((data || []) as Row[]).map((r) => ({
          id: r.id,
          khatmaId: r.khatma_id,
          authorId: r.author_id,
          authorName: r.author_name ?? null,
          body: r.body,
          createdAt: r.created_at,
        }));
      },
      async postAnnouncement(id: string, body: string): Promise<Announcement> {
        const { data, error } = await sb.rpc('post_announcement', { p_khatma_id: id, p_body: body });
        if (error) throw toApiError(error);
        const r = (Array.isArray(data) ? data[0] : data) as Row;
        return {
          id: r.id,
          khatmaId: r.khatma_id,
          authorId: r.author_id,
          authorName: r.author_name ?? null,
          body: r.body,
          createdAt: r.created_at,
        };
      },
      async deleteAnnouncement(id: string): Promise<void> {
        const { error } = await sb.rpc('delete_announcement', { p_announcement_id: id });
        if (error) throw toApiError(error);
      },
    },
    reading: {
      async getProgress(): Promise<ReadingProgress | null> {
        const uid = await currentUserId();
        if (!uid) return null;
        const { data, error } = await sb.from('reading_progress').select('*').eq('user_id', uid).maybeSingle();
        if (error) throw toApiError(error);
        if (!data) return null;
        return {
          userId: data.user_id,
          surahNumber: data.surah_number,
          ayahNumber: data.ayah_number,
          pageNumber: data.page_number,
          updatedAt: data.updated_at,
        };
      },
      async saveProgress(input: ReadingInput): Promise<ReadingProgress> {
        const uid = await currentUserId();
        if (!uid) throw new ApiError('not_authenticated', 401);
        const row = {
          user_id: uid,
          surah_number: input.surahNumber,
          ayah_number: input.ayahNumber,
          page_number: input.pageNumber,
          updated_at: new Date().toISOString(),
        };
        const { data, error } = await sb.from('reading_progress').upsert(row).select('*').single();
        if (error) throw toApiError(error);
        return {
          userId: data.user_id,
          surahNumber: data.surah_number,
          ayahNumber: data.ayah_number,
          pageNumber: data.page_number,
          updatedAt: data.updated_at,
        };
      },
      async listBookmarks(): Promise<Bookmark[]> {
        const { data, error } = await sb.from('bookmarks').select('*').order('created_at', { ascending: false });
        if (error) throw toApiError(error);
        return ((data || []) as Row[]).map(mapBookmark);
      },
      async addBookmark(input: BookmarkInput): Promise<Bookmark> {
        const uid = await currentUserId();
        if (!uid) throw new ApiError('not_authenticated', 401);
        const kind = input.kind ?? (input.ayahNumber === null ? 'surah' : 'verse');
        let existingQuery = sb.from('bookmarks').select('*').eq('user_id', uid).eq('kind', kind);
        if (kind === 'page') {
          existingQuery = existingQuery.eq('page_number', input.pageNumber);
        } else {
          existingQuery = existingQuery.eq('surah_number', input.surahNumber);
          existingQuery = input.ayahNumber === null ? existingQuery.is('ayah_number', null) : existingQuery.eq('ayah_number', input.ayahNumber);
        }
        const { data: existing } = await existingQuery.maybeSingle();
        if (existing) return mapBookmark(existing);
        const { data, error } = await sb
          .from('bookmarks')
          .insert({ user_id: uid, kind, surah_number: input.surahNumber, ayah_number: input.ayahNumber, page_number: input.pageNumber })
          .select('*')
          .single();
        if (error) {
          if (String(error.code) === '23505' || String(error.message).includes('duplicate')) {
            const retry = await existingQuery.maybeSingle();
            if (retry.data) return mapBookmark(retry.data);
          }
          throw toApiError(error);
        }
        return mapBookmark(data);
      },
      async removeBookmark(id: string): Promise<void> {
        const { error } = await sb.from('bookmarks').delete().eq('id', id);
        if (error) throw toApiError(error);
      },
      async history(): Promise<HistoryItem[]> {
        const { data, error } = await sb
          .from('reading_log')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(120);
        if (error) throw toApiError(error);
        return ((data || []) as Row[]).map((r) => ({
          id: r.id,
          khatmaId: r.khatma_id ?? null,
          khatmaTitle: r.khatma_title ?? null,
          partId: r.part_id ?? null,
          pages: r.pages,
          kind: r.kind,
          occurredOn: r.occurred_on,
          createdAt: r.created_at,
          part: r.part_json ? partDesc(r.part_json) : null,
        }));
      },
      async stats(): Promise<Stats> {
        const { data, error } = await sb.rpc('get_user_stats');
        if (error) throw toApiError(error);
        return data as Stats;
      },
    },
    notifications: {
      async list(): Promise<{ items: NotificationItem[]; unread: number }> {
        const uid = await currentUserId();
        if (!uid) return { items: [], unread: 0 };
        const [listRes, countRes] = await Promise.all([
          sb.from('notifications').select('*').eq('user_id', uid).order('created_at', { ascending: false }).limit(80),
          sb.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', uid).is('read_at', null),
        ]);
        if (listRes.error) throw toApiError(listRes.error);
        return { items: ((listRes.data || []) as Row[]).map(mapNotification), unread: countRes.count || 0 };
      },
      async markRead(id: string): Promise<void> {
        const uid = await currentUserId();
        if (!uid) return;
        const { error } = await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id).eq('user_id', uid).is('read_at', null);
        if (error) throw toApiError(error);
      },
      async markAllRead(): Promise<void> {
        const uid = await currentUserId();
        if (!uid) return;
        const { error } = await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', uid).is('read_at', null);
        if (error) throw toApiError(error);
      },
      async ensureDailyReminder(): Promise<NotificationItem | null> {
        const { data, error } = await sb.rpc('ensure_daily_reminder');
        if (error) throw toApiError(error);
        if (!data) return null;
        return mapNotification(Array.isArray(data) ? data[0] : (data as Row));
      },
    },
    realtime: {
      subscribeKhatma(id: string, cb: () => void): () => void {
        let timer: ReturnType<typeof setTimeout> | null = null;
        const fire = () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(cb, 250);
        };
        const channel = sb
          .channel(`khatma:${id}:${Math.random().toString(36).slice(2)}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'khatma_parts', filter: `khatma_id=eq.${id}` }, fire)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'khatmas', filter: `id=eq.${id}` }, fire)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'khatma_members', filter: `khatma_id=eq.${id}` }, fire)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'khatma_activity', filter: `khatma_id=eq.${id}` }, fire)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'announcements', filter: `khatma_id=eq.${id}` }, fire)
          .subscribe();
        return () => {
          if (timer) clearTimeout(timer);
          sb.removeChannel(channel);
        };
      },
      subscribeUser(cb: () => void): () => void {
        let timer: ReturnType<typeof setTimeout> | null = null;
        let channel: ReturnType<SupabaseClient['channel']> | null = null;
        let cancelled = false;
        const fire = () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(cb, 200);
        };
        currentUserId().then((uid) => {
          if (!uid || cancelled) return;
          channel = sb
            .channel(`user:${uid}:${Math.random().toString(36).slice(2)}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, fire)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'khatma_members', filter: `user_id=eq.${uid}` }, fire)
            .subscribe();
        });
        return () => {
          cancelled = true;
          if (timer) clearTimeout(timer);
          if (channel) sb.removeChannel(channel);
        };
      },
    },
  };

  async function detailForPart(partId: string): Promise<KhatmaDetail> {
    const { data, error } = await sb.from('khatma_parts').select('khatma_id').eq('id', partId).maybeSingle();
    if (error) throw toApiError(error);
    if (!data) throw new ApiError('not_found', 404);
    return getDetail(data.khatma_id);
  }

  return backend;
}
