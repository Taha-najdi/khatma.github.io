import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BookMarked,
  BookOpen,
  CalendarDays,
  Check,
  Eye,
  Globe,
  Grid3X3,
  Layers,
  Loader2,
  Lock,
  Sparkles,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { backend } from '../lib/backendIndex';
import { errorCode } from '../lib/errors';
import type { CreateKhatmaInput, DivisionMode, KhatmaType, Visibility } from '../lib/types';
import { DURATION_PRESETS, MAX_DURATION_DAYS, TOTAL_PAGES } from '../lib/types';
import { addDaysStr, fmtDate, fmtNum, pluralDaysLabel, todayStr } from '../lib/format';
import { buildPartsClient, expectedEndDate, partLabel, partPages, partsForDay } from '../lib/quran';
import { cn } from '../lib/format';
import { Button } from '../components/ui/Button';

type Preset = 7 | 15 | 30 | 60 | 'custom';

const MODES: Array<{ id: DivisionMode; titleKey: string; descKey: string; icon: typeof BookOpen }> = [
  { id: 'daily', titleKey: 'khatma.modeDaily', descKey: 'create.modeDailyDesc', icon: BookOpen },
  { id: 'juz', titleKey: 'khatma.modeJuz', descKey: 'create.modeJuzDesc', icon: Layers },
  { id: 'hizb', titleKey: 'khatma.modeHizb', descKey: 'create.modeHizbDesc', icon: Grid3X3 },
  { id: 'surah', titleKey: 'khatma.modeSurah', descKey: 'create.modeSurahDesc', icon: BookMarked },
];

export default function CreateKhatma() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [type, setType] = useState<KhatmaType>('personal');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [preset, setPreset] = useState<Preset>(30);
  const [customDays, setCustomDays] = useState('');
  const [startDate, setStartDate] = useState(todayStr());
  const [mode, setMode] = useState<DivisionMode>('daily');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    document.title = `${t('create.title')} · ${t('common.appName')}`;
  }, [t]);

  const today = todayStr();
  const minDate = addDaysStr(today, -366);
  const maxDate = addDaysStr(today, 366);

  const effectiveDays = preset === 'custom' ? Number(customDays) : preset;
  const daysValid = Number.isInteger(effectiveDays) && effectiveDays >= 1 && effectiveDays <= MAX_DURATION_DAYS;
  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(startDate) && startDate >= minDate && startDate <= maxDate;
  const effectiveMode: DivisionMode = type === 'group' && mode === 'daily' ? 'juz' : mode;

  const plan = useMemo(() => {
    if (!daysValid) return null;
    const parts = buildPartsClient(effectiveMode, effectiveDays);
    const firstDayParts = partsForDay(parts, effectiveDays, 1);
    return {
      parts,
      firstDayParts,
      firstDayPages: firstDayParts.reduce((s, p) => s + partPages(p), 0),
      avgPerDay: Math.round((TOTAL_PAGES / effectiveDays) * 10) / 10,
    };
  }, [daysValid, effectiveDays, effectiveMode]);

  const selectType = (next: KhatmaType) => {
    setType(next);
    setError(null);
    if (next === 'group' && mode === 'daily') setMode('juz');
    if (next === 'group') setVisibility('private');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = title.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setError(t('create.errTitle'));
      return;
    }
    if (!daysValid) {
      setError(t('create.errDuration'));
      return;
    }
    if (!dateValid) {
      setError(t('create.errDate'));
      return;
    }
    if (type === 'group' && effectiveMode === 'daily') {
      setError(t('create.errDivision'));
      return;
    }
    const input: CreateKhatmaInput = {
      title: trimmed,
      description: description.trim(),
      type,
      visibility: type === 'personal' ? 'private' : visibility,
      durationDays: effectiveDays,
      startDate,
      divisionMode: effectiveMode,
    };
    setSubmitting(true);
    try {
      const detail = await backend.khatmas.create(input);
      toast.success(t('create.success'));
      navigate(`/khatmas/${detail.khatma.id}`, { replace: true });
    } catch (err) {
      const message = t(`error.${errorCode(err)}`);
      setError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page-enter space-y-6">
      <div>
        <Link to="/khatmas" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition-colors hover:text-brand">
          <ArrowLeft className="h-4 w-4 ltr:rotate-180" /> {t('detail.back')}
        </Link>
        <span className="eyebrow mb-2 block">{t('nav.newKhatma')}</span>
        <h1 className="font-display text-3xl font-bold leading-tight text-ink sm:text-4xl">{t('create.title')}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-7 text-muted">{t('create.sub')}</p>
      </div>

      <form onSubmit={submit} className="grid items-start gap-6 lg:grid-cols-[1fr_380px]" noValidate>
        {/* ───────── Form ───────── */}
        <div className="space-y-5">
          {/* Type */}
          <section className="card p-5 sm:p-6">
            <h2 className="mb-3 text-sm font-bold text-ink">{t('create.typeLabel')}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  { id: 'personal', title: t('create.personalTitle'), desc: t('create.personalDesc'), icon: UserIcon },
                  { id: 'group', title: t('create.groupTitle'), desc: t('create.groupDesc'), icon: Users },
                ] as const
              ).map((opt) => {
                const active = type === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => selectType(opt.id)}
                    aria-pressed={active}
                    className={cn(
                      'relative flex items-start gap-3.5 rounded-2xl border-2 p-4 text-start transition-all duration-200',
                      active
                        ? 'border-brand bg-brand/[0.06] shadow-[0_10px_30px_-18px_rgb(var(--c-brand)/0.7)]'
                        : 'border-line bg-surface hover:border-brand/35 hover:bg-surface-2/50'
                    )}
                  >
                    <span
                      className={cn(
                        'grid h-11 w-11 shrink-0 place-items-center rounded-xl transition-colors',
                        active ? 'bg-brand text-white dark:text-brand-900' : 'bg-surface-2 text-muted'
                      )}
                    >
                      <opt.icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-lg font-bold leading-snug text-ink">{opt.title}</span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-muted">{opt.desc}</span>
                    </span>
                    {active && (
                      <span className="absolute end-3 top-3 grid h-5 w-5 place-items-center rounded-full bg-brand text-white dark:text-brand-900">
                        <Check className="h-3 w-3" strokeWidth={3} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Details */}
          <section className="card space-y-5 p-5 sm:p-6">
            <div>
              <label htmlFor="k-title" className="label-base">
                {t('create.titleLabel')} <span className="text-danger">*</span>
              </label>
              <input
                id="k-title"
                type="text"
                required
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('create.titlePlaceholder')}
                className="input-base"
              />
              <p className="mt-1.5 text-end text-[11px] text-muted">{fmtNum(title.length, lang)} / {fmtNum(80, lang)}</p>
            </div>
            <div>
              <label htmlFor="k-desc" className="label-base">
                {t('create.descLabel')}
              </label>
              <textarea
                id="k-desc"
                rows={3}
                maxLength={500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('create.descPlaceholder')}
                className="input-base resize-none"
              />
              <p className="mt-1.5 text-end text-[11px] text-muted">{fmtNum(description.length, lang)} / {fmtNum(500, lang)}</p>
            </div>
          </section>

          {/* Duration + start */}
          <section className="card space-y-5 p-5 sm:p-6">
            <div>
              <h2 className="label-base !mb-2.5">{t('create.durationLabel')}</h2>
              <div className="flex flex-wrap gap-2">
                {DURATION_PRESETS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setPreset(d)}
                    aria-pressed={preset === d}
                    className={cn(
                      'h-11 rounded-xl border-2 px-4 text-sm font-bold transition-all',
                      preset === d
                        ? 'border-brand bg-brand text-white shadow-sm dark:text-brand-900'
                        : 'border-line bg-surface text-ink/80 hover:border-brand/35 hover:bg-surface-2'
                    )}
                  >
                    {pluralDaysLabel(d, lang)}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPreset('custom')}
                  aria-pressed={preset === 'custom'}
                  className={cn(
                    'inline-flex h-11 items-center gap-1.5 rounded-xl border-2 px-4 text-sm font-bold transition-all',
                    preset === 'custom'
                      ? 'border-brand bg-brand text-white shadow-sm dark:text-brand-900'
                      : 'border-line bg-surface text-ink/80 hover:border-brand/35 hover:bg-surface-2'
                  )}
                >
                  <Sparkles className="h-3.5 w-3.5" /> {t('create.custom')}
                </button>
              </div>
              {preset === 'custom' && (
                <div className="mt-4 animate-fade-in">
                  <label htmlFor="k-custom-days" className="label-base">
                    {t('create.customDaysLabel')}
                  </label>
                  <input
                    id="k-custom-days"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={MAX_DURATION_DAYS}
                    value={customDays}
                    onChange={(e) => setCustomDays(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder={t('create.customDaysHint')}
                    className="input-base max-w-[220px]"
                  />
                  <p className="mt-1.5 text-xs text-muted">{t('create.customDaysHint')}</p>
                </div>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="k-start" className="label-base">
                  {t('create.startLabel')}
                </label>
                <div className="relative">
                  <CalendarDays className="pointer-events-none absolute start-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
                  <input
                    id="k-start"
                    type="date"
                    min={minDate}
                    max={maxDate}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="input-base !ps-11"
                  />
                </div>
              </div>
              <div className="flex items-end">
                <div className="w-full rounded-xl border border-line bg-surface-2/50 px-4 py-3 text-sm">
                  <span className="text-muted">{t('khatma.endDate')}: </span>
                  <span className="font-bold text-ink">
                    {daysValid && dateValid ? fmtDate(expectedEndDate(startDate, effectiveDays), lang) : '—'}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Division */}
          <section className="card p-5 sm:p-6">
            <h2 className="label-base !mb-2.5">{t('create.divisionLabel')}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {MODES.map((m) => {
                const disabled = type === 'group' && m.id === 'daily';
                const active = effectiveMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setMode(m.id)}
                    aria-pressed={active}
                    className={cn(
                      'flex items-start gap-3 rounded-2xl border-2 p-4 text-start transition-all duration-200',
                      disabled && 'cursor-not-allowed opacity-45',
                      active && !disabled
                        ? 'border-brand bg-brand/[0.06]'
                        : !disabled && 'border-line bg-surface hover:border-brand/35 hover:bg-surface-2/50'
                    )}
                  >
                    <span
                      className={cn(
                        'grid h-10 w-10 shrink-0 place-items-center rounded-xl',
                        active ? 'bg-brand/12 text-brand' : 'bg-surface-2 text-muted'
                      )}
                    >
                      <m.icon className="h-[18px] w-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="font-bold text-ink">{t(m.titleKey)}</span>
                        {active && !disabled && <Check className="h-4 w-4 text-brand" strokeWidth={3} />}
                      </span>
                      <span className="mt-1 block text-xs leading-relaxed text-muted">{t(m.descKey)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            {type === 'group' && <p className="mt-3 text-xs leading-relaxed text-muted">{t('create.groupOnlyNote')}</p>}
          </section>

          {/* Visibility (group only) */}
          {type === 'group' && (
            <section className="card animate-fade-in p-5 sm:p-6">
              <h2 className="label-base !mb-2.5">{t('create.visibilityLabel')}</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    { id: 'private' as const, title: t('misc.privateBadge'), desc: t('create.visPrivateDesc'), icon: Lock },
                    { id: 'public' as const, title: t('khatma.visPublic'), desc: t('create.visPublicDesc'), icon: Globe },
                  ] as const
                ).map((v) => {
                  const active = visibility === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setVisibility(v.id)}
                      aria-pressed={active}
                      className={cn(
                        'flex items-start gap-3.5 rounded-2xl border-2 p-4 text-start transition-all duration-200',
                        active ? 'border-brand bg-brand/[0.06]' : 'border-line bg-surface hover:border-brand/35 hover:bg-surface-2/50'
                      )}
                    >
                      <span
                        className={cn(
                          'grid h-10 w-10 shrink-0 place-items-center rounded-xl',
                          active ? 'bg-brand/12 text-brand' : 'bg-surface-2 text-muted'
                        )}
                      >
                        <v.icon className="h-[18px] w-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold text-ink">{v.title}</span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-muted">{v.desc}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger/[0.07] px-4 py-3 text-sm font-medium text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-relaxed text-muted">{t('create.summaryNote')}</p>
            <Button type="submit" size="lg" loading={submitting} className="shrink-0 sm:min-w-[200px]">
              {submitting ? t('create.creating') : t('create.createBtn')}
            </Button>
          </div>
        </div>

        {/* ───────── Preview ───────── */}
        <aside className="lg:sticky lg:top-24">
          <div className="forest-panel pattern-islamic relative overflow-hidden rounded-3xl p-6 shadow-lift">
            <div className="pointer-events-none absolute -end-14 -top-14 h-48 w-48 rounded-full bg-[#d6b060]/15 blur-3xl" />
            <div className="relative">
              <span className="eyebrow !text-[#e2bd6d]">
                <Sparkles className="h-3.5 w-3.5" /> {t('create.previewTitle')}
              </span>
              <h3 className="mt-2 break-words font-display text-2xl font-bold leading-snug text-[#f7f2e4]">
                {title.trim() || t('create.titlePlaceholder')}
              </h3>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                <span className="rounded-full border border-white/15 bg-white/[0.07] px-2.5 py-1 text-[#f6f2e8]">
                  {type === 'group' ? t('khatma.typeGroup') : t('khatma.typePersonal')}
                </span>
                <span className="rounded-full border border-white/15 bg-white/[0.07] px-2.5 py-1 text-[#f6f2e8]">
                  {t(`khatma.mode${effectiveMode === 'daily' ? 'Daily' : effectiveMode === 'juz' ? 'Juz' : effectiveMode === 'hizb' ? 'Hizb' : 'Surah'}Short`)}
                </span>
                {type === 'group' && (
                  <span className="rounded-full border border-[#d6b060]/40 bg-[#d6b060]/15 px-2.5 py-1 text-[#ecd698]">
                    {visibility === 'public' ? t('khatma.visPublic') : t('khatma.visPrivate')}
                  </span>
                )}
              </div>

              <dl className="mt-6 space-y-3 border-t border-white/10 pt-5 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[#efe9dc]/75">{t('create.previewParts')}</dt>
                  <dd className="font-bold text-[#f7f2e4]">
                    {plan ? `${fmtNum(plan.parts.length, lang)} ${t('khatma.parts')}` : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[#efe9dc]/75">{t('khatma.days')}</dt>
                  <dd className="font-bold text-[#f7f2e4]">{daysValid ? pluralDaysLabel(effectiveDays, lang) : '—'}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[#efe9dc]/75">{t('create.previewPerDay')}</dt>
                  <dd className="font-bold text-[#ecd698]">
                    {plan ? t('create.previewPagesPerDay', { n: fmtNum(plan.avgPerDay, lang) }) : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[#efe9dc]/75">{t('create.previewStart')}</dt>
                  <dd className="font-bold text-[#f7f2e4]">{dateValid ? fmtDate(startDate, lang) : '—'}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[#efe9dc]/75">{t('create.previewEnd')}</dt>
                  <dd className="font-bold text-[#f7f2e4]">
                    {daysValid && dateValid ? fmtDate(expectedEndDate(startDate, effectiveDays), lang) : '—'}
                  </dd>
                </div>
              </dl>

              {plan && (
                <div className="mt-6 rounded-2xl border border-white/10 bg-black/15 p-4">
                  <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-[#e2bd6d]">{t('create.previewToday')}</p>
                  <div className="space-y-2">
                    {plan.firstDayParts.slice(0, 4).map((p) => (
                      <div key={p.partIndex} className="flex items-center justify-between gap-2 text-[13px]">
                        <span className="font-semibold text-[#f4f0e4]">{partLabel(p, lang, t)}</span>
                        <span className="num text-[#efe9dc]/80">
                          {t('khatma.partRange', { from: fmtNum(p.startPage, lang), to: fmtNum(p.endPage, lang) })}
                        </span>
                      </div>
                    ))}
                    {plan.firstDayParts.length > 4 && (
                      <p className="text-[11px] text-[#efe9dc]/65">
                        +{fmtNum(plan.firstDayParts.length - 4, lang)} {t('khatma.parts')}
                      </p>
                    )}
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3 text-[12px] text-[#efe9dc]/80">
                    <span>{t('detail.todayPages')}</span>
                    <span className="font-bold text-[#ecd698]">{fmtNum(plan.firstDayPages, lang)}</span>
                  </div>
                </div>
              )}

              <div className="mt-6 flex items-center gap-2 text-[11px] leading-relaxed text-[#efe9dc]/65">
                {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BookOpen className="h-3.5 w-3.5" />}
                {t('landing.quranDesc')}
              </div>
            </div>
          </div>
        </aside>
      </form>
    </div>
  );
}
