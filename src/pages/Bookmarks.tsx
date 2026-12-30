import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Bookmark as BookmarkIcon, BookmarkX, ChevronLeft, FileText, RefreshCw, Star } from 'lucide-react';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { backend } from '../lib/backendIndex';
import type { Bookmark } from '../lib/types';
import { fmtDate, fmtNum } from '../lib/format';
import { SURAH_BY_NUMBER, surahLocalName, surahTitle } from '../data/surahs';
import { useAsync } from '../lib/hooks';
import { EmptyState, SectionTitle, Skeleton } from '../components/ui/Basics';
import { Button } from '../components/ui/Button';
import { bookmarkKind } from '../components/quran/useBookmarks';

type Tab = 'verses' | 'surahs' | 'pages';

export default function Bookmarks() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('verses');
  const [removingId, setRemovingId] = useState<string | null>(null);

  useEffect(() => {
    document.title = `${t('bookmarks.title')} · ${t('common.appName')}`;
  }, [t]);

  const { data, loading, error, reload, setData } = useAsync<Bookmark[]>(() => backend.reading.listBookmarks(), [user?.id]);

  const verses = useMemo(
    () => (data || []).filter((b) => bookmarkKind(b) === 'verse' && b.ayahNumber !== null),
    [data]
  );
  const surahs = useMemo(() => (data || []).filter((b) => bookmarkKind(b) === 'surah'), [data]);
  const pages = useMemo(() => (data || []).filter((b) => bookmarkKind(b) === 'page'), [data]);

  const remove = async (b: Bookmark) => {
    setRemovingId(b.id);
    try {
      await backend.reading.removeBookmark(b.id);
      setData((data || []).filter((x) => x.id !== b.id));
      toast.info(t('bookmarks.removed'));
    } catch {
      toast.error(t('common.error'));
      reload();
    } finally {
      setRemovingId(null);
    }
  };

  const list = tab === 'verses' ? verses : tab === 'surahs' ? surahs : pages;
  const tabClass = (active: boolean) =>
    active
      ? 'inline-flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-[13px] font-bold text-white shadow-sm dark:text-brand-900'
      : 'inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-[13px] font-semibold text-ink/75 transition-colors hover:border-brand/35 hover:text-ink';
  const tabCount = (active: boolean) => (active ? 'text-white/80 dark:text-brand-900/70' : 'text-muted');

  return (
    <div className="page-enter space-y-6">
      <SectionTitle eyebrow={t('nav.bookmarks')} title={t('bookmarks.title')} sub={t('bookmarks.sub')} />

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setTab('verses')} className={tabClass(tab === 'verses')}>
          <BookmarkIcon className="h-3.5 w-3.5" /> {t('bookmarks.tabVerses')}
          <span className={tabCount(tab === 'verses')}>{fmtNum(verses.length, lang)}</span>
        </button>
        <button type="button" onClick={() => setTab('surahs')} className={tabClass(tab === 'surahs')}>
          <Star className="h-3.5 w-3.5" /> {t('bookmarks.tabSurahs')}
          <span className={tabCount(tab === 'surahs')}>{fmtNum(surahs.length, lang)}</span>
        </button>
        <button type="button" onClick={() => setTab('pages')} className={tabClass(tab === 'pages')}>
          <FileText className="h-3.5 w-3.5" /> {t('bookmarks.tabPages')}
          <span className={tabCount(tab === 'pages')}>{fmtNum(pages.length, lang)}</span>
        </button>
      </div>

      {loading && !data ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-32 !rounded-2xl" />
          ))}
        </div>
      ) : error && !data ? (
        <div className="card">
          <EmptyState
            icon={<RefreshCw className="h-7 w-7" />}
            title={t('common.error')}
            action={
              <Button onClick={reload} icon={<RefreshCw className="h-4 w-4" />}>
                {t('common.retry')}
              </Button>
            }
          />
        </div>
      ) : list.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={
              tab === 'verses' ? (
                <BookmarkIcon className="h-7 w-7" />
              ) : tab === 'surahs' ? (
                <Star className="h-7 w-7" />
              ) : (
                <FileText className="h-7 w-7" />
              )
            }
            title={
              tab === 'verses'
                ? t('bookmarks.emptyVerses')
                : tab === 'surahs'
                  ? t('bookmarks.emptySurahs')
                  : t('bookmarks.emptyPages')
            }
            description={
              tab === 'verses'
                ? t('bookmarks.emptyVersesDesc')
                : tab === 'surahs'
                  ? t('bookmarks.emptySurahsDesc')
                  : t('bookmarks.emptyPagesDesc')
            }
            action={
              <Link
                to="/quran"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-600 dark:text-brand-900"
              >
                <BookOpen className="h-4 w-4" /> {t('bookmarks.goRead')}
              </Link>
            }
          />
        </div>
      ) : tab === 'verses' ? (
        <div className="stagger grid gap-4 sm:grid-cols-2">
          {verses.map((b) => {
            const meta = SURAH_BY_NUMBER[b.surahNumber];
            if (!meta) return null;
            const to = `/quran/page/${b.pageNumber}?ayah=${b.surahNumber}:${b.ayahNumber}`;
            return (
              <article key={b.id} className="card card-hover flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-display text-xl font-bold leading-snug text-ink">{surahTitle(meta, lang)}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                      <span>
                        {t('dash.surah')} {fmtNum(meta.number, lang)} · {t('dash.ayah')} {fmtNum(b.ayahNumber as number, lang)}
                      </span>
                      <span>·</span>
                      <span>{t('bookmarks.pageRef', { n: fmtNum(b.pageNumber, lang) })}</span>
                    </p>
                  </div>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gold-soft text-gold">
                    <BookmarkIcon className="h-5 w-5 fill-current" />
                  </span>
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-line/70 pt-4">
                  <span className="text-[11px] text-muted/80">{fmtDate(b.createdAt, lang, { year: 'numeric' })}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={removingId === b.id}
                      onClick={() => void remove(b)}
                      aria-label={t('common.remove')}
                      title={t('common.remove')}
                      className="grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-50"
                    >
                      <BookmarkX className="h-4 w-4" />
                    </button>
                    <Link
                      to={to}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white"
                    >
                      {t('bookmarks.open')} <ChevronLeft className="h-3.5 w-3.5 ltr:rotate-180" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : tab === 'pages' ? (
        <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {pages.map((b) => {
            const startMeta = SURAH_BY_NUMBER[b.surahNumber];
            const to = `/quran/page/${b.pageNumber}`;
            return (
              <article key={b.id} className="card card-hover flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="surah-frame grid h-12 w-12 shrink-0 place-items-center rounded-full font-display text-lg font-bold text-gold">
                      {fmtNum(b.pageNumber, lang)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-display text-xl font-bold leading-snug text-ink">
                        {t('bookmarks.pageCardTitle', { n: fmtNum(b.pageNumber, lang) })}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {startMeta
                          ? t('bookmarks.pageStartsAt', {
                              surah: surahLocalName(startMeta, lang),
                              n: fmtNum(b.ayahNumber ?? 1, lang),
                            })
                          : ''}
                      </p>
                    </div>
                  </div>
                  <FileText className="h-5 w-5 shrink-0 text-gold" />
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-line/70 pt-4">
                  <button
                    type="button"
                    disabled={removingId === b.id}
                    onClick={() => void remove(b)}
                    aria-label={t('common.remove')}
                    title={t('common.remove')}
                    className="grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-50"
                  >
                    <BookmarkX className="h-4 w-4" />
                  </button>
                  <Link
                    to={to}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white"
                  >
                    {t('bookmarks.open')} <ChevronLeft className="h-3.5 w-3.5 ltr:rotate-180" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {surahs.map((b) => {
            const meta = SURAH_BY_NUMBER[b.surahNumber];
            if (!meta) return null;
            const to = `/quran/surah/${meta.number}`;
            return (
              <article key={b.id} className="card card-hover flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-gold/40 bg-gold-soft/60 font-display text-lg font-bold text-gold">
                      {fmtNum(meta.number, lang)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-display text-xl font-bold leading-snug text-ink">{surahLocalName(meta, lang)}</p>
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {meta.revelationType === 'Meccan' ? t('quran.meccan') : t('quran.medinan')} · {t('quran.ayahCount', { n: fmtNum(meta.ayahCount, lang) })}
                      </p>
                    </div>
                  </div>
                  <Star className="h-5 w-5 shrink-0 fill-gold text-gold" />
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-line/70 pt-4">
                  <button
                    type="button"
                    disabled={removingId === b.id}
                    onClick={() => void remove(b)}
                    aria-label={t('common.remove')}
                    title={t('common.remove')}
                    className="grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-50"
                  >
                    <BookmarkX className="h-4 w-4" />
                  </button>
                  <Link
                    to={to}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white"
                  >
                    {t('bookmarks.open')} <ChevronLeft className="h-3.5 w-3.5 ltr:rotate-180" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
