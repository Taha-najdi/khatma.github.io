import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { SURAH_BY_NUMBER, TOTAL_SURAHS } from '../data/surahs';
import {
  AUDIO_SPEEDS,
  DEFAULT_RECITER_ID,
  RECITERS,
  REPEAT_MODES,
  fallbackAudioUrl,
  reciterById,
  verseAudioUrl,
  type AudioSpeed,
  type Reciter,
  type RepeatMode,
} from '../data/reciters';

export type AudioStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error';

interface AudioSnapshot {
  reciterId: string;
  surah: number | null;
  ayah: number | null;
  status: AudioStatus;
  currentTime: number;
  duration: number;
  speed: AudioSpeed;
  repeat: RepeatMode;
  error: string | null;
}

const LS_RECITER = 'khatma.audio.reciter';
const LS_SPEED = 'khatma.audio.speed';
const LS_REPEAT = 'khatma.audio.repeat';
const LS_LAST = 'khatma.audio.last';

/** Global ayah number 1..6236 from surah + ayah (used for the fallback CDN URL). */
const AYAH_OFFSETS: number[] = (() => {
  const offsets: number[] = [0, 0];
  let sum = 0;
  for (let s = 1; s <= TOTAL_SURAHS; s++) {
    offsets[s] = sum;
    sum += SURAH_BY_NUMBER[s]?.ayahCount ?? 0;
  }
  return offsets;
})();

export function globalAyahNumber(surah: number, ayah: number): number {
  return (AYAH_OFFSETS[surah] ?? 0) + ayah;
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode / quota — audio still works for this session */
  }
}

function readInitialReciter(): string {
  const stored = readStorage(LS_RECITER);
  return RECITERS.some((r) => r.id === stored) ? (stored as string) : DEFAULT_RECITER_ID;
}

function readInitialSpeed(): AudioSpeed {
  const n = Number(readStorage(LS_SPEED));
  return (AUDIO_SPEEDS as readonly number[]).includes(n) ? (n as AudioSpeed) : 1;
}

function readInitialRepeat(): RepeatMode {
  const stored = readStorage(LS_REPEAT);
  return REPEAT_MODES.includes(stored as RepeatMode) ? (stored as RepeatMode) : 'off';
}

function readInitialLast(): { surah: number; ayah: number } {
  try {
    const raw = JSON.parse(readStorage(LS_LAST) || 'null') as { surah?: number; ayah?: number } | null;
    const surah = Number(raw?.surah);
    const ayah = Number(raw?.ayah);
    const meta = SURAH_BY_NUMBER[surah];
    if (meta && Number.isInteger(ayah) && ayah >= 1 && ayah <= meta.ayahCount) return { surah, ayah };
  } catch {
    /* ignore corrupted value */
  }
  return { surah: 1, ayah: 1 };
}

function ayahCountOf(surah: number): number {
  return SURAH_BY_NUMBER[surah]?.ayahCount ?? 1;
}

export interface AudioContextValue extends AudioSnapshot {
  reciter: Reciter;
  surahMeta: (typeof SURAH_BY_NUMBER)[number] | undefined;
  totalAyahs: number;
  hasTrack: boolean;
  isPlaying: boolean;
  canNext: boolean;
  canPrev: boolean;
  /** Expanded full player sheet visibility. */
  panelOpen: boolean;
  openPanel: () => void;
  closePanel: () => void;
  togglePanel: () => void;
  /** Play a specific ayah with the selected reciter. `autoplay: false` only preloads it. */
  playAyah: (surah: number, ayah: number, opts?: { autoplay?: boolean }) => void;
  /** Play a whole surah from ayah 1 (or a given ayah). */
  playSurah: (surah: number, ayah?: number) => void;
  /** Play / pause this ayah (used by verse cards and reader buttons). */
  toggleAyah: (surah: number, ayah: number) => void;
  toggle: () => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  nextAyah: () => void;
  prevAyah: () => void;
  stepSurah: (delta: number) => void;
  seek: (seconds: number) => void;
  setSpeed: (speed: AudioSpeed) => void;
  setRepeat: (mode: RepeatMode) => void;
  selectReciter: (id: string) => void;
  /** Select a reciter and immediately play (current track if loaded, otherwise the given/initial ayah). */
  playWithReciter: (id: string, surah?: number, ayah?: number) => void;
  retry: () => void;
}

const AudioContext = createContext<AudioContextValue | null>(null);

export function AudioProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AudioSnapshot>(() => ({
    reciterId: readInitialReciter(),
    surah: null,
    ayah: null,
    status: 'idle',
    currentTime: 0,
    duration: 0,
    speed: readInitialSpeed(),
    repeat: readInitialRepeat(),
    error: null,
  }));

  const [panelOpen, setPanelOpen] = useState(false);
  const stateRef = useRef(state);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tokenRef = useRef(0);
  const lastTrackRef = useRef<{ surah: number; ayah: number }>(readInitialLast());

  /** Updates state and the synchronous mirror used by audio event handlers. */
  const patch = useCallback((partial: Partial<AudioSnapshot>) => {
    const next = { ...stateRef.current, ...partial };
    stateRef.current = next;
    setState(next);
  }, []);

  const ensureAudio = useCallback((): HTMLAudioElement => {
    if (!audioRef.current) {
      const audio = new Audio();
      audio.preload = 'auto';
      audioRef.current = audio;
    }
    return audioRef.current;
  }, []);

  const persistLast = useCallback((surah: number, ayah: number) => {
    lastTrackRef.current = { surah, ayah };
    writeStorage(LS_LAST, JSON.stringify({ surah, ayah }));
  }, []);

  const detach = (audio: HTMLAudioElement) => {
    audio.onloadedmetadata = null;
    audio.ondurationchange = null;
    audio.ontimeupdate = null;
    audio.onended = null;
    audio.onerror = null;
    audio.onplaying = null;
  };

  const loadTrack = useCallback(
    (surah: number, ayah: number, opts: { autoplay?: boolean } = {}) => {
      const meta = SURAH_BY_NUMBER[surah];
      if (!meta) return;
      const safeAyah = Math.min(Math.max(1, Math.trunc(ayah)), meta.ayahCount);
      const autoplay = opts.autoplay !== false;
      const reciter = reciterById(stateRef.current.reciterId);
      const token = ++tokenRef.current;
      const audio = ensureAudio();

      // Stop whatever was playing; stale handlers from the previous token are ignored.
      try {
        audio.pause();
      } catch {
        /* ignore */
      }

      const urls = [
        verseAudioUrl(reciter, surah, safeAyah),
        fallbackAudioUrl(reciter, globalAyahNumber(surah, safeAyah)),
      ].filter((u): u is string => !!u);
      let sourceIndex = 0;
      let failed = false;

      patch({
        surah,
        ayah: safeAyah,
        status: autoplay ? 'loading' : 'paused',
        currentTime: 0,
        duration: 0,
        error: null,
      });
      persistLast(surah, safeAyah);

      function fail() {
        if (tokenRef.current !== token || failed) return;
        if (sourceIndex + 1 < urls.length) {
          sourceIndex += 1;
          startSource();
          return;
        }
        failed = true;
        patch({ status: 'error', error: 'audio_unavailable' });
      }

      function playCurrent() {
        const p = audio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            if (tokenRef.current === token) patch({ status: 'playing', error: null });
          }).catch((err: unknown) => {
            if (tokenRef.current !== token) return;
            const name = (err as { name?: string } | null)?.name;
            if (name === 'AbortError') return;
            if (name === 'NotAllowedError') {
              patch({ status: 'paused' });
              return;
            }
            fail();
          });
        }
      }

      function startSource() {
        audio.src = urls[sourceIndex];
        try {
          audio.playbackRate = stateRef.current.speed;
          (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
        } catch {
          /* ignore */
        }
        audio.onloadedmetadata = () => {
          if (tokenRef.current === token) patch({ duration: Number.isFinite(audio.duration) ? audio.duration : 0 });
        };
        audio.ondurationchange = () => {
          if (tokenRef.current === token && Number.isFinite(audio.duration)) patch({ duration: audio.duration });
        };
        audio.ontimeupdate = () => {
          if (tokenRef.current === token) patch({ currentTime: audio.currentTime || 0 });
        };
        audio.onplaying = () => {
          if (tokenRef.current === token) patch({ status: 'playing', error: null });
        };
        audio.onended = () => {
          if (tokenRef.current === token) handleEnded();
        };
        audio.onerror = () => {
          if (tokenRef.current === token) fail();
        };

        function handleEnded() {
          const cur = stateRef.current;
          if (cur.repeat === 'verse') {
            try {
              audio.currentTime = 0;
            } catch {
              /* ignore */
            }
            patch({ currentTime: 0 });
            const p = audio.play();
            if (p && typeof p.then === 'function') {
              p.then(() => {
                if (tokenRef.current === token) patch({ status: 'playing' });
              }).catch(() => {
                if (tokenRef.current === token) patch({ status: 'error', error: 'audio_unavailable' });
              });
            }
            return;
          }
          const total = ayahCountOf(surah);
          if (safeAyah < total) {
            loadTrack(surah, safeAyah + 1, { autoplay: true });
            return;
          }
          if (cur.repeat === 'surah') {
            loadTrack(surah, 1, { autoplay: true });
            return;
          }
          patch({ status: 'ended', currentTime: stateRef.current.duration || audio.duration || 0 });
        }

        audio.load();
        if (autoplay) playCurrent();
      }

      startSource();
    },
    [ensureAudio, patch, persistLast]
  );

  const pause = useCallback(() => {
    const cur = stateRef.current;
    if (cur.status !== 'playing' && cur.status !== 'loading') return;
    const audio = audioRef.current;
    if (audio) {
      try {
        audio.pause();
      } catch {
        /* ignore */
      }
    }
    patch({ status: 'paused' });
  }, [patch]);

  const resume = useCallback(() => {
    const cur = stateRef.current;
    if (cur.surah == null || cur.ayah == null) return;
    if (cur.status === 'idle' || cur.status === 'error') {
      loadTrack(cur.surah, cur.ayah, { autoplay: true });
      return;
    }
    const audio = audioRef.current;
    if (!audio || !audio.src) {
      loadTrack(cur.surah, cur.ayah, { autoplay: true });
      return;
    }
    const token = tokenRef.current;
    if (cur.status === 'ended') {
      try {
        audio.currentTime = 0;
      } catch {
        /* ignore */
      }
      patch({ currentTime: 0 });
    }
    patch({ status: 'loading', error: null });
    const p = audio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        if (tokenRef.current === token) patch({ status: 'playing' });
      }).catch((err: unknown) => {
        if (tokenRef.current !== token) return;
        const name = (err as { name?: string } | null)?.name;
        if (name === 'AbortError') return;
        if (name === 'NotAllowedError') {
          patch({ status: 'paused' });
          return;
        }
        // Media failures are forwarded to the fallback URL / error state.
        if (!audio.error) patch({ status: 'error', error: 'audio_unavailable' });
      });
    }
  }, [loadTrack, patch]);

  const toggle = useCallback(() => {
    const cur = stateRef.current;
    if (cur.status === 'playing' || cur.status === 'loading') {
      pause();
      return;
    }
    if ((cur.status === 'paused' || cur.status === 'ended') && cur.surah != null && cur.ayah != null) {
      resume();
      return;
    }
    if (cur.status === 'error' && cur.surah != null && cur.ayah != null) {
      loadTrack(cur.surah, cur.ayah, { autoplay: true });
      return;
    }
    const last = lastTrackRef.current;
    loadTrack(last.surah, last.ayah, { autoplay: true });
  }, [loadTrack, pause, resume]);

  const stop = useCallback(() => {
    tokenRef.current += 1;
    const audio = audioRef.current;
    if (audio) {
      detach(audio);
      try {
        audio.pause();
      } catch {
        /* ignore */
      }
      audio.removeAttribute('src');
      try {
        audio.load();
      } catch {
        /* ignore */
      }
    }
    patch({ status: 'idle', surah: null, ayah: null, currentTime: 0, duration: 0, error: null });
  }, [patch]);

  const nextAyah = useCallback(() => {
    const { surah, ayah, repeat, status } = stateRef.current;
    if (surah == null || ayah == null || status === 'idle') {
      loadTrack(1, 1, { autoplay: true });
      return;
    }
    const total = ayahCountOf(surah);
    if (ayah < total) {
      loadTrack(surah, ayah + 1, { autoplay: true });
      return;
    }
    if (repeat === 'surah') loadTrack(surah, 1, { autoplay: true });
  }, [loadTrack]);

  const prevAyah = useCallback(() => {
    const cur = stateRef.current;
    if (cur.surah == null || cur.ayah == null || cur.status === 'idle') return;
    if (cur.ayah > 1) {
      loadTrack(cur.surah, cur.ayah - 1, { autoplay: true });
      return;
    }
    const audio = audioRef.current;
    if (audio && audio.src) {
      try {
        audio.currentTime = 0;
      } catch {
        /* ignore */
      }
      patch({ currentTime: 0 });
      if (cur.status === 'paused' || cur.status === 'ended') resume();
    }
  }, [loadTrack, patch, resume]);

  const playAyah = useCallback(
    (surah: number, ayah: number, opts: { autoplay?: boolean } = {}) => {
      loadTrack(surah, ayah, { autoplay: opts.autoplay !== false });
    },
    [loadTrack]
  );

  const playSurah = useCallback(
    (surah: number, ayah = 1) => {
      loadTrack(surah, ayah, { autoplay: true });
    },
    [loadTrack]
  );

  const toggleAyah = useCallback(
    (surah: number, ayah: number) => {
      const cur = stateRef.current;
      if (cur.status !== 'idle' && cur.surah === surah && cur.ayah === ayah) {
        toggle();
        return;
      }
      loadTrack(surah, ayah, { autoplay: true });
    },
    [loadTrack, toggle]
  );

  const stepSurah = useCallback(
    (delta: number) => {
      const cur = stateRef.current;
      const base = cur.surah ?? 1;
      const target = Math.min(TOTAL_SURAHS, Math.max(1, base + delta));
      loadTrack(target, 1, { autoplay: true });
    },
    [loadTrack]
  );

  const seek = useCallback(
    (seconds: number) => {
      const audio = audioRef.current;
      const cur = stateRef.current;
      const max = cur.duration || (audio && Number.isFinite(audio.duration) ? audio.duration : 0);
      if (!audio || !audio.src || max <= 0) return;
      const t = Math.min(max, Math.max(0, seconds));
      try {
        audio.currentTime = t;
      } catch {
        /* ignore */
      }
      patch({ currentTime: t, ...(cur.status === 'ended' && t < max ? { status: 'paused' as AudioStatus } : {}) });
    },
    [patch]
  );

  const setSpeed = useCallback(
    (speed: AudioSpeed) => {
      if (!(AUDIO_SPEEDS as readonly number[]).includes(speed)) return;
      const audio = audioRef.current;
      if (audio) {
        try {
          audio.playbackRate = speed;
          (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
        } catch {
          /* ignore */
        }
      }
      writeStorage(LS_SPEED, String(speed));
      patch({ speed });
    },
    [patch]
  );

  const setRepeat = useCallback(
    (mode: RepeatMode) => {
      if (!REPEAT_MODES.includes(mode)) return;
      writeStorage(LS_REPEAT, mode);
      patch({ repeat: mode });
    },
    [patch]
  );

  const selectReciter = useCallback(
    (id: string) => {
      const next = reciterById(id);
      const cur = stateRef.current;
      if (next.id === cur.reciterId) return;
      writeStorage(LS_RECITER, next.id);
      patch({ reciterId: next.id });
      if (cur.surah != null && cur.ayah != null && cur.status !== 'idle') {
        const shouldPlay = cur.status === 'playing' || cur.status === 'loading';
        loadTrack(cur.surah, cur.ayah, { autoplay: shouldPlay });
      }
    },
    [loadTrack, patch]
  );

  const playWithReciter = useCallback(
    (id: string, surah?: number, ayah?: number) => {
      const next = reciterById(id);
      const cur = stateRef.current;
      writeStorage(LS_RECITER, next.id);
      patch({ reciterId: next.id });
      const targetSurah = surah ?? (cur.status !== 'idle' && cur.surah != null ? cur.surah : lastTrackRef.current.surah);
      const targetAyah = ayah ?? (cur.status !== 'idle' && cur.ayah != null && (surah == null || surah === cur.surah) ? cur.ayah : 1);
      loadTrack(targetSurah, targetAyah, { autoplay: true });
    },
    [loadTrack, patch]
  );

  const retry = useCallback(() => {
    const cur = stateRef.current;
    if (cur.surah != null && cur.ayah != null) loadTrack(cur.surah, cur.ayah, { autoplay: true });
    else toggle();
  }, [loadTrack, toggle]);

  // Release the audio element when the provider unmounts (tests, hot reload).
  useEffect(() => {
    return () => {
      tokenRef.current += 1;
      const audio = audioRef.current;
      if (!audio) return;
      detach(audio);
      try {
        audio.pause();
        audio.removeAttribute('src');
      } catch {
        /* ignore */
      }
      audioRef.current = null;
    };
  }, []);

  // Lock-screen / OS media controls (Media Session API) where supported.
  const hasTrack = state.status !== 'idle' && state.surah != null && state.ayah != null;
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      const ms = navigator.mediaSession;
      if (hasTrack && state.surah != null && state.ayah != null) {
        const meta = SURAH_BY_NUMBER[state.surah];
        const reciter = reciterById(state.reciterId);
        ms.metadata = new MediaMetadata({
          title: `${meta ? meta.englishName : `Surah ${state.surah}`} · Ayah ${state.ayah}`,
          artist: reciter.nameEn,
          album: 'KHATMA · Quran Audio',
        });
        ms.playbackState = state.status === 'playing' || state.status === 'loading' ? 'playing' : 'paused';
      } else {
        ms.metadata = null;
        ms.playbackState = 'none';
      }
    } catch {
      /* Media Session is optional */
    }
  }, [hasTrack, state.surah, state.ayah, state.reciterId, state.status]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const set = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        /* unsupported action */
      }
    };
    set('play', () => toggle());
    set('pause', () => pause());
    set('stop', () => stop());
    set('previoustrack', () => prevAyah());
    set('nexttrack', () => nextAyah());
    set('seekto', (details) => {
      if (typeof details.seekTime === 'number') seek(details.seekTime);
    });
    return () => {
      set('play', null);
      set('pause', null);
      set('stop', null);
      set('previoustrack', null);
      set('nexttrack', null);
      set('seekto', null);
    };
  }, [toggle, pause, stop, prevAyah, nextAyah, seek]);

  const openPanel = useCallback(() => setPanelOpen(true), []);
  const closePanel = useCallback(() => setPanelOpen(false), []);
  const togglePanel = useCallback(() => setPanelOpen((v) => !v), []);

  const reciter = reciterById(state.reciterId);
  const surahMeta = state.surah != null ? SURAH_BY_NUMBER[state.surah] : undefined;
  const totalAyahs = state.surah != null ? ayahCountOf(state.surah) : 0;

  const value = useMemo<AudioContextValue>(
    () => ({
      ...state,
      reciter,
      surahMeta,
      totalAyahs,
      hasTrack,
      isPlaying: state.status === 'playing',
      canNext: hasTrack && state.ayah != null && (state.ayah < totalAyahs || state.repeat === 'surah'),
      canPrev: hasTrack && state.surah != null,
      panelOpen,
      openPanel,
      closePanel,
      togglePanel,
      playAyah,
      playSurah,
      toggleAyah,
      toggle,
      pause,
      resume,
      stop,
      nextAyah,
      prevAyah,
      stepSurah,
      seek,
      setSpeed,
      setRepeat,
      selectReciter,
      playWithReciter,
      retry,
    }),
    [
      state,
      reciter,
      surahMeta,
      totalAyahs,
      hasTrack,
      panelOpen,
      openPanel,
      closePanel,
      togglePanel,
      playAyah,
      playSurah,
      toggleAyah,
      toggle,
      pause,
      resume,
      stop,
      nextAyah,
      prevAyah,
      stepSurah,
      seek,
      setSpeed,
      setRepeat,
      selectReciter,
      playWithReciter,
      retry,
    ]
  );

  return <AudioContext.Provider value={value}>{children}</AudioContext.Provider>;
}

export function useAudio(): AudioContextValue {
  const ctx = useContext(AudioContext);
  if (!ctx) throw new Error('useAudio must be used within an AudioProvider');
  return ctx;
}
