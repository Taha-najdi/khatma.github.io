import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellRing, Check, CheckCheck, ChevronLeft } from 'lucide-react';
import { useI18n } from '../i18n';
import { useNotifications } from '../context/NotificationContext';
import { useToast } from '../context/ToastContext';
import { describeNotification } from '../lib/notify';
import { cn, fmtRelative } from '../lib/format';
import { EmptyState, SectionTitle, Skeleton } from '../components/ui/Basics';
import { Button } from '../components/ui/Button';

function notificationIcon(type: string) {
  if (type === 'daily_reminder') return BellRing;
  if (type === 'khatma_completed' || type === 'part_completed') return CheckCheck;
  return Bell;
}

export default function Notifications() {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const toast = useToast();
  const { items, unread, loading, refresh, markRead, markAllRead } = useNotifications();

  useEffect(() => {
    document.title = `${t('notifications.title')} · ${t('common.appName')}`;
  }, [t]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const open = async (id: string, link: string | null) => {
    const target = items.find((it) => it.id === id);
    if (target && !target.readAt) void markRead(id);
    if (link) navigate(link);
  };

  const markAll = async () => {
    try {
      await markAllRead();
      toast.success(t('notifications.allRead'));
    } catch {
      toast.error(t('common.error'));
      void refresh();
    }
  };

  return (
    <div className="page-enter space-y-6">
      <SectionTitle
        eyebrow={t('nav.notifications')}
        title={t('notifications.title')}
        sub={unread > 0 ? t('notifications.unread', { n: unread }) : undefined}
        action={
          <Button variant="secondary" onClick={() => void markAll()} disabled={unread === 0} icon={<CheckCheck className="h-4 w-4" />}>
            {t('notifications.markAll')}
          </Button>
        }
      />

      {loading && items.length === 0 ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 !rounded-2xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="card">
          <EmptyState icon={<Bell className="h-7 w-7" />} title={t('notifications.emptyTitle')} description={t('notifications.emptyDesc')} />
        </div>
      ) : (
        <ul className="space-y-2.5">
          {items.map((n) => {
            const text = describeNotification(n, t, lang);
            const Icon = notificationIcon(n.type);
            const unreadItem = !n.readAt;
            return (
              <li key={n.id}>
                <div
                  className={cn(
                    'card flex items-center gap-3.5 p-4 transition-all sm:gap-4 sm:p-5',
                    unreadItem ? 'border-brand/35 bg-brand/[0.045]' : 'opacity-90'
                  )}
                >
                  <span
                    className={cn(
                      'grid h-11 w-11 shrink-0 place-items-center rounded-xl',
                      unreadItem ? 'bg-brand text-white dark:text-brand-900' : 'bg-surface-2 text-muted'
                    )}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <button
                    type="button"
                    onClick={() => void open(n.id, text.link)}
                    className="min-w-0 flex-1 text-start"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <p className={cn('text-sm text-ink', unreadItem ? 'font-bold' : 'font-semibold')}>{text.title}</p>
                      {unreadItem && <span className="h-2 w-2 rounded-full bg-gold" aria-hidden />}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-muted">{text.body}</p>
                    <p className="mt-1.5 text-[11px] text-muted/80">{fmtRelative(n.createdAt, lang)}</p>
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    {unreadItem && (
                      <button
                        type="button"
                        onClick={() => void markRead(n.id)}
                        aria-label={t('common.done')}
                        title={t('common.done')}
                        className="grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-brand"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                    )}
                    {n.link && (
                      <button
                        type="button"
                        onClick={() => void open(n.id, text.link)}
                        aria-label={t('common.open')}
                        className="grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-brand"
                      >
                        <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
