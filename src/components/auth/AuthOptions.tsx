import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, UserRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorCode } from '../../lib/errors';
import { useI18n } from '../../i18n';
import { Button } from '../ui/Button';

const OAUTH_ERRORS = new Set([
  'google_not_configured',
  'google_cancelled',
  'google_state',
  'google_email_unverified',
  'google_failed',
]);

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 48 48" className="h-[18px] w-[18px] shrink-0" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
      />
      <path
        fill="#FF3D00"
        d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
      />
    </svg>
  );
}

/**
 * Alternate ways to enter the app: Google sign-in and guest access.
 * Shown on both Login and Register above the email form.
 */
export default function AuthOptions({ next }: { next: string }) {
  const { t } = useI18n();
  const { startGoogle, continueAsGuest, providers } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const errorParam = new URLSearchParams(location.search).get('error');
  const initialError = errorParam ? (OAUTH_ERRORS.has(errorParam) ? errorParam : 'google_failed') : null;

  const [googleReady, setGoogleReady] = useState<boolean | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError ? t(`error.${initialError}`) : null);

  useEffect(() => {
    let cancelled = false;
    providers()
      .then((p) => {
        if (!cancelled) setGoogleReady(!!p.google);
      })
      .catch(() => {
        if (!cancelled) setGoogleReady(false);
      });
    return () => {
      cancelled = true;
    };
  }, [providers]);

  const handleGoogle = async () => {
    if (googleLoading || guestLoading) return;
    setError(null);
    // Never navigate to /api/auth/google unless the server has confirmed Google
    // is available. If the first provider check is still pending, re-check now;
    // an unconfigured server must show the inline message, not a raw JSON page.
    let ready = googleReady;
    if (ready === null) {
      try {
        const p = await providers();
        ready = !!p.google;
      } catch {
        ready = false;
      }
      setGoogleReady(ready);
    }
    if (ready !== true) {
      setError(t('auth.googleUnavailable'));
      return;
    }
    setGoogleLoading(true);
    try {
      await startGoogle(next);
    } catch (err) {
      const code = errorCode(err);
      setError(t(`error.${code}`));
      setGoogleLoading(false);
    }
  };

  const handleGuest = async () => {
    if (googleLoading || guestLoading) return;
    setError(null);
    setGuestLoading(true);
    try {
      await continueAsGuest();
      toast.success(t('auth.guestWelcome'));
      navigate(next || '/dashboard', { replace: true });
    } catch (err) {
      const code = errorCode(err);
      setError(t(`error.${code}`));
      setGuestLoading(false);
    }
  };

  return (
    <div className="mb-6" data-testid="auth-options">
      {error && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger/[0.07] px-4 py-3 text-sm font-medium text-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      <div className="space-y-3">
        <button
          type="button"
          data-testid="google-btn"
          onClick={() => void handleGoogle()}
          disabled={googleLoading || guestLoading}
          className="inline-flex h-[52px] w-full items-center justify-center gap-3 rounded-2xl border border-line bg-surface px-5 text-[15px] font-semibold text-ink shadow-sm transition-all duration-200 hover:border-brand/40 hover:bg-surface-2 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-60"
        >
          {googleLoading ? (
            <span
              className="h-[18px] w-[18px] shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
              aria-hidden
            />
          ) : (
            <GoogleGlyph />
          )}
          <span>{t('auth.googleBtn')}</span>
        </button>
        <Button
          type="button"
          variant="secondary"
          size="lg"
          data-testid="guest-btn"
          loading={guestLoading}
          disabled={googleLoading}
          onClick={() => void handleGuest()}
          className="w-full !rounded-2xl"
          icon={<UserRound className="h-[18px] w-[18px]" />}
        >
          {t('auth.guestBtn')}
        </Button>
      </div>
      <p className="mt-2.5 px-1 text-center text-xs leading-6 text-muted">{t('auth.guestHint')}</p>
      <div className="mt-5 flex items-center gap-3">
        <span className="h-px flex-1 bg-line" />
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{t('auth.orDivider')}</span>
        <span className="h-px flex-1 bg-line" />
      </div>
    </div>
  );
}
