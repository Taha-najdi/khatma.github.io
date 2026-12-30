import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BookMarked,
  BookOpen,
  BookOpenCheck,
  Compass,
  Headphones,
  History,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu as MenuIcon,
  Plus,
  Search,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../i18n';
import { cn, fmtNum } from '../../lib/format';
import { khatmaDayInfo, partsForDay, scheduledDay } from '../../lib/quran';
import { backend } from '../../lib/backendIndex';
import { onKhatmasChanged } from '../../lib/khatmaEvents';
import type { KhatmaSummary } from '../../lib/types';
import { LANDING_VERSES } from '../../data/verses';
import { Avatar, Logo, LogoMark, Spinner } from '../ui/Basics';
import { LanguageMenu, NotificationsBell, ThemeToggle, UserMenu } from './Controls';
import { useNotifications } from '../../context/NotificationContext';
import { useAudio } from '../../context/AudioContext';
import GlobalAudioPlayer from '../audio/GlobalAudioPlayer';

const NAV_MAIN = [
  { to: '/dashboard', key: 'nav.dashboard', icon: LayoutDashboard, end: true },
  { to: '/khatmas', key: 'nav.khatmas', icon: ListChecks, end: false },
  { to: '/quran', key: 'nav.quran', icon: BookOpen, end: false },
  { to: '/explore', key: 'nav.explore', icon: Compass, end: false },
];

const NAV_ACCOUNT = [
  { to: '/bookmarks', key: 'nav.bookmarks', icon: BookMarked },
  { to: '/history', key: 'nav.history', icon: History },
  { to: '/profile', key: 'nav.profile', icon: UserIcon },
];

function navClass(active: boolean): string {
  return cn(
    'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200',
    active
      ? 'bg-brand/10 text-brand shadow-[inset_0_0_0_1px_rgb(var(--c-brand)/0.18)]'
      : 'text-ink/75 hover:bg-surface-2 hover:text-ink'
  );
}

export default function AppShell() {
  const { user, initializing, logout } = useAuth();
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { unread } = useNotifications();
  const audio = useAudio();
  const [todayTitle, setTodayTitle] = useState<{ id: string; title: string; page: number } | null>(null);
  const [todayVersion, setTodayVersion] = useState(0);
  const loadedFor = useRef<string | null>(null);

  // Pages can request a refresh of the sidebar shortcut after mutating khatmas.
  useEffect(
    () =>
      onKhatmasChanged(() => {
        loadedFor.current = null;
        setTodayVersion((v) => v + 1);
      }),
    []
  );

  // Close the mobile drawer on navigation.
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    document.body.style.overflow = drawerOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [drawerOpen]);

  // Small "today's portion" shortcut in the sidebar (best-effort, silent on errors).
  // Refreshed on every navigation so it never points at a deleted or finished khatma.
  useEffect(() => {
    if (!user) return;
    const key = `${user.id}|${location.pathname}`;
    if (loadedFor.current === key) return;
    loadedFor.current = key;
    let cancelled = false;
    (async () => {
      try {
        const list: KhatmaSummary[] = await backend.khatmas.listMine();
        if (cancelled) return;
        const active = list.find((k) => {
          if (k.completedAt) return false;
          const info = khatmaDayInfo(k);
          return info.status === 'active' || info.status === 'upcoming';
        });
        if (!active) {
          setTodayTitle(null);
          return;
        }
        const detail = await backend.khatmas.detail(active.id);
        if (cancelled) return;
        const info = khatmaDayInfo(detail.khatma);
        const day = Math.min(Math.max(info.day, 1), detail.khatma.durationDays);
        const todays = partsForDay(detail.parts, detail.khatma.durationDays, day);
        const open = todays.find((p) => !p.completedAt) || todays[0] || detail.parts[0];
        if (open) setTodayTitle({ id: active.id, title: active.title, page: open.startPage });
        else setTodayTitle(null);
      } catch {
        if (!cancelled) setTodayTitle(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, location.pathname, todayVersion]);

  if (initializing) {
    return (
      <div className="grid min-h-dvh place-items-center bg-bg">
        <div className="flex flex-col items-center gap-4">
          <LogoMark size={56} className="animate-pulse-soft" />
          <Spinner />
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  }

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    navigate(`/quran/search?q=${encodeURIComponent(q)}`);
  };

  const handleLogout = async () => {
    setDrawerOpen(false);
    await logout();
    navigate('/');
  };

  return (
    <div className="min-h-dvh bg-bg">
      {/* ───────────── Desktop sidebar ───────────── */}
      <aside className="fixed inset-y-0 start-0 z-40 hidden w-[272px] flex-col border-e border-line bg-surface lg:flex">
        <div className="flex h-16 shrink-0 items-center px-5">
          <Link to="/dashboard" aria-label={t('common.appName')}>
            <Logo />
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto px-4 pb-4">
          <Link
            to="/khatmas/new"
            className="mb-5 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#dcb562] to-[#b8892f] text-sm font-bold text-[#211603] shadow-gold transition-all hover:brightness-105 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.5} />
            {t('nav.newKhatma')}
          </Link>
          <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted/80">
            {t('nav.sectionMain')}
          </p>
          <nav className="space-y-1">
            {NAV_MAIN.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => navClass(isActive)}>
                <item.icon className="h-[18px] w-[18px]" />
                {t(item.key)}
              </NavLink>
            ))}
          </nav>
          <p className="mb-1.5 mt-6 px-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted/80">
            {t('nav.sectionAccount')}
          </p>
          <nav className="space-y-1">
            <NotificationsBell variant="sidebar" />
            {NAV_ACCOUNT.map((item) => (
              <NavLink key={item.to} to={item.to} className={({ isActive }) => navClass(isActive)}>
                <item.icon className="h-[18px] w-[18px]" />
                {t(item.key)}
              </NavLink>
            ))}
          </nav>

          {todayTitle ? (
            <Link
              to={`/quran/page/${todayTitle.page}?from=khatma&khatmaId=${todayTitle.id}`}
              className="forest-panel pattern-islamic mt-6 block overflow-hidden rounded-2xl p-4 shadow-lift transition-transform hover:-translate-y-0.5"
            >
              <span className="eyebrow !text-[#e2bd6d]">{t('dash.todayFocus')}</span>
              <p className="mt-2 line-clamp-1 text-[15px] font-bold text-[#f6f1e2]">{todayTitle.title}</p>
              <p className="mt-1 text-xs text-[#ece7db]/80">{t('reader.pageLabel', { n: fmtNum(todayTitle.page, 'ar') })}</p>
              <p className="quran-text mt-3 !text-end !text-[19px] !leading-relaxed !text-[#f3e7c8]">{LANDING_VERSES[0].text}</p>
            </Link>
          ) : (
            <div className="forest-panel pattern-islamic mt-6 overflow-hidden rounded-2xl p-4">
              <p className="quran-text !text-center !text-[21px] !leading-loose !text-[#f3e7c8]">{LANDING_VERSES[0].text}</p>
              <p className="mt-2 text-center text-[11px] text-[#ece7db]/70">
                {t('landing.verseOf', {
                  name: LANDING_VERSES[0].surahName,
                  n: fmtNum(LANDING_VERSES[0].ayah, 'ar'),
                })}
              </p>
            </div>
          )}
        </div>
        <div className="shrink-0 border-t border-line p-3">
          <div className="flex items-center gap-3 rounded-xl px-2 py-1.5">
            <Avatar name={user.name} color={user.avatarColor} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold text-ink">{user.name}</p>
              <p className="truncate text-[11px] text-muted">{user.isGuest ? t('profile.guestBadge') : user.email}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title={t('nav.logout')}
              aria-label={t('nav.logout')}
              className="rounded-lg p-2 text-muted transition-colors hover:bg-danger/10 hover:text-danger"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* ───────────── Main column ───────────── */}
      <div className="flex min-h-dvh flex-col lg:ps-[272px]">
        <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/85 backdrop-blur-xl">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
            <Link to="/dashboard" className="flex items-center gap-2 lg:hidden" aria-label={t('common.appName')}>
              <LogoMark size={32} />
              <span className="font-display text-lg font-bold text-ink">{t('common.appName')}</span>
            </Link>

            <form onSubmit={submitSearch} className="relative hidden max-w-md flex-1 md:block" role="search">
              <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('quran.searchPlaceholder')}
                aria-label={t('common.search')}
                className="h-10 w-full rounded-xl border border-line bg-surface/80 ps-10 pe-4 text-sm text-ink placeholder:text-muted/70 shadow-sm transition-all focus:border-brand focus:bg-surface focus:outline-none focus:ring-4 focus:ring-brand/10"
              />
            </form>

            <div className="ms-auto flex items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={audio.openPanel}
                aria-label={t('audio.openPlayer')}
                title={t('audio.openPlayer')}
                className={cn(
                  'relative inline-grid h-9 w-9 place-items-center rounded-lg transition-colors hover:bg-surface-2 hover:text-ink',
                  audio.hasTrack ? 'text-gold' : 'text-ink/80'
                )}
              >
                <Headphones className="h-[18px] w-[18px]" />
                {audio.hasTrack && (
                  <span className={cn('absolute end-1 top-1 h-1.5 w-1.5 rounded-full bg-gold ring-2 ring-bg', audio.isPlaying && 'animate-pulse')} />
                )}
              </button>
              <LanguageMenu />
              <ThemeToggle />
              <NotificationsBell />
              <span className="mx-1 h-6 w-px bg-line" />
              <Link
                to="/khatmas/new"
                className="ms-1 hidden h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white sm:inline-flex"
              >
                <Plus className="h-4 w-4" strokeWidth={2.5} />
                {t('nav.newKhatma')}
              </Link>
              <span className="lg:hidden">
                <UserMenu />
              </span>
            </div>
          </div>
        </header>

        <main className={cn('container-page flex-1 pb-28 pt-6 lg:pb-12 lg:pt-8', audio.hasTrack && 'pb-44 lg:pb-32')}>
          <Outlet />
        </main>

        <footer className="no-print hidden border-t border-line/70 px-8 py-4 text-center text-[11px] text-muted/80 lg:block">
          {t('landing.footerRights')} · {t('landing.footerMadeFor')}
        </footer>
      </div>

      {/* ───────────── Persistent Quran audio player ───────────── */}
      <GlobalAudioPlayer />

      {/* ───────────── Mobile bottom navigation ───────────── */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5 items-end px-2">
          {NAV_MAIN.slice(0, 2).map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center gap-1 px-1 pb-2 pt-2.5 text-[10.5px] font-semibold transition-colors',
                  isActive ? 'text-brand' : 'text-muted'
                )
              }
            >
              <item.icon className="h-[21px] w-[21px]" />
              {t(item.key)}
            </NavLink>
          ))}
          <NavLink
            to="/quran"
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center gap-1 pb-1 text-[10.5px] font-semibold',
                isActive ? 'text-brand' : 'text-muted'
              )
            }
          >
            <span className="-mt-6 grid h-[52px] w-[52px] place-items-center rounded-2xl bg-gradient-to-b from-brand to-brand-700 text-white shadow-lift ring-4 ring-bg dark:from-brand dark:to-brand-600">
              <BookOpenCheck className="h-6 w-6" />
            </span>
            {t('nav.quran')}
          </NavLink>
          <NavLink
            to="/explore"
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center gap-1 px-1 pb-2 pt-2.5 text-[10.5px] font-semibold transition-colors',
                isActive ? 'text-brand' : 'text-muted'
              )
            }
          >
            <Compass className="h-[21px] w-[21px]" />
            {t('nav.explore')}
          </NavLink>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="relative flex flex-col items-center gap-1 px-1 pb-2 pt-2.5 text-[10.5px] font-semibold text-muted"
          >
            <span className="relative">
              <MenuIcon className="h-[21px] w-[21px]" />
              {unread > 0 && <span className="absolute -end-1.5 -top-1 h-2.5 w-2.5 rounded-full bg-danger ring-2 ring-surface" />}
            </span>
            {t('nav.more')}
          </button>
        </div>
      </nav>

      {/* ───────────── Mobile drawer ───────────── */}
      {drawerOpen && (
        <div className="no-print fixed inset-0 z-[80] lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/45 backdrop-blur-[2px] animate-fade-in" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 end-0 flex w-[86%] max-w-[330px] flex-col bg-surface shadow-lift animate-slide-in-end">
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-4">
              <Logo />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label={t('common.close')}
                className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-4">
              <div className="mb-4 flex items-center gap-3 rounded-2xl border border-line bg-surface-2/60 p-3">
                <Avatar name={user.name} color={user.avatarColor} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-ink">{user.name}</p>
                  <p className="truncate text-xs text-muted">{user.isGuest ? t('profile.guestBadge') : user.email}</p>
                </div>
              </div>
              <Link
                to="/khatmas/new"
                className="mb-4 flex h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#dcb562] to-[#b8892f] text-sm font-bold text-[#211603] shadow-gold"
              >
                <Plus className="h-4 w-4" strokeWidth={2.5} /> {t('nav.newKhatma')}
              </Link>
              <nav className="space-y-1">
                {NAV_MAIN.map((item) => (
                  <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => navClass(isActive)}>
                    <item.icon className="h-[18px] w-[18px]" /> {t(item.key)}
                  </NavLink>
                ))}
                <NavLink to="/notifications" className={({ isActive }) => navClass(isActive)}>
                  <span className="relative">
                    <span className="grid h-[18px] w-[18px] place-items-center">🔔</span>
                  </span>
                  <span className="flex-1">{t('nav.notifications')}</span>
                  {unread > 0 && (
                    <span className="rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-bold text-danger">{unread}</span>
                  )}
                </NavLink>
                {NAV_ACCOUNT.map((item) => (
                  <NavLink key={item.to} to={item.to} className={({ isActive }) => navClass(isActive)}>
                    <item.icon className="h-[18px] w-[18px]" /> {t(item.key)}
                  </NavLink>
                ))}
              </nav>
              <div className="mt-5 space-y-3 rounded-2xl border border-line bg-surface-2/50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted">{t('lang.label')}</span>
                  <LanguageMenu />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted">{t('theme.label')}</span>
                  <ThemeToggle variant="pill" />
                </div>
              </div>
            </div>
            <div className="shrink-0 border-t border-line p-3">
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-danger transition-colors hover:bg-danger/10"
              >
                <LogOut className="h-4 w-4" /> {t('nav.logout')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Exported for pages that show a “today” summary (uses the same logic as the sidebar teaser). */
export function todayScheduledPages(
  parts: Array<{ kind: 'daily' | 'juz' | 'hizb' | 'surah'; partIndex: number; dayNumber?: number | null }>,
  durationDays: number
): number[] {
  const today = new Date();
  void today;
  return parts.map((p) => scheduledDay(p, durationDays, 1));
}
