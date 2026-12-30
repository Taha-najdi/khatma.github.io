import type { Lang, AvatarColor } from './types';

const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function toArabicDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => AR_DIGITS[Number(d)]);
}

export function localeOf(lang: Lang): string {
  return lang === 'ar' ? 'ar-EG' : lang === 'fr' ? 'fr-FR' : 'en-GB';
}

/** Localised number (Arabic-Indic digits in Arabic). */
export function fmtNum(n: number, lang: Lang): string {
  if (!Number.isFinite(n)) return '0';
  try {
    return new Intl.NumberFormat(localeOf(lang)).format(n);
  } catch {
    return lang === 'ar' ? toArabicDigits(n) : String(n);
  }
}

/** Percent value 0..100 rounded. */
export function pct(done: number, total: number): number {
  if (!total) return 0;
  return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
}

/** Parses YYYY-MM-DD as local midnight (avoids UTC off-by-one). */
export function parseDate(dateStr: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr || '');
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(dateStr);
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function todayStr(): string {
  return toDateStr(new Date());
}

export function addDaysStr(dateStr: string, days: number): string {
  const d = parseDate(dateStr);
  d.setDate(d.getDate() + days);
  return toDateStr(d);
}

/** Whole days from date a to date b (can be negative). */
export function daysBetween(a: string, b: string): number {
  const da = parseDate(a);
  const db = parseDate(b);
  const ua = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate());
  const ub = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate());
  return Math.round((ub - ua) / 86400000);
}

export function fmtDate(value: string | Date, lang: Lang, opts: Intl.DateTimeFormatOptions = {}): string {
  const d = typeof value === 'string' ? parseDate(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(localeOf(lang), { day: 'numeric', month: 'long', year: 'numeric', ...opts }).format(d);
  } catch {
    return d.toDateString();
  }
}

export function fmtShortDate(value: string | Date, lang: Lang): string {
  return fmtDate(value, lang, { day: 'numeric', month: 'short' });
}

export function fmtWeekday(value: string | Date, lang: Lang): string {
  const d = typeof value === 'string' ? parseDate(value) : value;
  try {
    return new Intl.DateTimeFormat(localeOf(lang), { weekday: 'short' }).format(d);
  } catch {
    return '';
  }
}

export function fmtHijri(date: Date, lang: Lang): string {
  try {
    const locale = lang === 'ar' ? 'ar-SA-u-ca-islamic-umalqura-nu-arab' : `${lang === 'fr' ? 'fr-FR' : 'en-GB'}-u-ca-islamic-umalqura`;
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
  } catch {
    return '';
  }
}

export function fmtTime(iso: string, lang: Lang): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(localeOf(lang), { hour: 'numeric', minute: '2-digit' }).format(d);
  } catch {
    return '';
  }
}

export function fmtRelative(iso: string, lang: Lang): string {
  const d = new Date(iso);
  const diffSec = Math.round((d.getTime() - Date.now()) / 1000);
  const abs = Math.abs(diffSec);
  const rtf = new Intl.RelativeTimeFormat(localeOf(lang), { numeric: 'auto' });
  if (abs < 45) return rtf.format(Math.round(diffSec), 'second');
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diffSec / 86400), 'day');
  if (abs < 86400 * 365) return rtf.format(Math.round(diffSec / (86400 * 30)), 'month');
  return rtf.format(Math.round(diffSec / (86400 * 365)), 'year');
}

export function initials(name: string): string {
  const parts = (name || '?').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2);
  return (parts[0][0] + parts[1][0]).slice(0, 2);
}

export const AVATAR_STYLES: Record<AvatarColor, string> = {
  emerald: 'bg-emerald-700 text-emerald-50',
  gold: 'bg-amber-600 text-amber-50',
  teal: 'bg-teal-700 text-teal-50',
  plum: 'bg-purple-800 text-purple-50',
  rose: 'bg-rose-700 text-rose-50',
  ocean: 'bg-sky-800 text-sky-50',
  amber: 'bg-orange-700 text-orange-50',
  sage: 'bg-lime-800 text-lime-50',
};

export function avatarClass(color?: string): string {
  return AVATAR_STYLES[(color as AvatarColor) || 'emerald'] || AVATAR_STYLES.emerald;
}

export function avatarSwatch(color: AvatarColor): string {
  return AVATAR_STYLES[color].split(' ')[0];
}

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function pluralPartsLabel(count: number, lang: Lang): string {
  // Simple, grammatical labels without a heavy plural engine.
  if (lang === 'ar') {
    if (count === 1) return 'جزء واحد';
    if (count === 2) return 'جزءان';
    if (count >= 3 && count <= 10) return `${fmtNum(count, lang)} أجزاء`;
    return `${fmtNum(count, lang)} جزءًا`;
  }
  if (lang === 'fr') return `${fmtNum(count, lang)} ${count > 1 ? 'parties' : 'partie'}`;
  return `${fmtNum(count, lang)} ${count === 1 ? 'part' : 'parts'}`;
}

export function pluralPagesLabel(count: number, lang: Lang): string {
  if (lang === 'ar') {
    if (count === 1) return 'صفحة واحدة';
    if (count === 2) return 'صفحتان';
    if (count >= 3 && count <= 10) return `${fmtNum(count, lang)} صفحات`;
    return `${fmtNum(count, lang)} صفحة`;
  }
  if (lang === 'fr') return `${fmtNum(count, lang)} ${count > 1 ? 'pages' : 'page'}`;
  return `${fmtNum(count, lang)} ${count === 1 ? 'page' : 'pages'}`;
}

export function pluralDaysLabel(count: number, lang: Lang): string {
  if (lang === 'ar') {
    if (count === 1) return 'يوم واحد';
    if (count === 2) return 'يومان';
    if (count >= 3 && count <= 10) return `${fmtNum(count, lang)} أيام`;
    return `${fmtNum(count, lang)} يومًا`;
  }
  if (lang === 'fr') return `${fmtNum(count, lang)} ${count > 1 ? 'jours' : 'jour'}`;
  return `${fmtNum(count, lang)} ${count === 1 ? 'day' : 'days'}`;
}
