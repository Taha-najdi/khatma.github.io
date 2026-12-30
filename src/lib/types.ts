export type Lang = 'ar' | 'fr' | 'en';
export type ThemePref = 'light' | 'dark' | 'system';

export const PALETTES = ['emerald', 'sapphire', 'plum', 'terracotta'] as const;
export type Palette = (typeof PALETTES)[number];
export type KhatmaType = 'personal' | 'group';
export type Visibility = 'private' | 'public';
export type DivisionMode = 'daily' | 'juz' | 'hizb' | 'surah';
export type MemberRole = 'owner' | 'member';
export type KhatmaStatusLike = 'completed' | 'upcoming' | 'active' | 'ended';

export const AVATAR_COLORS = ['emerald', 'gold', 'teal', 'plum', 'rose', 'ocean', 'amber', 'sage'] as const;
export type AvatarColor = (typeof AVATAR_COLORS)[number];

export const DIVISION_DAILY = 'daily';
export const DURATION_PRESETS = [7, 15, 30, 60] as const;
export const MAX_DURATION_DAYS = 365;
export const TOTAL_PAGES = 604;
export const TOTAL_JUZ = 30;
export const TOTAL_HIZB = 60;
export const TOTAL_SURAHS = 114;

export interface Profile {
  id: string;
  email: string;
  name: string;
  avatarColor: AvatarColor;
  language: Lang;
  theme: ThemePref;
  palette: Palette;
  reminderEnabled: boolean;
  reminderTime: string;
  /** True for a session-backed guest account (no email/password). */
  isGuest: boolean;
  createdAt: string;
}

export interface AuthProviders {
  /** Whether "Continue with Google" can start an OAuth flow on this backend. */
  google: boolean;
  /** Whether guest sessions can be created. */
  guest: boolean;
}

export interface KhatmaPart {
  id: string;
  khatmaId: string;
  partIndex: number;
  kind: DivisionMode;
  juzNumber: number | null;
  hizbNumber: number | null;
  surahNumber: number | null;
  dayNumber: number | null;
  startPage: number;
  endPage: number;
  assignedTo: string | null;
  completedAt: string | null;
  completedBy: string | null;
}

/** A compact, transport-safe description of a part used in activity/notifications. */
export interface PartDescriptor {
  partIndex: number;
  kind: DivisionMode;
  juzNumber?: number | null;
  hizbNumber?: number | null;
  surahNumber?: number | null;
  dayNumber?: number | null;
  startPage: number;
  endPage: number;
}

export interface Member {
  userId: string;
  name: string;
  email?: string;
  avatarColor: AvatarColor;
  role: MemberRole;
  joinedAt: string;
}

export interface Khatma {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  type: KhatmaType;
  visibility: Visibility;
  durationDays: number;
  startDate: string;
  divisionMode: DivisionMode;
  inviteCode: string;
  createdAt: string;
  completedAt: string | null;
}

export interface KhatmaSummary extends Khatma {
  myRole: MemberRole;
  memberCount: number;
  partsTotal: number;
  partsCompleted: number;
  myOpenParts: number;
}

export interface KhatmaDetail {
  khatma: Khatma;
  parts: KhatmaPart[];
  members: Member[];
  myRole: MemberRole;
  ownerName: string;
  isOwner: boolean;
  isMember: boolean;
}

export interface UpdateKhatmaPatch {
  title?: string;
  description?: string;
  visibility?: Visibility;
  startDate?: string;
}

export interface RegisterResult {
  user: Profile | null;
  needsEmailConfirmation: boolean;
}

export interface InvitePreview {
  khatmaId: string;
  title: string;
  description: string;
  type: KhatmaType;
  visibility: Visibility;
  ownerName: string;
  memberCount: number;
  durationDays: number;
  startDate: string;
  partsTotal: number;
  partsCompleted: number;
  isMember: boolean;
}

export interface ExploreItem {
  id: string;
  title: string;
  description: string;
  ownerName: string;
  startDate: string;
  durationDays: number;
  divisionMode: DivisionMode;
  memberCount: number;
  partsTotal: number;
  partsCompleted: number;
  partsClaimable: number;
  completedAt: string | null;
  isMember: boolean;
  createdAt: string;
}

export interface ActivityItem {
  id: string;
  khatmaId: string;
  actorId: string | null;
  actorName: string | null;
  type: string;
  data: Record<string, unknown>;
  createdAt: string;
}

export interface Announcement {
  id: string;
  khatmaId: string;
  authorId: string;
  authorName: string | null;
  body: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  type: string;
  data: Record<string, unknown>;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface ReadingProgress {
  userId: string;
  surahNumber: number;
  ayahNumber: number;
  pageNumber: number;
  updatedAt: string;
}

export type BookmarkKind = 'verse' | 'surah' | 'page';

export interface Bookmark {
  id: string;
  kind: BookmarkKind;
  surahNumber: number;
  ayahNumber: number | null;
  pageNumber: number;
  createdAt: string;
}

/** Input accepted by `backend.reading.addBookmark`. `kind` defaults from ayahNumber. */
export interface BookmarkInput {
  surahNumber: number;
  ayahNumber: number | null;
  pageNumber: number;
  kind?: BookmarkKind;
}

export interface HistoryItem {
  id: string;
  khatmaId: string | null;
  khatmaTitle: string | null;
  partId: string | null;
  pages: number;
  kind: string;
  occurredOn: string;
  createdAt: string;
  part: PartDescriptor | null;
}

export interface AchievementState {
  code: string;
  unlockedAt: string | null;
}

export interface WeekPoint {
  date: string;
  pages: number;
}

export interface Stats {
  totalKhatmas: number;
  activeKhatmas: number;
  completedKhatmas: number;
  personalKhatmas: number;
  groupKhatmas: number;
  groupsJoined: number;
  partsCompleted: number;
  partsAssigned: number;
  partsRemaining: number;
  pagesRead: number;
  dayStreak: number;
  bestStreak: number;
  completedToday: number;
  pagesToday: number;
  weekly: WeekPoint[];
  achievements: AchievementState[];
  unreadNotifications: number;
}

export interface CreateKhatmaInput {
  title: string;
  description: string;
  type: KhatmaType;
  visibility: Visibility;
  durationDays: number;
  startDate: string;
  divisionMode: DivisionMode;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  language?: Lang;
}

export interface ProfilePatch {
  name?: string;
  avatarColor?: AvatarColor;
  language?: Lang;
  theme?: ThemePref;
  palette?: Palette;
  reminderEnabled?: boolean;
  reminderTime?: string;
}

export interface ReadingInput {
  surahNumber: number;
  ayahNumber: number;
  pageNumber: number;
}
