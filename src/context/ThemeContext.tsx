import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { PALETTES, type Palette, type ThemePref } from '../lib/types';

const STORAGE_KEY = 'khatma.theme';
const PALETTE_KEY = 'khatma.palette';
const PREFS: ThemePref[] = ['light', 'dark', 'system'];

function readInitialPref(): ThemePref {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && (PREFS as string[]).includes(stored)) return stored as ThemePref;
  } catch {
    /* ignore */
  }
  return 'light';
}

function readInitialPalette(): Palette {
  try {
    const stored = localStorage.getItem(PALETTE_KEY);
    if (stored && (PALETTES as readonly string[]).includes(stored)) return stored as Palette;
  } catch {
    /* ignore */
  }
  return 'emerald';
}

function systemDark(): boolean {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

function applyMetaColor(): void {
  try {
    const meta = document.querySelector('meta[name="theme-color"]');
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--c-bg').trim();
    if (meta && raw) meta.setAttribute('content', `rgb(${raw.split(/\s+/).join(', ')})`);
  } catch {
    /* ignore */
  }
}

function applyDark(dark: boolean): void {
  const html = document.documentElement;
  html.classList.toggle('dark', dark);
  applyMetaColor();
}

function applyPalette(palette: Palette): void {
  document.documentElement.dataset.palette = palette;
  applyMetaColor();
}

interface ThemeValue {
  pref: ThemePref;
  isDark: boolean;
  palette: Palette;
  setPref: (pref: ThemePref) => void;
  setPalette: (palette: Palette) => void;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>(() => readInitialPref());
  const [palette, setPaletteState] = useState<Palette>(() => readInitialPalette());
  const [isDark, setIsDark] = useState<boolean>(() => {
    const p = readInitialPref();
    return p === 'dark' || (p === 'system' && systemDark());
  });

  useEffect(() => {
    const compute = () => {
      const dark = pref === 'dark' || (pref === 'system' && systemDark());
      setIsDark(dark);
      applyDark(dark);
    };
    compute();
    try {
      localStorage.setItem(STORAGE_KEY, pref);
    } catch {
      /* ignore */
    }
    if (pref !== 'system') return;
    let mq: MediaQueryList;
    try {
      mq = window.matchMedia('(prefers-color-scheme: dark)');
    } catch {
      return;
    }
    const onChange = () => compute();
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [pref]);

  useEffect(() => {
    applyPalette(palette);
    try {
      localStorage.setItem(PALETTE_KEY, palette);
    } catch {
      /* ignore */
    }
  }, [palette]);

  const setPref = useCallback((next: ThemePref) => {
    if ((PREFS as string[]).includes(next)) setPrefState(next);
  }, []);

  const setPalette = useCallback((next: Palette) => {
    if ((PALETTES as readonly string[]).includes(next)) setPaletteState(next);
  }, []);

  const toggle = useCallback(() => {
    setPrefState((p) => {
      const currentlyDark = p === 'dark' || (p === 'system' && systemDark());
      return currentlyDark ? 'light' : 'dark';
    });
  }, []);

  const value = useMemo<ThemeValue>(
    () => ({ pref, isDark, palette, setPref, setPalette, toggle }),
    [pref, isDark, palette, setPref, setPalette, toggle]
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
