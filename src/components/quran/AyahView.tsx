import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Bookmark,
  Check,
  Copy,
  Pause,
  Play,
  Volume2,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { cn, fmtNum, toArabicDigits } from '../../lib/format';
import { type Ayah } from '../../lib/quran';
import { useAudio } from '../../context/AudioContext';
import { BASMALA, SURAH_BY_NUMBER, surahLocalName, surahTitle } from '../../data/surahs';

export const ayahKey = (a: { s: number; a: number }) => `${a.s}:${a.a}`;

/**
 * Sequential per-ayah recitation adapter backed by the global AudioProvider.
 * Playback therefore keeps running across page, Surah and route navigation.
 */
export function useAyahPlayer(ayahs: Ayah[], onError?: () => void, onPlayAyah?: (a: Ayah) => void) {
  const audio = useAudio();
  const listRef = useRef(ayahs);
  const onErrorRef = useRef(onError);
  const onPlayRef = useRef(onPlayAyah);
  const errorSigRef = useRef<string | null>(null);
  const notifySigRef = useRef<string>('');
  listRef.current = ayahs;
  onErrorRef.current = onError;
  onPlayRef.current = onPlayAyah;

  const active = audio.status === 'playing' || audio.status === 'loading';
  const playingKey = active && audio.surah != null && audio.ayah != null ? `${audio.surah}:${audio.ayah}` : null;

  // Surface playback errors once per failed track.
  useEffect(() => {
    if (audio.status === 'error') {
      const sig = `${audio.surah}:${audio.ayah}:${audio.reciterId}`;
      if (errorSigRef.current !== sig) {
        errorSigRef.current = sig;
        onErrorRef.current?.();
      }
    } else if (audio.status === 'idle') {
      errorSigRef.current = null;
    }
  }, [audio.status, audio.surah, audio.ayah, audio.reciterId]);

  // Notify when recitation starts or moves to another ayah (e.g. to save last-read position).
  useEffect(() => {
    if (!audio.hasTrack || audio.surah == null || audio.ayah == null) return;
    if (audio.status !== 'playing' && audio.status !== 'loading') return;
    const sig = `${audio.surah}:${audio.ayah}:${audio.reciterId}`;
    if (notifySigRef.current === sig) return;
    notifySigRef.current = sig;
    const cur = listRef.current.find((x) => x.s === audio.surah && x.a === audio.ayah);
    if (cur) onPlayRef.current?.(cur);
  }, [audio.hasTrack, audio.surah, audio.ayah, audio.status, audio.reciterId]);

  const play = useCallback(
    (idx: number) => {
      const a = listRef.current[idx];
      if (a) audio.playAyah(a.s, a.a);
    },
    [audio]
  );

  const toggle = useCallback(
    (idx: number) => {
      const a = listRef.current[idx];
      if (a) audio.toggleAyah(a.s, a.a);
    },
    [audio]
  );

  const stop = useCallback(() => {
    audio.stop();
  }, [audio]);

  return { playingKey, toggle, stop, play };
}

interface AyahCardProps {
  ayah: Ayah;
  /** Index inside the list passed to the player (used for recitation). */
  index?: number;
  playing?: boolean;
  onTogglePlay?: () => void;
  bookmarked?: boolean;
  onToggleBookmark?: () => void;
  onSetLastRead?: () => void;
  isLastRead?: boolean;
  /** Show the surah banner when the ayah starts a surah. */
  showSurahHeader?: boolean;
  compact?: boolean;
}

export function AyahCard({
  ayah,
  playing = false,
  onTogglePlay,
  bookmarked = false,
  onToggleBookmark,
  onSetLastRead,
  isLastRead = false,
  showSurahHeader = false,
  compact = false,
}: AyahCardProps) {
  const { t, lang } = useI18n();
  const [copied, setCopied] = useState(false);
  const meta = SURAH_BY_NUMBER[ayah.s];
  const showBasmala = ayah.a === 1 && ayah.s !== 1 && ayah.s !== 9;

  const copy = async () => {
    const text = `${ayah.t} (${t('search.ref', { name: meta ? surahLocalName(meta, lang) : ayah.s, n: fmtNum(ayah.a, lang) })})`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        /* ignore */
      }
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div>
      {showSurahHeader && meta && (
        <div className="mb-4 mt-8 first:mt-0">
          <div className="mushaf-page ornate-frame rounded-2xl px-5 py-5 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold">
              {t('dash.surah')} {fmtNum(meta.number, lang)}
            </p>
            <h3 className="mt-1.5 font-display text-3xl font-bold text-ink dark:text-[#f1e9d2]">{surahTitle(meta, lang)}</h3>
            <p className="mt-1 text-xs text-muted">
              {meta.revelationType === 'Meccan' ? t('quran.meccan') : t('quran.medinan')} · {t('quran.ayahCount', { n: fmtNum(meta.ayahCount, lang) })}
            </p>
            {showBasmala && (
              <p dir="rtl" className="quran-text mt-3 !text-center !text-[24px] !leading-[2] !text-gold">
                {BASMALA}
              </p>
            )}
          </div>
        </div>
      )}

      <article
        id={`ayah-${ayah.s}-${ayah.a}`}
        className={cn(
          'card scroll-mt-28 p-5 transition-all duration-300 sm:p-6',
          playing && 'border-brand/50 shadow-lift ring-2 ring-brand/15',
          isLastRead && !playing && 'border-gold/45'
        )}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="grid h-8 min-w-8 place-items-center rounded-full border border-gold/40 bg-gold-soft/70 px-2 font-display text-[13px] font-bold text-gold">
              {toArabicDigits(ayah.a)}
            </span>
            <span className="text-xs font-semibold text-muted">
              {t('reader.ayahNumber', { n: fmtNum(ayah.a, lang) })}
            </span>
            {isLastRead && (
              <span className="inline-flex items-center gap-1 rounded-full bg-gold-soft px-2 py-0.5 text-[10.5px] font-semibold text-gold">
                <BookOpen className="h-3 w-3" /> {t('reader.markLastRead')}
              </span>
            )}
            {ayah.d === 1 && (
              <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[10.5px] font-semibold text-brand">۩</span>
            )}
          </div>
          <div className="flex items-center gap-0.5">
            {onTogglePlay && (
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={playing ? t('reader.pause') : t('reader.play')}
                title={playing ? t('reader.pause') : t('reader.play')}
                className={cn(
                  'grid h-9 w-9 place-items-center rounded-lg transition-colors',
                  playing ? 'bg-brand text-white dark:text-brand-900' : 'text-muted hover:bg-surface-2 hover:text-brand'
                )}
              >
                {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ltr:ml-0.5" />}
              </button>
            )}
            {onToggleBookmark && (
              <button
                type="button"
                onClick={onToggleBookmark}
                aria-label={bookmarked ? t('reader.bookmarkRemove') : t('reader.bookmarkAdd')}
                title={bookmarked ? t('reader.bookmarkRemove') : t('reader.bookmarkAdd')}
                aria-pressed={bookmarked}
                className={cn(
                  'grid h-9 w-9 place-items-center rounded-lg transition-colors',
                  bookmarked ? 'text-gold hover:bg-gold-soft' : 'text-muted hover:bg-surface-2 hover:text-gold'
                )}
              >
                <Bookmark className={cn('h-4 w-4', bookmarked && 'fill-current')} />
              </button>
            )}
            <button
              type="button"
              onClick={() => void copy()}
              aria-label={t('reader.copyAyah')}
              title={t('reader.copyAyah')}
              className="grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-brand"
            >
              {copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
            </button>
            {onSetLastRead && (
              <button
                type="button"
                onClick={onSetLastRead}
                aria-label={t('reader.markLastRead')}
                title={t('reader.markLastRead')}
                className="grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-brand"
              >
                <BookOpen className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <p
          dir="rtl"
          lang="ar"
          style={{ textAlign: 'right', textAlignLast: 'right' }}
          className={cn(
            'quran-text !text-ink',
            compact ? '!text-[24px] !leading-[2.05]' : '!text-[27px] !leading-[2.15] sm:!text-[31px]'
          )}
        >
          {ayah.t}
          <span className="ayah-marker">{toArabicDigits(ayah.a)}</span>
        </p>

        {playing && (
          <div className="mt-3 flex items-center gap-2 text-[11.5px] font-semibold text-brand">
            <Volume2 className="h-3.5 w-3.5 animate-pulse" /> {t('reader.playingAyah', { n: fmtNum(ayah.a, lang) })}
          </div>
        )}
      </article>
    </div>
  );
}
