import {
  BookMarked,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Crown,
  Flame,
  Layers,
  Lock,
  Sparkles,
  Star,
  Sunrise,
  Trophy,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { AchievementState } from '../lib/types';
import { useI18n } from '../i18n';
import { cn, fmtDate, fmtNum } from '../lib/format';

export const ACHIEVEMENT_ICON: Record<string, LucideIcon> = {
  first_khatma: BookOpen,
  group_founder: Users,
  first_part: CheckCircle2,
  parts_10: Layers,
  parts_25: Layers,
  parts_50: Star,
  parts_100: Crown,
  pages_100: BookMarked,
  pages_604: BookOpen,
  pages_2000: Trophy,
  first_complete: Sparkles,
  khatmas_3: CalendarCheck,
  streak_3: Flame,
  streak_7: Sunrise,
  streak_30: Crown,
};

export function AchievementCard({ state }: { state: AchievementState }) {
  const { t, lang } = useI18n();
  const Icon = ACHIEVEMENT_ICON[state.code] || Trophy;
  const unlocked = !!state.unlockedAt;
  return (
    <div
      className={cn(
        'relative flex items-start gap-4 rounded-2xl border p-4 transition-all duration-300',
        unlocked
          ? 'border-gold/35 bg-gradient-to-br from-gold-soft/80 to-surface shadow-soft'
          : 'border-line bg-surface-2/30 opacity-80'
      )}
    >
      <span
        className={cn(
          'grid h-12 w-12 shrink-0 place-items-center rounded-2xl',
          unlocked ? 'bg-gold/15 text-gold shadow-gold' : 'bg-surface-2 text-muted/50'
        )}
      >
        {unlocked ? <Icon className="h-6 w-6" /> : <Lock className="h-5 w-5" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <h4 className={cn('font-display text-lg font-bold leading-snug', unlocked ? 'text-ink' : 'text-muted')}>
            {t(`ach.${state.code}.title`)}
          </h4>
          {unlocked && <span className="mt-1 shrink-0 text-gold">✦</span>}
        </div>
        <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{t(`ach.${state.code}.desc`)}</p>
        <p className={cn('mt-2 text-[11px] font-semibold', unlocked ? 'text-gold' : 'text-muted/70')}>
          {unlocked
            ? t('profile.unlockedOn', { date: fmtDate(state.unlockedAt as string, lang, { year: 'numeric' }) })
            : t('profile.locked')}
        </p>
      </div>
      {unlocked && (
        <span className="absolute end-3 top-3 hidden text-[10px] font-bold text-gold/80 sm:block">
          {fmtNum(100, lang)}٪
        </span>
      )}
    </div>
  );
}
