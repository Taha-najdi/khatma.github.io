import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  ChevronDown,
  Globe,
  LogOut,
  Moon,
  Settings,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useNotifications } from '../../context/NotificationContext';
import { useClickOutside } from '../../lib/hooks';
import { cn, fmtRelative } from '../../lib/format';
import { describeNotification } from '../../lib/notify';
import type { Lang } from '../../lib/types';
import { Avatar } from '../ui/Basics';

const LANG_OPTIONS: Array<{ code: Lang; labelKey: string }> = [
  { code: 'ar', labelKey: 'lang.ar' },
  { code: 'fr', labelKey: 'lang.fr' },
  { code: 'en', labelKey: 'lang.en' },
];

export function LanguageMenu({ align = 'end' }: { align?: 'start' | 'end' }) {
  const { lang, setLang, t } = useI18n();
  const { user, updateProfile } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false), open);

  const choose = (code: Lang) => {
    setOpen(false);
    if (code === lang) return;
    setLang(code);
    if (user) {
      updateProfile({ language: code }).catch(() => {
        /* the UI language still applies locally */
      });
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('lang.label')}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-ink/80 transition-colors hover:bg-surface-2 hover:text-ink"
      >
        <Globe className="h-[18px] w-[18px]" />
        <span className="hidden text-[13px] font-semibold sm:inline">{t(`lang.${lang}`)}</span>
        <ChevronDown className={cn('h-3.5 w-3.5 text-muted transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div
          role="menu"
          className={cn(
            'absolute top-full z-50 mt-2 w-44 overflow-hidden rounded-xl border border-line bg-surface p-1.5 shadow-lift animate-scale-in',
            align === 'end' ? 'end-0' : 'start-0'
          )}
        >
          {LANG_OPTIONS.map((opt) => (
            <button
              key={opt.code}
              type="button"
              role="menuitemradio"
              aria-checked={lang === opt.code}
              onClick={() => choose(opt.code)}
              className={cn(
                'flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                lang === opt.code ? 'bg-brand/10 text-brand' : 'text-ink/85 hover:bg-surface-2'
              )}
            >
              <span className={opt.code === 'ar' ? 'font-arabic' : ''}>{t(opt.labelKey)}</span>
              {lang === opt.code && <Check className="h-4 w-4" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ThemeToggle({ variant = 'icon' }: { variant?: 'icon' | 'pill' }) {
  const { isDark, toggle } = useTheme();
  const { t } = useI18n();
  if (variant === 'pill') {
    return (
      <button
        type="button"
        onClick={toggle}
        className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-2 text-[13px] font-semibold text-ink/85 shadow-sm transition-colors hover:border-brand/40 hover:bg-surface-2"
        aria-label={t('theme.label')}
      >
        {isDark ? <Moon className="h-4 w-4 text-gold" /> : <Sun className="h-4 w-4 text-gold" />}
        {isDark ? t('theme.dark') : t('theme.light')}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={isDark ? t('theme.light') : t('theme.dark')}
      title={isDark ? t('theme.light') : t('theme.dark')}
      className="inline-grid h-9 w-9 place-items-center rounded-lg text-ink/80 transition-colors hover:bg-surface-2 hover:text-ink"
    >
      {isDark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
    </button>
  );
}

export function NotificationsBell({ variant = 'icon' }: { variant?: 'icon' | 'sidebar' }) {
  const { items, unread, markRead, markAllRead } = useNotifications();
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false), open);
  const navigate = useNavigate();

  const badge =
    unread > 0 ? (
      <span className="absolute -end-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[10px] font-bold leading-none text-white ring-2 ring-surface">
        {unread > 99 ? '99+' : unread}
      </span>
    ) : null;

  return (
    <div className="relative" ref={ref}>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={open}
          className="group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-ink/80 transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <span className="relative">
            <Bell className="h-[18px] w-[18px]" />
            {badge}
          </span>
          <span className="flex-1 text-start">{t('nav.notifications')}</span>
          {unread > 0 && (
            <span className="rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-bold text-danger">{unread}</span>
          )}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={t('nav.notifications')}
          className="relative inline-grid h-9 w-9 place-items-center rounded-lg text-ink/80 transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <Bell className="h-[18px] w-[18px]" />
          {badge}
        </button>
      )}

      {open && (
        <div
          className={cn(
            'absolute z-50 mt-2 overflow-hidden rounded-2xl border border-line bg-surface shadow-lift animate-scale-in',
            variant === 'sidebar'
              ? 'bottom-0 start-[calc(100%+8px)] w-[min(88vw,360px)]'
              : 'end-0 top-full w-[min(92vw,370px)]'
          )}
        >
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-ink">{t('notifications.title')}</h3>
              {unread > 0 && (
                <span className="rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-bold text-danger">
                  {t('notifications.unread', { n: unread })}
                </span>
              )}
            </div>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand hover:text-brand-600"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                {t('notifications.markAll')}
              </button>
            )}
          </div>
          <div className="max-h-[60vh] overflow-y-auto">
            {items.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-6 py-9 text-center">
                <BellOff className="h-7 w-7 text-muted/60" />
                <p className="text-sm font-semibold text-ink">{t('notifications.emptyTitle')}</p>
                <p className="text-xs leading-relaxed text-muted">{t('notifications.emptyDesc')}</p>
              </div>
            ) : (
              <ul className="divide-y divide-line/70">
                {items.slice(0, 8).map((n) => {
                  const text = describeNotification(n, t, lang);
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => {
                          if (!n.readAt) void markRead(n.id);
                          setOpen(false);
                          navigate(text.link);
                        }}
                        className={cn(
                          'flex w-full items-start gap-3 px-4 py-3 text-start transition-colors hover:bg-surface-2/70',
                          !n.readAt && 'bg-brand/[0.045]'
                        )}
                      >
                        <span
                          className={cn(
                            'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                            n.readAt ? 'bg-transparent' : 'bg-brand'
                          )}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-semibold leading-snug text-ink">{text.title}</span>
                          <span className="mt-0.5 line-clamp-2 block text-xs leading-relaxed text-muted">{text.body}</span>
                          <span className="mt-1 block text-[11px] text-muted/80">{fmtRelative(n.createdAt, lang)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <Link
            to="/notifications"
            onClick={() => setOpen(false)}
            className="block border-t border-line bg-surface-2/50 px-4 py-2.5 text-center text-[13px] font-semibold text-brand hover:bg-surface-2"
          >
            {t('common.viewAll')}
          </Link>
        </div>
      )}
    </div>
  );
}

export function UserMenu() {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false), open);
  const navigate = useNavigate();
  if (!user) return null;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-2 rounded-full p-0.5 transition-shadow hover:ring-2 hover:ring-brand/30"
        aria-label={t('nav.profile')}
      >
        <Avatar name={user.name} color={user.avatarColor} size="sm" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute end-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-lift animate-scale-in"
        >
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-bold text-ink">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <div className="my-1 h-px bg-line" />
          <Link
            to="/profile"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-ink/85 hover:bg-surface-2"
          >
            <UserIcon className="h-4 w-4" /> {t('nav.profile')}
          </Link>
          <Link
            to="/profile#settings"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-ink/85 hover:bg-surface-2"
          >
            <Settings className="h-4 w-4" /> {t('profile.prefsTitle')}
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              setOpen(false);
              await logout();
              navigate('/');
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-danger hover:bg-danger/10"
          >
            <LogOut className="h-4 w-4" /> {t('nav.logout')}
          </button>
        </div>
      )}
    </div>
  );
}
