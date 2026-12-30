import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Flame,
  Layers,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
  Users,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { backend } from '../lib/backendIndex';
import { errorCode } from '../lib/errors';
import type { KhatmaDetail, KhatmaPart, KhatmaSummary, ReadingProgress, Stats, HistoryItem } from '../lib/types';
import {
  fmtDate,
  fmtHijri,
  fmtNum,
  fmtRelative,
  fmtWeekday,
  pct,
  pluralDaysLabel,
  pluralPagesLabel,
  pluralPartsLabel,
  todayStr,
  daysBetween,
} from '../lib/format';
import { khatmaDayInfo, partLabel, partPages, partsForDay } from '../lib/quran';
import { SURAH_BY_NUMBER, surahLocalName } from '../data/surahs';
import { useAsync } from '../lib/hooks';
import { Avatar, EmptyState, ProgressBar, ProgressRing, SectionTitle, Skeleton, Spinner, StatusPill } from '../components/ui/Basics';
import { Button } from '../components/ui/Button';
import { AchievementCard, ACHIEVEMENT_ICON } from '../components/Achievements';

interface DashData {
  stats: Stats;
  khatmas: KhatmaSummary[];
  progress: ReadingProgress | null;
  history: HistoryItem[];
  details: KhatmaDetail[];
}

export default function Dashboard() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const [busyPart, setBusyPart] = useState<string | null>(null);

  useEffect(() => {
    document.title = `${t('nav.dashboard')} · ${t('common.appName')}`;
  }, [t]);

  const { data, loading, error, reload } = useAsync<DashData>(async () => {
    const [stats, khatmas, progress, history] = await Promise.all([
      backend.reading.stats(),
      backend.khatmas.listMine(),
      backend.reading.getProgress(),
      backend.reading.history(),
    ]);
    const active = khatmas.filter((k) => !k.completedAt).slice(0, 6);
    const detailResults = await Promise.all(
      active.map((k) =>
        backend.khatmas
          .detail(k.id)
          .then((d) => d)
          .catch(() => null)
      )
    );
    return {
      stats,
      khatmas,
      progress,
      history,
      details: detailResults.filter((d): d is KhatmaDetail => d !== null),
    };
  }, [user?.id]);

  const today = todayStr();

  const focus = useMemo(() => {
    if (!data || !user) return null;
    type Entry = { detail: KhatmaDetail; part: KhatmaPart; day: number; total: number; doneToday: number; countToday: number };
    const pending: Entry[] = [];
    const doneEntries: Entry[] = [];
    for (const detail of data.details) {
      const info = khatmaDayInfo(detail.khatma, today);
      if (info.status !== 'active') continue;
      const todays = partsForDay(detail.parts, detail.khatma.durationDays, info.day);
      if (!todays.length) continue;
      const mine = todays.filter((p) => {
        if (p.completedAt) return true;
        if (detail.khatma.type === 'personal') return true;
        return !p.assignedTo || p.assignedTo === user.id || detail.isOwner;
      });
      if (!mine.length) continue;
      const doneToday = mine.filter((p) => p.completedAt).length;
      for (const part of mine) {
        if (part.completedAt) continue;
        pending.push({ detail, part, day: info.day, total: detail.khatma.durationDays, doneToday, countToday: mine.length });
      }
      doneEntries.push({ detail, part: mine[0], day: info.day, total: detail.khatma.durationDays, doneToday, countToday: mine.length });
    }
    return { current: pending[0] || null, completedToday: pending.length === 0 && doneEntries.length > 0, doneEntries };
  }, [data, user, today]);

  const togglePart = async (part: KhatmaPart, complete: boolean) => {
    if (!part) return;
    setBusyPart(part.id);
    try {
      if (complete) {
        await backend.khatmas.completePart(part.id);
        toast.success(t('detail.completeSuccess'));
      } else {
        await backend.khatmas.uncompletePart(part.id);
        toast.info(t('detail.uncompleteSuccess'));
      }
      await reload();
    } catch (err) {
      toast.error(t(`error.${errorCode(err)}`));
    } finally {
      setBusyPart(null);
    }
  };

  if (loading && !data) return <DashboardSkeleton />;

  if (error && !data) {
    return (
      <EmptyState
        icon={<RefreshCw className="h-7 w-7" />}
        title={t('dash.loadError')}
        action={
          <Button onClick={reload} icon={<RefreshCw className="h-4 w-4" />}>
            {t('common.retry')}
          </Button>
        }
      />
    );
  }
  if (!data || !user) return null;

  const { stats, khatmas, progress, history, details } = data;
  const firstName = user.name.split(' ')[0];
  const activeKhatmas = khatmas.filter((k) => !k.completedAt);
  const upcoming = activeKhatmas
    .filter((k) => khatmaDayInfo(k, today).status === 'upcoming')
    .sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
  const liveKhatmas = activeKhatmas.filter((k) => khatmaDayInfo(k, today).status !== 'upcoming').slice(0, 4);
  const weekMax = Math.max(1, ...stats.weekly.map((w) => w.pages));
  const unlocked = stats.achievements.filter((a) => a.unlockedAt);
  const sortedAchievements = [...stats.achievements].sort((a, b) => {
    if (a.unlockedAt && b.unlockedAt) return a.unlockedAt < b.unlockedAt ? 1 : -1;
    if (a.unlockedAt) return -1;
    if (b.unlockedAt) return 1;
    return 0;
  });
  const progressSurah = progress ? SURAH_BY_NUMBER[progress.surahNumber] : undefined;
  const dailyGoalPages = liveKhatmas.length
    ? liveKhatmas
        .map((k) => {
          const d = details.find((x) => x.khatma.id === k.id);
          if (!d) return 0;
          const info = khatmaDayInfo(k, today);
          if (info.status !== 'active') return 0;
          return partsForDay(d.parts, k.durationDays, info.day).reduce((sum, p) => sum + partPages(p), 0);
        })
        .reduce((a, b) => a + b, 0)
    : 0;
  const goalPct = dailyGoalPages > 0 ? pct(Math.min(stats.pagesToday, dailyGoalPages), dailyGoalPages) : 0;

  const statCards = [
    { icon: Layers, label: t('dash.statActive'), value: fmtNum(stats.activeKhatmas, lang), sub: `${t('khatma.statusCompleted')}: ${fmtNum(stats.completedKhatmas, lang)}` },
    { icon: CheckCircle2, label: t('dash.statParts'), value: fmtNum(stats.partsCompleted, lang), sub: t('khatma.parts') },
    { icon: BookOpen, label: t('dash.statPages'), value: fmtNum(stats.pagesRead, lang), sub: t('dash.pagesToday') + `: ${fmtNum(stats.pagesToday, lang)}` },
    { icon: Flame, label: t('dash.statStreak'), value: fmtNum(stats.dayStreak, lang), sub: t('dash.statBest', { n: fmtNum(stats.bestStreak, lang) }) },
  ];

  return (
    <div className="page-enter space-y-7">
      {/* Greeting */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow mb-2">{t('dash.salam')}</p>
          <h1 className="font-display text-3xl font-bold leading-tight text-ink sm:text-4xl">
            {t('dash.welcome', { name: firstName })}
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-7 text-muted">{t('dash.sub')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-gold-soft px-3.5 py-1.5 text-xs font-semibold text-gold">
            <CalendarDays className="h-3.5 w-3.5" />
            {fmtHijri(new Date(), lang)}
          </span>
          <Link
            to="/khatmas/new"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white"
          >
            <Plus className="h-4 w-4" strokeWidth={2.5} /> {t('dash.createKhatma')}
          </Link>
        </div>
      </div>

      {/* Stat cards */}
      <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {statCards.map((s) => (
          <div key={s.label} className="card flex items-center gap-3.5 p-4 sm:p-5">
            <span className="hidden h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand sm:grid">
              <s.icon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-muted">{s.label}</p>
              <p className="num mt-0.5 font-display text-[28px] font-bold leading-none text-ink">{s.value}</p>
              <p className="mt-1 truncate text-[11px] text-muted/85">{s.sub}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Main column */}
        <div className="space-y-6 lg:col-span-2">
          {/* Today's portion */}
          <section className="forest-panel pattern-islamic relative overflow-hidden rounded-3xl p-6 shadow-lift sm:p-7">
            <div className="pointer-events-none absolute -end-16 -top-16 h-56 w-56 rounded-full bg-[#d6b060]/15 blur-3xl" />
            <div className="relative">
              <div className="flex items-center justify-between gap-3">
                <span className="eyebrow !text-[#e2bd6d]">
                  <Target className="h-3.5 w-3.5" /> {t('dash.todayFocus')}
                </span>
                {focus?.current && (
                  <span className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[11px] font-semibold text-[#f2eee4]">
                    {t('dash.dayOf', { day: fmtNum(focus.current.day, lang), total: fmtNum(focus.current.total, lang) })}
                  </span>
                )}
              </div>

              {focus?.current ? (
                <>
                  <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#efe9dc]/80">{focus.current.detail.khatma.title}</p>
                      <h2 className="mt-1 font-display text-[30px] font-bold leading-tight text-[#f7f2e4] sm:text-4xl">
                        {partLabel(focus.current.part, lang, t)}
                      </h2>
                      <p className="mt-2 text-sm text-[#f0ece2]/85">
                        {t('khatma.partRange', {
                          from: fmtNum(focus.current.part.startPage, lang),
                          to: fmtNum(focus.current.part.endPage, lang),
                        })}{' '}
                        · {pluralPagesLabel(partPages(focus.current.part), lang)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Link
                        to={`/quran/page/${focus.current.part.startPage}?from=khatma`}
                        className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/[0.08] px-4 text-sm font-semibold text-[#f4f0e4] backdrop-blur-sm transition-colors hover:bg-white/[0.15]"
                      >
                        <BookOpen className="h-4 w-4" /> {t('dash.openReader')}
                      </Link>
                      <Button
                        variant="gold"
                        loading={busyPart === focus.current.part.id}
                        onClick={() => void togglePart(focus.current.part, true)}
                        icon={<CheckCircle2 className="h-4 w-4" />}
                      >
                        {t('dash.markRead')}
                      </Button>
                    </div>
                  </div>
                  {focus.current.countToday > 1 && (
                    <div className="mt-5 flex flex-wrap items-center gap-2">
                      {partsForDay(
                        focus.current.detail.parts,
                        focus.current.detail.khatma.durationDays,
                        focus.current.day
                      )
                        .filter((p) => {
                          if (focus.current!.detail.khatma.type === 'personal') return true;
                          return !p.assignedTo || p.assignedTo === user.id || focus.current!.detail.isOwner;
                        })
                        .map((p) => {
                          const assignee = focus.current!.detail.members.find((m) => m.userId === p.assignedTo);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              disabled={!!p.completedAt || busyPart === p.id}
                              onClick={() => {
                                if (!p.completedAt) void togglePart(p, true);
                              }}
                              className={
                                p.completedAt
                                  ? 'inline-flex items-center gap-1.5 rounded-full border border-[#d6b060]/50 bg-[#d6b060]/20 px-3 py-1.5 text-[11.5px] font-semibold text-[#f3e7c8]'
                                  : 'inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[11.5px] font-semibold text-[#f6f2e8] transition-colors hover:bg-white/[0.14]'
                              }
                            >
                              {p.completedAt ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
                              {partLabel(p, lang, t)}
                              {assignee && p.assignedTo !== user.id ? ` · ${assignee.name.split(' ')[0]}` : ''}
                            </button>
                          );
                        })}
                    </div>
                  )}
                </>
              ) : focus?.completedToday ? (
                <div className="mt-4 flex flex-col items-start gap-3">
                  <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#d6b060]/20 text-[#ecd698]">
                    <Sparkles className="h-7 w-7" />
                  </span>
                  <h2 className="font-display text-2xl font-bold leading-snug text-[#f7f2e4] sm:text-3xl">{t('dash.todayDoneAll')}</h2>
                  <p className="text-sm text-[#f0ece2]/80">
                    {focus.doneEntries[0].detail.khatma.title} ·{' '}
                    {t('khatma.partOf', {
                      done: fmtNum(focus.doneEntries[0].doneToday, lang),
                      total: fmtNum(focus.doneEntries[0].countToday, lang),
                    })}
                  </p>
                  <Link
                    to={`/khatmas/${focus.doneEntries[0].detail.khatma.id}`}
                    className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-[#ecd698] hover:underline"
                  >
                    {t('common.open')} <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
                  </Link>
                </div>
              ) : (
                <div className="mt-4">
                  <h2 className="font-display text-2xl font-bold leading-snug text-[#f7f2e4] sm:text-3xl">{t('dash.todayEmptyTitle')}</h2>
                  <p className="mt-2 max-w-md text-sm leading-7 text-[#f0ece2]/80">{t('dash.todayEmptyDesc')}</p>
                  <div className="mt-5 flex flex-wrap gap-2.5">
                    <Link
                      to="/khatmas/new"
                      className="inline-flex h-11 items-center gap-2 rounded-xl bg-gradient-to-b from-[#e0bb6b] to-[#b8892f] px-5 text-sm font-bold text-[#211603] shadow-gold transition-all hover:brightness-105"
                    >
                      <Plus className="h-4 w-4" strokeWidth={2.5} /> {t('dash.createKhatma')}
                    </Link>
                    <Link
                      to="/quran"
                      className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/[0.08] px-5 text-sm font-semibold text-[#f4f0e4] transition-colors hover:bg-white/[0.15]"
                    >
                      <BookOpen className="h-4 w-4" /> {t('dash.openReader')}
                    </Link>
                  </div>
                </div>
              )}

              {dailyGoalPages > 0 && (
                <div className="mt-6 rounded-2xl border border-white/10 bg-black/10 p-4">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#f0ece2]/85">
                    <span>
                      {t('dash.dailyGoal')}: {fmtNum(dailyGoalPages, lang)} {t('dash.pages')}
                    </span>
                    <span className={stats.pagesToday >= dailyGoalPages ? 'text-[#ecd698]' : ''}>
                      {stats.pagesToday >= dailyGoalPages ? t('dash.goalMet') : `${fmtNum(stats.pagesToday, lang)} / ${fmtNum(dailyGoalPages, lang)}`}
                    </span>
                  </div>
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#b8892f] to-[#ecd08e] transition-[width] duration-700"
                      style={{ width: `${goalPct}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Active khatmas */}
          <section>
            <SectionTitle
              title={t('dash.activeKhatmas')}
              action={
                <Link to="/khatmas" className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:text-brand-600">
                  {t('common.viewAll')} <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
                </Link>
              }
            />
            {liveKhatmas.length === 0 && upcoming.length === 0 ? (
              <div className="card">
                <EmptyState
                  icon={<BookOpen className="h-7 w-7" />}
                  title={t('dash.noKhatmasTitle')}
                  description={t('dash.noKhatmasDesc')}
                  action={
                    <Link
                      to="/khatmas/new"
                      className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-600 dark:text-brand-900"
                    >
                      <Plus className="h-4 w-4" /> {t('dash.createKhatma')}
                    </Link>
                  }
                />
              </div>
            ) : (
              <div className="space-y-6">
                {liveKhatmas.length > 0 && (
                  <div className="stagger grid gap-4 sm:grid-cols-2">
                    {liveKhatmas.map((k) => {
                      const info = khatmaDayInfo(k, today);
                      const p = pct(k.partsCompleted, k.partsTotal);
                      return (
                        <Link key={k.id} to={`/khatmas/${k.id}`} className="card card-hover block p-5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                                <span className="chip !px-2 !py-0.5 !text-[10.5px]">
                                  {k.type === 'group' ? t('khatma.typeGroup') : t('khatma.typePersonal')}
                                </span>
                                <StatusPill status={info.status} />
                              </div>
                              <h3 className="truncate font-display text-xl font-bold text-ink">{k.title}</h3>
                              <p className="mt-1 text-xs text-muted">
                                {info.status === 'ended'
                                  ? t('khatma.statusEnded')
                                  : t('dash.dayOf', { day: fmtNum(Math.max(1, info.day), lang), total: fmtNum(info.total, lang) })}
                              </p>
                            </div>
                            <ProgressRing value={p} size={56} stroke={5}>
                              <span className="num text-[12px] font-bold text-ink">{fmtNum(p, lang)}٪</span>
                            </ProgressRing>
                          </div>
                          <div className="mt-4">
                            <ProgressBar value={p} />
                            <div className="mt-2.5 flex items-center justify-between text-[11.5px] text-muted">
                              <span>
                                {t('khatma.partOf', { done: fmtNum(k.partsCompleted, lang), total: fmtNum(k.partsTotal, lang) })}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                {k.type === 'group' && (
                                  <>
                                    <Users className="h-3.5 w-3.5" /> {fmtNum(k.memberCount, lang)} ·{' '}
                                  </>
                                )}
                                {pluralDaysLabel(k.durationDays, lang)}
                              </span>
                            </div>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}

                {upcoming.length > 0 && (
                  <div>
                    <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
                      <Clock className="h-4 w-4 text-brand" /> {t('dash.upcomingTitle')}
                    </h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {upcoming.slice(0, 4).map((k) => {
                        const days = daysBetween(today, k.startDate);
                        return (
                          <Link
                            key={k.id}
                            to={`/khatmas/${k.id}`}
                            className="card card-hover flex items-center gap-3.5 p-4"
                          >
                            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gold-soft text-gold">
                              <CalendarDays className="h-5 w-5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-bold text-ink">{k.title}</p>
                              <p className="mt-0.5 text-xs text-muted">
                                {days <= 1 ? t('dash.startsTomorrow') : t('dash.startsIn', { n: fmtNum(days, lang) })} ·{' '}
                                {fmtDate(k.startDate, lang, { year: undefined })}
                              </p>
                            </div>
                            <ChevronLeft className="h-4 w-4 shrink-0 text-muted ltr:rotate-180" />
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Weekly activity */}
          <section className="card p-5 sm:p-6">
            <div className="mb-5 flex items-end justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-bold text-ink">{t('dash.weekTitle')}</h3>
                <p className="mt-0.5 text-xs text-muted">{t('dash.weekSub')}</p>
              </div>
              <span className="rounded-full bg-brand/10 px-3 py-1 text-xs font-bold text-brand">
                {fmtNum(stats.pagesRead, lang)} {t('dash.pages')}
              </span>
            </div>
            {stats.weekly.every((w) => w.pages === 0) ? (
              <p className="py-6 text-center text-sm text-muted">{t('dash.weekEmpty')}</p>
            ) : (
              <div className="flex h-40 items-end justify-between gap-2 sm:gap-4">
                {stats.weekly.map((w) => {
                  const isToday = w.date === today;
                  const h = w.pages > 0 ? Math.max(8, Math.round((w.pages / weekMax) * 100)) : 3;
                  return (
                    <div key={w.date} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                      <span className={`num text-[11px] font-bold ${w.pages > 0 ? 'text-ink' : 'text-muted/50'}`}>
                        {w.pages > 0 ? fmtNum(w.pages, lang) : ''}
                      </span>
                      <div className="flex w-full max-w-[44px] flex-1 items-end">
                        <div
                          className={`w-full rounded-t-lg transition-all duration-700 ${
                            isToday
                              ? 'bg-gradient-to-t from-brand-700 to-brand'
                              : w.pages > 0
                                ? 'bg-brand/35 dark:bg-brand/30'
                                : 'bg-surface-2'
                          }`}
                          style={{ height: `${h}%` }}
                        />
                      </div>
                      <span className={`text-[11px] ${isToday ? 'font-bold text-brand' : 'text-muted'}`}>
                        {fmtWeekday(w.date, lang)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Side column */}
        <div className="space-y-6">
          {/* Resume reading */}
          <section className="card p-5 sm:p-6">
            <h3 className="font-display text-xl font-bold text-ink">{t('dash.resumeTitle')}</h3>
            {progress && progressSurah ? (
              <>
                <div className="mt-4 flex items-center gap-4 rounded-2xl border border-gold/25 bg-gold-soft/60 p-4">
                  <ProgressRing value={pct(progress.pageNumber, 604)} size={64} stroke={6} tone="gold">
                    <span className="num text-[12px] font-bold text-ink">{fmtNum(progress.pageNumber, lang)}</span>
                  </ProgressRing>
                  <div className="min-w-0">
                    <p className="font-display text-lg font-bold leading-snug text-ink">{surahLocalName(progressSurah, lang)}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {t('dash.ayah')} {fmtNum(progress.ayahNumber, lang)} · {t('common.page')} {fmtNum(progress.pageNumber, lang)}
                    </p>
                    <p className="mt-1 text-[11px] text-muted/80">
                      {t('dash.lastAt', { when: fmtRelative(progress.updatedAt, lang) })}
                    </p>
                  </div>
                </div>
                <Link
                  to={`/quran/page/${progress.pageNumber}?ayah=${progress.surahNumber}:${progress.ayahNumber}`}
                  className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white"
                >
                  <BookOpen className="h-4 w-4" /> {t('dash.continueReading')}
                </Link>
              </>
            ) : (
              <>
                <div className="mt-4 flex items-start gap-3 rounded-2xl border border-line bg-surface-2/50 p-4">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
                    <BookOpen className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-ink">{t('dash.resumeEmpty')}</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted">{t('dash.resumeEmptyDesc')}</p>
                  </div>
                </div>
                <Link
                  to="/quran/surah/1"
                  className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white"
                >
                  <BookOpen className="h-4 w-4" /> {t('dash.startReading')}
                </Link>
              </>
            )}
          </section>

          {/* Achievements preview */}
          <section className="card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-display text-xl font-bold text-ink">
                <Trophy className="h-5 w-5 text-gold" /> {t('dash.achievementsTitle')}
              </h3>
              <span className="rounded-full bg-gold-soft px-2.5 py-1 text-[11px] font-bold text-gold">
                {t('dash.achievementsCount', { unlocked: fmtNum(unlocked.length, lang), total: fmtNum(stats.achievements.length, lang) })}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-4 gap-2.5">
              {sortedAchievements.slice(0, 8).map((a) => {
                const Icon = ACHIEVEMENT_ICON[a.code] || Trophy;
                return (
                  <div
                    key={a.code}
                    title={`${t(`ach.${a.code}.title`)} — ${t(`ach.${a.code}.desc`)}`}
                    className={`flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl border p-1.5 text-center ${
                      a.unlockedAt
                        ? 'border-gold/35 bg-gold-soft text-gold'
                        : 'border-line bg-surface-2/40 text-muted/45'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    <span className={`line-clamp-1 text-[9.5px] font-semibold leading-tight ${a.unlockedAt ? 'text-ink/80' : 'text-muted/60'}`}>
                      {t(`ach.${a.code}.title`)}
                    </span>
                  </div>
                );
              })}
            </div>
            <Link to="/profile#achievements" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand hover:text-brand-600">
              {t('common.viewAll')} <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
            </Link>
          </section>

          {/* Recent reading */}
          <section className="card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-xl font-bold text-ink">{t('dash.recentTitle')}</h3>
              {history.length > 0 && (
                <Link to="/history" className="text-xs font-semibold text-brand hover:text-brand-600">
                  {t('common.viewAll')}
                </Link>
              )}
            </div>
            {history.length === 0 ? (
              <p className="mt-3 text-sm leading-relaxed text-muted">{t('dash.recentEmpty')}</p>
            ) : (
              <ul className="mt-3 divide-y divide-line/70">
                {history.slice(0, 4).map((h) => (
                  <li key={h.id} className="flex items-center gap-3 py-3 first:pt-1 last:pb-0">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
                      <CheckCircle2 className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-bold text-ink">
                        {h.part ? partLabel(h.part, lang, t) : t('khatma.parts')}
                      </p>
                      <p className="truncate text-[11.5px] text-muted">
                        {h.khatmaTitle || ''} · {pluralPagesLabel(h.pages, lang)}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-muted/80">{fmtRelative(h.createdAt, lang)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Quick action */}
          <Link
            to="/explore"
            className="group flex items-center gap-4 rounded-2xl border border-line bg-surface p-5 shadow-soft transition-all hover:-translate-y-0.5 hover:border-gold/40 hover:shadow-lift"
          >
            <Avatar name={user.name} color={user.avatarColor} size="md" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-ink">{t('explore.title')}</p>
              <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted">{t('explore.sub')}</p>
            </div>
            <ArrowLeft className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:-translate-x-0.5 ltr:rotate-180 ltr:group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-7">
      <div className="space-y-3">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-10 w-72 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[92px]" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Skeleton className="h-64 !rounded-3xl" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-44" />
            <Skeleton className="h-44" />
          </div>
          <Skeleton className="h-52" />
        </div>
        <div className="space-y-6">
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
          <Skeleton className="h-64" />
        </div>
      </div>
      <div className="flex justify-center py-4">
        <Spinner />
      </div>
    </div>
  );
}
