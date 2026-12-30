import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookOpen, ChevronLeft, RefreshCw, Search as SearchIcon } from 'lucide-react';
import { useI18n } from '../i18n';
import { fmtNum } from '../lib/format';
import {
  highlightSegments,
  loadQuran,
  searchQuran,
  type SearchResults,
} from '../lib/quran';
import { SURAH_BY_NUMBER, surahLocalName, surahMeaning, surahTitle } from '../data/surahs';
import { useAsync } from '../lib/hooks';
import { EmptyState, SectionTitle, Skeleton } from '../components/ui/Basics';
import { Button } from '../components/ui/Button';

const SUGGESTIONS = ['search.q1', 'search.q2', 'search.q3', 'search.q4'];

export default function Search() {
  const { t, lang } = useI18n();
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') || '').trim();
  const [input, setInput] = useState(q);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = `${t('search.title')} · ${t('common.appName')}`;
  }, [t]);

  useEffect(() => {
    setInput(q);
  }, [q]);

  const { data: quranReady, loading: qLoading, error: qError, reload } = useAsync(async () => {
    await loadQuran();
    return true;
  }, []);

  const results: SearchResults | null = useMemo(() => {
    if (!quranReady) return null;
    if (q.length < 2) return null;
    return searchQuran(q);
  }, [quranReady, q]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next = input.trim();
    if (next.length < 2) {
      inputRef.current?.focus();
      return;
    }
    setParams({ q: next });
  };

  const goQuick = (term: string) => {
    setInput(term);
    setParams({ q: term });
  };

  const busy = qLoading || (!quranReady && !qError);

  return (
    <div className="page-enter space-y-6">
      <SectionTitle eyebrow={t('nav.quran')} title={t('search.title')} />

      <form onSubmit={submit} className="card flex flex-col gap-2 p-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute start-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
          <input
            ref={inputRef}
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t('quran.searchPlaceholder')}
            aria-label={t('search.title')}
            autoFocus
            className="input-base !border-transparent !bg-transparent !shadow-none focus:!ring-0"
          />
        </div>
        <Button type="submit" icon={<SearchIcon className="h-4 w-4" />}>
          {t('common.search')}
        </Button>
      </form>

      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <span className="text-muted">{t('search.quickLabel')}</span>
        {SUGGESTIONS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => goQuick(t(key))}
            className="rounded-full border border-line bg-surface px-3 py-1 text-xs font-semibold text-ink/80 transition-colors hover:border-gold/50 hover:text-gold"
          >
            {t(key)}
          </button>
        ))}
      </div>

      {qError ? (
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
      ) : busy ? (
        <div className="space-y-3">
          <Skeleton className="h-6 w-48" />
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 !rounded-2xl" />
          ))}
        </div>
      ) : q.length < 2 ? (
        <div className="card">
          <EmptyState icon={<SearchIcon className="h-7 w-7" />} title={t('search.title')} description={t('search.hint')} />
        </div>
      ) : !results || (results.surahs.length === 0 && results.verses.length === 0) ? (
        <div className="card">
          <EmptyState icon={<SearchIcon className="h-7 w-7" />} title={t('search.emptyTitle')} description={t('search.emptyDesc')} />
        </div>
      ) : (
        <div className="space-y-8">
          {results.surahs.length > 0 && (
            <section>
              <h2 className="mb-3 flex items-center gap-2 font-display text-xl font-bold text-ink">
                {t('search.surahs')}
                <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-bold text-muted">{fmtNum(results.surahs.length, lang)}</span>
              </h2>
              <div className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {results.surahs.map((s) => (
                  <Link key={s.number} to={`/quran/surah/${s.number}`} className="card card-hover flex items-center gap-3.5 p-4">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-gold/40 bg-gold-soft/60 font-display text-lg font-bold text-gold">
                      {fmtNum(s.number, lang)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-lg font-bold leading-snug text-ink">{surahLocalName(s, lang)}</p>
                      <p className="truncate text-xs text-muted">
                        {s.revelationType === 'Meccan' ? t('quran.meccan') : t('quran.medinan')} · {t('quran.ayahCount', { n: fmtNum(s.ayahCount, lang) })} ·{' '}
                        {surahMeaning(s, lang)}
                      </p>
                    </div>
                    <ChevronLeft className="h-4 w-4 shrink-0 text-muted ltr:rotate-180" />
                  </Link>
                ))}
              </div>
            </section>
          )}

          {results.verses.length > 0 && (
            <section>
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl font-bold text-ink">{t('search.verses', { n: fmtNum(results.totalVerses, lang) })}</h2>
                  <p className="mt-1 text-sm text-muted">{t('search.for', { q: results.query })}</p>
                </div>
              </div>
              {results.totalVerses > results.verses.length && (
                <p className="mb-4 rounded-xl border border-gold/25 bg-gold-soft/50 px-4 py-2.5 text-xs leading-relaxed text-ink/75">
                  {t('search.more', { total: fmtNum(results.totalVerses, lang) })}
                </p>
              )}
              <ol className="space-y-3">
                {results.verses.map(({ ayah }) => {
                  const meta = SURAH_BY_NUMBER[ayah.s];
                  if (!meta) return null;
                  const parts = highlightSegments(ayah.c || ayah.t, results.query);
                  return (
                    <li key={`${ayah.s}:${ayah.a}`}>
                      <Link
                        to={`/quran/page/${ayah.p}?ayah=${ayah.s}:${ayah.a}`}
                        className="card card-hover block p-5"
                      >
                        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-[13px] font-bold text-brand">
                            <span className="grid h-7 min-w-7 place-items-center rounded-full bg-gold-soft px-1.5 font-display text-[13px] text-gold">
                              {fmtNum(ayah.s, lang)}
                            </span>
                            {surahTitle(meta, lang)}
                            <span className="font-semibold text-muted">· {t('reader.ayahNumber', { n: fmtNum(ayah.a, lang) })}</span>
                          </span>
                          <span className="text-[11.5px] text-muted">
                            {t('reader.pageLabel', { n: fmtNum(ayah.p, lang) })} · {t('reader.juzLabel', { n: fmtNum(ayah.j, lang) })}
                          </span>
                        </div>
                        <p dir="rtl" className="font-quran text-[22px] leading-[2.05] text-ink">
                          {parts.map((seg, i) =>
                            seg.hit ? (
                              <mark key={i} className="rounded bg-gold/25 px-0.5 text-ink">
                                {seg.text}
                              </mark>
                            ) : (
                              <span key={i}>{seg.text}</span>
                            )
                          )}
                        </p>
                        <div className="mt-3 flex items-center justify-between text-xs text-muted">
                          <span className="inline-flex items-center gap-1.5">
                            <BookOpen className="h-3.5 w-3.5" /> {t('bookmarks.open')}
                          </span>
                          <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
