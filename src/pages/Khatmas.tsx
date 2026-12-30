import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  Clock,
  KeyRound,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { backend } from '../lib/backendIndex';
import { errorCode } from '../lib/errors';
import { emitKhatmasChanged } from '../lib/khatmaEvents';
import type { KhatmaSummary } from '../lib/types';
import { fmtDate, fmtNum, pct, pluralDaysLabel, pluralPartsLabel } from '../lib/format';
import { khatmaDayInfo } from '../lib/quran';
import { useAsync } from '../lib/hooks';
import { EmptyState, ProgressBar, ProgressRing, SectionTitle, Skeleton, StatusPill, TypePill } from '../components/ui/Basics';
import { Button } from '../components/ui/Button';
import { ConfirmDialog, Modal } from '../components/ui/Modal';

type Tab = 'all' | 'active' | 'completed' | 'personal' | 'group';

const TABS: Array<{ id: Tab; key: string }> = [
  { id: 'all', key: 'khatmas.tabAll' },
  { id: 'active', key: 'khatmas.tabActive' },
  { id: 'completed', key: 'khatmas.tabCompleted' },
  { id: 'personal', key: 'khatmas.tabPersonal' },
  { id: 'group', key: 'khatmas.tabGroup' },
];

export default function Khatmas() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('all');
  const [joinOpen, setJoinOpen] = useState(false);
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<KhatmaSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    document.title = `${t('khatmas.title')} · ${t('common.appName')}`;
  }, [t]);

  const { data, loading, error, reload } = useAsync<KhatmaSummary[]>(() => backend.khatmas.listMine(), [user?.id]);

  // Refresh the list when the user receives notifications (joins, transfers, deletes...).
  useEffect(() => {
    const unsub = backend.realtime.subscribeUser(() => void reload());
    return unsub;
  }, [reload]);

  const items = useMemo(() => {
    const list = data || [];
    if (tab === 'all') return list;
    if (tab === 'completed') return list.filter((k) => !!k.completedAt);
    if (tab === 'active') {
      return list.filter((k) => {
        if (k.completedAt) return false;
        const info = khatmaDayInfo(k);
        return info.status === 'active' || info.status === 'upcoming';
      });
    }
    return list.filter((k) => k.type === tab);
  }, [data, tab]);

  const submitJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    const c = code.trim().toUpperCase();
    if (!c) {
      setJoinError(t('error.invalid_code'));
      return;
    }
    setJoining(true);
    try {
      const id = await backend.khatmas.joinByCode(c);
      toast.success(t('khatmas.joinSuccess'));
      setJoinOpen(false);
      setCode('');
      navigate(`/khatmas/${id}`);
    } catch (err) {
      const cErr = errorCode(err);
      setJoinError(t(`error.${cErr}`));
    } finally {
      setJoining(false);
    }
  };

  const doDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await backend.khatmas.remove(toDelete.id);
      toast.success(t('detail.deleteSuccess'));
      setToDelete(null);
      reload();
      emitKhatmasChanged();
    } catch (err) {
      toast.error(t(`error.${errorCode(err)}`));
    } finally {
      setDeleting(false);
    }
  };

  const counts = useMemo(() => {
    const list = data || [];
    return {
      all: list.length,
      active: list.filter((k) => !k.completedAt).length,
      completed: list.filter((k) => !!k.completedAt).length,
    };
  }, [data]);

  return (
    <div className="page-enter space-y-6">
      <SectionTitle
        eyebrow={t('nav.khatmas')}
        title={t('khatmas.title')}
        sub={t('khatmas.sub')}
        action={
          <>
            <Button variant="secondary" icon={<KeyRound className="h-4 w-4" />} onClick={() => setJoinOpen(true)}>
              {t('khatmas.joinByCode')}
            </Button>
            <Link
              to="/khatmas/new"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white"
            >
              <Plus className="h-4 w-4" strokeWidth={2.5} /> {t('khatmas.newBtn')}
            </Link>
          </>
        }
      />

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((tb) => (
          <button
            key={tb.id}
            type="button"
            onClick={() => setTab(tb.id)}
            className={
              tab === tb.id
                ? 'inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-[13px] font-bold text-white shadow-sm dark:text-brand-900'
                : 'inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-4 py-2 text-[13px] font-semibold text-ink/75 transition-colors hover:border-brand/35 hover:text-ink'
            }
          >
            {t(tb.key)}
            {(tb.id === 'all' || tb.id === 'active' || tb.id === 'completed') && (
              <span className={tab === tb.id ? 'text-white/80 dark:text-brand-900/70' : 'text-muted'}>
                {fmtNum(counts[tb.id], lang)}
              </span>
            )}
          </button>
        ))}
      </div>

      {loading && !data ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-60 !rounded-2xl" />
          ))}
        </div>
      ) : error && !data ? (
        <div className="card">
          <EmptyState
            icon={<RefreshCw className="h-7 w-7" />}
            title={t('khatmas.loadError')}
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
            icon={<BookOpen className="h-7 w-7" />}
            title={t('khatmas.emptyTitle')}
            description={t('khatmas.emptyDesc')}
            action={
              <>
                <Link
                  to="/khatmas/new"
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-600 dark:text-brand-900"
                >
                  <Plus className="h-4 w-4" /> {t('khatmas.newBtn')}
                </Link>
                <Link
                  to="/explore"
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-line bg-surface px-5 text-sm font-semibold text-ink hover:bg-surface-2"
                >
                  {t('nav.explore')}
                </Link>
              </>
            }
          />
        </div>
      ) : items.length === 0 ? (
        <div className="card">
          <EmptyState icon={<BookOpen className="h-7 w-7" />} title={t('khatmas.emptyFiltered')} />
        </div>
      ) : (
        <div className="stagger grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((k) => (
            <KhatmaCard key={k.id} k={k} onDelete={setToDelete} />
          ))}
        </div>
      )}

      {/* Join by code modal */}
      <Modal
        open={joinOpen}
        onClose={() => {
          if (!joining) {
            setJoinOpen(false);
            setJoinError(null);
          }
        }}
        busy={joining}
        title={t('khatmas.joinTitle')}
        description={t('khatmas.joinHint')}
      >
        <form onSubmit={submitJoin} className="space-y-4">
          <div>
            <label htmlFor="join-code" className="label-base">
              {t('khatmas.joinLabel')}
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute start-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
              <input
                id="join-code"
                type="text"
                dir="ltr"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={8}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder={t('khatmas.joinPlaceholder')}
                className="input-base !ps-11 text-center font-mono text-lg font-bold tracking-[0.35em] uppercase"
              />
            </div>
            {joinError && <p className="mt-2 text-[13px] font-medium text-danger">{joinError}</p>}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setJoinOpen(false)} disabled={joining}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={joining} disabled={code.trim().length < 4}>
              {t('khatmas.joinBtn')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete from the list */}
      <ConfirmDialog
        open={!!toDelete}
        onClose={() => {
          if (!deleting) setToDelete(null);
        }}
        onConfirm={() => void doDelete()}
        title={t('detail.deleteTitle')}
        body={toDelete?.type === 'group' ? t('detail.deleteGroupBody') : t('detail.deleteBody')}
        confirmLabel={t('detail.deleteKhatma')}
        tone="danger"
        busy={deleting}
      />
    </div>
  );
}

function KhatmaCard({ k, onDelete }: { k: KhatmaSummary; onDelete: (k: KhatmaSummary) => void }) {
  const { t, lang } = useI18n();
  const info = khatmaDayInfo(k);
  const p = pct(k.partsCompleted, k.partsTotal);
  return (
    <div className="card card-hover group flex flex-col p-5">
      <Link to={`/khatmas/${k.id}`} className="flex flex-1 flex-col rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
            <StatusPill status={info.status} />
            <TypePill type={k.type} visibility={k.visibility} />
            {k.type === 'group' && k.myRole === 'owner' && (
              <span className="chip !border-gold/35 !bg-gold-soft !text-gold !px-2 !py-0.5 !text-[10.5px]">{t('detail.ownerBadge')}</span>
            )}
          </div>
          <h3 className="line-clamp-2 font-display text-[22px] font-bold leading-snug text-ink transition-colors group-hover:text-brand">
            {k.title}
          </h3>
          {k.description && <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-muted">{k.description}</p>}
        </div>
        <ProgressRing value={p} size={62} stroke={6} tone={k.completedAt ? 'gold' : 'brand'}>
          <span className="num text-[12.5px] font-bold text-ink">{fmtNum(p, lang)}٪</span>
        </ProgressRing>
      </div>

      <div className="mt-5">
        <ProgressBar value={p} barClassName={k.completedAt ? 'from-[#b8892f] to-[#e0bb6b]' : undefined} />
        <div className="mt-2 flex items-center justify-between text-xs text-muted">
          <span>{t('khatma.partOf', { done: fmtNum(k.partsCompleted, lang), total: fmtNum(k.partsTotal, lang) })}</span>
          <span className="num font-semibold text-ink/80">{fmtNum(p, lang)}٪</span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line/70 pt-4 text-[12px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5" />
          {pluralDaysLabel(k.durationDays, lang)} · {fmtDate(k.startDate, lang, { year: undefined })}
        </span>
        {k.type === 'group' && (
          <span className="inline-flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" />
            {t('khatma.memberCount', { n: fmtNum(k.memberCount, lang) })}
          </span>
        )}
        {k.myOpenParts > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gold-soft px-2 py-0.5 font-semibold text-gold">
            <Clock className="h-3 w-3" />
            {t('khatmas.myOpen', { n: fmtNum(k.myOpenParts, lang) })}
          </span>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between">
        <span className="text-[12px] font-medium text-muted">
          {k.completedAt ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-gold">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {t('khatma.completedOn', { date: fmtDate(k.completedAt, lang, { year: undefined }) })}
            </span>
          ) : info.status === 'upcoming' ? (
            t('dash.startsIn', { n: fmtNum(Math.max(0, 1 - info.day + 1), lang) })
          ) : info.status === 'ended' ? (
            t('khatma.statusEnded')
          ) : (
            t('khatma.dayXofY', { day: fmtNum(info.day, lang), total: fmtNum(info.total, lang) })
          )}
        </span>
        <span className="inline-flex items-center gap-1 text-[13px] font-bold text-brand">
          {t('common.open')}
          <ChevronLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5 ltr:rotate-180 ltr:group-hover:translate-x-0.5" />
        </span>
      </div>
      </Link>
      {k.myRole === 'owner' && (
        <div className="mt-4 flex items-center justify-end border-t border-line/70 pt-3">
          <button
            type="button"
            onClick={() => onDelete(k)}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold text-danger/75 transition-colors hover:bg-danger/10 hover:text-danger"
          >
            <Trash2 className="h-3.5 w-3.5" /> {t('detail.delete')}
          </button>
        </div>
      )}
    </div>
  );
}
