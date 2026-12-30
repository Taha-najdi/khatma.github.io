import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Minus,
  Plus,
  RefreshCw,
  Type,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useAudio } from '../context/AudioContext';
import { backend } from '../lib/backendIndex';
import { cn, fmtNum, toArabicDigits } from '../lib/format';
import {
  getPageAyahs,
  hizbOfPage,
  juzOfPage,
  loadQuran,
  type Ayah,
} from '../lib/quran';
import {
  BASMALA,
  SURAH_BY_NUMBER,
  TOTAL_PAGES,
  surahLocalName,
  surahTitle,
} from '../data/surahs';
import { useAsync, useLocalStorage } from '../lib/hooks';
import { useBookmarks } from '../components/quran/useBookmarks';
import { ThemeToggle } from '../components/layout/Controls';
import { EmptyState, Skeleton } from '../components/ui/Basics';
import { Button } from '../components/ui/Button';

const MIN_FONT = 18;
const MAX_FONT = 46;
const DEFAULT_FONT = 28;

export default function PageReader() {
  const { t, lang, isRtl } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const params = useParams();
  const [searchParams] = useSearchParams();
  const audio = useAudio();
  const bookmarks = useBookmarks();
  const page = Number(params.page);
  const valid = Number.isInteger(page) && page >= 1 && page <= TOTAL_PAGES;

  const [fontSize, setFontSize] = useLocalStorage<number>('khatma.quran.font', DEFAULT_FONT);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const savedRef = useRef<string>('');

  useEffect(() => {
    if (fontSize < MIN_FONT || fontSize > MAX_FONT) setFontSize(DEFAULT_FONT);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: ready, loading, error, reload } = useAsync(async () => {
    await loadQuran();
    return true;
  }, []);

  const ayahs: Ayah[] = useMemo(() => (ready && valid ? getPageAyahs(page) : []), [ready, valid, page]);

  const juz = valid ? juzOfPage(page) : 1;
  const hizb = valid ? hizbOfPage(page) : 1;

  // Optional khatma context: /quran/page/22?from=khatma&khatmaId=...
  const fromKhatma = searchParams.get('from') === 'khatma';
  const khatmaId = searchParams.get('khatmaId');
  const { data: khatmaDetail } = useAsync(
    async () => (khatmaId ? backend.khatmas.detail(khatmaId) : null),
    [khatmaId],
    { enabled: fromKhatma && !!khatmaId }
  );

  const [qs] = useState(() => new URLSearchParams(window.location.search));
  const targetAyah = useMemo(() => {
    const raw = qs.get('ayah');
    if (!raw) return null;
    const [sStr, aStr] = raw.split(':');
    const s = Number(sStr);
    const a = Number(aStr);
    if (!Number.isInteger(s) || !Number.isInteger(a)) return null;
    return { s, a };
  }, [qs]);

  const highlightedKey = useMemo(() => {
    if (!targetAyah) return null;
    const found = ayahs.find((a) => a.s === targetAyah.s && a.a === targetAyah.a);
    return found ? `${found.s}:${found.a}` : null;
  }, [ayahs, targetAyah]);

  const pageSurahs = useMemo(() => {
    const seen: number[] = [];
    for (const a of ayahs) if (!seen.includes(a.s)) seen.push(a.s);
    return seen;
  }, [ayahs]);

  useEffect(() => {
    document.title = valid
      ? `${t('reader.pageLabel', { n: fmtNum(page, lang) })} · ${t('common.appName')}`
      : `${t('notFound.title')} · ${t('common.appName')}`;
  }, [valid, page, lang, t]);

  // Autosave the reading position whenever the page (or target ayah) changes.
  useEffect(() => {
    if (!ready || !valid || !ayahs.length || !user) return;
    const target = (highlightedKey && ayahs.find((a) => `${a.s}:${a.a}` === highlightedKey)) || ayahs[0];
    const signature = `${page}:${target.s}:${target.a}`;
    if (savedRef.current === signature) return;
    const timer = window.setTimeout(() => {
      setSaveState('saving');
      backend.reading
        .saveProgress({ surahNumber: target.s, ayahNumber: target.a, pageNumber: page })
        .then(() => {
          savedRef.current = signature;
          setSaveState('saved');
        })
        .catch(() => setSaveState('idle'));
    }, 650);
    return () => window.clearTimeout(timer);
  }, [ready, valid, ayahs, page, highlightedKey, user]);

  // Scroll to highlighted ayah when navigating to a bookmarked verse.
  useEffect(() => {
    if (!ready || !highlightedKey) return;
    const el = document.getElementById(`mushaf-ayah-${highlightedKey}`);
    if (el) {
      const timer = window.setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 200);
      return () => window.clearTimeout(timer);
    }
  }, [ready, highlightedKey, page]);

  const go = useCallback(
    (target: number) => {
      if (target < 1 || target > TOTAL_PAGES) return;
      navigate(`/quran/page/${target}${fromKhatma && khatmaId ? `?from=khatma&khatmaId=${khatmaId}` : ''}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [navigate, fromKhatma, khatmaId]
  );

  // Keyboard page turning.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const forwardKey = isRtl ? 'ArrowLeft' : 'ArrowRight';
      if (e.key === forwardKey) go(page + 1);
      else go(page - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, page, isRtl]);

  // Touch swipe page turning.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    const t0 = e.touches[0];
    touch.current = { x: t0.clientX, y: t0.clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touch.current) return;
    const t0 = e.changedTouches[0];
    const dx = t0.clientX - touch.current.x;
    const dy = t0.clientY - touch.current.y;
    touch.current = null;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    // RTL mushaf: swiping left reveals the next page; LTR: swiping right.
    const forward = isRtl ? dx < 0 : dx > 0;
    go(forward ? page + 1 : page - 1);
  };

  const changeFont = (delta: number) => {
    setFontSize((prev) => Math.max(MIN_FONT, Math.min(MAX_FONT, (Number(prev) || DEFAULT_FONT) + delta)));
  };

  const copyPage = async () => {
    const text = ayahs.map((a) => `${a.t} ﴿${toArabicDigits(a.a)}﴾`).join(' ');
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t('reader.copied'));
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        toast.success(t('reader.copied'));
      } catch {
        toast.error(t('common.error'));
      }
      document.body.removeChild(ta);
    }
  };

  const pageBookmarked = !!bookmarks.findPage(page);

  const togglePageBookmark = async () => {
    if (!ayahs.length) return;
    try {
      const added = await bookmarks.toggle({
        surahNumber: ayahs[0].s,
        ayahNumber: null,
        pageNumber: page,
        kind: 'page',
      });
      if (added) toast.success(t('reader.pageBookmarkAdded'));
      else toast.info(t('reader.pageBookmarkRemoved'));
    } catch {
      toast.error(t('common.error'));
    }
  };

  const listenPage = () => {
    if (!ayahs.length) return;
    const target = (highlightedKey && ayahs.find((a) => `${a.s}:${a.a}` === highlightedKey)) || ayahs[0];
    audio.playAyah(target.s, target.a);
  };

  const onAyahClick = (a: Ayah) => {
    // Never interrupt the reader while they are selecting text to copy.
    if (window.getSelection()?.toString().trim()) return;
    audio.toggleAyah(a.s, a.a);
  };

  const currentTrackKey =
    audio.hasTrack && audio.surah != null && audio.ayah != null ? `${audio.surah}:${audio.ayah}` : null;
  const isReciting = audio.status === 'playing' || audio.status === 'loading';

  if (!valid) {
    return (
      <div className="card page-enter">
        <EmptyState
          icon={<BookOpen className="h-7 w-7" />}
          title={t('notFound.title')}
          description={t('quran.pageInvalid')}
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

  const flowStyle = {
    '--quran-size': `${fontSize}px`,
    '--quran-lh': lang === 'ar' ? 2.25 : 2.15,
    textAlign: 'justify',
    textAlignLast: 'center',
  } as CSSProperties;

  const khatmaTitle = khatmaDetail?.khatma.title;

  return (
    <div className="page-enter mx-auto max-w-4xl space-y-4">
      {/* Context banner */}
      {fromKhatma && khatmaId && khatmaTitle && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-gold/30 bg-gold-soft/60 px-4 py-2.5 text-sm">
          <span className="inline-flex items-center gap-2 font-semibold text-ink">
            <BookOpen className="h-4 w-4 text-gold" /> {t('detail.readerContext', { title: khatmaTitle })}
          </span>
          <Link to={`/khatmas/${khatmaId}`} className="link text-[13px]">
            {t('common.open')}
          </Link>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/quran" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition-colors hover:text-brand">
          <ArrowRight className="h-4 w-4 ltr:rotate-180" /> {t('reader.backToQuran')}
        </Link>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={listenPage}
            disabled={!ayahs.length}
            aria-label={t('reader.listenPage')}
            title={t('reader.listenPage')}
            aria-pressed={isReciting}
            className={cn(
              'inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-semibold transition-colors disabled:opacity-40',
              isReciting
                ? 'border-gold/50 bg-gold-soft/70 text-gold'
                : 'border-line bg-surface text-ink/80 hover:border-gold/45 hover:text-gold'
            )}
          >
            <Headphones className="h-4 w-4" />
            <span className="hidden sm:inline">{t('reader.listenPage')}</span>
          </button>
          <button
            type="button"
            onClick={() => void togglePageBookmark()}
            disabled={!ayahs.length}
            aria-label={pageBookmarked ? t('reader.bookmarkPageRemove') : t('reader.bookmarkPageAdd')}
            title={pageBookmarked ? t('reader.bookmarkPageRemove') : t('reader.bookmarkPageAdd')}
            aria-pressed={pageBookmarked}
            className={cn(
              'grid h-9 w-9 place-items-center rounded-lg border transition-colors disabled:opacity-40',
              pageBookmarked
                ? 'border-gold/50 bg-gold-soft/70 text-gold'
                : 'border-line bg-surface text-ink/80 hover:border-gold/45 hover:text-gold'
            )}
          >
            {pageBookmarked ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => void copyPage()}
            aria-label={t('reader.copyAyah')}
            title={t('reader.copyAyah')}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[13px] font-semibold text-ink/80 transition-colors hover:border-brand/40 hover:text-brand"
          >
            <span className="hidden md:inline">{t('reader.copyAyah')}</span>
            <span className="md:hidden" aria-hidden="true">
              ⧉
            </span>
          </button>
          <span className="mx-0.5 hidden h-6 w-px bg-line sm:block" />
          <ThemeToggle />
          <span className="mx-0.5 hidden h-6 w-px bg-line sm:block" />
          <span className="hidden items-center gap-1.5 px-1 text-xs font-semibold text-muted xl:inline-flex">
            <Type className="h-4 w-4" /> {t('reader.fontSize')}
          </span>
          <button
            type="button"
            onClick={() => changeFont(-2)}
            disabled={fontSize <= MIN_FONT}
            aria-label={t('reader.decrease')}
            title={t('reader.decrease')}
            className="grid h-9 w-9 place-items-center rounded-lg border border-line bg-surface text-ink/80 transition-colors hover:border-brand/40 hover:text-brand disabled:opacity-40"
          >
            <Minus className="h-4 w-4" />
          </button>
          <span className="num w-10 text-center text-[13px] font-bold text-ink">{fmtNum(fontSize, lang)}</span>
          <button
            type="button"
            onClick={() => changeFont(2)}
            disabled={fontSize >= MAX_FONT}
            aria-label={t('reader.increase')}
            title={t('reader.increase')}
            className="grid h-9 w-9 place-items-center rounded-lg border border-line bg-surface text-ink/80 transition-colors hover:border-brand/40 hover:text-brand disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">{t('reader.pageLabel', { n: fmtNum(page, lang) })}</p>
          <h1 className="mt-0.5 font-display text-2xl font-bold leading-tight text-ink sm:text-3xl">
            {t('reader.pageOf', { n: fmtNum(page, lang) })}
          </h1>
          <p className="mt-1 text-xs text-muted">{t('reader.pageMeta', { juz: fmtNum(juz, lang), hizb: fmtNum(hizb, lang) })}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant="secondary"
            size="icon"
            disabled={page <= 1}
            onClick={() => go(page - 1)}
            aria-label={t('reader.prevPage')}
            title={t('reader.prevPage')}
          >
            <ChevronRight className="h-5 w-5 ltr:rotate-180" />
          </Button>
          <Button
            variant="secondary"
            size="icon"
            disabled={page >= TOTAL_PAGES}
            onClick={() => go(page + 1)}
            aria-label={t('reader.nextPage')}
            title={t('reader.nextPage')}
          >
            <ChevronLeft className="h-5 w-5 ltr:rotate-180" />
          </Button>
        </div>
      </div>

      {/* Surahs on this page */}
      {ready && pageSurahs.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {pageSurahs.map((sNum) => {
            const s = SURAH_BY_NUMBER[sNum];
            if (!s) return null;
            return (
              <Link
                key={sNum}
                to={`/quran/surah/${sNum}`}
                className="chip !px-2.5 !py-1 !text-[11.5px] transition-colors hover:!border-brand/40 hover:!text-brand"
              >
                <BookOpen className="h-3 w-3" /> {surahLocalName(s, lang)}
              </Link>
            );
          })}
          {highlightedKey && (
            <Link
              to={`/quran/surah/${highlightedKey.split(':')[0]}?ayah=${highlightedKey}`}
              className="chip !border-gold/40 !bg-gold-soft/60 !px-2.5 !py-1 !text-[11.5px] !text-gold transition-colors hover:brightness-105"
            >
              {t('reader.openFullSurah')}
            </Link>
          )}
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
        <div className="mushaf-page ornate-frame mushaf-sheet relative rounded-[28px] p-6 sm:p-10">
          <Skeleton className="mx-auto mb-6 h-10 w-64" />
          <div className="space-y-4">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        </div>
      ) : (
        <div onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} className="select-text">
          <div className="mushaf-sheet-wrap mx-auto max-w-[840px]">
            <div className="mushaf-page ornate-frame mushaf-sheet relative overflow-hidden rounded-[22px] px-4 py-6 sm:rounded-[30px] sm:px-10 sm:py-8">
              {/* Ornamental border + corner rosettes */}
              <div className="mushaf-corners pointer-events-none absolute inset-0" aria-hidden="true" />
              <div className="pointer-events-none absolute inset-2 rounded-[16px] border border-gold/30 sm:inset-3 sm:rounded-[22px]" />
              <div className="pointer-events-none absolute inset-[11px] rounded-[11px] border border-gold/15 sm:inset-[17px] sm:rounded-[16px]" />
              <div className="pointer-events-none absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-transparent via-gold/45 to-transparent" aria-hidden="true" />

              <div className="mushaf-sheet-inner relative">
                {/* Mushaf running header */}
                <div className="relative mb-5 flex items-center justify-between gap-2 border-b border-gold/25 pb-3 text-[11px] font-semibold text-muted sm:gap-3 sm:text-[11.5px]">
                  <span className="inline-flex shrink-0 items-center gap-1.5">
                    <span className="text-gold">✦</span> {t('khatma.label.juz', { n: fmtNum(juz, lang) })}
                  </span>
                  <span className="surah-runner flex min-w-0 flex-1 items-center justify-center gap-1.5 text-center font-display text-[15px] font-bold leading-tight text-ink dark:text-[#f1e9d2] sm:gap-2 sm:text-lg">
                    <span className="hidden text-[10px] text-gold/70 sm:inline" aria-hidden="true">
                      ۞
                    </span>
                    <span className="line-clamp-2">{pageSurahs.map((sNum) => {
                      const s = SURAH_BY_NUMBER[sNum];
                      return s ? surahTitle(s, lang) : '';
                    }).join(' · ')}</span>
                    <span className="hidden text-[10px] text-gold/70 sm:inline" aria-hidden="true">
                      ۞
                    </span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1.5">
                    {t('khatma.label.hizb', { n: fmtNum(hizb, lang) })} <span className="text-gold">✦</span>
                  </span>
                </div>

                {/* Ayah flow — exact Uthmani text from the verified Hafs dataset */}
                <div dir="rtl" lang="ar" className="ayah-flow relative flex-1 text-justify [text-align-last:center]" style={flowStyle}>
                  {ayahs.map((a) => {
                    const startsSurah = a.a === 1;
                    const key = `${a.s}:${a.a}`;
                    const meta = SURAH_BY_NUMBER[a.s];
                    const isCurrent = currentTrackKey === key;
                    return (
                      <span key={key}>
                        {startsSurah && (
                          <>
                            <span className="my-4 block select-none sm:my-5" contentEditable={false}>
                              <span className="surah-frame mushaf-cartouche mx-auto flex max-w-xl flex-col items-center gap-1 px-5 py-3 text-center">
                                <span className="inline-flex items-center gap-2 font-display text-[0.58em] font-bold leading-snug tracking-normal text-gold">
                                  <span aria-hidden="true">✦</span>
                                  {t('dash.surah')} {fmtNum(a.s, lang)}
                                  <span aria-hidden="true">✦</span>
                                </span>
                                <span className="font-quran text-[1.02em] font-bold leading-tight tracking-normal text-ink dark:text-[#f0e4c2]">
                                  {meta ? surahTitle(meta, lang) : ''}
                                </span>
                                {meta && (
                                  <span className="text-[0.35em] font-medium tracking-normal text-muted">
                                    {meta.revelationType === 'Meccan' ? t('quran.meccan') : t('quran.medinan')} · {t('quran.ayahCount', { n: fmtNum(meta.ayahCount, lang) })}
                                  </span>
                                )}
                              </span>
                            </span>
                            {a.s !== 1 && a.s !== 9 && (
                              <span className="basmala-band my-3 block select-none text-center" contentEditable={false}>
                                <span className="quran-text block !text-center !text-[0.92em] !leading-[1.9] !text-gold" style={{ textAlignLast: 'center' }}>
                                  {BASMALA}
                                </span>
                              </span>
                            )}
                          </>
                        )}
                        <span
                          className={cn(
                            'ayah-unit cursor-pointer rounded transition-colors duration-500',
                            highlightedKey === key && 'ayah-end-hl',
                            isCurrent && 'ayah-playing'
                          )}
                          onClick={() => onAyahClick(a)}
                          title={t('reader.playAyah')}
                        >
                          <span id={`mushaf-ayah-${key}`} className="scroll-mt-28 rounded">
                            {a.t}
                          </span>
                          <span className="ayah-marker" aria-label={t('reader.ayahNumber', { n: fmtNum(a.a, lang) })}>
                            {toArabicDigits(a.a)}
                          </span>
                        </span>
                        {startsSurah && <span className="block h-3" />}
                      </span>
                    );
                  })}
                </div>

                {/* Mushaf footer */}
                <div className="relative mt-auto flex items-center justify-center gap-4 pt-7">
                  <span className="h-px w-16 bg-gradient-to-r from-transparent to-gold/60 sm:w-28" />
                  <span
                    className="page-medallion relative grid h-10 w-10 place-items-center font-display text-lg font-bold text-gold"
                    aria-label={t('reader.pageOf', { n: fmtNum(page, lang) })}
                  >
                    {toArabicDigits(page)}
                  </span>
                  <span className="h-px w-16 bg-gradient-to-l from-transparent to-gold/60 sm:w-28" />
                </div>
                <p className="relative mt-2 text-center text-[10.5px] text-muted">{t('reader.surahPage', { n: fmtNum(page, lang) })}</p>
              </div>
            </div>
          </div>

          {/* Save state */}
          <div className="mt-3 flex min-h-6 items-center justify-center gap-2 text-xs font-medium text-muted" aria-live="polite">
            {saveState === 'saving' && (
              <>
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-brand" /> {t('reader.savingProgress')}
              </>
            )}
            {saveState === 'saved' && (
              <>
                <Check className="h-3.5 w-3.5 text-success" /> {t('reader.savedProgress')}
              </>
            )}
            {saveState === 'idle' && targetAyah && !highlightedKey && t('reader.pageMeta', { juz: fmtNum(juz, lang), hizb: fmtNum(hizb, lang) })}
          </div>
        </div>
      )}

      {/* Bottom navigation */}
      {ready && (
        <div className="card flex items-center justify-between gap-3 p-3 sm:p-4">
          <Button
            variant="secondary"
            disabled={page <= 1}
            onClick={() => go(page - 1)}
            icon={<ChevronRight className="h-4 w-4 ltr:rotate-180" />}
            className="flex-1 sm:flex-none"
          >
            <span className="hidden sm:inline">{t('reader.prevPage')}</span>
            <span className="num sm:hidden">{fmtNum(Math.max(1, page - 1), lang)}</span>
          </Button>
          <div className="hidden text-center text-[11px] leading-relaxed text-muted md:block">
            <p>{t('reader.swipeHint')}</p>
            <p className="mt-0.5 inline-flex items-center gap-1.5">
              {t('reader.keyboardHint')} <span className="kbd">←</span> <span className="kbd">→</span>
            </p>
          </div>
          <Button
            variant="secondary"
            disabled={page >= TOTAL_PAGES}
            onClick={() => go(page + 1)}
            className="flex-1 sm:flex-none"
          >
            <span className="hidden sm:inline">{t('reader.nextPage')}</span>
            <span className="num sm:hidden">{fmtNum(Math.min(TOTAL_PAGES, page + 1), lang)}</span>
            <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
          </Button>
        </div>
      )}
    </div>
  );
}
