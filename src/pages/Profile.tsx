import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  BellRing,
  CheckCircle2,
  Globe,
  History as HistoryIcon,
  LogOut,
  Mail,
  Monitor,
  Moon,
  Palette as PaletteIcon,
  RefreshCw,
  Save,
  Sun,
  Trophy,
  User as UserIcon,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { backend } from '../lib/backendIndex';
import type { AvatarColor, HistoryItem, Lang, Palette, Stats, ThemePref } from '../lib/types';
import { AVATAR_COLORS } from '../lib/types';
import {
  avatarSwatch,
  cn,
  fmtDate,
  fmtNum,
  fmtRelative,
  pluralPagesLabel,
} from '../lib/format';
import { partLabel } from '../lib/quran';
import { useAsync } from '../lib/hooks';
import { AchievementCard } from '../components/Achievements';
import { Avatar, SectionTitle, Skeleton, Toggle } from '../components/ui/Basics';
import { Button } from '../components/ui/Button';

const LANGS: Array<{ code: Lang; key: string }> = [
  { code: 'ar', key: 'lang.ar' },
  { code: 'fr', key: 'lang.fr' },
  { code: 'en', key: 'lang.en' },
];

const THEMES: Array<{ id: ThemePref; key: string; icon: typeof Sun }> = [
  { id: 'light', key: 'theme.light', icon: Sun },
  { id: 'dark', key: 'theme.dark', icon: Moon },
  { id: 'system', key: 'theme.system', icon: Monitor },
];

interface PaletteSwatch {
  bg: string;
  surface: string;
  ink: string;
  brand: string;
  hero: string;
  gold: string;
}
const PALETTE_OPTIONS: Array<{
  id: Palette;
  key: string;
  light: PaletteSwatch;
  dark: PaletteSwatch;
}> = [
  {
    id: 'emerald',
    key: 'palette.emerald',
    light: { bg: '#f6f2e8', surface: '#fffcf6', ink: '#11281f', brand: '#126043', hero: '#0d4632', gold: '#ab7f2e' },
    dark: { bg: '#071510', surface: '#0c211a', ink: '#ecf2ea', brand: '#36ad7e', hero: '#0d4632', gold: '#d6b060' },
  },
  {
    id: 'sapphire',
    key: 'palette.sapphire',
    light: { bg: '#eef3fb', surface: '#fbfdff', ink: '#0f1d34', brand: '#1c529e', hero: '#183a70', gold: '#a47a30' },
    dark: { bg: '#070d1b', surface: '#0c162b', ink: '#e8effa', brand: '#68a2f2', hero: '#183a70', gold: '#d4b270' },
  },
  {
    id: 'plum',
    key: 'palette.plum',
    light: { bg: '#f5f0f8', surface: '#fefcff', ink: '#24162e', brand: '#703a86', hero: '#4c245e', gold: '#b07c40' },
    dark: { bg: '#0f0917', surface: '#180f25', ink: '#f0e9f8', brand: '#cc9aea', hero: '#4c245e', gold: '#dcb484' },
  },
  {
    id: 'terracotta',
    key: 'palette.terracotta',
    light: { bg: '#f9f1e8', surface: '#fffcf8', ink: '#301c14', brand: '#a04c30', hero: '#642e1e', gold: '#a87424' },
    dark: { bg: '#160d09', surface: '#221511', ink: '#f6eee6', brand: '#e89a76', hero: '#642e1e', gold: '#deb476' },
  },
];

function notifPermission(): NotificationPermission | 'unsupported' {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission;
}

export default function Profile() {
  const { t, lang, setLang } = useI18n();
  const { user, updateProfile, logout } = useAuth();
  const { pref, setPref, palette, setPalette, isDark } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || '');
  const [avatarColor, setAvatarColor] = useState<AvatarColor>(user?.avatarColor || 'emerald');
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingAccount, setSavingAccount] = useState(false);
  const [savingPref, setSavingPref] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => notifPermission());
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    document.title = `${t('profile.title')} · ${t('common.appName')}`;
  }, [t]);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setAvatarColor(user.avatarColor);
    }
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data, loading, error, reload } = useAsync<{ stats: Stats; history: HistoryItem[] }>(async () => {
    const [stats, history] = await Promise.all([backend.reading.stats(), backend.reading.history()]);
    return { stats, history };
  }, [user?.id]);

  if (!user) return null;

  const saveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameError(null);
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setNameError(t('profile.errName'));
      return;
    }
    setSavingAccount(true);
    try {
      await updateProfile({ name: trimmed, avatarColor });
      toast.success(t('profile.saved'));
    } catch {
      toast.error(t('common.error'));
    } finally {
      setSavingAccount(false);
    }
  };

  const patchPrefs = async (patch: Parameters<typeof updateProfile>[0], message?: string) => {
    setSavingPref(true);
    try {
      await updateProfile(patch);
      if (message) toast.success(message);
    } catch {
      toast.error(t('common.error'));
    } finally {
      setSavingPref(false);
    }
  };

  const changeLanguage = async (code: Lang) => {
    if (code === lang) return;
    setLang(code);
    await patchPrefs({ language: code });
  };

  const changeTheme = async (next: ThemePref) => {
    if (next === pref) return;
    setPref(next);
    await patchPrefs({ theme: next });
  };

  const changePalette = async (next: Palette) => {
    if (next === palette) return;
    setPalette(next);
    await patchPrefs({ palette: next });
  };

  const toggleReminder = async (next: boolean) => {
    await patchPrefs({ reminderEnabled: next }, next ? t('profile.prefsSaved') : undefined);
    if (next) {
      setPermission(notifPermission());
    }
  };

  const changeReminderTime = async (value: string) => {
    if (!/^\d{2}:\d{2}$/.test(value) || value === user.reminderTime) return;
    await patchPrefs({ reminderTime: value }, t('profile.prefsSaved'));
  };

  const askPermission = async () => {
    if (typeof Notification === 'undefined') {
      setPermission('unsupported');
      return;
    }
    try {
      const res = await Notification.requestPermission();
      setPermission(res);
      if (res === 'granted') toast.success(t('profile.browserNotifOn'));
    } catch {
      toast.error(t('common.error'));
    }
  };

  const doLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const accountDirty = name.trim() !== user.name || avatarColor !== user.avatarColor;

  return (
    <div className="page-enter space-y-6">
      <SectionTitle eyebrow={t('nav.profile')} title={t('profile.title')} sub={t('profile.sub')} />

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {/* Account */}
          <form onSubmit={saveAccount} className="card p-5 sm:p-6" noValidate>
            <div className="mb-5 flex items-center gap-3.5">
              <Avatar name={name || user.name} color={avatarColor} size="lg" />
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 font-display text-2xl font-bold text-ink">
                  <UserIcon className="h-5 w-5 text-brand" /> {t('profile.accountTitle')}
                </h2>
                <p className="mt-0.5 text-xs text-muted">{t('profile.memberSince', { date: fmtDate(user.createdAt, lang, { year: 'numeric' }) })}</p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="profile-name" className="label-base">
                  {t('profile.nameLabel')}
                </label>
                <div className="relative">
                  <UserIcon className="pointer-events-none absolute start-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
                  <input
                    id="profile-name"
                    type="text"
                    value={name}
                    maxLength={60}
                    onChange={(e) => setName(e.target.value)}
                    className="input-base !ps-11"
                  />
                </div>
                {nameError && <p className="mt-1.5 text-[13px] font-medium text-danger">{nameError}</p>}
              </div>
              <div>
                <label htmlFor="profile-email" className="label-base">
                  {t('profile.emailLabel')}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute start-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
                  <input
                    id="profile-email"
                    type="email"
                    dir="ltr"
                    value={user.isGuest ? t('profile.guestEmail') : user.email}
                    disabled
                    readOnly
                    className="input-base !ps-11 text-start opacity-70"
                  />
                </div>
                <p className="mt-1.5 text-[11.5px] text-muted">
                  {user.isGuest ? t('profile.guestEmailNote') : t('profile.emailNote')}
                </p>
              </div>
            </div>

            <div className="mt-5">
              <span className="label-base inline-flex items-center gap-1.5">
                <PaletteIcon className="h-3.5 w-3.5 text-muted" /> {t('profile.avatarLabel')}
              </span>
              <div className="flex flex-wrap items-center gap-2.5">
                {AVATAR_COLORS.map((c) => {
                  const active = avatarColor === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAvatarColor(c)}
                      aria-label={c}
                      aria-pressed={active}
                      className={cn(
                        'grid h-10 w-10 place-items-center rounded-full transition-all',
                        avatarSwatch(c),
                        active ? 'scale-110 ring-2 ring-gold ring-offset-2 ring-offset-surface' : 'opacity-80 hover:scale-105 hover:opacity-100'
                      )}
                    >
                      {active && <CheckCircle2 className="h-4 w-4" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-6 flex justify-end border-t border-line/70 pt-5">
              <Button type="submit" loading={savingAccount} disabled={!accountDirty} icon={<Save className="h-4 w-4" />}>
                {t('profile.saveBtn')}
              </Button>
            </div>
          </form>

          {/* Preferences */}
          <section className="card p-5 sm:p-6">
            <h2 className="font-display text-2xl font-bold text-ink">{t('profile.prefsTitle')}</h2>

            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div>
                <span className="label-base inline-flex items-center gap-1.5">
                  <Globe className="h-3.5 w-3.5 text-muted" /> {t('profile.languageLabel')}
                </span>
                <div className="flex flex-wrap gap-2">
                  {LANGS.map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() => void changeLanguage(l.code)}
                      aria-pressed={lang === l.code}
                      className={cn(
                        'h-10 rounded-xl border-2 px-4 text-sm font-bold transition-all',
                        lang === l.code
                          ? 'border-brand bg-brand text-white dark:text-brand-900'
                          : 'border-line bg-surface text-ink/80 hover:border-brand/35 hover:bg-surface-2'
                      )}
                    >
                      {t(l.key)}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="label-base inline-flex items-center gap-1.5">
                  <Sun className="h-3.5 w-3.5 text-muted" /> {t('profile.themeLabel')}
                </span>
                <div className="flex flex-wrap gap-2">
                  {THEMES.map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => void changeTheme(th.id)}
                      aria-pressed={pref === th.id}
                      className={cn(
                        'inline-flex h-10 items-center gap-2 rounded-xl border-2 px-4 text-sm font-bold transition-all',
                        pref === th.id
                          ? 'border-brand bg-brand text-white dark:text-brand-900'
                          : 'border-line bg-surface text-ink/80 hover:border-brand/35 hover:bg-surface-2'
                      )}
                    >
                      <th.icon className="h-4 w-4" /> {t(th.key)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-5">
                <span className="label-base inline-flex items-center gap-1.5">
                  <PaletteIcon className="h-3.5 w-3.5 text-muted" /> {t('profile.paletteLabel')}
                </span>
                <p className="-mt-0.5 mb-2.5 text-[12px] leading-relaxed text-muted">{t('profile.paletteHint')}</p>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {PALETTE_OPTIONS.map((opt) => {
                    const active = palette === opt.id;
                    const sw = isDark ? opt.dark : opt.light;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => void changePalette(opt.id)}
                        aria-pressed={active}
                        aria-label={t(opt.key)}
                        className={cn(
                          'group flex flex-col gap-2.5 rounded-xl border-2 p-2.5 text-start transition-all',
                          active
                            ? 'border-brand bg-brand/[0.06] shadow-sm'
                            : 'border-line bg-surface hover:border-brand/35 hover:bg-surface-2/60'
                        )}
                      >
                        {/* Miniature of the interface in this palette: hero strip, gold accent, card and button */}
                        <span
                          className="flex h-[58px] w-full flex-col justify-between overflow-hidden rounded-lg p-1.5 ring-1 ring-black/10"
                          style={{ background: sw.bg }}
                          aria-hidden="true"
                        >
                          <span className="flex items-center gap-1.5">
                            <span className="h-[22px] flex-1 rounded-md" style={{ background: sw.hero }}>
                              <span className="mx-auto mt-[7px] block h-[3px] w-6 rounded-full" style={{ background: sw.gold }} />
                            </span>
                            <span className="h-2.5 w-2.5 rounded-full" style={{ background: sw.gold }} />
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span
                              className="flex h-[18px] flex-1 items-center gap-1 rounded-md px-1.5"
                              style={{ background: sw.surface, boxShadow: '0 0 0 1px rgba(0,0,0,0.07)' }}
                            >
                              <span className="h-[3px] w-1/2 rounded-full" style={{ background: sw.ink }} />
                            </span>
                            <span className="h-[18px] w-8 rounded-md" style={{ background: sw.brand }} />
                          </span>
                        </span>
                        <span className="flex items-center justify-between gap-1 text-[12.5px] font-bold text-ink/85">
                          {t(opt.key)}
                          {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-brand" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Reminder */}
            <div className="mt-6 rounded-2xl border border-line bg-surface-2/40 p-4 sm:p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gold-soft text-gold">
                    <BellRing className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="font-bold text-ink">{t('profile.reminderTitle')}</h3>
                    <p className="mt-1 max-w-md text-[13px] leading-relaxed text-muted">{t('profile.reminderDesc')}</p>
                  </div>
                </div>
                <Toggle checked={user.reminderEnabled} onChange={(v) => void toggleReminder(v)} label={t('profile.reminderEnable')} disabled={savingPref} />
              </div>

              <div className="mt-4 grid gap-3 border-t border-line/70 pt-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="reminder-time" className="label-base">
                    {t('profile.reminderTime')}
                  </label>
                  <input
                    id="reminder-time"
                    type="time"
                    value={user.reminderTime}
                    disabled={!user.reminderEnabled}
                    onChange={(e) => void changeReminderTime(e.target.value)}
                    className="input-base num max-w-[180px] disabled:opacity-50"
                  />
                </div>
                <div className="flex flex-col items-start justify-end">
                  {permission === 'granted' ? (
                    <span className="inline-flex items-center gap-2 rounded-xl border border-success/25 bg-success/10 px-4 py-2.5 text-[13px] font-semibold text-success">
                      <CheckCircle2 className="h-4 w-4" /> {t('profile.browserNotifOn')}
                    </span>
                  ) : permission === 'denied' ? (
                    <span className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-[12.5px] font-medium text-muted">
                      <Bell className="h-4 w-4" /> {t('profile.browserNotifDenied')}
                    </span>
                  ) : permission === 'unsupported' ? (
                    <span className="text-[12.5px] text-muted">{t('profile.browserNotifUnsupported')}</span>
                  ) : (
                    <Button variant="secondary" size="sm" onClick={() => void askPermission()} icon={<Bell className="h-4 w-4" />}>
                      {t('profile.browserNotif')}
                    </Button>
                  )}
                </div>
              </div>
              <p className="mt-3 text-[11.5px] leading-relaxed text-muted/85">{t('profile.reminderHint')}</p>
            </div>
          </section>

          {/* Achievements */}
          <section id="achievements" className="scroll-mt-24">
            <div className="mb-4 flex items-end justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 font-display text-2xl font-bold text-ink">
                  <Trophy className="h-5 w-5 text-gold" /> {t('profile.achievementsTitle')}
                </h2>
                <p className="mt-1 text-sm text-muted">{t('profile.achievementsSub')}</p>
              </div>
              {data && (
                <span className="shrink-0 rounded-full bg-gold-soft px-3 py-1 text-xs font-bold text-gold">
                  {t('dash.achievementsCount', {
                    unlocked: fmtNum(data.stats.achievements.filter((a) => a.unlockedAt).length, lang),
                    total: fmtNum(data.stats.achievements.length, lang),
                  })}
                </span>
              )}
            </div>
            {loading && !data ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-24 !rounded-2xl" />
                ))}
              </div>
            ) : error && !data ? (
              <div className="card p-6 text-center">
                <Button onClick={reload} variant="secondary" icon={<RefreshCw className="h-4 w-4" />}>
                  {t('common.retry')}
                </Button>
              </div>
            ) : data ? (
              <div className="stagger grid gap-3 sm:grid-cols-2">
                {[...data.stats.achievements]
                  .sort((a, b) => Number(!!b.unlockedAt) - Number(!!a.unlockedAt))
                  .map((a) => (
                    <AchievementCard key={a.code} state={a} />
                  ))}
              </div>
            ) : null}
          </section>
        </div>

        {/* Side column */}
        <aside className="space-y-6 lg:sticky lg:top-24">
          {/* Summary card */}
          <section className="forest-panel pattern-islamic relative overflow-hidden rounded-3xl p-6 shadow-lift">
            <div className="pointer-events-none absolute -end-14 -top-14 h-48 w-48 rounded-full bg-[#d6b060]/15 blur-3xl" />
            <div className="relative flex flex-col items-center text-center">
              <Avatar name={user.name} color={user.avatarColor} size="xl" className="ring-4 ring-[#d6b060]/30" />
              <h3 className="mt-3 font-display text-2xl font-bold text-[#f7f2e4]">{user.name}</h3>
              <p dir="ltr" className="mt-0.5 text-xs text-[#efe9dc]/75">
                {user.isGuest ? t('profile.guestBadge') : user.email}
              </p>
              <div className="mt-5 grid w-full grid-cols-3 gap-2 border-t border-white/10 pt-4 text-center">
                <div>
                  <p className="num font-display text-2xl font-bold text-[#ecd698]">{fmtNum(data?.stats.totalKhatmas ?? 0, lang)}</p>
                  <p className="mt-0.5 text-[11px] text-[#efe9dc]/75">{t('nav.khatmas')}</p>
                </div>
                <div>
                  <p className="num font-display text-2xl font-bold text-[#ecd698]">{fmtNum(data?.stats.partsCompleted ?? 0, lang)}</p>
                  <p className="mt-0.5 text-[11px] text-[#efe9dc]/75">{t('khatma.parts')}</p>
                </div>
                <div>
                  <p className="num font-display text-2xl font-bold text-[#ecd698]">{fmtNum(data?.stats.dayStreak ?? 0, lang)}</p>
                  <p className="mt-0.5 text-[11px] text-[#efe9dc]/75">{t('dash.statStreak')}</p>
                </div>
              </div>
            </div>
          </section>

          {/* Recent history */}
          <section className="card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-display text-xl font-bold text-ink">
                <HistoryIcon className="h-5 w-5 text-brand" /> {t('profile.historyTitle')}
              </h3>
              <Link to="/history" className="text-xs font-semibold text-brand hover:text-brand-600">
                {t('common.viewAll')}
              </Link>
            </div>
            {!data || data.history.length === 0 ? (
              <p className="mt-3 text-sm text-muted">{t('profile.historyEmpty')}</p>
            ) : (
              <ul className="mt-3 divide-y divide-line/70">
                {data.history.slice(0, 5).map((h) => (
                  <li key={h.id} className="flex items-center gap-3 py-3 first:pt-1 last:pb-0">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
                      <CheckCircle2 className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-bold text-ink">{h.part ? partLabel(h.part, lang, t) : t('khatma.parts')}</p>
                      <p className="truncate text-[11.5px] text-muted">
                        {h.khatmaTitle || t('nav.quran')} · {pluralPagesLabel(h.pages, lang)}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-muted/80">{fmtRelative(h.createdAt, lang)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <Button variant="danger-ghost" className="w-full !justify-start border border-danger/20 bg-surface" loading={loggingOut} onClick={() => void doLogout()} icon={<LogOut className="h-4 w-4" />}>
            {t('profile.logout')}
          </Button>
        </aside>
      </div>
    </div>
  );
}
