import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  Clock,
  Grid3X3,
  Headphones,
  Layers,
  List,
  Play,
  Search,
  Star,
  Volume2,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useAudio } from '../context/AudioContext';
import { backend } from '../lib/backendIndex';
import type { ReadingProgress } from '../lib/types';
import { fmtNum, fmtRelative } from '../lib/format';
import { juzPageRange, normalizeArabic } from '../lib/quran';
import { HIZB_START_PAGE, SURAH_BY_NUMBER, SURAHS, TOTAL_PAGES, type SurahMeta } from '../data/surahs';
import { surahLocalName, surahTitle } from '../data/surahs';
import { useAsync } from '../lib/hooks';
import { bookmarkKind, useBookmarks } from '../components/quran/useBookmarks';
import { SectionTitle } from '../components/ui/Basics';

type Tab = 'surahs' | 'juz' | 'pages';
type RevFilter = 'all' | 'Meccan' | 'Medinan';

const QUICK_PAGES: Array<{ page: number; key: string }> = [
  { page: 1, key: 'quran.quickFatiha' },
  { page: 293, key: 'quran.quickKahf' },
  { page: 440, key: 'quran.quickYasin' },
  { page: 562, key: 'quran.quickMulk' },
  { page: 582, key: 'quran.quickJuzAmma' },
];

export default function QuranHub() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const audio = useAudio();
  const [tab, setTab] = useState<Tab>('surahs');
  const [rev, setRev] = useState<RevFilter>('all');
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [pageInput, setPageInput] = useState('');
  const [pageError, setPageError] = useState<string | null>(null);
  const bookmarks = useBookmarks();

  useEffect(() => {
    document.title = `${t('quran.hubTitle')} · ${t('common.appName')}`;
  }, [t]);

  const { data: progress } = useAsync<ReadingProgress | null>(() => backend.reading.getProgress(), [user?.id]);

  const filtered = useMemo(() => {
    const n = normalizeArabic(filter);
    const raw = filter.trim().toLowerCase();
    return SURAHS.filter((s) => {
      if (rev !== 'all' && s.revelationType !== rev) return false;
      if (!raw) return true;
      if (/^\d+$/.test(raw)) return String(s.number) === raw || String(s.number).startsWith(raw);
      return (
        normalizeArabic(s.name).includes(n) ||
        normalizeArabic(s.fullName).includes(n) ||
        normalizeArabic(s.meaning).includes(n) ||
        normalizeArabic(s.frenchName).includes(n) ||
        s.englishName.toLowerCase().includes(raw)
      );
    });
  }, [rev, filter]);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = search.trim();
    if (q.length < 2) return;
    navigate(`/quran/search?q=${encodeURIComponent(q)}`);
  };

  const goPage = (e: React.FormEvent) => {
    e.preventDefault();
    setPageError(null);
    const n = Number(pageInput);
    if (!Number.isInteger(n) || n < 1 || n > 604) {
      setPageError(t('quran.pageInvalid'));
      return;
    }
    navigate(`/quran/page/${n}`);
  };

  const toggleFavourite = async (s: SurahMeta) => {
    try {
      const added = await bookmarks.toggle({ surahNumber: s.number, ayahNumber: null, pageNumber: s.startPage });
      if (added) toast.success(t('quran.favoriteAdded'));
      else toast.info(t('quran.favoriteRemoved'));
    } catch {
      toast.error(t('common.error'));
    }
  };

  const progressSurah = progress ? SURAH_BY_NUMBER[progress.surahNumber] : undefined;

  return (
    <div className="page-enter space-y-6">
      <SectionTitle eyebrow={t('nav.quran')} title={t('quran.hubTitle')} sub={t('quran.hubSub')} />

      {/* Quran audio banner */}
      <div className="forest-panel pattern-islamic relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-2xl px-4 py-3.5 shadow-soft sm:px-5">
        <div className="relative flex min-w-0 items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-[#d6b060]/40 bg-[#d6b060]/15 text-[#ecd698]">
            <Headphones className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-lg font-bold leading-tight text-[#f7f2e4]">{t('audio.sheetTitle')}</p>
            <p className="mt-0.5 line-clamp-1 text-[11.5px] text-[#ece7db]/75">{t('audio.sheetSub')}</p>
          </div>
        </div>
        <div className="relative flex items-center gap-2">
          {audio.hasTrack && audio.surahMeta && (
            <span className="hidden items-center gap-1.5 rounded-full border border-white/15 bg-black/20 px-3 py-1.5 text-[11.5px] font-semibold text-[#f0ece2] sm:inline-flex">
              <Volume2 className="h-3.5 w-3.5 text-[#e2bd6d]" />
              {surahLocalName(audio.surahMeta, lang)}
              {audio.ayah != null && <> · {t('reader.ayahNumber', { n: fmtNum(audio.ayah, lang) })}</>}
            </span>
          )}
          <button
            type="button"
            onClick={audio.openPanel}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-b from-[#e0bb6b] to-[#b8892f] px-4 text-[13px] font-bold text-[#211603] shadow-gold transition-all hover:brightness-105 active:scale-[0.98]"
          >
            <Headphones className="h-4 w-4" /> {t('audio.listen')}
          </button>
        </div>
      </div>

      {/* Search + continue */}
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <form onSubmit={submitSearch} className="card flex flex-col gap-2 p-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute start-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('quran.searchPlaceholder')}
              aria-label={t('search.title')}
              className="input-base !border-transparent !bg-transparent !shadow-none focus:!ring-0"
            />
          </div>
          <button
            type="submit"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white"
          >
            <Search className="h-4 w-4" /> {t('common.search')}
          </button>
        </form>

        <div className="forest-panel pattern-islamic relative overflow-hidden rounded-2xl p-4 shadow-soft">
          <div className="relative flex items-center gap-3.5">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-[#d6b060]/35 bg-[#d6b060]/15 text-[#ecd698]">
              <Clock className="h-5 w-5" />
            </span>
            {progress && progressSurah ? (
              <>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#e2bd6d]">{t('quran.continueTitle')}</p>
                  <p className="truncate font-display text-lg font-bold leading-snug text-[#f7f2e4]">
                    {t('quran.lastRead', { surah: surahLocalName(progressSurah, lang), ayah: fmtNum(progress.ayahNumber, lang) })}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#efe9dc]/75">
                    {t('bookmarks.pageRef', { n: fmtNum(progress.pageNumber, lang) })} · {fmtRelative(progress.updatedAt, lang)}
                  </p>
                </div>
                <Link
                  to={`/quran/page/${progress.pageNumber}?ayah=${progress.surahNumber}:${progress.ayahNumber}`}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-b from-[#e0bb6b] to-[#b8892f] px-4 text-[13px] font-bold text-[#211603] shadow-gold transition-all hover:brightness-105"
                >
                  {t('quran.continueBtn', { page: fmtNum(progress.pageNumber, lang) })}
                  <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
                </Link>
              </>
            ) : (
              <>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#e2bd6d]">{t('quran.continueTitle')}</p>
                  <p className="font-display text-lg font-bold leading-snug text-[#f7f2e4]">{t('dash.resumeEmpty')}</p>
                  <p className="mt-0.5 text-[11px] text-[#efe9dc]/75">{t('dash.resumeEmptyDesc')}</p>
                </div>
                <Link
                  to="/quran/page/1"
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-b from-[#e0bb6b] to-[#b8892f] px-4 text-[13px] font-bold text-[#211603] shadow-gold transition-all hover:brightness-105"
                >
                  {t('quran.startBtn')}
                  <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
                </Link>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'surahs' as const, label: t('quran.tabSurahs'), icon: List },
            { id: 'juz' as const, label: t('quran.tabJuz'), icon: Layers },
            { id: 'pages' as const, label: t('quran.tabPages'), icon: BookOpen },
          ]
        ).map((tb) => (
          <button
            key={tb.id}
            type="button"
            onClick={() => setTab(tb.id)}
            aria-pressed={tab === tb.id}
            className={
              tab === tb.id
                ? 'inline-flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-[13px] font-bold text-white shadow-sm dark:text-brand-900'
                : 'inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-[13px] font-semibold text-ink/75 transition-colors hover:border-brand/35 hover:text-ink'
            }
          >
            <tb.icon className="h-4 w-4" /> {tb.label}
          </button>
        ))}
      </div>

      {tab === 'surahs' && (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all' as const, label: t('quran.filterAll') },
                  { id: 'Meccan' as const, label: t('quran.filterMeccan') },
                  { id: 'Medinan' as const, label: t('quran.filterMedinan') },
                ]
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRev(r.id)}
                  aria-pressed={rev === r.id}
                  className={
                    rev === r.id
                      ? 'rounded-lg bg-gold-soft px-3 py-1.5 text-xs font-bold text-gold ring-1 ring-gold/35'
                      : 'rounded-lg px-3 py-1.5 text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-ink'
                  }
                >
                  {r.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder={t('quran.surahFilterPlaceholder')}
                aria-label={t('quran.surahFilterPlaceholder')}
                className="input-base !py-2.5 !ps-10 !text-sm"
              />
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="card px-4 py-12 text-center text-sm text-muted">{t('quran.noSurahs')}</div>
          ) : (
            <div className="stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {filtered.map((s) => {
                const fav = !!bookmarks.find(s.number, null);
                return (
                  <div key={s.number} className="card card-hover group relative p-4">
                    <Link to={`/quran/surah/${s.number}`} className="flex items-center gap-3.5 pe-[5.8rem]">
                      <span className="relative grid h-12 w-12 shrink-0 place-items-center">
                        <span className="absolute inset-0 rotate-45 rounded-[10px] border border-gold/40 bg-gold-soft/50 transition-colors group-hover:bg-gold-soft" />
                        <span className="num relative font-display text-base font-bold text-gold">{fmtNum(s.number, lang)}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate font-display text-xl font-bold leading-snug text-ink transition-colors group-hover:text-brand">
                            {lang === 'ar' ? s.name : s.englishName}
                          </span>
                          {lang !== 'ar' && (
                            <span dir="rtl" lang="ar" className="shrink-0 font-quran text-lg text-gold">
                              {s.name}
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-muted">
                          {s.revelationType === 'Meccan' ? t('quran.meccan') : t('quran.medinan')} · {t('quran.ayahCount', { n: fmtNum(s.ayahCount, lang) })} ·{' '}
                          {lang === 'fr' ? s.frenchName : s.meaning}
                        </span>
                        <span className="mt-1 block text-[11px] text-muted/80">
                          {t('khatma.partRange', { from: fmtNum(s.startPage, lang), to: fmtNum(s.endPage, lang) })}
                        </span>
                      </span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => audio.playAyah(s.number, 1)}
                      aria-label={`${t('audio.listenSurah')} ${surahLocalName(s, lang)}`}
                      title={t('audio.listenSurah')}
                      className="absolute end-[3.4rem] top-3 grid h-8 w-8 place-items-center rounded-lg text-muted/70 transition-colors hover:bg-gold-soft hover:text-gold"
                    >
                      <Play className="h-4 w-4 ltr:ml-0.5 rtl:rotate-180" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleFavourite(s)}
                      aria-label={fav ? t('quran.favoriteRemove') : t('quran.favoriteAdd')}
                      title={fav ? t('quran.favoriteRemove') : t('quran.favoriteAdd')}
                      aria-pressed={fav}
                      className={
                        fav
                          ? 'absolute end-3 top-3 grid h-8 w-8 place-items-center rounded-lg text-gold transition-colors hover:bg-gold-soft'
                          : 'absolute end-3 top-3 grid h-8 w-8 place-items-center rounded-lg text-muted/60 transition-colors hover:bg-gold-soft hover:text-gold'
                      }
                    >
                      <Star className={fav ? 'h-4 w-4 fill-current' : 'h-4 w-4'} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === 'juz' && (
        <section className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 30 }, (_, i) => i + 1).map((j) => {
            const range = juzPageRange(j);
            const first = SURAHS.find((s) => s.startJuz === j);
            return (
              <div key={j} className="card card-hover group flex flex-col p-5">
                <Link to={`/quran/juz/${j}`} className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5">
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-gold/35 bg-gold-soft/60 font-display text-xl font-bold text-gold">
                      {fmtNum(j, lang)}
                    </span>
                    <div>
                      <p className="font-display text-xl font-bold text-ink transition-colors group-hover:text-brand">{t('quran.juzTitle', { n: fmtNum(j, lang) })}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        {first ? surahLocalName(first, lang) : ''} · {t('quran.juzPages', { from: fmtNum(range.start, lang), to: fmtNum(range.end, lang) })}
                      </p>
                    </div>
                  </div>
                  <ChevronLeft className="mt-1 h-4 w-4 shrink-0 text-muted transition-transform group-hover:-translate-x-0.5 ltr:rotate-180 ltr:group-hover:translate-x-0.5" />
                </Link>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {[0, 1].map((h) => {
                    const hizb = (j - 1) * 2 + h + 1;
                    const start = HIZB_START_PAGE[hizb - 1];
                    const end = hizb < 60 ? HIZB_START_PAGE[hizb] - 1 : TOTAL_PAGES;
                    return (
                      <Link
                        key={hizb}
                        to={`/quran/page/${start}`}
                        className="chip !px-2.5 !py-1 !text-[11px] transition-colors hover:!border-brand/40 hover:!text-brand"
                      >
                        <Grid3X3 className="h-3 w-3" /> {t('khatma.label.hizb', { n: fmtNum(hizb, lang) })} · {fmtNum(start, lang)}–{fmtNum(end, lang)}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {tab === 'pages' && (
        <section className="grid items-start gap-5 lg:grid-cols-[380px_1fr]">
          <div className="card p-6">
            <h2 className="font-display text-2xl font-bold text-ink">{t('quran.pagesTitle')}</h2>
            <p className="mt-1 text-sm text-muted">{t('reader.pageOf', { n: '١–٦٠٤' })}</p>
            <form onSubmit={goPage} className="mt-4 space-y-3">
              <div>
                <label htmlFor="goto-page" className="label-base">
                  {t('quran.pageInputLabel')}
                </label>
                <div className="flex gap-2">
                  <input
                    id="goto-page"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={604}
                    value={pageInput}
                    onChange={(e) => setPageInput(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="1 – 604"
                    className="input-base num text-center text-lg font-bold"
                  />
                  <button
                    type="submit"
                    className="inline-flex h-[50px] shrink-0 items-center gap-1.5 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white"
                  >
                    {t('common.go')} <ArrowLeft className="h-4 w-4 ltr:rotate-180" />
                  </button>
                </div>
                {pageError && <p className="mt-2 text-[13px] font-medium text-danger">{pageError}</p>}
              </div>
            </form>

            <div className="mt-6 border-t border-line/70 pt-5">
              <h3 className="mb-3 text-sm font-bold text-ink">{t('quran.quickPages')}</h3>
              <div className="flex flex-wrap gap-2">
                {QUICK_PAGES.map((q) => (
                  <Link
                    key={q.page}
                    to={`/quran/page/${q.page}`}
                    className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface-2/50 px-3.5 py-2 text-[13px] font-semibold text-ink/85 transition-colors hover:border-gold/45 hover:text-gold"
                  >
                    {t(q.key)}
                    <span className="num text-[11px] text-muted">{fmtNum(q.page, lang)}</span>
                  </Link>
                ))}
              </div>
            </div>

            {progress && progressSurah && (
              <div className="mt-6 rounded-2xl border border-gold/25 bg-gold-soft/50 p-4">
                <p className="text-xs font-semibold text-muted">{t('quran.continueTitle')}</p>
                <p className="mt-1 font-display text-lg font-bold text-ink">{surahTitle(progressSurah, lang)}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {t('quran.lastRead', { surah: surahLocalName(progressSurah, lang), ayah: fmtNum(progress.ayahNumber, lang) })} ·{' '}
                  {t('bookmarks.pageRef', { n: fmtNum(progress.pageNumber, lang) })}
                </p>
                <Link
                  to={`/quran/page/${progress.pageNumber}?ayah=${progress.surahNumber}:${progress.ayahNumber}`}
                  className="mt-3 inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-[13px] font-semibold text-white hover:bg-brand-600 dark:text-brand-900"
                >
                  <BookOpen className="h-4 w-4" /> {t('quran.continueBtn', { page: fmtNum(progress.pageNumber, lang) })}
                </Link>
              </div>
            )}
          </div>

          <div className="card p-6">
            <h2 className="font-display text-2xl font-bold text-ink">{t('quran.tabJuz')}</h2>
            <p className="mt-1 text-sm text-muted">{t('quran.hubSub')}</p>
            <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
              {Array.from({ length: 30 }, (_, i) => i + 1).map((j) => {
                const range = juzPageRange(j);
                return (
                  <Link
                    key={j}
                    to={`/quran/juz/${j}`}
                    title={`${t('quran.juzTitle', { n: fmtNum(j, lang) })} · ${fmtNum(range.start, lang)}–${fmtNum(range.end, lang)}`}
                    className="group flex flex-col items-center gap-1 rounded-xl border border-line bg-surface-2/40 px-2 py-3 text-center transition-all hover:-translate-y-0.5 hover:border-gold/45 hover:bg-gold-soft/50"
                  >
                    <span className="num font-display text-xl font-bold text-ink group-hover:text-gold">{fmtNum(j, lang)}</span>
                    <span className="num text-[10.5px] text-muted">
                      {fmtNum(range.start, lang)}–{fmtNum(range.end, lang)}
                    </span>
                  </Link>
                );
              })}
            </div>
            <div className="mt-6 border-t border-line/70 pt-5">
              <h3 className="mb-3 text-sm font-bold text-ink">{t('bookmarks.tabSurahs')}</h3>
              <div className="flex flex-wrap gap-2">
                {bookmarks.items
                  .filter((b) => bookmarkKind(b) === 'surah')
                  .slice(0, 8)
                  .map((b) => {
                    const s = SURAH_BY_NUMBER[b.surahNumber];
                    if (!s) return null;
                    return (
                      <Link
                        key={b.id}
                        to={`/quran/surah/${s.number}`}
                        className="inline-flex items-center gap-1.5 rounded-full border border-gold/35 bg-gold-soft/50 px-3 py-1 text-xs font-semibold text-gold"
                      >
                        <Star className="h-3 w-3 fill-current" /> {surahLocalName(s, lang)}
                      </Link>
                    );
                  })}
                {bookmarks.items.filter((b) => bookmarkKind(b) === 'surah').length === 0 && (
                  <p className="text-xs text-muted">{t('bookmarks.emptySurahsDesc')}</p>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

    </div>
  );
}
