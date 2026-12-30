import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  Globe,
  Plus,
  RefreshCw,
  Search,
  UserPlus,
  Users,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { backend } from '../lib/backendIndex';
import { errorCode } from '../lib/errors';
import type { ExploreItem } from '../lib/types';
import { fmtDate, fmtNum, pct, pluralDaysLabel } from '../lib/format';
import { khatmaDayInfo } from '../lib/quran';
import { useAsync } from '../lib/hooks';
import { EmptyState, ProgressBar, SectionTitle, Skeleton, StatusPill } from '../components/ui/Basics';
import { Button } from '../components/ui/Button';

export default function Explore() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [joiningId, setJoiningId] = useState<string | null>(null);

  useEffect(() => {
    document.title = `${t('explore.title')} · ${t('common.appName')}`;
  }, [t]);

  const { data, loading, error, reload } = useAsync<ExploreItem[]>(() => backend.khatmas.explore(), [user?.id]);

  const items = useMemo(() => {
    const list = data || [];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (it) =>
        it.title.toLowerCase().includes(q) ||
        it.description.toLowerCase().includes(q) ||
        it.ownerName.toLowerCase().includes(q)
    );
  }, [data, query]);

  const join = async (it: ExploreItem) => {
    if (it.isMember) {
      navigate(`/khatmas/${it.id}`);
      return;
    }
    setJoiningId(it.id);
    try {
      const id = await backend.khatmas.joinPublic(it.id);
      toast.success(t('explore.joinSuccess'));
      navigate(`/khatmas/${id}`);
    } catch (err) {
      toast.error(t(`error.${errorCode(err)}`));
      reload();
    } finally {
      setJoiningId(null);
    }
  };

  return (
    <div className="page-enter space-y-6">
      <SectionTitle
        eyebrow={t('nav.explore')}
        title={t('explore.title')}
        sub={t('explore.sub')}
        action={
          <Link
            to="/khatmas/new"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white"
          >
            <Plus className="h-4 w-4" strokeWidth={2.5} /> {t('explore.newPublic')}
          </Link>
        }
      />

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute start-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('explore.searchPlaceholder')}
          aria-label={t('common.search')}
          className="input-base !ps-11"
        />
      </div>

      {loading && !data ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-64 !rounded-2xl" />
          ))}
        </div>
      ) : error && !data ? (
        <div className="card">
          <EmptyState
            icon={<RefreshCw className="h-7 w-7" />}
            title={t('explore.loadError')}
            action={
              <Button onClick={reload} icon={<RefreshCw className="h-4 w-4" />}>
                {t('common.retry')}
              </Button>
            }
          />
        </div>
      ) : !data || data.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Globe className="h-7 w-7" />}
            title={t('explore.emptyTitle')}
            description={t('explore.emptyDesc')}
            action={
              <Link
                to="/khatmas/new"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-600 dark:text-brand-900"
              >
                <Plus className="h-4 w-4" /> {t('explore.newPublic')}
              </Link>
            }
          />
        </div>
      ) : items.length === 0 ? (
        <div className="card">
          <EmptyState icon={<Search className="h-7 w-7" />} title={t('explore.emptyTitle')} />
        </div>
      ) : (
        <div className="stagger grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((it) => {
            const p = pct(it.partsCompleted, it.partsTotal);
            const info = khatmaDayInfo({
              startDate: it.startDate,
              durationDays: it.durationDays,
              completedAt: it.completedAt,
            });
            const closed = !!it.completedAt;
            return (
              <article key={it.id} className="card flex flex-col p-5">
                <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                  <StatusPill status={info.status} />
                  {it.isMember && (
                    <span className="chip !border-brand/30 !bg-brand/10 !px-2 !py-0.5 !text-[10.5px] !text-brand">
                      {t('explore.memberBadge')}
                    </span>
                  )}
                  <span className="chip !px-2 !py-0.5 !text-[10.5px]">{t('khatma.visPublic')}</span>
                </div>
                <h3 className="line-clamp-2 font-display text-[22px] font-bold leading-snug text-ink">{it.title}</h3>
                {it.description && <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-muted">{it.description}</p>}
                <p className="mt-2 text-xs font-medium text-muted">{t('explore.ownerLine', { name: it.ownerName })}</p>

                <div className="mt-4">
                  <ProgressBar value={p} />
                  <div className="mt-2 flex items-center justify-between text-[11.5px] text-muted">
                    <span>
                      {t('khatma.partOf', { done: fmtNum(it.partsCompleted, lang), total: fmtNum(it.partsTotal, lang) })}
                    </span>
                    <span className="num font-semibold text-ink/80">{fmtNum(p, lang)}٪</span>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5" /> {t('khatma.memberCount', { n: fmtNum(it.memberCount, lang) })}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays className="h-3.5 w-3.5" /> {pluralDaysLabel(it.durationDays, lang)} · {fmtDate(it.startDate, lang, { year: undefined })}
                  </span>
                  {!closed && it.partsClaimable > 0 && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-gold-soft px-2 py-0.5 font-semibold text-gold">
                      <BookOpen className="h-3 w-3" /> {t('explore.claimable', { n: fmtNum(it.partsClaimable, lang) })}
                    </span>
                  )}
                </div>

                <div className="mt-5 flex items-center gap-2 border-t border-line/70 pt-4">
                  {it.isMember ? (
                    <>
                      <Link
                        to={`/khatmas/${it.id}`}
                        className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white"
                      >
                        {t('explore.openBtn')} <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
                      </Link>
                      <Link
                        to={`/khatmas/${it.id}`}
                        aria-label={t('explore.openBtn')}
                        className="grid h-10 w-10 place-items-center rounded-xl border border-line text-muted transition-colors hover:border-brand/40 hover:text-brand"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                      </Link>
                    </>
                  ) : closed ? (
                    <span className="inline-flex h-10 flex-1 items-center justify-center rounded-xl bg-surface-2 text-sm font-semibold text-muted">
                      {t('explore.completed')}
                    </span>
                  ) : (
                    <Button className="flex-1" loading={joiningId === it.id} onClick={() => void join(it)} icon={<UserPlus className="h-4 w-4" />}>
                      {t('explore.joinBtn')}
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
