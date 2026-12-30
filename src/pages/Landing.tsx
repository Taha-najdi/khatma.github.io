import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  BellRing,
  BookMarked,
  BookOpen,
  Check,
  Link2,
  Search,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { cn, fmtNum } from '../lib/format';
import { LANDING_VERSES } from '../data/verses';
import { Logo, LogoMark } from '../components/ui/Basics';
import { LanguageMenu, ThemeToggle } from '../components/layout/Controls';

const FEATURE_ICONS = [BookOpen, Users, BookMarked, ArrowLeft, Link2, Trophy];

export default function Landing() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    document.title = `${t('common.appName')} · ${t('common.tagline')}`;
  }, [t]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const verse = LANDING_VERSES[1];
  const verseSurahName = lang === 'ar' ? verse.fullName : lang === 'fr' ? verse.frenchName : verse.englishName;
  const primaryTo = user ? '/dashboard' : '/register';
  const year = new Date().getFullYear();

  const features = [
    { icon: FEATURE_ICONS[0], title: t('landing.f1Title'), desc: t('landing.f1Desc') },
    { icon: FEATURE_ICONS[1], title: t('landing.f2Title'), desc: t('landing.f2Desc') },
    { icon: FEATURE_ICONS[2], title: t('landing.f3Title'), desc: t('landing.f3Desc') },
    { icon: FEATURE_ICONS[3], title: t('landing.f4Title'), desc: t('landing.f4Desc') },
    { icon: FEATURE_ICONS[4], title: t('landing.f5Title'), desc: t('landing.f5Desc') },
    { icon: FEATURE_ICONS[5], title: t('landing.f6Title'), desc: t('landing.f6Desc') },
  ];

  const steps = [
    { n: 1, title: t('landing.s1Title'), desc: t('landing.s1Desc') },
    { n: 2, title: t('landing.s2Title'), desc: t('landing.s2Desc') },
    { n: 3, title: t('landing.s3Title'), desc: t('landing.s3Desc') },
    { n: 4, title: t('landing.s4Title'), desc: t('landing.s4Desc') },
  ];

  const stats = [
    { value: 114, label: t('landing.statSurahs') },
    { value: 30, label: t('landing.statJuz') },
    { value: 604, label: t('landing.statPages') },
    { value: 6236, label: t('landing.statAyahs') },
  ];

  const quranPoints = [
    t('landing.quranPoint1'),
    t('landing.quranPoint2'),
    t('landing.quranPoint3'),
    t('landing.quranPoint4'),
  ];

  return (
    <div className="min-h-dvh bg-bg">
      {/* ───────────── Header ───────────── */}
      <header
        className={cn(
          'sticky top-0 z-40 border-b transition-all duration-300',
          scrolled
            ? 'border-line/70 bg-bg/90 shadow-[0_8px_30px_-18px_rgb(var(--shadow-color)/0.25)] backdrop-blur-xl'
            : 'border-transparent bg-bg'
        )}
      >
        <div className="container-page flex h-[72px] items-center gap-4">
          <Link to="/" aria-label={t('common.appName')}>
            <Logo />
          </Link>
          <nav className="mx-auto hidden items-center gap-1 lg:flex">
            <a href="#features" className="rounded-lg px-4 py-2 text-sm font-semibold text-ink/75 transition-colors hover:bg-surface-2 hover:text-ink">
              {t('landing.navFeatures')}
            </a>
            <a href="#how" className="rounded-lg px-4 py-2 text-sm font-semibold text-ink/75 transition-colors hover:bg-surface-2 hover:text-ink">
              {t('landing.navHow')}
            </a>
            <a href="#quran" className="rounded-lg px-4 py-2 text-sm font-semibold text-ink/75 transition-colors hover:bg-surface-2 hover:text-ink">
              {t('landing.navQuran')}
            </a>
          </nav>
          <div className="ms-auto flex items-center gap-1 sm:gap-2 lg:ms-0">
            <LanguageMenu />
            <ThemeToggle />
            {user ? (
              <Link
                to="/dashboard"
                className="ms-1 inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white"
              >
                {t('landing.ctaDashboard')}
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="hidden h-10 items-center rounded-xl px-4 text-sm font-semibold text-ink/80 transition-colors hover:bg-surface-2 hover:text-ink sm:inline-flex"
                >
                  {t('nav.login')}
                </Link>
                <Link
                  to="/register"
                  className="ms-0 inline-flex h-10 items-center rounded-xl bg-brand px-3.5 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white sm:ms-1 sm:px-5 sm:text-sm"
                >
                  {t('nav.register')}
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* ───────────── Hero ───────────── */}
      <section className="forest-panel pattern-islamic relative overflow-hidden">
        <div className="pointer-events-none absolute -top-24 start-1/4 h-72 w-72 rounded-full bg-[#d6b060]/10 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 end-0 h-96 w-96 rounded-full bg-brand/20 blur-3xl" />
        <div className="container-page relative grid items-center gap-12 py-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10 lg:py-24">
          <div className="animate-fade-up">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#d6b060]/35 bg-white/[0.06] px-4 py-1.5 text-[12px] font-semibold text-[#ecd698] backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5" />
              {t('landing.eyebrow')}
            </span>
            <h1 className="mt-6 font-display text-[42px] font-bold leading-[1.2] tracking-tight text-[#f7f2e4] sm:text-6xl lg:text-[68px] lg:leading-[1.15]">
              {t('landing.title1')}
              <br />
              <span className="gold-text">{t('landing.titleAccent')}</span>
            </h1>
            <p className="mt-6 max-w-xl text-[15px] leading-8 text-[#f0ece2]/85 sm:text-[17px]">{t('landing.subtitle')}</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to={primaryTo}
                className="inline-flex h-[52px] items-center gap-2 rounded-2xl bg-gradient-to-b from-[#e0bb6b] to-[#b8892f] px-7 text-[15px] font-bold text-[#211603] shadow-gold transition-all hover:brightness-105 active:scale-[0.98]"
              >
                {user ? t('landing.ctaDashboard') : t('landing.ctaStart')}
                <ArrowLeft className="h-4 w-4 ltr:rotate-180" />
              </Link>
              <Link
                to={user ? '/quran' : '/login'}
                className="inline-flex h-[52px] items-center gap-2 rounded-2xl border border-white/25 bg-white/[0.06] px-6 text-[15px] font-semibold text-[#f4f0e4] backdrop-blur-sm transition-colors hover:bg-white/[0.12]"
              >
                {user ? t('landing.ctaDashboard') : t('landing.ctaReader')}
              </Link>
            </div>

            <dl className="mt-12 grid max-w-xl grid-cols-4 gap-4 border-t border-white/10 pt-7">
              {stats.map((s) => (
                <div key={s.label}>
                  <dt className="order-2 mt-1 block text-[11px] font-medium text-[#efe9dc]/70 sm:text-xs">{s.label}</dt>
                  <dd className="font-display text-2xl font-bold text-[#ecd698] sm:text-[32px]">{fmtNum(s.value, lang)}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Decorative mushaf panel */}
          <div className="relative mx-auto w-full max-w-[440px] animate-fade-up [animation-delay:120ms]">
            <div className="absolute -inset-4 rounded-[36px] bg-gradient-to-br from-[#d6b060]/25 via-transparent to-brand/25 blur-2xl" />
            <div className="ornate-frame mushaf-page relative overflow-hidden rounded-[28px] px-6 py-10 text-center sm:px-10 sm:py-12">
              <div className="pointer-events-none absolute inset-3 rounded-[20px] border border-gold/25" />
              <div className="mx-auto mb-6 flex items-center justify-center gap-3">
                <span className="h-px w-10 bg-gold/50" />
                <LogoMark size={30} />
                <span className="h-px w-10 bg-gold/50" />
              </div>
              <p className="quran-text !text-center !text-[26px] !leading-[2.05] sm:!text-[32px]">{verse.text}</p>
              <div className="mx-auto my-6 flex max-w-[220px] items-center gap-3">
                <span className="h-px flex-1 bg-gold/40" />
                <span className="text-gold">✦</span>
                <span className="h-px flex-1 bg-gold/40" />
              </div>
              <p className="font-display text-lg font-bold text-ink">
                {t('landing.verseOf', { name: verseSurahName, n: fmtNum(verse.ayah, lang) })}
              </p>
              <p className="mt-1 text-xs text-muted">
                {lang === 'ar' ? verse.meaning : lang === 'fr' ? verse.frenchName : verse.meaning}
              </p>
            </div>
            <div className="absolute -bottom-5 -start-3 hidden items-center gap-2 rounded-2xl border border-gold/30 bg-surface/95 px-4 py-2.5 text-xs font-bold text-ink shadow-lift backdrop-blur sm:flex">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-gold-soft text-gold">
                <BookOpen className="h-4 w-4" />
              </span>
              {t('landing.quranEyebrow')} · {fmtNum(604, lang)} {t('landing.statPages')}
            </div>
          </div>
        </div>
        <div className="gold-line" />
      </section>

      {/* ───────────── Features ───────────── */}
      <section id="features" className="scroll-mt-24 py-16 sm:py-24">
        <div className="container-page">
          <div className="mx-auto mb-12 max-w-2xl text-center">
            <span className="eyebrow mb-3">{t('landing.featuresEyebrow')}</span>
            <h2 className="font-display text-3xl font-bold leading-tight text-ink sm:text-[42px]">{t('landing.featuresTitle')}</h2>
            <p className="mt-4 text-[15px] leading-8 text-muted">{t('landing.featuresSub')}</p>
          </div>
          <div className="stagger grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <article key={f.title} className="card card-hover group p-6 sm:p-7">
                <div className="mb-5 grid h-12 w-12 place-items-center rounded-2xl border border-gold/25 bg-gold-soft text-gold transition-transform duration-300 group-hover:scale-105">
                  <f.icon className="h-[22px] w-[22px]" />
                </div>
                <h3 className="font-display text-[22px] font-bold leading-snug text-ink">{f.title}</h3>
                <p className="mt-2.5 text-sm leading-7 text-muted">{f.desc}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ───────────── How it works ───────────── */}
      <section id="how" className="scroll-mt-24 border-y border-line bg-surface/60 py-16 sm:py-24">
        <div className="container-page">
          <div className="mx-auto mb-12 max-w-2xl text-center">
            <span className="eyebrow mb-3">{t('landing.howEyebrow')}</span>
            <h2 className="font-display text-3xl font-bold leading-tight text-ink sm:text-[42px]">{t('landing.howTitle')}</h2>
          </div>
          <ol className="relative grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
            <span className="pointer-events-none absolute inset-x-10 top-7 hidden h-px bg-gradient-to-r from-transparent via-gold/40 to-transparent lg:block" />
            {steps.map((s) => (
              <li key={s.n} className="relative text-center">
                <div className="relative mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl border border-gold/40 bg-surface font-display text-2xl font-bold text-gold shadow-gold">
                  {fmtNum(s.n, lang)}
                </div>
                <h3 className="font-display text-xl font-bold text-ink">{s.title}</h3>
                <p className="mx-auto mt-2 max-w-[260px] text-sm leading-7 text-muted">{s.desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ───────────── Quran showcase ───────────── */}
      <section id="quran" className="scroll-mt-24 py-16 sm:py-24">
        <div className="container-page">
          <div className="forest-panel pattern-islamic relative overflow-hidden rounded-[32px] px-6 py-10 sm:px-12 sm:py-14 lg:px-16">
            <div className="grid items-center gap-10 lg:grid-cols-2">
              <div>
                <span className="eyebrow !text-[#e2bd6d]">{t('landing.quranEyebrow')}</span>
                <h2 className="mt-3 font-display text-3xl font-bold leading-tight text-[#f7f2e4] sm:text-[40px]">{t('landing.quranTitle')}</h2>
                <p className="mt-4 text-[15px] leading-8 text-[#f0ece2]/85">{t('landing.quranDesc')}</p>
                <ul className="mt-7 space-y-3">
                  {quranPoints.map((p) => (
                    <li key={p} className="flex items-start gap-3 text-sm font-medium text-[#f6f2e8]">
                      <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#d6b060]/20 text-[#ecd698]">
                        <Check className="h-3 w-3" strokeWidth={3} />
                      </span>
                      {p}
                    </li>
                  ))}
                </ul>
                <div className="mt-8 flex flex-wrap gap-3">
                  <Link
                    to={user ? '/quran' : '/login'}
                    className="inline-flex h-12 items-center gap-2 rounded-xl bg-gradient-to-b from-[#e0bb6b] to-[#b8892f] px-6 text-sm font-bold text-[#211603] shadow-gold transition-all hover:brightness-105"
                  >
                    <BookOpen className="h-4 w-4" />
                    {t('landing.quranCta')}
                  </Link>
                  <Link
                    to={user ? '/quran/search' : '/login'}
                    className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/25 bg-white/[0.06] px-5 text-sm font-semibold text-[#f4f0e4] transition-colors hover:bg-white/[0.12]"
                  >
                    <Search className="h-4 w-4" />
                    {t('search.cta')}
                  </Link>
                </div>
              </div>
              <div className="relative">
                <div className="rounded-3xl border border-white/10 bg-white/[0.05] p-3 backdrop-blur-sm">
                  <div className="mushaf-page ornate-frame rounded-2xl px-6 py-8 text-center sm:px-9">
                    <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">
                      {t('landing.footerSource').split(':')[0]}
                    </p>
                    <p className="quran-text !text-center !text-[24px] !leading-[2] sm:!text-[28px]">{verse.text}</p>
                    <p className="mt-4 font-display text-base font-bold text-ink">
                      {t('landing.verseOf', { name: verseSurahName, n: fmtNum(verse.ayah, lang) })}
                    </p>
                  </div>
                </div>
                <div className="absolute -end-2 -top-3 hidden items-center gap-1.5 rounded-full border border-[#d6b060]/40 bg-black/25 px-3.5 py-1.5 text-xs font-bold text-[#ecd698] shadow-lift sm:flex">
                  <BellRing className="h-3.5 w-3.5" />
                  {t('landing.quranPoint4')}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ───────────── CTA ───────────── */}
      <section className="pb-16 sm:pb-24">
        <div className="container-page">
          <div className="relative overflow-hidden rounded-[32px] border border-gold/30 bg-gradient-to-br from-gold-soft via-surface to-surface px-6 py-12 text-center shadow-soft sm:px-12 sm:py-16">
            <div className="pointer-events-none absolute -end-20 -top-20 h-64 w-64 rounded-full bg-gold/15 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 -start-16 h-64 w-64 rounded-full bg-brand/10 blur-3xl" />
            <div className="relative mx-auto max-w-2xl">
              <span className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-brand text-white shadow-lift dark:text-brand-900">
                <BookOpen className="h-6 w-6" />
              </span>
              <h2 className="font-display text-3xl font-bold leading-tight text-ink sm:text-[40px]">{t('landing.ctaTitle')}</h2>
              <p className="mt-3 text-[15px] leading-8 text-muted">{t('landing.ctaDesc')}</p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <Link
                  to={primaryTo}
                  className="inline-flex h-[52px] items-center gap-2 rounded-2xl bg-brand px-7 text-[15px] font-bold text-white shadow-lift transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white"
                >
                  {user ? t('landing.ctaDashboard') : t('landing.ctaButton')}
                  <ArrowLeft className="h-4 w-4 ltr:rotate-180" />
                </Link>
                {!user && (
                  <Link
                    to="/login"
                    className="inline-flex h-[52px] items-center rounded-2xl border border-line bg-surface px-6 text-[15px] font-semibold text-ink transition-colors hover:border-brand/40 hover:bg-surface-2"
                  >
                    {t('nav.login')}
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ───────────── Footer ───────────── */}
      <footer className="border-t border-line bg-surface/60">
        <div className="container-page grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr]">
          <div className="max-w-sm">
            <Logo />
            <p className="mt-4 text-sm leading-7 text-muted">{t('landing.footerAbout')}</p>
            <p className="quran-text mt-5 !text-start !text-[20px] !leading-relaxed !text-ink">{LANDING_VERSES[0].text}</p>
          </div>
          <div>
            <h3 className="mb-4 text-sm font-bold text-ink">{t('landing.footerPlatform')}</h3>
            <ul className="space-y-2.5 text-sm text-muted">
              <li>
                <a href="#features" className="transition-colors hover:text-brand">
                  {t('landing.navFeatures')}
                </a>
              </li>
              <li>
                <a href="#how" className="transition-colors hover:text-brand">
                  {t('landing.navHow')}
                </a>
              </li>
              <li>
                <a href="#quran" className="transition-colors hover:text-brand">
                  {t('landing.navQuran')}
                </a>
              </li>
              <li>
                <Link to={user ? '/explore' : '/login'} className="transition-colors hover:text-brand">
                  {t('nav.explore')}
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h3 className="mb-4 text-sm font-bold text-ink">{t('landing.footerResources')}</h3>
            <ul className="space-y-2.5 text-sm text-muted">
              <li>{t('landing.footerSource')}</li>
              <li>
                <a
                  href="https://quran.com"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="transition-colors hover:text-brand"
                >
                  {t('landing.footerQuranCom')} ↗
                </a>
              </li>
              <li>
                <Link to={user ? '/quran/search' : '/login'} className="transition-colors hover:text-brand">
                  {t('search.cta')}
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-line">
          <div className="container-page flex flex-col items-center justify-between gap-2 py-5 text-center text-xs text-muted sm:flex-row sm:text-start">
            <p>
              © {year} {t('common.appName')}. {t('landing.footerMadeFor')}.
            </p>
            <p className="inline-flex items-center gap-1.5">
              <span className="text-gold">✦</span> {t('common.tagline')}
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
