import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, Headphones, RefreshCw } from 'lucide-react';
import { useI18n } from '../i18n';
import { useToast } from '../context/ToastContext';
import { useAudio } from '../context/AudioContext';
import { backend } from '../lib/backendIndex';
import { cn, fmtNum, pct } from '../lib/format';
import { getJuzAyahs, juzPageRange, loadQuran, partLabel, type Ayah } from '../lib/quran';
import { SURAH_BY_NUMBER } from '../data/surahs';
import { useAsync } from '../lib/hooks';
import { useBookmarks } from '../components/quran/useBookmarks';
import { AyahCard, ayahKey, useAyahPlayer } from '../components/quran/AyahView';
import { EmptyState, ProgressBar, Skeleton } from '../components/ui/Basics';
import { Button } from '../components/ui/Button';

export default function JuzReader() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const params = useParams();
  const audio = useAudio();
  const juz = Number(params.number);
  const valid = Number.isInteger(juz) && juz >= 1 && juz <= 30;
  const bookmarks = useBookmarks();
  const [lastReadAyah, setLastReadAyah] = useState<number | null>(null);

  useEffect(() => {
    document.title = valid ? `${t('quran.juzTitle', { n: fmtNum(juz, lang) })} · ${t('common.appName')}` : t('notFound.title');
  }, [valid, juz, lang, t]);

  const { data: ready, loading, error, reload } = useAsync(async () => {
    await loadQuran();
    return true;
  }, []);

  const ayahs: Ayah[] = useMemo(() => (ready && valid ? getJuzAyahs(juz) : []), [ready, valid, juz]);
  const range = valid ? juzPageRange(juz) : { start: 1, end: 1 };

  const player = useAyahPlayer(
    ayahs,
    () => toast.error(t('reader.audioError')),
    (a) => {
      void backend.reading
        .saveProgress({ surahNumber: a.s, ayahNumber: a.a, pageNumber: a.p })
        .then((p) => setLastReadAyah(p.ayahNumber))
        .catch(() => undefined);
    }
  );

  const toggleBookmark = async (a: Ayah) => {
    try {
      const added = await bookmarks.toggle({ surahNumber: a.s, ayahNumber: a.a, pageNumber: a.p });
      if (added) toast.success(t('reader.bookmarkAdded'));
      else toast.info(t('reader.bookmarkRemoved'));
    } catch {
      toast.error(t('common.error'));
    }
  };

  const setLastRead = async (a: Ayah) => {
    try {
      await backend.reading.saveProgress({ surahNumber: a.s, ayahNumber: a.a, pageNumber: a.p });
      setLastReadAyah(a.a);
      toast.success(t('reader.lastReadSet'));
    } catch {
      toast.error(t('common.error'));
    }
  };

  if (!valid) {
    return (
      <div className="card page-enter">
        <EmptyState
          icon={<BookOpen className="h-7 w-7" />}
          title={t('notFound.title')}
          description={t('notFound.desc')}
          action={
            <Link to="/quran" className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-600 dark:text-brand-900">
              {t('reader.backToQuran')}
            </Link>
          }
        />
      </div>
    );
  }

  const juzSurahs = Array.from(new Set(ayahs.map((a) => a.s)));
  const pageProgress = pct(Math.min(range.end, 604), 604);
  const completedLabel = partLabel({ partIndex: juz, kind: 'juz', juzNumber: juz, startPage: range.start, endPage: range.end }, lang, t);

  return (
    <div className="page-enter space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/quran" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition-colors hover:text-brand">
          <ArrowRight className="h-4 w-4 ltr:rotate-180" /> {t('reader.backToQuran')}
        </Link>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={juz <= 1}
            onClick={() => navigate(`/quran/juz/${juz - 1}`)}
            icon={<ChevronRight className="h-4 w-4 ltr:rotate-180" />}
          >
            {t('khatma.label.juz', { n: fmtNum(Math.max(1, juz - 1), lang) })}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={juz >= 30}
            onClick={() => navigate(`/quran/juz/${juz + 1}`)}
          >
            {t('khatma.label.juz', { n: fmtNum(Math.min(30, juz + 1), lang) })} <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
          </Button>
        </div>
      </div>

      <section className="forest-panel pattern-islamic relative overflow-hidden rounded-3xl p-6 shadow-lift sm:p-8">
        <div className="pointer-events-none absolute -end-16 -top-16 h-56 w-56 rounded-full bg-[#d6b060]/15 blur-3xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <span className="relative grid h-20 w-20 shrink-0 place-items-center">
              <span className="absolute inset-0 rotate-45 rounded-2xl border border-[#d6b060]/50 bg-[#d6b060]/10" />
              <span className="num relative font-display text-3xl font-bold text-[#ecd698]">{fmtNum(juz, lang)}</span>
            </span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#e2bd6d]">
                {fmtNum(juz, lang)} / {fmtNum(30, lang)}
              </p>
              <h1 className="mt-1 font-display text-4xl font-bold leading-tight text-[#f7f2e4] sm:text-5xl">{completedLabel}</h1>
              <p className="mt-2 text-sm text-[#f0ece2]/85">
                {t('quran.juzPages', { from: fmtNum(range.start, lang), to: fmtNum(range.end, lang) })} · {t('reader.pageOf', { n: fmtNum(range.start, lang) })}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const first = ayahs[0];
                if (first) audio.playSurah(first.s, first.a);
              }}
              disabled={!ayahs.length}
              aria-label={t('audio.listenJuz')}
              title={t('audio.listenJuz')}
              className={cn(
                'inline-flex h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors disabled:opacity-50',
                audio.hasTrack && ayahs[0] && audio.surah === ayahs[0].s && (audio.status === 'playing' || audio.status === 'loading')
                  ? 'border-[#d6b060]/60 bg-[#d6b060]/25 text-[#f3dfab]'
                  : 'border-white/25 bg-white/[0.07] text-[#f4f0e4] hover:bg-white/[0.14]'
              )}
            >
              <Headphones className="h-4 w-4" /> {t('audio.listen')}
            </button>
            <Link
              to={`/quran/page/${range.start}`}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-gradient-to-b from-[#e0bb6b] to-[#b8892f] px-4 text-sm font-bold text-[#211603] shadow-gold transition-all hover:brightness-105"
            >
              <BookOpen className="h-4 w-4" /> {t('reader.openInMushaf', { page: fmtNum(range.start, lang) })}
            </Link>
          </div>
        </div>
        <div className="relative mt-6 rounded-2xl border border-white/10 bg-black/15 p-4">
          <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#f0ece2]/85">
            <span>{t('reader.juzSurahs')}</span>
            <span className="num">{fmtNum(pageProgress, lang)}٪</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-gradient-to-r from-[#b8892f] to-[#ecd08e]" style={{ width: `${pageProgress}%` }} />
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {juzSurahs.map((sNum) => {
              const s = SURAH_BY_NUMBER[sNum];
              if (!s) return null;
              return (
                <Link
                  key={sNum}
                  to={`/quran/surah/${sNum}`}
                  className="rounded-full border border-white/15 bg-white/[0.07] px-3 py-1 text-[11.5px] font-semibold text-[#f6f2e8] transition-colors hover:bg-white/[0.16]"
                >
                  {fmtNum(sNum, lang)} · {lang === 'ar' ? s.name : s.englishName}
                </Link>
              );
            })}
          </div>
        </div>
      </section>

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
          <ProgressBar value={30} />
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
              showSurahHeader={a.a === 1}
              playing={player.playingKey === ayahKey(a)}
              onTogglePlay={() => player.toggle(idx)}
              bookmarked={!!bookmarks.find(a.s, a.a)}
              onToggleBookmark={() => void toggleBookmark(a)}
              onSetLastRead={() => void setLastRead(a)}
              isLastRead={lastReadAyah === a.a}
            />
          ))}
        </div>
      )}

      {ready && (
        <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <Button
            variant="secondary"
            disabled={juz <= 1}
            onClick={() => navigate(`/quran/juz/${juz - 1}`)}
            icon={<ChevronRight className="h-4 w-4 ltr:rotate-180" />}
          >
            {t('khatma.label.juz', { n: fmtNum(Math.max(1, juz - 1), lang) })}
          </Button>
          <span className="text-center text-xs font-semibold text-gold">✦ {completedLabel} ✦</span>
          <Button variant="secondary" disabled={juz >= 30} onClick={() => navigate(`/quran/juz/${juz + 1}`)}>
            {t('khatma.label.juz', { n: fmtNum(Math.min(30, juz + 1), lang) })} <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
          </Button>
        </div>
      )}
    </div>
  );
}
