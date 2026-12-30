import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  Globe,
  Link2,
  Lock,
  RefreshCw,
  UserPlus,
  Users,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useToast } from '../context/ToastContext';
import { backend } from '../lib/backendIndex';
import { errorCode } from '../lib/errors';
import type { InvitePreview } from '../lib/types';
import { fmtDate, fmtNum, pct, pluralDaysLabel, pluralPartsLabel } from '../lib/format';
import { useAsync } from '../lib/hooks';
import { Logo } from '../components/ui/Basics';
import { LanguageMenu, ThemeToggle } from '../components/layout/Controls';
import { Button } from '../components/ui/Button';
import { ProgressBar } from '../components/ui/Basics';

export default function Join() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const { code = '' } = useParams();
  const cleanCode = code.trim().toUpperCase();
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  useEffect(() => {
    document.title = `${t('join.title')} · ${t('common.appName')}`;
  }, [t]);

  const { data, loading, error, reload } = useAsync<InvitePreview>(() => backend.khatmas.invite(cleanCode), [cleanCode]);

  const join = async () => {
    if (!data) return;
    setJoinError(null);
    if (data.isMember) {
      navigate(`/khatmas/${data.khatmaId}`);
      return;
    }
    setJoining(true);
    try {
      const id = await backend.khatmas.joinByCode(cleanCode);
      toast.success(t('join.joined'));
      navigate(`/khatmas/${id}`, { replace: true });
    } catch (err) {
      const c = errorCode(err);
      if (c === 'already_member') {
        navigate(`/khatmas/${data.khatmaId}`, { replace: true });
        return;
      }
      setJoinError(t(`error.${c}`));
    } finally {
      setJoining(false);
    }
  };

  const progress = data ? pct(data.partsCompleted, data.partsTotal) : 0;
  const invalid = !!error && !loading;

  return (
    <div className="min-h-dvh bg-bg">
      <header className="border-b border-line/70 bg-bg/90 backdrop-blur-xl">
        <div className="container-page flex h-[72px] items-center justify-between gap-3">
          <Link to="/dashboard" aria-label={t('common.appName')}>
            <Logo />
          </Link>
          <div className="flex items-center gap-1">
            <LanguageMenu />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="container-page flex justify-center py-10 sm:py-16">
        <div className="w-full max-w-xl animate-fade-up">
          {loading && !data ? (
            <div className="card flex flex-col items-center gap-3 p-10 text-center text-muted">
              <RefreshCw className="h-6 w-6 animate-spin text-brand" />
              <p className="text-sm">{t('join.loading')}</p>
            </div>
          ) : invalid ? (
            <div className="card p-8 text-center sm:p-10">
              <span className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-danger/10 text-danger">
                <AlertCircle className="h-8 w-8" />
              </span>
              <h1 className="font-display text-3xl font-bold text-ink">{t('join.invalidTitle')}</h1>
              <p className="mx-auto mt-3 max-w-sm text-sm leading-7 text-muted">{t('join.invalidDesc')}</p>
              <p className="mt-2 text-xs text-muted/70">
                <span dir="ltr" className="font-mono">
                  {cleanCode}
                </span>
              </p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <Button onClick={reload} variant="secondary" icon={<RefreshCw className="h-4 w-4" />}>
                  {t('common.retry')}
                </Button>
                <Link
                  to="/explore"
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-600 dark:text-brand-900"
                >
                  <Globe className="h-4 w-4" /> {t('join.goExplore')}
                </Link>
                <Link
                  to="/dashboard"
                  className="inline-flex h-11 items-center rounded-xl px-4 text-sm font-semibold text-ink/80 hover:bg-surface-2"
                >
                  {t('join.goDashboard')}
                </Link>
              </div>
            </div>
          ) : data ? (
            <div className="card overflow-hidden">
              <div className="forest-panel pattern-islamic relative px-6 py-8 text-center sm:px-10 sm:py-10">
                <div className="pointer-events-none absolute -end-14 -top-14 h-48 w-48 rounded-full bg-[#d6b060]/15 blur-3xl" />
                <div className="relative">
                  <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-[#d6b060]/40 bg-[#d6b060]/15 text-[#ecd698]">
                    <UserPlus className="h-6 w-6" />
                  </span>
                  <p className="text-sm text-[#f0ece2]/85">{t('join.invitedBy', { owner: data.ownerName })}</p>
                  <h1 className="mt-2 font-display text-3xl font-bold leading-snug text-[#f7f2e4] sm:text-4xl">{data.title}</h1>
                  {data.description && (
                    <p className="mx-auto mt-3 max-w-md text-sm leading-7 text-[#f0ece2]/80">{data.description}</p>
                  )}
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold">
                    <span className="rounded-full border border-white/15 bg-white/[0.07] px-2.5 py-1 text-[#f6f2e8]">
                      {t('khatma.typeGroup')}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#d6b060]/40 bg-[#d6b060]/15 px-2.5 py-1 text-[#ecd698]">
                      {data.visibility === 'public' ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                      {data.visibility === 'public' ? t('khatma.visPublic') : t('khatma.visPrivate')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-6 sm:p-8">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Stat icon={<Users className="h-4 w-4" />} label={t('join.statsMembers')} value={fmtNum(data.memberCount, lang)} />
                  <Stat icon={<BookOpen className="h-4 w-4" />} label={t('khatma.parts')} value={fmtNum(data.partsTotal, lang)} />
                  <Stat icon={<Clock className="h-4 w-4" />} label={t('join.statsDuration')} value={pluralDaysLabel(data.durationDays, lang)} />
                  <Stat icon={<CalendarDays className="h-4 w-4" />} label={t('join.statsStart')} value={fmtDate(data.startDate, lang, { year: undefined })} />
                </div>

                <div className="mt-5 rounded-2xl border border-line bg-surface-2/40 p-4">
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold text-muted">
                    <span>{t('join.statsProgress')}</span>
                    <span className="num text-ink">
                      {t('khatma.partOf', { done: fmtNum(data.partsCompleted, lang), total: fmtNum(data.partsTotal, lang) })} · {fmtNum(progress, lang)}٪
                    </span>
                  </div>
                  <ProgressBar value={progress} />
                  <p className="mt-2 text-[11.5px] text-muted">
                    {pluralPartsLabel(data.partsTotal, lang)} · {t('explore.ownerLine', { name: data.ownerName })}
                  </p>
                </div>

                {joinError && (
                  <div
                    role="alert"
                    className="mt-4 flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger/[0.07] px-4 py-3 text-sm font-medium text-danger"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{joinError}</span>
                  </div>
                )}

                {data.isMember ? (
                  <div className="mt-6 space-y-3">
                    <div className="flex items-center justify-center gap-2 rounded-xl border border-success/25 bg-success/10 px-4 py-3 text-sm font-semibold text-success">
                      <CheckCircle2 className="h-4 w-4" /> {t('join.alreadyMember')}
                    </div>
                    <Button size="lg" className="w-full" onClick={() => navigate(`/khatmas/${data.khatmaId}`)} icon={<Link2 className="h-4 w-4" />}>
                      {t('join.openBtn')}
                    </Button>
                  </div>
                ) : (
                  <div className="mt-6 space-y-3">
                    <Button size="lg" className="w-full" loading={joining} onClick={() => void join()} icon={<UserPlus className="h-4 w-4" />}>
                      {joining ? t('join.joining') : t('join.joinBtn')}
                    </Button>
                    <Link
                      to="/dashboard"
                      className="block text-center text-sm font-semibold text-muted transition-colors hover:text-brand"
                    >
                      {t('join.goDashboard')}
                    </Link>
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface-2/40 px-3 py-3 text-center">
      <span className="mx-auto mb-1.5 grid h-8 w-8 place-items-center rounded-lg bg-brand/10 text-brand">{icon}</span>
      <p className="text-[11px] text-muted">{label}</p>
      <p className="mt-0.5 truncate text-sm font-bold text-ink">{value}</p>
    </div>
  );
}
