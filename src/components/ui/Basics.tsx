import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn, initials, avatarClass } from '../../lib/format';
import type { AvatarColor, DivisionMode, KhatmaType, KhatmaStatusLike } from '../../lib/types';
import { useI18n } from '../../i18n';

/* ───────────────────────── Logo ───────────────────────── */

export function LogoMark({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={cn('shrink-0 drop-shadow-sm', className)}
      role="img"
      aria-label="KHATMA"
    >
      <defs>
        <linearGradient id="kt-logo-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" style={{ stopColor: 'rgb(var(--c-brand-700))' }} />
          <stop offset="100%" style={{ stopColor: 'rgb(var(--c-brand-900))' }} />
        </linearGradient>
        <linearGradient id="kt-logo-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ecd08e" />
          <stop offset="100%" stopColor="#b98a2f" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="17" fill="url(#kt-logo-bg)" />
      <g fill="none" stroke="url(#kt-logo-gold)" strokeWidth="2.2" strokeLinejoin="round">
        <rect x="15" y="15" width="34" height="34" rx="5" />
        <rect x="15" y="15" width="34" height="34" rx="5" transform="rotate(45 32 32)" />
      </g>
      <path d="M39 23.2a9 9 0 1 0 0 17.6 11 11 0 0 1 0-17.6z" fill="#f6ecd2" />
      <circle cx="41.5" cy="32" r="2" fill="#e2bd6d" />
    </svg>
  );
}

export function Logo({ compact = false, light = false }: { compact?: boolean; light?: boolean }) {
  const { t } = useI18n();
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={38} />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span
            className={cn(
              'font-display text-[22px] font-bold tracking-tight',
              light ? 'text-[#f6f1e2]' : 'text-ink'
            )}
          >
            {t('common.appName')}
          </span>
          {!light && <span className="mt-1 hidden text-[10px] font-medium tracking-wide text-muted sm:block">خَتمة · Quran Khatma</span>}
        </span>
      )}
    </span>
  );
}

/* ───────────────────────── Spinner / Loaders ───────────────────────── */

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('h-5 w-5 animate-spin text-brand', className)} aria-hidden />;
}

export function PageLoader({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-muted">
      <Spinner className="h-7 w-7" />
      <p className="text-sm">{label || t('common.loading')}</p>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} aria-hidden />;
}

/* ───────────────────────── Avatar ───────────────────────── */

export function Avatar({
  name,
  color,
  size = 'md',
  className,
}: {
  name: string;
  color?: AvatarColor | string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const sizes = {
    xs: 'h-7 w-7 text-[10px]',
    sm: 'h-9 w-9 text-xs',
    md: 'h-11 w-11 text-sm',
    lg: 'h-14 w-14 text-base',
    xl: 'h-20 w-20 text-2xl',
  } as const;
  return (
    <span
      className={cn(
        'inline-grid shrink-0 select-none place-items-center rounded-full font-bold uppercase shadow-inner ring-2 ring-white/10',
        sizes[size],
        avatarClass(color),
        className
      )}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

/* ───────────────────────── Progress ───────────────────────── */

export function ProgressBar({
  value,
  className,
  barClassName,
}: {
  value: number;
  className?: string;
  barClassName?: string;
}) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div
      className={cn('h-2 w-full overflow-hidden rounded-full bg-surface-2', className)}
      role="progressbar"
      aria-valuenow={Math.round(v)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn('h-full rounded-full bg-gradient-to-r from-brand-600 to-brand transition-[width] duration-700', barClassName)}
        style={{ width: `${v}%` }}
      />
    </div>
  );
}

export function ProgressRing({
  value,
  size = 96,
  stroke = 8,
  children,
  className,
  tone = 'brand',
}: {
  value: number;
  size?: number;
  stroke?: number;
  children?: ReactNode;
  className?: string;
  tone?: 'brand' | 'gold';
}) {
  const v = Math.max(0, Math.min(100, value));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (v / 100) * c;
  return (
    <div className={cn('relative inline-grid place-items-center', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className="stroke-surface-2"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          className={tone === 'gold' ? 'stroke-gold transition-all duration-700' : 'stroke-brand transition-all duration-700'}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

/* ───────────────────────── Status pills ───────────────────────── */

export function StatusPill({ status }: { status: KhatmaStatusLike }) {
  const { t } = useI18n();
  const map: Record<KhatmaStatusLike, string> = {
    active: 'bg-success/12 text-success border-success/25',
    completed: 'bg-gold/15 text-gold border-gold/30',
    upcoming: 'bg-brand/10 text-brand border-brand/25',
    ended: 'bg-muted/10 text-muted border-line',
  };
  const labels: Record<KhatmaStatusLike, string> = {
    active: t('khatma.statusActive'),
    completed: t('khatma.statusCompleted'),
    upcoming: t('khatma.statusUpcoming'),
    ended: t('khatma.statusEnded'),
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none',
        map[status]
      )}
    >
      {status === 'active' && <span className="live-dot scale-75" />}
      {status === 'completed' && <span aria-hidden>✦</span>}
      {labels[status]}
    </span>
  );
}

export function TypePill({ type, visibility }: { type: KhatmaType; visibility?: 'private' | 'public' }) {
  const { t } = useI18n();
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="chip !bg-surface-2/80">
        {type === 'group' ? t('khatma.typeGroup') : t('khatma.typePersonal')}
      </span>
      {type === 'group' && visibility && (
        <span className={cn('chip !bg-surface-2/80', visibility === 'public' && '!border-gold/35 !text-gold')}>
          {visibility === 'public' ? t('misc.publicBadge') : t('misc.privateBadge')}
        </span>
      )}
    </span>
  );
}

const MODE_KEY: Record<DivisionMode, string> = {
  daily: 'khatma.modeDailyShort',
  juz: 'khatma.modeJuzShort',
  hizb: 'khatma.modeHizbShort',
  surah: 'khatma.modeSurahShort',
};

export function modeLabel(mode: DivisionMode, t: (k: string, p?: Record<string, string | number>) => string): string {
  return t(MODE_KEY[mode] || 'khatma.modeDailyShort');
}

/* ───────────────────────── Empty state ───────────────────────── */

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-4 py-12 text-center', className)}>
      {icon && (
        <div className="mb-4 grid h-16 w-16 place-items-center rounded-2xl border border-gold/30 bg-gold-soft text-gold">
          {icon}
        </div>
      )}
      <h3 className="font-display text-xl font-bold text-ink">{title}</h3>
      {description && <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">{description}</p>}
      {action && <div className="mt-6 flex flex-wrap items-center justify-center gap-3">{action}</div>}
    </div>
  );
}

/* ───────────────────────── Toggle ───────────────────────── */

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-200 disabled:opacity-50',
        checked ? 'border-brand bg-brand' : 'border-line bg-surface-2'
      )}
    >
      <span
        className={cn(
          'inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200',
          checked ? 'translate-x-6 rtl:-translate-x-6' : 'translate-x-1 rtl:-translate-x-1'
        )}
      />
    </button>
  );
}

/* ───────────────────────── Section heading ───────────────────────── */

export function SectionTitle({
  eyebrow,
  title,
  sub,
  action,
  center,
}: {
  eyebrow?: string;
  title: string;
  sub?: string;
  action?: ReactNode;
  center?: boolean;
}) {
  return (
    <div
      className={cn(
        'mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between',
        center && 'sm:flex-col sm:items-center sm:text-center'
      )}
    >
      <div className={cn('max-w-2xl', center && 'mx-auto')}>
        {eyebrow && <span className="eyebrow mb-2">{eyebrow}</span>}
        <h2 className="font-display text-2xl font-bold leading-tight text-ink sm:text-3xl">{title}</h2>
        {sub && <p className="mt-2 text-sm leading-relaxed text-muted">{sub}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}
