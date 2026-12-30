import type { DivisionMode, NotificationItem, PartDescriptor } from './types';
import { partLabel } from './quran';
import type { Translate } from '../i18n';

export interface NotificationText {
  title: string;
  body: string;
  link: string;
}

function toDescriptor(raw: unknown): PartDescriptor | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.partIndex !== 'number' || typeof p.kind !== 'string') return null;
  return {
    partIndex: p.partIndex as number,
    kind: p.kind as DivisionMode,
    juzNumber: (p.juzNumber as number | null | undefined) ?? null,
    hizbNumber: (p.hizbNumber as number | null | undefined) ?? null,
    surahNumber: (p.surahNumber as number | null | undefined) ?? null,
    dayNumber: (p.dayNumber as number | null | undefined) ?? null,
    startPage: Number(p.startPage ?? 1),
    endPage: Number(p.endPage ?? 1),
  };
}

/** Builds the localised title/body/link for a notification row. */
export function describeNotification(
  n: NotificationItem,
  t: Translate,
  lang: 'ar' | 'fr' | 'en'
): NotificationText {
  const d = (n.data || {}) as Record<string, unknown>;
  const khatma = String(d.khatmaTitle ?? '');
  const actor = String(d.actorName ?? d.name ?? '');
  const part = toDescriptor(d.part);
  const base = `notifications.notif.${n.type}`;
  const titleKey = `${base}.title`;
  const bodyKey = `${base}.body`;
  let title = t(titleKey);
  if (title === titleKey) {
    title = t('notifications.notif.generic.title');
    const genericBody = t('notifications.notif.generic.body');
    return {
      title,
      body: genericBody,
      link: n.link || (d.khatmaId ? `/khatmas/${d.khatmaId}` : '/notifications'),
    };
  }
  let body = t(bodyKey, {
    actor,
    khatma,
    part: part ? partLabel(part, lang, t) : '',
    body: String(d.body ?? ''),
    name: actor,
  });
  title = t(titleKey, { actor });
  const link = n.link || (d.khatmaId ? `/khatmas/${String(d.khatmaId)}` : '/notifications');
  return { title, body, link };
}
