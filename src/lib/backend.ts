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

export interface Backend {
  mode: 'local' | 'supabase';
  auth: {
    register(input: RegisterInput): Promise<RegisterResult>;
    login(email: string, password: string): Promise<Profile>;
    /** Starts a Google OAuth sign-in (browser redirect or popup-free navigation). */
    startGoogle(input: { lang: Lang; next: string }): Promise<void>;
    /** Creates and signs in to a guest session. */
    guest(language: Lang): Promise<Profile>;
    /** Reports which alternate sign-in methods are ready on this backend. */
    providers(): Promise<AuthProviders>;
    logout(): Promise<void>;
    me(): Promise<Profile | null>;
    updateProfile(patch: ProfilePatch): Promise<Profile>;
    /** Optional cross-tab / token refresh hook (used by Supabase). */
    onAuthStateChange?(cb: (user: Profile | null) => void): () => void;
  };
  khatmas: {
    listMine(): Promise<KhatmaSummary[]>;
    explore(): Promise<ExploreItem[]>;
    detail(id: string): Promise<KhatmaDetail>;
    invite(code: string): Promise<InvitePreview>;
    create(input: CreateKhatmaInput): Promise<KhatmaDetail>;
    update(id: string, patch: UpdateKhatmaPatch): Promise<KhatmaDetail>;
    remove(id: string): Promise<void>;
    joinByCode(code: string): Promise<string>;
    joinPublic(id: string): Promise<string>;
    leave(id: string): Promise<void>;
    removeMember(id: string, userId: string): Promise<KhatmaDetail>;
    transferOwnership(id: string, userId: string): Promise<KhatmaDetail>;
    claimPart(partId: string): Promise<KhatmaDetail>;
    releasePart(partId: string): Promise<KhatmaDetail>;
    assignPart(partId: string, userId: string | null): Promise<KhatmaDetail>;
    completePart(partId: string): Promise<KhatmaDetail>;
    uncompletePart(partId: string): Promise<KhatmaDetail>;
    activity(id: string): Promise<ActivityItem[]>;
    announcements(id: string): Promise<Announcement[]>;
    postAnnouncement(id: string, body: string): Promise<Announcement>;
    deleteAnnouncement(id: string): Promise<void>;
  };
  reading: {
    getProgress(): Promise<ReadingProgress | null>;
    saveProgress(input: ReadingInput): Promise<ReadingProgress>;
    listBookmarks(): Promise<Bookmark[]>;
    addBookmark(input: BookmarkInput): Promise<Bookmark>;
    removeBookmark(id: string): Promise<void>;
    history(): Promise<HistoryItem[]>;
    stats(): Promise<Stats>;
  };
  notifications: {
    list(): Promise<{ items: NotificationItem[]; unread: number }>;
    markRead(id: string): Promise<void>;
    markAllRead(): Promise<void>;
    ensureDailyReminder(): Promise<NotificationItem | null>;
  };
  realtime: {
    subscribeKhatma(id: string, cb: () => void): () => void;
    subscribeUser(cb: () => void): () => void;
  };
}
