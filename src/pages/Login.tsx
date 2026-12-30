import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import AuthLayout from '../components/layout/AuthLayout';
import AuthOptions from '../components/auth/AuthOptions';
import { Button } from '../components/ui/Button';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { errorCode } from '../lib/errors';

export default function Login() {
  const { t } = useI18n();
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    document.title = `${t('auth.loginTitle')} · ${t('common.appName')}`;
  }, [t]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setError(t('auth.validationEmail'));
      return;
    }
    if (!password) {
      setError(t('auth.validationPassword'));
      return;
    }
    setSubmitting(true);
    try {
      const profile = await login(email, password);
      toast.success(t('dash.welcome', { name: profile.name }));
      navigate(from, { replace: true });
    } catch (err) {
      const code = errorCode(err);
      setError(t(`error.${code}`));
      toast.error(t(`error.${code}`));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout title={t('auth.loginTitle')} subtitle={t('auth.loginSub')}>
      <AuthOptions next={from} />
      <form onSubmit={submit} className="space-y-5" noValidate>
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger/[0.07] px-4 py-3 text-sm font-medium text-danger"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <div>
          <label htmlFor="login-email" className="label-base">
            {t('auth.email')}
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute start-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t('auth.emailPlaceholder')}
              className="input-base !ps-11 text-start"
            />
          </div>
        </div>
        <div>
          <label htmlFor="login-password" className="label-base">
            {t('auth.password')}
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute start-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
            <input
              id="login-password"
              type={show ? 'text' : 'password'}
              autoComplete="current-password"
              required
              dir="ltr"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('auth.passwordPlaceholder')}
              className="input-base !ps-11 !pe-12 text-start"
            />
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              aria-label={show ? t('auth.hidePassword') : t('auth.showPassword')}
              className="absolute end-3 top-1/2 -translate-y-1/2 rounded-lg p-2 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            >
              {show ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
            </button>
          </div>
        </div>
        <Button type="submit" size="lg" loading={submitting} className="w-full">
          {submitting ? t('auth.loggingIn') : t('auth.loginBtn')}
        </Button>
        <p className="text-center text-sm text-muted">
          {t('auth.noAccount')}{' '}
          <Link to="/register" state={location.state} className="link">
            {t('auth.goRegister')}
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
