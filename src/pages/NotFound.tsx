import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Compass, Home } from 'lucide-react';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { LogoMark } from '../components/ui/Basics';

export default function NotFound() {
  const { t } = useI18n();
  const { user } = useAuth();

  useEffect(() => {
    document.title = `${t('notFound.title')} · ${t('common.appName')}`;
  }, [t]);

  return (
    <div className="grid min-h-dvh place-items-center bg-bg px-4 py-12">
      <div className="w-full max-w-lg animate-fade-up text-center">
        <LogoMark size={64} className="mx-auto" />
        <p className="gold-text mt-6 font-display text-[96px] font-bold leading-none">{t('notFound.code')}</p>
        <h1 className="mt-3 font-display text-3xl font-bold text-ink sm:text-4xl">{t('notFound.title')}</h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-7 text-muted">{t('notFound.desc')}</p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/"
            className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white"
          >
            <Home className="h-4 w-4" /> {t('notFound.home')}
          </Link>
          {user && (
            <>
              <Link
                to="/dashboard"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-line bg-surface px-5 text-sm font-semibold text-ink transition-colors hover:bg-surface-2"
              >
                <Compass className="h-4 w-4" /> {t('notFound.dashboard')}
              </Link>
              <Link
                to="/quran"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-line bg-surface px-5 text-sm font-semibold text-ink transition-colors hover:bg-surface-2"
              >
                <BookOpen className="h-4 w-4" /> {t('nav.quran')}
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
