import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CalendarDays, CheckCircle2, History as HistoryIcon, Layers, RefreshCw } from 'lucide-react';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { backend } from '../lib/backendIndex';
import type { HistoryItem } from '../lib/types';
import { fmtDate, fmtNum, fmtRelative, fmtTime, pluralPagesLabel } from '../lib/format';
import { partLabel } from '../lib/quran';
import { useAsync } from '../lib/hooks';
import { EmptyState, SectionTitle, Skeleton } from '../components/ui/Basics';
import { Button } from '../components/ui/Button';

export default function History() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  useEffect(() => {
    document.title = `${t('history.title')} · ${t('common.appName')}`;
  }, [t]);

  const { data, loading, error, reload } = useAsync<{ items: HistoryItem[]; pages: number; parts: number }>(async () => {
    const [items, stats] = await Promise.all([backend.reading.history(), backend.reading.stats()]);
    return { items, pages: stats.pagesRead, parts: stats.partsCompleted };
  }, [user?.id]);

  const grouped = useMemo(() => {
    const out: Array<{ day: string; items: HistoryItem[] }> = [];
    for (const it of data?.items || []) {
      const key = it.occurredOn || it.createdAt.slice(0, 10);
      const last = out[out.length - 1];
      if (last && last.day === key) last.items.push(it);
      else out.push({ day: key, items: [it] });
    }
    return out;
  }, [data]);

  return (
    <div className="page-enter space-y-6">
      <SectionTitle eyebrow={t('nav.history')} title={t('history.title')} sub={t('history.sub')} />

      {data && (
        <div className="grid grid-cols-2 gap-3 sm:max-w-md sm:gap-4">
          <div className="card flex items-center gap-3.5 p-5">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
              <BookOpen className="h-5 w-5" />
            </span>
            <div>
              <p className="num font-display text-3xl font-bold leading-none text-ink">{fmtNum(data.pages, lang)}</p>
              <p className="mt-1 text-[11.5px] text-muted">{t('history.totalPages')}</p>
            </div>
          </div>
          <div className="card flex items-center gap-3.5 p-5">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gold-soft text-gold">
              <Layers className="h-5 w-5" />
            </span>
            <div>
              <p className="num font-display text-3xl font-bold leading-none text-ink">{fmtNum(data.parts, lang)}</p>
              <p className="mt-1 text-[11.5px] text-muted">{t('history.totalParts')}</p>
            </div>
          </div>
        </div>
      )}

      {loading && !data ? (
        <div className="space-y-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-20 !rounded-2xl" />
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
      ) : !data || data.items.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<HistoryIcon className="h-7 w-7" />}
            title={t('history.emptyTitle')}
            description={t('history.emptyDesc')}
            action={
              <Link
                to="/khatmas"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-600 dark:text-brand-900"
              >
                {t('history.goKhatmas')}
              </Link>
            }
          />
        </div>
      ) : (
        <div className="space-y-7">
          {grouped.map((group) => {
            return (
              <section key={group.day}>
                <div className="mb-3 flex items-center gap-2.5">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-surface-2 text-muted">
                    <CalendarDays className="h-4 w-4" />
                  </span>
                  <h2 className="font-display text-xl font-bold text-ink">{fmtDate(group.day, lang, { weekday: 'long', year: 'numeric' })}</h2>
                  <span className="text-xs text-muted">· {fmtNum(group.items.length, lang)}</span>
                  <span className="hairline hidden flex-1 sm:block" />
                </div>
                <ul className="space-y-2.5">
                  {group.items.map((h) => (
                    <li key={h.id}>
                      {h.khatmaId ? (
                        <Link to={`/khatmas/${h.khatmaId}`} className="card card-hover flex items-center gap-3.5 p-4">
                          <HistoryRow h={h} />
                        </Link>
                      ) : (
                        <div className="card flex items-center gap-3.5 p-4">
                          <HistoryRow h={h} />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function HistoryRow({ h }: { h: HistoryItem }) {
  const { t, lang } = useI18n();
  const label = h.part ? partLabel(h.part, lang, t) : t('khatma.parts');
  return (
    <>
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
        <CheckCircle2 className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-ink">{t('history.completedPart', { part: label })}</p>
        <p className="mt-0.5 truncate text-xs text-muted">
          {h.khatmaTitle ? t('history.fromKhatma', { title: h.khatmaTitle }) : t('nav.quran')} · {pluralPagesLabel(h.pages, lang)}
        </p>
      </div>
      <div className="shrink-0 text-end">
        <p className="text-[11.5px] font-semibold text-ink/75">{fmtTime(h.createdAt, lang)}</p>
        <p className="mt-0.5 text-[11px] text-muted/80">{fmtRelative(h.createdAt, lang)}</p>
      </div>
    </>
  );
}
