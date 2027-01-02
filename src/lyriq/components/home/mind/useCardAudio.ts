/**
 * One audio element for the whole Home screen: supports card playback AND post-recording
 * Playback tray controls (60fps playhead, pause without dismissing, scrubbing, and dismiss).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface CardAudio {
  /** Currently playing item id (null when paused or dismissed). */
  playingId: string | null;
  /** Currently loaded item id in the Playback tray (persists while paused until dismissed). */
  activeId: string | null;
  isPlaying: boolean;
  /** Live playback time in seconds (updated at 60fps while playing). */
  currentTime: number;
  /** Live playback duration in seconds. */
  duration: number;
  /** 0..1 progress of the active item. */
  progress: number;
  /** Load an item into the Playback tray; optionally auto-play or land paused at a timestamp. */
  load: (
    id: string,
    url: string | undefined,
    opts?: { fallbackDuration?: number; autoPlay?: boolean; startAtSec?: number }
  ) => void;
  /** Toggle play/pause on the currently active item (restarts from 0 if at end). */
  togglePlayPause: () => void;
  /** Seek the currently active item to a specific time in seconds. */
  seek: (seconds: number) => void;
  /** Legacy card toggle: plays/pauses a card by id. */
  toggle: (id: string, url: string | undefined, fallbackDuration?: number) => void;
  /** Stops audio and dismisses the active playback session. */
  stop: () => void;
  error: string | null;
}

export function useCardAudio(): CardAudio {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeUrlRef = useRef<string | null>(null);
  const rafRef = useRef<number>(0);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const activeIdRef = useRef<string | null>(null);
  const playingIdRef = useRef<string | null>(null);
  const durationRef = useRef<number>(1);
  activeIdRef.current = activeId;
  playingIdRef.current = playingId;
  durationRef.current = duration;

  const stopRaf = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, []);

  const startRaf = useCallback(() => {
    stopRaf();
    const tick = () => {
      const a = audioRef.current;
      if (!a || a.paused) {
        rafRef.current = 0;
        return;
      }
      if (Number.isFinite(a.duration) && a.duration > 0) {
        durationRef.current = a.duration;
        setDuration(a.duration);
      }
      setCurrentTime(a.currentTime);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [stopRaf]);

  const ensureAudio = useCallback(() => {
    let a = audioRef.current;
    if (!a) {
      a = new Audio();
      a.preload = 'auto';
      audioRef.current = a;
    }
    return a;
  }, []);

  const stop = useCallback(() => {
    stopRaf();
    const a = audioRef.current;
    if (a) {
      a.pause();
      a.currentTime = 0;
    }
    activeUrlRef.current = null;
    setActiveId(null);
    setPlayingId(null);
    setCurrentTime(0);
    setDuration(1);
    setError(null);
  }, [stopRaf]);

  const load = useCallback(
    (
      id: string,
      url: string | undefined,
      opts?: { fallbackDuration?: number; autoPlay?: boolean; startAtSec?: number }
    ) => {
      setError(null);
      const fallbackDur = Math.max(0.5, opts?.fallbackDuration ?? 1);
      const autoPlay = opts?.autoPlay ?? true;
      const startAtSec = Math.max(0, Math.min(fallbackDur, opts?.startAtSec ?? 0));

      if (!url) {
        setError('This audio is still loading.');
        return;
      }

      stopRaf();
      const el = ensureAudio();
      const isSameSource = activeIdRef.current === id && activeUrlRef.current === url;

      if (!isSameSource) {
        el.pause();
        el.src = url;
        activeUrlRef.current = url;
        setActiveId(id);
        durationRef.current = fallbackDur;
        setDuration(fallbackDur);
        setCurrentTime(startAtSec);
      }

      el.onloadedmetadata = () => {
        if (Number.isFinite(el.duration) && el.duration > 0) {
          durationRef.current = el.duration;
          setDuration(el.duration);
        }
      };
      el.ontimeupdate = () => {
        if (Number.isFinite(el.duration) && el.duration > 0) {
          durationRef.current = el.duration;
          setDuration(el.duration);
        }
        if (!el.paused) {
          setCurrentTime(el.currentTime);
        }
      };
      el.onended = () => {
        stopRaf();
        const endDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : durationRef.current;
        setCurrentTime(endDur);
        setPlayingId(null);
      };

      if (autoPlay) {
        try {
          if (Math.abs(el.currentTime - startAtSec) > 0.05) {
            el.currentTime = startAtSec;
          }
        } catch {
          // ignore if metadata not yet loaded
        }
        el.play()
          .then(() => {
            setPlayingId(id);
            startRaf();
          })
          .catch(() => {
            setPlayingId(null);
            setError('Could not play this one.');
          });
      } else {
        el.pause();
        setPlayingId(null);
        setCurrentTime(startAtSec);
      }
    },
    [ensureAudio, startRaf, stopRaf]
  );

  const togglePlayPause = useCallback(() => {
    const id = activeIdRef.current;
    const el = audioRef.current;
    if (!id || !el || !activeUrlRef.current) return;
    setError(null);

    if (!el.paused && playingIdRef.current === id) {
      el.pause();
      stopRaf();
      setPlayingId(null);
      setCurrentTime(el.currentTime);
      return;
    }

    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : durationRef.current;
    const curr = el.currentTime;
    // If paused right at the end (e.g. immediately after Stop recording), restart smoothly from 0:00
    if (curr >= dur - 0.08 || currentTime >= dur - 0.08) {
      try {
        el.currentTime = 0;
      } catch {
        // ignore
      }
      setCurrentTime(0);
    }

    el.play()
      .then(() => {
        setPlayingId(id);
        startRaf();
      })
      .catch(() => {
        setPlayingId(null);
        setError('Could not play this one.');
      });
  }, [currentTime, startRaf, stopRaf]);

  const seek = useCallback((seconds: number) => {
    const el = audioRef.current;
    const dur = el && Number.isFinite(el.duration) && el.duration > 0 ? el.duration : durationRef.current;
    const clamped = Math.max(0, Math.min(dur, seconds));
    setCurrentTime(clamped);
    if (el && activeUrlRef.current) {
      try {
        el.currentTime = clamped;
      } catch {
        // ignore until metadata loads
      }
    }
  }, []);

  const toggle = useCallback(
    (id: string, url: string | undefined, fallbackDuration?: number) => {
      if (activeIdRef.current === id && playingIdRef.current === id) {
        togglePlayPause();
        return;
      }
      if (activeIdRef.current === id && !playingIdRef.current && activeUrlRef.current === url) {
        togglePlayPause();
        return;
      }
      load(id, url, { fallbackDuration, autoPlay: true, startAtSec: 0 });
    },
    [load, togglePlayPause]
  );

  useEffect(() => {
    return () => {
      stopRaf();
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, [stopRaf]);

  const safeDur = Math.max(0.1, duration);
  const progress = Math.max(0, Math.min(1, currentTime / safeDur));

  return {
    playingId,
    activeId,
    isPlaying: playingId !== null,
    currentTime,
    duration,
    progress,
    load,
    togglePlayPause,
    seek,
    toggle,
    stop,
    error,
  };
}
