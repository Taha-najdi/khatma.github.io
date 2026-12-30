import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Headphones,
  Loader2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { useAudio } from '../../context/AudioContext';
import { useI18n } from '../../i18n';
import { cn, fmtNum } from '../../lib/format';
import {
  AUDIO_SPEEDS,
  RECITERS,
  reciterName,
  type Reciter,
  type RepeatMode,
} from '../../data/reciters';
import { SURAHS, TOTAL_SURAHS, type SurahMeta } from '../../data/surahs';

function fmtClock(seconds: number): string {
  const s = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}

const COUNTRY_LABEL: Record<Reciter['country'], { ar: string; en: string; fr: string }> = {
  KW: { ar: 'الكويت', en: 'Kuwait', fr: 'Koweït' },
  SA: { ar: 'السعودية', en: 'Saudi Arabia', fr: 'Arabie saoudite' },
  EG: { ar: 'مصر', en: 'Egypt', fr: 'Égypte' },
};

/** Geometric reciter medallion (no portrait photos are bundled — licensing is not granted). */
export function ReciterMedallion({
  reciter,
  size = 'md',
  active = false,
}: {
  reciter: Reciter;
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
}) {
  const dims =
    size === 'sm'
      ? 'h-9 w-9 text-[17px]'
      : size === 'md'
        ? 'h-11 w-11 text-xl'
        : 'h-14 w-14 text-[26px]';
  return (
    <span
      className={cn('reciter-medallion relative grid shrink-0 place-items-center rounded-full', dims, active && 'reciter-medallion-active')}
      aria-hidden="true"
    >
      <span className="absolute inset-[3px] rounded-full border border-gold/35" />
      <span className="relative font-quran font-bold leading-none text-[#f0d89e]">{reciter.monogram}</span>
    </span>
  );
}

const REPEAT_META: Record<RepeatMode, { key: string; icon: typeof Repeat }> = {
  off: { key: 'audio.repeatOff', icon: Repeat },
  verse: { key: 'audio.repeatVerse', icon: Repeat1 },
  surah: { key: 'audio.repeatSurah', icon: Repeat1 },
};

export default function GlobalAudioPlayer() {
  const audio = useAudio();
  const { t, lang } = useI18n();
  const [scrubbing, setScrubbing] = useState<number | null>(null);
  const [surahPick, setSurahPick] = useState<number>(audio.surah ?? 1);

  useEffect(() => {
    if (audio.surah != null) setSurahPick(audio.surah);
  }, [audio.surah]);

  // Escape closes the expanded sheet; body scroll is locked while it is open.
  useEffect(() => {
    if (!audio.panelOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') audio.closePanel();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [audio.panelOpen, audio.closePanel]);

  const meta = audio.surahMeta;
  const status = audio.status;
  const loading = status === 'loading';
  const playing = status === 'playing';
  const active = playing || loading;
  const pausedLike = status === 'paused' || status === 'ended';
  const duration = audio.duration > 0 ? audio.duration : 0;
  const current = scrubbing ?? audio.currentTime;
  const pct = duration > 0 ? Math.min(100, Math.max(0, (current / duration) * 100)) : 0;

  const playLabel = active ? t('audio.pause') : pausedLike ? t('audio.resume') : t('audio.play');
  const reciterDisplay = reciterName(audio.reciter, lang);

  const surahLabel = (s: SurahMeta) => {
    const local = lang === 'ar' ? s.name : s.englishName;
    return lang === 'ar' ? `${fmtNum(s.number, lang)} · ${local}` : `${s.number}. ${local}${lang === 'fr' ? ` — ${s.frenchName}` : ''}`;
  };

  const surahOptions = useMemo(
    () =>
      SURAHS.map((s) => (
        <option key={s.number} value={s.number}>
          {surahLabel(s)}
        </option>
      )),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang]
  );

  const onPlaySurahPick = (value: number) => {
    const n = Math.min(TOTAL_SURAHS, Math.max(1, value));
    setSurahPick(n);
    audio.playSurah(n);
  };

  const stepSurahPick = (delta: number) => {
    const next = Math.min(TOTAL_SURAHS, Math.max(1, surahPick + delta));
    onPlaySurahPick(next);
  };

  const stopAndClose = () => {
    audio.stop();
    audio.closePanel();
  };

  const title = meta ? (lang === 'ar' ? meta.fullName : meta.englishName) : t('audio.title');
  const subtitle =
    audio.surah != null && audio.ayah != null
      ? t('audio.verseOf', { n: fmtNum(audio.ayah, lang), total: fmtNum(audio.totalAyahs, lang) })
      : t('audio.ready');

  return (
    <>
      {/* ───────────── Persistent mini player ───────────── */}
      {audio.hasTrack && !audio.panelOpen && (
        <div
          role="region"
          aria-label={t('audio.title')}
          className="no-print pointer-events-none fixed inset-x-0 bottom-[calc(66px+env(safe-area-inset-bottom))] z-40 px-3 lg:bottom-4 lg:start-[288px] lg:end-4 lg:px-0"
        >
          <div className="audio-bar pointer-events-auto mx-auto max-w-3xl overflow-hidden rounded-2xl shadow-lift">
            <div className="h-1 w-full bg-white/10" aria-hidden="true">
              <div className="h-full bg-gradient-to-r from-[#b8892f] via-[#e0bb6b] to-[#f0d89e] transition-[width] duration-300" style={{ width: `${pct}%` }} />
            </div>
            <div className="flex items-center gap-2 px-2.5 py-2 sm:gap-3 sm:px-4 sm:py-2.5">
              <button
                type="button"
                onClick={audio.openPanel}
                aria-label={t('audio.expand')}
                title={t('audio.expand')}
                className="shrink-0 rounded-full transition-transform hover:scale-105"
              >
                <ReciterMedallion reciter={audio.reciter} size="sm" active={active} />
              </button>
              <button type="button" onClick={audio.openPanel} className="min-w-0 flex-1 text-start">
                <p className="flex items-center gap-1.5 truncate text-[13px] font-bold leading-tight text-[#f7f2e4]">
                  {active && <Volume2 className="h-3.5 w-3.5 shrink-0 animate-pulse text-[#e2bd6d]" />}
                  <span className="truncate">{title}</span>
                  {audio.ayah != null && (
                    <span className="shrink-0 font-semibold text-[#e2bd6d]">· {t('reader.ayahNumber', { n: fmtNum(audio.ayah, lang) })}</span>
                  )}
                </p>
                <p
                  className={cn(
                    'mt-0.5 truncate text-[11px] leading-tight',
                    status === 'error' ? 'font-semibold text-[#ffb4a8]' : 'text-[#ece7db]/70'
                  )}
                  aria-live="polite"
                >
                  {status === 'error' ? t('audio.error') : loading ? t('audio.loading') : `${reciterDisplay} · ${subtitle}`}
                </p>
              </button>
              <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                <button
                  type="button"
                  onClick={audio.prevAyah}
                  disabled={!audio.canPrev}
                  aria-label={t('audio.prevAyah')}
                  title={t('audio.prevAyah')}
                  className="audio-ctrl hidden h-9 w-9 place-items-center rounded-full transition-colors disabled:opacity-35 sm:grid"
                >
                  <SkipBack className="h-4 w-4 ltr:rotate-0 rtl:rotate-180" />
                </button>
                <button
                  type="button"
                  onClick={audio.toggle}
                  aria-label={playLabel}
                  title={playLabel}
                  className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-b from-[#e0bb6b] to-[#b8892f] text-[#211603] shadow-gold transition-all hover:brightness-105 active:scale-95"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : active ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ltr:ml-0.5 rtl:rotate-180" />}
                </button>
                <button
                  type="button"
                  onClick={audio.nextAyah}
                  disabled={!audio.canNext}
                  aria-label={t('audio.nextAyah')}
                  title={t('audio.nextAyah')}
                  className="audio-ctrl grid h-9 w-9 place-items-center rounded-full transition-colors disabled:opacity-35"
                >
                  <SkipForward className="h-4 w-4 rtl:rotate-180" />
                </button>
                <button
                  type="button"
                  onClick={stopAndClose}
                  aria-label={t('audio.stop')}
                  title={t('audio.stop')}
                  className="audio-ctrl hidden h-9 w-9 place-items-center rounded-full transition-colors hover:!bg-[#b93a30]/25 hover:!text-[#ffb4a8] sm:grid"
                >
                  <Square className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={audio.openPanel}
                  aria-label={t('audio.expand')}
                  title={t('audio.expand')}
                  className="audio-ctrl grid h-9 w-9 place-items-center rounded-full transition-colors"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ───────────── Expanded player sheet ───────────── */}
      {audio.panelOpen && (
        <div className="no-print fixed inset-0 z-[75] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={t('audio.sheetTitle')}>
          <div className="absolute inset-0 animate-fade-in bg-black/55 backdrop-blur-sm" onClick={audio.closePanel} />
          <div className="audio-sheet relative flex max-h-[93dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-gold/35 shadow-lift animate-fade-up sm:rounded-3xl">
            {/* Header */}
            <div className="forest-panel pattern-islamic relative shrink-0 overflow-hidden px-4 pb-4 pt-4 sm:px-6 sm:pb-5 sm:pt-5">
              <div className="relative flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#d6b060]/40 bg-[#d6b060]/15 text-[#ecd698]">
                    <Headphones className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[10.5px] font-semibold uppercase tracking-[0.2em] text-[#e2bd6d]">{t('audio.title')}</p>
                    <h2 className="truncate font-display text-xl font-bold leading-tight text-[#f7f2e4] sm:text-2xl">{t('audio.sheetTitle')}</h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={audio.closePanel}
                  aria-label={t('audio.closePanel')}
                  title={t('audio.closePanel')}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/15 bg-white/[0.08] text-[#f4f0e4] transition-colors hover:bg-white/[0.16]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Now playing + transport */}
              <div className="relative mt-4 flex items-center gap-3 rounded-2xl border border-white/10 bg-black/20 p-3">
                <ReciterMedallion reciter={audio.reciter} size="lg" active={active} />
                <div className="min-w-0 flex-1">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#e2bd6d]">
                    {audio.hasTrack ? t('audio.nowPlaying') : t('audio.ready')}
                  </p>
                  <p className="truncate font-display text-xl font-bold leading-tight text-[#f7f2e4] sm:text-2xl">{title}</p>
                  <p className="mt-0.5 truncate text-xs text-[#ece7db]/80">
                    {meta && audio.surah != null && audio.ayah != null
                      ? `${t('audio.playingFrom', { reciter: reciterDisplay })} · ${subtitle}`
                      : t('audio.playingFrom', { reciter: reciterDisplay })}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
                  <button
                    type="button"
                    onClick={audio.prevAyah}
                    disabled={!audio.canPrev}
                    aria-label={t('audio.prevAyah')}
                    title={t('audio.prevAyah')}
                    className="audio-ctrl grid h-9 w-9 place-items-center rounded-full transition-colors disabled:opacity-35"
                  >
                    <SkipBack className="h-4 w-4 rtl:rotate-180" />
                  </button>
                  <button
                    type="button"
                    onClick={audio.toggle}
                    aria-label={playLabel}
                    title={playLabel}
                    className="grid h-12 w-12 place-items-center rounded-full bg-gradient-to-b from-[#e0bb6b] to-[#b8892f] text-[#211603] shadow-gold transition-all hover:brightness-105 active:scale-95"
                  >
                    {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : active ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 ltr:ml-0.5 rtl:rotate-180" />}
                  </button>
                  <button
                    type="button"
                    onClick={audio.nextAyah}
                    disabled={!audio.canNext}
                    aria-label={t('audio.nextAyah')}
                    title={t('audio.nextAyah')}
                    className="audio-ctrl grid h-9 w-9 place-items-center rounded-full transition-colors disabled:opacity-35"
                  >
                    <SkipForward className="h-4 w-4 rtl:rotate-180" />
                  </button>
                </div>
              </div>
            </div>

            {/* Scrollable body */}
            <div className="flex-1 space-y-5 overflow-y-auto bg-surface px-4 py-4 sm:px-6 sm:py-5">
              {status === 'error' && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-[12.5px] font-medium text-danger">
                  <span>{t('audio.error')}</span>
                  <button
                    type="button"
                    onClick={audio.retry}
                    className="rounded-lg bg-danger px-3 py-1.5 text-xs font-bold text-white transition-opacity hover:opacity-90"
                  >
                    {t('common.retry')}
                  </button>
                </div>
              )}

              {/* Progress */}
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-muted">
                  <span>{meta && audio.ayah != null ? t('reader.ayahNumber', { n: fmtNum(audio.ayah, lang) }) : t('audio.nowPlaying')}</span>
                  <span dir="ltr" className="num text-gold">
                    {fmtClock(current)} / {fmtClock(duration)}
                  </span>
                </div>
                <input
                  type="range"
                  dir="ltr"
                  min={0}
                  max={duration || 1}
                  step={0.01}
                  value={Math.min(current, duration || 1)}
                  disabled={!duration}
                  aria-label={t('audio.progress')}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setScrubbing(v);
                    audio.seek(v);
                  }}
                  onPointerUp={() => setScrubbing(null)}
                  onKeyUp={() => setScrubbing(null)}
                  onBlur={() => setScrubbing(null)}
                  className="audio-range mt-1.5 w-full"
                  style={{ ['--pct' as string]: `${pct}%` }}
                />
              </div>

              {/* Repeat + speed */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-line bg-surface-2/40 p-3">
                  <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
                    <Repeat className="h-3.5 w-3.5 text-gold" /> {t('audio.repeat')}
                  </p>
                  <div className="flex rounded-xl border border-line bg-surface p-1">
                    {(['off', 'verse', 'surah'] as RepeatMode[]).map((mode) => {
                      const RM = REPEAT_META[mode];
                      const on = audio.repeat === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => audio.setRepeat(mode)}
                          aria-pressed={on}
                          title={t(RM.key)}
                          className={cn(
                            'flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11.5px] font-semibold transition-colors',
                            on ? 'bg-brand text-white shadow-sm dark:text-brand-900' : 'text-muted hover:text-ink'
                          )}
                        >
                          <RM.icon className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{t(RM.key)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="rounded-2xl border border-line bg-surface-2/40 p-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{t('audio.speed')}</p>
                  <div className="flex rounded-xl border border-line bg-surface p-1">
                    {AUDIO_SPEEDS.map((sp) => {
                      const on = audio.speed === sp;
                      return (
                        <button
                          key={sp}
                          type="button"
                          onClick={() => audio.setSpeed(sp)}
                          aria-pressed={on}
                          className={cn(
                            'num flex-1 rounded-lg px-1 py-1.5 text-[12px] font-bold transition-colors',
                            on ? 'bg-gold-soft text-gold ring-1 ring-gold/40' : 'text-muted hover:text-ink'
                          )}
                        >
                          {sp}×
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Surah selector */}
              <div className="rounded-2xl border border-line bg-surface-2/40 p-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{t('audio.chooseSurah')}</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => stepSurahPick(-1)}
                    disabled={surahPick <= 1}
                    aria-label={t('audio.prevSurah')}
                    title={t('audio.prevSurah')}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-surface text-ink/80 transition-colors hover:border-gold/45 hover:text-gold disabled:opacity-35"
                  >
                    <ChevronRight className="h-4 w-4 ltr:rotate-180" />
                  </button>
                  <select
                    aria-label={t('audio.selectSurah')}
                    value={surahPick}
                    onChange={(e) => onPlaySurahPick(Number(e.target.value))}
                    className="input-base !h-10 min-w-0 flex-1 !rounded-xl !py-0 !text-sm font-semibold"
                  >
                    {surahOptions}
                  </select>
                  <button
                    type="button"
                    onClick={() => stepSurahPick(1)}
                    disabled={surahPick >= TOTAL_SURAHS}
                    aria-label={t('audio.nextSurah')}
                    title={t('audio.nextSurah')}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-surface text-ink/80 transition-colors hover:border-gold/45 hover:text-gold disabled:opacity-35"
                  >
                    <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onPlaySurahPick(surahPick)}
                  className="mt-2.5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-[13px] font-bold text-white shadow-sm transition-colors hover:bg-brand-600 dark:text-brand-900 dark:hover:bg-brand-600 dark:hover:text-white"
                >
                  <Play className="h-4 w-4 rtl:rotate-180" /> {t('audio.playSurahNow')} · {surahLabel(SURAH_BY_NUMBER_SAFE(surahPick))}
                </button>
              </div>

              {/* Reciter picker */}
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{t('audio.chooseReciter')}</p>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-gold">
                    <Check className="h-3.5 w-3.5" /> {reciterDisplay}
                  </span>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {RECITERS.map((r) => {
                    const selected = audio.reciterId === r.id;
                    const name = reciterName(r, lang);
                    const country = COUNTRY_LABEL[r.country][lang];
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => audio.selectReciter(r.id)}
                        aria-pressed={selected}
                        className={cn(
                          'flex items-center gap-3 rounded-2xl border px-3 py-2.5 text-start transition-all',
                          selected
                            ? 'border-gold/60 bg-gold-soft/60 shadow-sm ring-1 ring-gold/25'
                            : 'border-line bg-surface hover:border-gold/35 hover:bg-surface-2/60'
                        )}
                      >
                        <ReciterMedallion reciter={r} size="sm" active={selected} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-bold leading-snug text-ink">{name}</span>
                          <span className="mt-0.5 block truncate text-[11px] text-muted">
                            {country} · {t('audio.bitrate', { n: fmtNum(r.bitrate, lang) })} · {t('audio.murattal')}
                          </span>
                        </span>
                        {selected && <Check className="h-4 w-4 shrink-0 text-gold" />}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-[10.5px] leading-relaxed text-muted/80">{t('audio.murattal')} · Hafs ʿan ʿĀṣim · EveryAyah / AlQuran Cloud</p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-gold/25 bg-gold-soft/40 px-3.5 py-2.5 text-[11.5px] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Headphones className="h-3.5 w-3.5 text-gold" /> {t('audio.persists')}
                </span>
                <button
                  type="button"
                  onClick={stopAndClose}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold text-danger transition-colors hover:bg-danger/10"
                >
                  <Square className="h-3.5 w-3.5" /> {t('audio.stop')}
                </button>
              </div>
            </div>

            {/* Mobile collapse affordance */}
            <button
              type="button"
              onClick={audio.closePanel}
              className="flex shrink-0 items-center justify-center gap-1 border-t border-line bg-surface py-2 text-[11.5px] font-semibold text-muted transition-colors hover:text-ink sm:hidden"
            >
              <ChevronDown className="h-4 w-4" /> {t('audio.minimize')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** Safe surah lookup used by labels (keeps the component resilient to bad values). */
function SURAH_BY_NUMBER_SAFE(n: number): SurahMeta {
  return SURAHS[Math.min(SURAHS.length, Math.max(1, n)) - 1];
}
