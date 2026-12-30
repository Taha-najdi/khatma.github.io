import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, BookOpen, Check, Sparkles } from 'lucide-react';
import { useI18n } from '../../i18n';
import { LanguageMenu, ThemeToggle } from './Controls';
import { Logo, LogoMark } from '../ui/Basics';
import { LANDING_VERSES } from '../../data/verses';

export default function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  const { t, lang } = useI18n();
  const verse = LANDING_VERSES[1];
  const verseSurahName = lang === 'ar' ? verse.fullName : lang === 'fr' ? verse.frenchName : verse.englishName;
  const bullets = [t('auth.sideFeature1'), t('auth.sideFeature2'), t('auth.sideFeature3')];

  return (
    <div className="grid min-h-dvh bg-bg lg:grid-cols-[1fr_0.9fr]">
      {/* Form column */}
      <div className="flex min-h-dvh flex-col">
        <header className="container-page flex h-[72px] max-w-none items-center justify-between gap-3">
          <Link to="/" aria-label={t('common.appName')}>
            <Logo />
          </Link>
          <div className="flex items-center gap-1">
            <LanguageMenu />
            <ThemeToggle />
          </div>
        </header>
        <main className="flex flex-1 items-center justify-center px-4 pb-12 pt-4 sm:px-6">
          <div className="w-full max-w-[440px] animate-fade-up">
            <h1 className="font-display text-[34px] font-bold leading-tight text-ink sm:text-[40px]">{title}</h1>
            <p className="mt-2 text-[15px] leading-7 text-muted">{subtitle}</p>
            <div className="mt-8">{children}</div>
          </div>
        </main>
        <footer className="px-4 pb-6 text-center text-xs text-muted">
          <Link to="/" className="inline-flex items-center gap-1.5 font-semibold text-muted transition-colors hover:text-brand">
            <ArrowLeft className="h-3.5 w-3.5 ltr:rotate-180" />
            {t('notFound.home')}
          </Link>
        </footer>
      </div>

      {/* Decorative column */}
      <aside className="forest-panel pattern-islamic relative m-3 hidden overflow-hidden rounded-[32px] p-10 lg:flex lg:flex-col xl:p-14">
        <div className="pointer-events-none absolute -top-20 end-0 h-72 w-72 rounded-full bg-[#d6b060]/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 start-0 h-80 w-80 rounded-full bg-brand/25 blur-3xl" />
        <Link to="/" className="relative inline-flex items-center gap-2.5">
          <LogoMark size={40} />
          <span className="font-display text-2xl font-bold text-[#f6f1e2]">{t('common.appName')}</span>
        </Link>
        <div className="relative flex flex-1 flex-col justify-center py-10">
          <span className="eyebrow !text-[#e2bd6d]">
            <Sparkles className="h-3.5 w-3.5" /> {t('common.tagline')}
          </span>
          <div className="ornate-frame mushaf-page mt-6 max-w-md rounded-3xl px-7 py-8 !text-center">
            <p className="quran-text !text-center !text-[27px] !leading-[2.05]">{verse.text}</p>
            <p className="mt-4 font-display text-base font-bold text-ink">
              {t('landing.verseOf', { name: verseSurahName, n: verse.ayah.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-GB') })}
            </p>
          </div>
          <ul className="mt-9 space-y-3.5">
            {bullets.map((b) => (
              <li key={b} className="flex items-start gap-3 text-sm leading-7 text-[#f2eee4]/90">
                <span className="mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#d6b060]/20 text-[#ecd698]">
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
                {b}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative inline-flex items-center gap-2 text-xs text-[#efe9dc]/65">
          <BookOpen className="h-4 w-4" /> {t('landing.quranPoint3')}
        </p>
      </aside>
    </div>
  );
}
