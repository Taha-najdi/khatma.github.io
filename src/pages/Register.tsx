import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import AuthLayout from '../components/layout/AuthLayout';
import AuthOptions from '../components/auth/AuthOptions';
import { Button } from '../components/ui/Button';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { errorCode } from '../lib/errors';

export default function Register() {
  const { t, lang } = useI18n();
  const { register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/dashboard';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [needsConfirm, setNeedsConfirm] = useState(false);

  useEffect(() => {
    document.title = `${t('auth.registerTitle')} · ${t('common.appName')}`;
  }, [t]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError(t('auth.validationName'));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setError(t('auth.validationEmail'));
      return;
    }
    if (password.length < 8) {
      setError(t('auth.validationPassword'));
      return;
    }
    if (password !== confirm) {
      setError(t('auth.validationMismatch'));
      return;
    }
    setSubmitting(true);
    try {
      const result = await register({ name: name.trim(), email: email.trim(), password, language: lang });
      if (result.needsEmailConfirmation) {
        setNeedsConfirm(true);
        return;
      }
      toast.success(t('dash.welcome', { name: name.trim() }));
      navigate(from, { replace: true });
    } catch (err) {
      const code = errorCode(err);
      setError(t(`error.${code}`));
    } finally {
      setSubmitting(false);
    }
  };

  if (needsConfirm) {
    return (
      <AuthLayout title={t('auth.confirmEmailTitle')} subtitle={t('auth.confirmEmailBody')}>
        <div className="card flex flex-col items-center gap-4 p-8 text-center">
          <span className="grid h-16 w-16 place-items-center rounded-2xl border border-gold/30 bg-gold-soft text-gold">
            <CheckCircle2 className="h-8 w-8" />
          </span>
          <p className="text-sm leading-7 text-muted">
            <span dir="ltr" className="font-semibold text-ink">
              {email}
            </span>
          </p>
          <Link to="/login" className="link text-sm">
            {t('auth.backToLogin')}
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t('auth.registerTitle')} subtitle={t('auth.registerSub')}>
      <AuthOptions next={from} />
      <form onSubmit={submit} className="space-y-4" noValidate>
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
          <label htmlFor="reg-name" className="label-base">
            {t('auth.name')}
          </label>
          <div className="relative">
            <User className="pointer-events-none absolute start-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
            <input
              id="reg-name"
              type="text"
              autoComplete="name"
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('auth.namePlaceholder')}
              className="input-base !ps-11"
            />
          </div>
        </div>
        <div>
          <label htmlFor="reg-email" className="label-base">
            {t('auth.email')}
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute start-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
            <input
              id="reg-email"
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
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="reg-password" className="label-base">
              {t('auth.password')}
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute start-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
              <input
                id="reg-password"
                type={show ? 'text' : 'password'}
                autoComplete="new-password"
                required
                dir="ltr"
                minLength={8}
                maxLength={72}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('auth.passwordPlaceholder')}
                className="input-base !ps-10 !pe-10 text-start"
              />
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                aria-label={show ? t('auth.hidePassword') : t('auth.showPassword')}
                className="absolute end-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
              >
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div>
            <label htmlFor="reg-confirm" className="label-base">
              {t('auth.confirmPassword')}
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute start-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
              <input
                id="reg-confirm"
                type={show ? 'text' : 'password'}
                autoComplete="new-password"
                required
                dir="ltr"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder={t('auth.confirmPasswordPlaceholder')}
                className="input-base !ps-10 text-start"
              />
            </div>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-muted">{t('auth.validationPassword')}</p>
        <Button type="submit" size="lg" loading={submitting} className="!mt-6 w-full">
          {submitting ? t('auth.registering') : t('auth.registerBtn')}
        </Button>
        <p className="text-center text-sm text-muted">
          {t('auth.haveAccount')}{' '}
          <Link to="/login" state={location.state} className="link">
            {t('auth.goLogin')}
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
