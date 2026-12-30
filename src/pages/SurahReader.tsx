import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Headphones,
  RefreshCw,
  Star,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useAudio } from '../context/AudioContext';
import { backend } from '../lib/backendIndex';
import { fmtNum, fmtRelative } from '../lib/format';
import {
  getSurahAyahs,
  loadQuran,
  type Ayah,
} from '../lib/quran';
import { BASMALA, SURAH_BY_NUMBER, TOTAL_SURAHS, surahLocalName, surahMeaning, surahTitle } from '../data/surahs';
import { useAsync } from '../lib/hooks';
import { useBookmarks } from '../components/quran/useBookmarks';
import { AyahCard, ayahKey, useAyahPlayer } from '../components/quran/AyahView';
import { cn } from '../lib/format';
import { EmptyState, SectionTitle, Skeleton } from '../components/ui/Basics';
import { Button } from '../components/ui/Button';

export default function SurahReader() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const params = useParams();
  const audio = useAudio();
  const number = Number(params.number);
  const meta = Number.isInteger(number) ? SURAH_BY_NUMBER[number] : undefined;

  const [lastRead, setLastRead] = useState<{ s: number; a: number; updatedAt: string } | null>(null);
  const [marking, setMarking] = useState(false);
  const scrollTarget = useRef<string | null>(null);
  const bookmarks = useBookmarks();

  useEffect(() => {
    document.title = meta ? `${surahTitle(meta, lang)} · ${t('common.appName')}` : t('notFound.title');
  }, [meta, lang, t]);

  const { data: ready, loading, error, reload } = useAsync(async () => {
    await loadQuran();
    return true;
  }, []);

  const ayahs: Ayah[] = useMemo(() => (ready && meta ? getSurahAyahs(meta.number) : []), [ready, meta]);

  const saveProgress = async (a: { s: number; a: number; p: number }, silent = false) => {
    try {
      const res = await backend.reading.saveProgress({ surahNumber: a.s, ayahNumber: a.a, pageNumber: a.p });
      setLastRead({ s: res.surahNumber, a: res.ayahNumber, updatedAt: res.updatedAt });
      if (!silent) toast.success(t('reader.lastReadSet'));
    } catch {
      if (!silent) toast.error(t('common.error'));
    }
  };

  const player = useAyahPlayer(
    ayahs,
    () => toast.error(t('reader.audioError')),
    (a) => void saveProgress(a, true)
  );

  // Load the saved position to highlight it.
  useEffect(() => {
    let cancelled = false;
    backend.reading
      .getProgress()
      .then((p) => {
        if (!cancelled && p) setLastRead({ s: p.surahNumber, a: p.ayahNumber, updatedAt: p.updatedAt });
      })
      .catch(() => {
        /* ignore */
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  // Opened from a bookmark / "last read" link: `?ayah=2:255` scrolls to and highlights the ayah.
  const [qs] = useState(() => new URLSearchParams(window.location.search));
  const targetParam = qs.get('ayah');

  useEffect(() => {
    if (!ready || !ayahs.length || !targetParam) return;
    const [sStr, aStr] = targetParam.split(':');
    if (Number(sStr) !== number) return;
    const target = Number(aStr);
    const key = `${number}:${target}`;
    if (scrollTarget.current === key) return;
    scrollTarget.current = key;
    const el = document.getElementById(`ayah-${number}-${target}`);
    if (el) {
      window.setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
    }
  }, [ready, ayahs.length, targetParam, number]);

  const toggleBookmark = async (a: Ayah) => {
    try {
      const added = await bookmarks.toggle({ surahNumber: a.s, ayahNumber: a.a, pageNumber: a.p });
      if (added) toast.success(t('reader.bookmarkAdded'));
      else toast.info(t('reader.bookmarkRemoved'));
    } catch {
      toast.error(t('common.error'));
    }
  };

  const toggleFavourite = async () => {
    if (!meta) return;
    try {
      const added = await bookmarks.toggle({ surahNumber: meta.number, ayahNumber: null, pageNumber: meta.startPage });
      if (added) toast.success(t('quran.favoriteAdded'));
      else toast.info(t('quran.favoriteRemoved'));
    } catch {
      toast.error(t('common.error'));
    }
  };

  if (!meta) {
    return (
      <div className="card page-enter">
        <EmptyState
          icon={<BookOpen className="h-7 w-7" />}
          title={t('notFound.title')}
          description={t('notFound.desc')}
          action={
            <Link
              to="/quran"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-600 dark:text-brand-900"
            >
              {t('reader.backToQuran')}
            </Link>
          }
        />
      </div>
    );
  }

  const showBasmala = meta.number !== 1 && meta.number !== 9;
  const favourite = !!bookmarks.find(meta.number, null);
  const highlightedAyah = targetParam && targetParam.startsWith(`${meta.number}:`) ? Number(targetParam.split(':')[1]) : null;
  const displayAyah = useMemo(() => {
    if (!ayahs.length) return null;
    if (lastRead && lastRead.s === meta.number && ayahs.some((a) => a.a === lastRead.a)) return lastRead.a;
    return null;
  }, [ayahs, lastRead, meta.number]);

  const goTo = (n: number) => {
    if (n >= 1 && n <= TOTAL_SURAHS) navigate(`/quran/surah/${n}`);
  };

  return (
    <div className="page-enter space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/quran" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition-colors hover:text-brand">
          <ArrowRight className="h-4 w-4 ltr:rotate-180" /> {t('reader.backToQuran')}
        </Link>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={meta.number <= 1}
            onClick={() => goTo(meta.number - 1)}
            icon={<ChevronRight className="h-4 w-4 ltr:rotate-180" />}
          >
            {t('reader.prevSurah')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={meta.number >= TOTAL_SURAHS}
            onClick={() => goTo(meta.number + 1)}
          >
            {t('reader.nextSurah')} <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
          </Button>
        </div>
      </div>

      {/* Surah header */}
      <section className="forest-panel pattern-islamic relative overflow-hidden rounded-3xl p-6 shadow-lift sm:p-8">
        <div className="pointer-events-none absolute -end-16 -top-16 h-56 w-56 rounded-full bg-[#d6b060]/15 blur-3xl" />
        <div className="relative flex flex-col items-center gap-5 text-center sm:flex-row sm:items-center sm:justify-between sm:text-start">
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
            <span className="relative grid h-20 w-20 shrink-0 place-items-center">
              <span className="absolute inset-0 rotate-45 rounded-2xl border border-[#d6b060]/50 bg-[#d6b060]/10" />
              <span className="num relative font-display text-3xl font-bold text-[#ecd698]">{fmtNum(meta.number, lang)}</span>
            </span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#e2bd6d]">
                {t('dash.surah')} {fmtNum(meta.number, lang)} / {fmtNum(TOTAL_SURAHS, lang)}
              </p>
              <h1 className="mt-1 font-display text-4xl font-bold leading-tight text-[#f7f2e4] sm:text-5xl">{surahTitle(meta, lang)}</h1>
              <p className="mt-2 text-sm text-[#f0ece2]/85">
                {t('reader.surahInfo', {
                  type: meta.revelationType === 'Meccan' ? t('quran.meccan') : t('quran.medinan'),
                  n: fmtNum(meta.ayahCount, lang),
                  from: fmtNum(meta.startPage, lang),
                  to: fmtNum(meta.endPage, lang),
                })}
                {lang !== 'ar' && <> · {surahMeaning(meta, lang)}</>}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => audio.playSurah(meta.number, highlightedAyah ?? 1)}
              aria-label={`${t('audio.listenSurah')} ${surahLocalName(meta, lang)}`}
              title={t('audio.listenSurah')}
              className={cn(
                'inline-flex h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors',
                audio.hasTrack && audio.surah === meta.number && (audio.status === 'playing' || audio.status === 'loading')
                  ? 'border-[#d6b060]/60 bg-[#d6b060]/25 text-[#f3dfab]'
                  : 'border-white/25 bg-white/[0.07] text-[#f4f0e4] hover:bg-white/[0.14]'
              )}
            >
              <Headphones className="h-4 w-4" />
              {t('audio.listen')}
            </button>
            <button
              type="button"
              onClick={() => void toggleFavourite()}
              aria-pressed={favourite}
              aria-label={favourite ? t('quran.favoriteRemove') : t('quran.favoriteAdd')}
              className={
                favourite
                  ? 'inline-flex h-11 items-center gap-2 rounded-xl border border-[#d6b060]/50 bg-[#d6b060]/20 px-4 text-sm font-semibold text-[#ecd698]'
                  : 'inline-flex h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/[0.07] px-4 text-sm font-semibold text-[#f4f0e4] transition-colors hover:bg-white/[0.14]'
              }
            >
              <Star className={favourite ? 'h-4 w-4 fill-current' : 'h-4 w-4'} />
              {favourite ? t('quran.favoriteRemove') : t('quran.favoriteAdd')}
            </button>
            <Link
              to={`/quran/page/${highlightedAyah ? (ayahs.find((a) => a.a === highlightedAyah)?.p ?? meta.startPage) : meta.startPage}${highlightedAyah ? `?ayah=${meta.number}:${highlightedAyah}` : ''}`}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-gradient-to-b from-[#e0bb6b] to-[#b8892f] px-4 text-sm font-bold text-[#211603] shadow-gold transition-all hover:brightness-105"
            >
              <BookOpen className="h-4 w-4" /> {t('reader.openInMushaf', { page: fmtNum(meta.startPage, lang) })}
            </Link>
          </div>
        </div>
        {lastRead && lastRead.s === meta.number && (
          <p className="relative mt-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/15 px-3.5 py-1.5 text-[11.5px] text-[#f0ece2]/85">
            <BookOpen className="h-3.5 w-3.5 text-[#ecd698]" />
            {t('dash.lastAt', { when: fmtRelative(lastRead.updatedAt, lang) })} · {t('reader.ayahNumber', { n: fmtNum(lastRead.a, lang) })}
          </p>
        )}
      </section>

      {showBasmala && (
        <div className="mushaf-page ornate-frame rounded-2xl px-6 py-5 text-center">
          <p dir="rtl" lang="ar" className="quran-text !text-center !text-[28px] !leading-[2] !text-gold sm:!text-[32px]">
            {BASMALA}
          </p>
        </div>
      )}

      {error && !ready ? (
        <div className="card">
          <EmptyState
            icon={<RefreshCw className="h-7 w-7" />}
            title={t('quran.loadError')}
            action={
              <Button onClick={reload} icon={<RefreshCw className="h-4 w-4" />}>
                {t('common.retry')}
              </Button>
            }
          />
        </div>
      ) : loading && !ready ? (
        <div className="space-y-3">
          <SectionTitle title={t('quran.loading')} />
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-32 !rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {ayahs.map((a, idx) => (
            <AyahCard
              key={ayahKey(a)}
              ayah={a}
              index={idx}
              playing={player.playingKey === ayahKey(a)}
              onTogglePlay={() => player.toggle(idx)}
              bookmarked={!!bookmarks.find(a.s, a.a)}
              onToggleBookmark={() => void toggleBookmark(a)}
              onSetLastRead={() => {
                setMarking(true);
                void saveProgress(a).finally(() => setMarking(false));
              }}
              isLastRead={highlightedAyah ? highlightedAyah === a.a : displayAyah === a.a}
            />
          ))}
        </div>
      )}

      {/* Bottom navigation */}
      {ready && (
        <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <Button
            variant="secondary"
            disabled={meta.number <= 1}
            onClick={() => goTo(meta.number - 1)}
            icon={<ChevronRight className="h-4 w-4 ltr:rotate-180" />}
            className="sm:w-auto"
          >
            {meta.number > 1 ? `${t('reader.prevSurah')} · ${surahLocalName(SURAH_BY_NUMBER[meta.number - 1], lang)}` : t('reader.prevSurah')}
          </Button>
          <span className="text-center text-xs font-semibold text-gold">✦ {t('reader.surahEnd')} ✦</span>
          <Button
            variant="secondary"
            disabled={meta.number >= TOTAL_SURAHS}
            onClick={() => goTo(meta.number + 1)}
            className="sm:w-auto"
          >
            {meta.number < TOTAL_SURAHS ? `${t('reader.nextSurah')} · ${surahLocalName(SURAH_BY_NUMBER[meta.number + 1], lang)}` : t('reader.nextSurah')}
            <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
          </Button>
        </div>
      )}
      {marking && <span className="sr-only">{t('reader.savingProgress')}</span>}
    </div>
  );
}
