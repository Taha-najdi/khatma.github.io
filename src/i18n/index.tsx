import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ar, type TranslationKey } from './ar';
import { en } from './en';
import { fr } from './fr';
import type { Lang } from '../lib/types';

export type { TranslationKey };
export type TranslateParams = Record<string, string | number>;
export type Translate = (key: string, params?: TranslateParams) => string;

const DICTS: Record<Lang, Record<string, string>> = { ar, en, fr };
const LANGS: Lang[] = ['ar', 'fr', 'en'];
const STORAGE_KEY = 'khatma.lang';

function interpolate(template: string, params?: TranslateParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const v = params[key];
    return v === undefined || v === null ? match : String(v);
  });
}

/** Translate without React context (for helpers outside components). */
export function tFor(lang: Lang, key: string, params?: TranslateParams): string {
  const dict = DICTS[lang] || DICTS.ar;
  const template = dict[key] ?? DICTS.en[key] ?? ar[key as TranslationKey] ?? key;
  return interpolate(template, params);
}

export function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && (LANGS as string[]).includes(value);
}

function readInitialLang(): Lang {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isLang(stored)) return stored;
  } catch {
    /* ignore */
  }
  if (typeof navigator !== 'undefined') {
    const nav = (navigator.language || '').toLowerCase();
    if (nav.startsWith('fr')) return 'fr';
    if (nav.startsWith('en')) return 'en';
  }
  return 'ar';
}

function applyLang(lang: Lang): void {
  const html = document.documentElement;
  html.lang = lang;
  html.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

interface I18nValue {
  lang: Lang;
  dir: 'rtl' | 'ltr';
  isRtl: boolean;
  t: Translate;
  setLang: (lang: Lang, opts?: { persist?: boolean }) => void;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => readInitialLang());

  useEffect(() => {
    applyLang(lang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* ignore */
    }
  }, [lang]);

  const setLang = useCallback((next: Lang, opts: { persist?: boolean } = {}) => {
    if (!isLang(next)) return;
    if (opts.persist === false) {
      // Still apply & remember locally; used when adopting a profile preference.
      setLangState(next);
      return;
    }
    setLangState(next);
  }, []);

  const t = useCallback<Translate>((key, params) => tFor(lang, key, params), [lang]);

  const value = useMemo<I18nValue>(
    () => ({ lang, dir: lang === 'ar' ? 'rtl' : 'ltr', isRtl: lang === 'ar', t, setLang }),
    [lang, t, setLang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
