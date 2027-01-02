'use client';

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { FileText, Music, Pause, Play, Plus, Trash2 } from 'lucide-react';
import type { SttPhrase, Take } from '../../../types';

export interface HomeReceiptData {
  sessionId: string;
  take: Take;
  takeNumber: number;
}

export type HomeTrayMode = 'idle' | 'dock' | 'recording' | 'playback' | 'playback-transcript';

export interface HomePlaybackTarget {
  id: string;
  title: string;
  duration: number;
  waveform: number[];
  /** Whether this playback target is a freshly recorded take (not yet committed to Home). */
  isFreshTake: boolean;
  /** False for beats, and for takes inside a song: deleting those from here would do nothing, or take the whole song. */
  canDelete: boolean;
  sessionId?: string;
  transcript?: string;
  sttData?: SttPhrase[];
  /** Where the take starts in its song. `sttData` is on the song timeline, but this tray plays the take from 0. */
  sttOffsetSec?: number;
  transcriptionStatus?: 'idle' | 'pending' | 'done' | 'failed';
}

export interface HomeTrayProps {
  mode: HomeTrayMode;
  recordState: 'idle' | 'countdown' | 'recording';
  countdownVal: number | null;
  liveWaveformRef?: RefObject<number[]>;
  playbackTarget: HomePlaybackTarget | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  /** Get started card: keep this button lit and dim the other two. */
  spotlight?: 'beat' | 'song' | 'record' | null;
  onPlusClick: () => void;
  onBeatsClick: () => void;
  onRecordClick: () => void;
  onStopRecord: () => void;
  onCancelRecord: () => void;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  onTrash: () => void;
  onOpenEditor: () => void;
  onToggleTranscript: (open: boolean) => void;
}

interface SyncedTranscriptLine {
  text: string;
  startSec: number;
  endSec: number;
}

function formatClock(sec: number): { compact: string; spaced: string; frac: string } {
  const sClamped = Math.max(0, sec);
  const m = Math.floor(sClamped / 60);
  const s = Math.floor(sClamped % 60);
  const cs = Math.floor((sClamped % 1) * 100);
  const sStr = s < 10 ? `0${s}` : `${s}`;
  const csStr = cs < 10 ? `0${cs}` : `${cs}`;
  return {
    compact: `${m}:${sStr}`,
    spaced: `${m} : ${sStr}`,
    frac: `.${csStr}`,
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function resampleWaveform(raw: number[] | undefined, seedKey: string, targetLen = 64): number[] {
  if (raw && raw.length >= 4) {
    let max = 0;
    const sampled: number[] = [];
    for (let i = 0; i < targetLen; i++) {
      const idx = Math.min(raw.length - 1, Math.floor((i / targetLen) * raw.length));
      const v = Math.abs(raw[idx] ?? 0);
      sampled.push(v);
      if (v > max) max = v;
    }
    return sampled.map(v => (max > 0 ? Math.max(0.12, Math.min(1, 0.16 + 0.84 * (v / max))) : 0.28));
  }
  let hash = 0;
  for (let i = 0; i < seedKey.length; i++) {
    hash = (hash * 31 + seedKey.charCodeAt(i)) >>> 0;
  }
  const seed = (hash % 97) * 0.11;
  const out: number[] = [];
  for (let i = 0; i < targetLen; i++) {
    const env = Math.sin((i / targetLen) * Math.PI * 3.2 + seed) * 0.5 + 0.5;
    const burst = Math.abs(Math.sin(i * 0.72 + seed * 2)) * 0.65 + 0.25;
    out.push(env < 0.14 ? 0.12 : Math.min(1, 0.18 + burst * env * 0.82));
  }
  return out;
}

export function buildTranscriptLines(target: HomePlaybackTarget | null, duration: number): SyncedTranscriptLine[] {
  if (!target) return [];
  const safeDur = Math.max(1, duration || target.duration || 1);

  if (target.sttData && target.sttData.length > 0) {
    const offset = target.sttOffsetSec ?? 0;
    return target.sttData
      .filter(p => p.text.trim().length > 0)
      .map(p => ({
        text: p.text.trim(),
        startSec: Math.max(0, p.startSec - offset),
        endSec: Math.max(Math.max(0, p.startSec - offset) + 0.2, p.endSec - offset),
      }));
  }

  const rawText = (target.transcript ?? '').trim();
  if (!rawText) return [];

  const splitLines = rawText
    .split(/\n+/)
    .flatMap(l => {
      const trimmed = l.trim();
      if (!trimmed) return [];
      if (trimmed.length <= 54) return [trimmed];
      return trimmed
        .split(/(?<=[.!?])\s+|,\s+/)
        .map(s => s.trim())
        .filter(Boolean);
    })
    .filter(Boolean);

  if (splitLines.length === 0) return [];
  const step = safeDur / splitLines.length;
  return splitLines.map((text, idx) => ({
    text,
    startSec: idx * step,
    endSec: (idx + 1) * step,
  }));
}

/**
 * Pure-black hardware bottom tray + floating fan-out (+) capture dock:
 * - Resting: full-bleed Home with a single centered white (+) pill (zero gray-to-black seam).
 * - Dock open (+ tapped): Music (left) and flat Red Record circle (right) spring outward from behind (+).
 * - Recording: compact ||| · 0 : 12.95 · ■ bar.
 * - Playback: tighter slide-up tray with scrubbable red waveform, smaller mono timer, and [Trash · Play/Pause · Sheet].
 * - Full-Screen Transcription (swipe up): Home slides off-screen and the red waveform smoothly morphs into the crisp white LYRIQ playback line.
 */
export default function HomeTray({
  mode,
  recordState,
  countdownVal,
  liveWaveformRef,
  playbackTarget,
  isPlaying,
  currentTime,
  duration,
  spotlight = null,
  onPlusClick,
  onBeatsClick,
  onRecordClick,
  onStopRecord,
  onCancelRecord,
  onTogglePlay,
  onSeek,
  onTrash,
  onOpenEditor,
  onToggleTranscript,
}: HomeTrayProps) {
  const isDockOpen = mode === 'dock';
  const isRecordingMode = mode === 'recording';
  const isPlaybackMode = mode === 'playback' || mode === 'playback-transcript';
  const isTranscriptExpanded = mode === 'playback-transcript';
  const isCountdown = recordState === 'countdown';

  // --- Live Recording Clock & 3 Vertical Bars ---
  const [recElapsedSec, setRecElapsedSec] = useState(0);
  const [recBars, setRecBars] = useState<[number, number, number]>([12, 22, 15]);
  const recStartRef = useRef<number>(0);

  useEffect(() => {
    if (!isRecordingMode) {
      setRecElapsedSec(0);
      return;
    }
    recStartRef.current = performance.now();
    let raf = 0;
    let lastBarUpdate = 0;

    const tick = (now: number) => {
      if (recordState === 'recording') {
        const elapsed = (now - recStartRef.current) / 1000;
        setRecElapsedSec(elapsed);

        if (now - lastBarUpdate > 75) {
          lastBarUpdate = now;
          const live = liveWaveformRef?.current;
          const latest = live && live.length > 0 ? live[live.length - 1] : 0;
          const prev = live && live.length > 2 ? live[live.length - 3] : latest;
          const amp = latest > 0.02
            ? Math.min(1, Math.max(0.16, latest * 1.45))
            : Math.min(1, Math.max(0.18, Math.abs(Math.sin(elapsed * 7.2)) * 0.45 + 0.22));
          const amp2 = prev > 0.02
            ? Math.min(1, Math.max(0.16, prev * 1.35))
            : Math.min(1, Math.max(0.18, Math.abs(Math.cos(elapsed * 6.4)) * 0.45 + 0.2));
          setRecBars([
            Math.round(8 + amp2 * 13),
            Math.round(13 + amp * 15),
            Math.round(8 + ((amp + amp2) * 0.5) * 13),
          ]);
        }
      } else {
        // Gentle breathing wave during count-in
        if (now - lastBarUpdate > 90) {
          lastBarUpdate = now;
          const wave = Math.sin(now * 0.005) * 0.5 + 0.5;
          setRecBars([
            Math.round(9 + wave * 6),
            Math.round(13 + wave * 8),
            Math.round(9 + (1 - wave) * 6),
          ]);
        }
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isRecordingMode, recordState, liveWaveformRef]);

  // --- Playback Waveform <-> LYRIQ Playback Line Morph Renderer ---
  const pbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pbWaveWrapRef = useRef<HTMLDivElement | null>(null);
  const morphRef = useRef<number>(0);
  const scrubbingRef = useRef<boolean>(false);

  const safeDur = Math.max(0.5, duration || playbackTarget?.duration || 1);
  const clampedTime = Math.max(0, Math.min(safeDur, currentTime));
  const samples = useMemo(
    () => resampleWaveform(playbackTarget?.waveform, playbackTarget?.id ?? 'lyriq-take', 64),
    [playbackTarget?.waveform, playbackTarget?.id]
  );

  // Latest values in refs so the 60fps canvas morph loop never drops frames
  const renderStateRef = useRef({
    ratio: 0,
    targetMorph: 0,
    samples,
  });
  renderStateRef.current = {
    ratio: Math.max(0, Math.min(1, clampedTime / safeDur)),
    targetMorph: isTranscriptExpanded ? 1 : 0,
    samples,
  };

  useEffect(() => {
    if (!isPlaybackMode) {
      morphRef.current = 0;
      return;
    }

    let raf = 0;
    let lastMs = performance.now();
    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastMs) / 1000));
      lastMs = now;

      const { ratio, targetMorph, samples: wave } = renderStateRef.current;
      if (reduceMotion || Math.abs(targetMorph - morphRef.current) < 0.002) {
        morphRef.current = targetMorph;
      } else {
        morphRef.current += (targetMorph - morphRef.current) * (1 - Math.exp(-dt * 11));
      }

      const canvas = pbCanvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 10 && rect.height > 4) {
          const dpr = window.devicePixelRatio || 1;
          const cw = Math.round(rect.width * dpr);
          const ch = Math.round(rect.height * dpr);
          if (canvas.width !== cw || canvas.height !== ch) {
            canvas.width = cw;
            canvas.height = ch;
          }
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.scale(dpr, dpr);
            ctx.clearRect(0, 0, rect.width, rect.height);

            const m = Math.max(0, Math.min(1, morphRef.current));
            const smoothM = m * m * (3 - 2 * m);
            const midY = rect.height / 2;
            const padX = lerp(16, 20, smoothM);
            const usableW = Math.max(1, rect.width - padX * 2);
            const headX = padX + ratio * usableW;
            const step = 6;
            const lineH = 3;

            // 1. Subtle gray remaining track (fades in when collapsing into LYRIQ playback line)
            if (smoothM > 0.02) {
              ctx.fillStyle = `rgba(255, 255, 255, ${0.14 * smoothM})`;
              ctx.beginPath();
              ctx.roundRect(padX, midY - lineH / 2, usableW, lineH, lineH / 2);
              ctx.fill();
            }

            // 2. Faint dotted baseline to the right of playhead (fades out into line)
            const dotAlpha = 0.22 * (1 - smoothM);
            if (dotAlpha > 0.01) {
              ctx.fillStyle = `rgba(255, 255, 255, ${dotAlpha})`;
              for (let x = headX + 7; x < rect.width - 12; x += step) {
                ctx.beginPath();
                ctx.arc(x, midY, 1, 0, Math.PI * 2);
                ctx.fill();
              }
            }

            // 3. Solid crisp white played line (fades in smoothly as bars flatten)
            const solidLineAlpha = Math.max(0, Math.min(1, (smoothM - 0.22) / 0.65));
            if (solidLineAlpha > 0.01 && headX > padX) {
              ctx.fillStyle = `rgba(245, 245, 247, ${solidLineAlpha})`;
              ctx.beginPath();
              ctx.roundRect(padX, midY - lineH / 2, Math.max(0, headX - padX), lineH, lineH / 2);
              ctx.fill();
            }

            // 4. Vertical coral-red bars smoothly collapsing vertically into the white line (and growing back on collapse)
            const barAlphaScale = 1 - Math.max(0, (smoothM - 0.65) / 0.35);
            if (barAlphaScale > 0.01) {
              const totalSlots = Math.floor(usableW / step);
              const rCol = Math.round(lerp(220, 245, smoothM));
              const gCol = Math.round(lerp(78, 245, smoothM));
              const bCol = Math.round(lerp(62, 247, smoothM));
              const maxBarSpan = 38;
              for (let i = 0; i < totalSlots; i++) {
                const bx = padX + i * step;
                if (bx >= headX - 2) break;
                const sampleIdx = Math.min(wave.length - 1, Math.floor((i / Math.max(1, totalSlots)) * wave.length));
                const amp = wave[sampleIdx] ?? 0.3;
                const fullH = Math.max(4, amp * maxBarSpan);
                const h = lerp(fullH, lineH, smoothM);
                const w = lerp(2.2, step + 0.5, smoothM);
                const fadeLeft = bx < 34 ? lerp(Math.max(0.28, (bx - padX) / 18), 1, smoothM) : 1;
                const alpha = lerp(0.55 + amp * 0.38, 0.95, smoothM) * fadeLeft * barAlphaScale;
                ctx.fillStyle = `rgba(${rCol}, ${gCol}, ${bCol}, ${alpha})`;
                ctx.beginPath();
                ctx.roundRect(bx, midY - h / 2, w, h, Math.min(w, h) / 2);
                ctx.fill();
              }
            }

            // 5. Playhead: morphs smoothly from coral-red vertical needle <-> crisp white circular thumb
            const headW = lerp(2.6, 13, smoothM);
            const headH = lerp(32, 13, smoothM);
            const headR = lerp(1.3, 6.5, smoothM);
            const hr = Math.round(lerp(239, 245, smoothM));
            const hg = Math.round(lerp(83, 245, smoothM));
            const hb = Math.round(lerp(67, 247, smoothM));
            ctx.fillStyle = `rgb(${hr}, ${hg}, ${hb})`;
            ctx.beginPath();
            ctx.roundRect(headX - headW / 2, midY - headH / 2, headW, headH, headR);
            ctx.fill();

            if (smoothM > 0.15) {
              ctx.strokeStyle = `rgba(0, 0, 0, ${0.42 * smoothM})`;
              ctx.lineWidth = 1.5;
              ctx.stroke();
            }

            ctx.restore();
          }
        }
      }

      raf = requestAnimationFrame(drawFrame);
    };

    raf = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(raf);
  }, [isPlaybackMode]);

  // --- Waveform Horizontal Scrubbing ---
  const scrubFromClientX = (clientX: number) => {
    const wrap = pbWaveWrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const padX = lerp(16, 20, morphRef.current);
    const usableW = Math.max(1, rect.width - padX * 2);
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left - padX) / usableW));
    onSeek(ratio * safeDur);
  };

  const handleWaveDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    scrubbingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubFromClientX(e.clientX);
  };
  const handleWaveMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    scrubFromClientX(e.clientX);
  };
  const handleWaveUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  // --- Voice Memos Swipe-Up / Swipe-Down Gesture for Full-Screen Transcription ---
  const transcriptScrollRef = useRef<HTMLDivElement | null>(null);
  const swipeRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    startTime: number;
    active: boolean;
    triggered: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    startTime: 0,
    active: false,
    triggered: false,
  });

  const handleTrayPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isPlaybackMode) return;
    if (swipeRef.current.active && swipeRef.current.pointerId !== e.pointerId) return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest('[data-no-swipe="true"]') ||
      (isTranscriptExpanded &&
        target?.closest('[data-transcript-scroll="true"]') &&
        (transcriptScrollRef.current?.scrollTop ?? 0) > 4)
    ) {
      swipeRef.current.active = false;
      swipeRef.current.pointerId = null;
      return;
    }
    swipeRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      active: true,
      triggered: false,
    };
  };

  const handleTrayPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = swipeRef.current;
    if (!s.active || s.triggered || s.pointerId !== e.pointerId) return;
    const dy = e.clientY - s.startY;
    const dx = e.clientX - s.startX;
    const elapsedMs = Math.max(16, performance.now() - s.startTime);
    const velocity = Math.abs(dy) / elapsedMs; // px/ms
    const meetsSwipe = Math.abs(dy) > 26 || (Math.abs(dy) > 12 && velocity > 0.11);
    if (meetsSwipe && Math.abs(dy) > Math.abs(dx)) {
      if (dy < 0 && !isTranscriptExpanded) {
        s.triggered = true;
        onToggleTranscript(true);
      } else if (dy > 0 && isTranscriptExpanded) {
        s.triggered = true;
        onToggleTranscript(false);
      }
    }
  };

  const handleTrayPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (swipeRef.current.pointerId !== null && swipeRef.current.pointerId !== e.pointerId) return;
    swipeRef.current.active = false;
    swipeRef.current.pointerId = null;
  };

  const handleGrabberClick = () => {
    if (swipeRef.current.triggered) {
      swipeRef.current.triggered = false;
      return;
    }
    onToggleTranscript(!isTranscriptExpanded);
  };

  // --- Synced Transcription Lines ---
  const transcriptLines = useMemo(
    () => buildTranscriptLines(playbackTarget, safeDur),
    [playbackTarget, safeDur]
  );

  const activeLineIdx = useMemo(() => {
    if (transcriptLines.length === 0) return -1;
    const idx = transcriptLines.findIndex(
      (line, i) =>
        clampedTime >= line.startSec &&
        (clampedTime < line.endSec || i === transcriptLines.length - 1)
    );
    return idx >= 0 ? idx : 0;
  }, [transcriptLines, clampedTime]);

  const recClock = formatClock(recElapsedSec);
  const pbClock = formatClock(clampedTime);
  const hideFloatingDock = isRecordingMode || isPlaybackMode;

  // Names under the three icons, shown only while the dock is fanned out.
  const lit = (id: 'beat' | 'song' | 'record') => (isDockOpen && spotlight && spotlight !== id ? 0.3 : 1);
  const dockLabel = (text: string, gap = 2) => (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute left-1/2 top-full -translate-x-1/2 text-xs font-medium leading-none text-[#ffffff]/75 whitespace-nowrap"
      style={{ marginTop: gap, opacity: isDockOpen ? 1 : 0, transition: 'opacity 200ms cubic-bezier(0.23, 1, 0.32, 1)' }}
    >
      {text}
    </span>
  );

  return (
    <>
      {/* FLOATING CAPTURE DOCK (z-30): Single (+) pill at rest -> Music (left) & Record (right) fan outward */}
      <nav
        aria-label="Quick capture"
        className="pointer-events-none absolute inset-x-0 z-30 h-12 select-none"
        style={{
          bottom: 'max(1.375rem, calc(env(safe-area-inset-bottom) + 0.75rem))',
          // Lift the icons a little when open so their names clear the home indicator.
          transform: isDockOpen ? 'translateY(-12px)' : 'none',
          transition: 'transform 320ms cubic-bezier(0.32, 0.72, 0, 1)',
        }}
      >
        <div className="relative mx-auto h-full w-full max-w-[390px]">
          {/* Left wing: Double-note Music icon (emerges from behind + to the left) */}
          <button
            type="button"
            onClick={onBeatsClick}
            aria-label="Pick a beat"
            aria-hidden={!isDockOpen}
            tabIndex={isDockOpen ? 0 : -1}
            data-testid="home-beats-btn"
            className="absolute left-1/2 top-1/2 z-[2] flex h-12 w-12 items-center justify-center rounded-full text-[#ffffff]/90 hover:text-[#ffffff] cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            style={{
              opacity: isDockOpen ? lit('beat') : 0,
              pointerEvents: isDockOpen ? 'auto' : 'none',
              transform: isDockOpen
                ? 'translate(calc(-50% - 114px), -50%) scale(1)'
                : 'translate(-50%, -50%) scale(0.78)',
              transition:
                'transform 420ms cubic-bezier(0.22, 1.12, 0.36, 1), opacity 260ms cubic-bezier(0.23, 1, 0.32, 1)',
            }}
          >
            <Music className="h-6 w-6" strokeWidth={2} />
            {dockLabel('Beat')}
          </button>

          {/* Center anchor: White pill (+) button (1st tap expands dock; 2nd tap opens new song) */}
          <button
            type="button"
            onClick={onPlusClick}
            aria-label={isDockOpen ? 'New song' : 'Add'}
            aria-expanded={isDockOpen}
            data-testid={isDockOpen ? 'home-lyrics-btn' : 'home-add-btn'}
            className="absolute left-1/2 top-1/2 z-[3] flex h-[44px] w-[68px] items-center justify-center rounded-full bg-[#ffffff] text-[#000000] hover:bg-[#ffffff]/90 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            style={{
              opacity: hideFloatingDock ? 0 : lit('song'),
              pointerEvents: hideFloatingDock ? 'none' : 'auto',
              transform: hideFloatingDock
                ? 'translate(-50%, -50%) scale(0.78)'
                : 'translate(-50%, -50%) scale(1)',
              boxShadow: isDockOpen ? '0 0 0 rgba(0, 0, 0, 0)' : '0 10px 28px rgba(0, 0, 0, 0.38)',
              transition:
                'transform 320ms cubic-bezier(0.32, 0.72, 0, 1), opacity 220ms cubic-bezier(0.23, 1, 0.32, 1), box-shadow 360ms cubic-bezier(0.32, 0.72, 0, 1)',
            }}
          >
            <Plus className="h-[22px] w-[22px]" strokeWidth={2.5} />
            {dockLabel('Song', 4)}
          </button>

          {/* Right wing: Flat red recording circle (NO glow; emerges from behind + to the right) */}
          <button
            type="button"
            onClick={onRecordClick}
            aria-label="Record voice idea"
            aria-hidden={!isDockOpen}
            tabIndex={isDockOpen ? 0 : -1}
            data-testid="home-record-btn"
            className="absolute left-1/2 top-1/2 z-[2] flex h-12 w-12 items-center justify-center rounded-full cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E54836]/70"
            style={{
              opacity: isDockOpen ? lit('record') : 0,
              pointerEvents: isDockOpen ? 'auto' : 'none',
              transform: isDockOpen
                ? 'translate(calc(-50% + 114px), -50%) scale(1)'
                : 'translate(-50%, -50%) scale(0.78)',
              transition:
                'transform 420ms cubic-bezier(0.22, 1.12, 0.36, 1), opacity 260ms cubic-bezier(0.23, 1, 0.32, 1)',
            }}
          >
            <span className="block h-[30px] w-[30px] rounded-full bg-[#E54836]" />
            {dockLabel('Record')}
          </button>
        </div>
      </nav>

      {/* PURE-BLACK HARDWARE TRAY (z-10, sits seamlessly behind the curved Home sheet) */}
      <div className="absolute inset-0 z-10 flex flex-col justify-end bg-[#000000] text-[#ffffff] select-none">
        {/* STATE B: COMPACT RECORDING BAR (||| left | 0 : 12.95 center | Rounded red Stop square right) */}
        <div
          data-testid="home-recording-tray"
          aria-hidden={!isRecordingMode}
          className="absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-md items-center justify-between px-9"
          style={{
            height: 'calc(108px + env(safe-area-inset-bottom))',
            paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))',
            opacity: isRecordingMode ? 1 : 0,
            pointerEvents: isRecordingMode ? 'auto' : 'none',
            transform: isRecordingMode ? 'translateY(0)' : 'translateY(14px)',
            transition: 'opacity 220ms cubic-bezier(0.23, 1, 0.32, 1), transform 320ms cubic-bezier(0.32, 0.72, 0, 1)',
          }}
        >
          {/* Left: 3 live animated vertical white bars */}
          <div className="flex h-11 w-11 items-center justify-center gap-[4px]" aria-hidden="true">
            <span
              className="w-[3px] rounded-full bg-white transition-[height] duration-100"
              style={{ height: `${recBars[0]}px` }}
            />
            <span
              className="w-[3px] rounded-full bg-white transition-[height] duration-100"
              style={{ height: `${recBars[1]}px` }}
            />
            <span
              className="w-[3px] rounded-full bg-white transition-[height] duration-100"
              style={{ height: `${recBars[2]}px` }}
            />
          </div>

          {/* Center: Live spaced monospace timer (or count-in) */}
          <div
            className="text-[19px] tracking-[0.06em] tabular-nums"
            style={{ fontFamily: 'ui-monospace, "SF Mono", "JetBrains Mono", Menlo, monospace' }}
          >
            {isCountdown ? (
              <span className="text-white/80">Ready · {countdownVal ?? 3}</span>
            ) : (
              <>
                <span className="text-white">{recClock.spaced}</span>
                <span className="text-white/35">{recClock.frac}</span>
              </>
            )}
          </div>

          {/* Right: Rounded red Stop square */}
          <button
            type="button"
            onClick={isCountdown ? onCancelRecord : onStopRecord}
            aria-label={isCountdown ? 'Cancel recording' : 'Stop recording'}
            data-testid="home-stop-record-btn"
            className="flex h-11 w-11 items-center justify-center cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded-full"
          >
            <span className="block h-[32px] w-[32px] rounded-[9px] bg-[#E54836]" />
          </button>
        </div>

        {/* STATE C: PLAYBACK + FULL-SCREEN VOICE MEMOS TRANSCRIPTION */}
        <div
          data-testid="home-playback-tray"
          aria-hidden={!isPlaybackMode}
          onPointerDown={handleTrayPointerDown}
          onPointerMove={handleTrayPointerMove}
          onPointerUp={handleTrayPointerEnd}
          onPointerCancel={handleTrayPointerEnd}
          className="absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-md flex-col justify-end touch-none"
          style={{
            height: isTranscriptExpanded ? '100%' : 'calc(194px + env(safe-area-inset-bottom))',
            paddingTop: isTranscriptExpanded ? 'max(1.25rem, env(safe-area-inset-top))' : '6px',
            paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))',
            opacity: isPlaybackMode ? 1 : 0,
            pointerEvents: isPlaybackMode ? 'auto' : 'none',
            transform: isPlaybackMode ? 'translateY(0)' : 'translateY(14px)',
            transition:
              'height 400ms cubic-bezier(0.32, 0.72, 0, 1), padding-top 400ms cubic-bezier(0.32, 0.72, 0, 1), opacity 220ms cubic-bezier(0.23, 1, 0.32, 1), transform 320ms cubic-bezier(0.32, 0.72, 0, 1)',
          }}
        >
          {/* Top swipe-up / swipe-down grabber pill (44px touch height) */}
          <button
            type="button"
            onClick={handleGrabberClick}
            aria-label={isTranscriptExpanded ? 'Collapse transcription' : 'Expand full-screen transcription'}
            aria-expanded={isTranscriptExpanded}
            data-testid="home-playback-grabber"
            className="lq-no-press group -my-2 flex min-h-[44px] w-full shrink-0 items-center justify-center cursor-ns-resize focus-visible:outline-none"
          >
            <span className="h-[4px] w-10 rounded-full bg-white/25 group-hover:bg-white/45 transition-colors" />
          </button>

          {/* Full-screen Voice Memos Transcription body */}
          <div
            className="flex min-h-0 flex-col overflow-hidden px-7"
            style={{
              flex: isTranscriptExpanded ? '1 1 0px' : '0 1 0px',
              opacity: isTranscriptExpanded ? 1 : 0,
              transition:
                'flex-grow 400ms cubic-bezier(0.32, 0.72, 0, 1), opacity 260ms cubic-bezier(0.23, 1, 0.32, 1)',
            }}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] pt-2 pb-4">
              <span className="truncate text-[16px] font-semibold tracking-[-0.01em] text-white/95">
                {playbackTarget?.title || 'Voice Take'}
              </span>
              <span className="shrink-0 pl-3 text-xs font-medium uppercase tracking-[0.14em] text-white/45">
                Transcript
              </span>
            </div>

            <div
              ref={transcriptScrollRef}
              data-transcript-scroll="true"
              className="min-h-0 flex-1 overflow-y-auto py-7 space-y-6 touch-pan-y"
            >
              {transcriptLines.length > 0 ? (
                transcriptLines.map((line, idx) => {
                  const isActive = idx === activeLineIdx;
                  const isPast = idx < activeLineIdx;
                  return (
                    <button
                      key={`${idx}-${line.startSec}`}
                      type="button"
                      onClick={() => onSeek(line.startSec)}
                      className={`block w-full origin-left text-left text-[23px] leading-snug transition-[opacity,transform,color] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer ${
                        isActive
                          ? 'scale-[1.04] font-bold text-white'
                          : isPast
                            ? 'scale-100 font-semibold text-white/35 hover:text-white/55'
                            : 'scale-100 font-semibold text-white/45 hover:text-white/65'
                      }`}
                    >
                      {line.text}
                    </button>
                  );
                })
              ) : playbackTarget?.transcriptionStatus === 'pending' ? (
                <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                  <div className="mb-3 flex items-center gap-1.5" aria-hidden="true">
                    <span className="h-2 w-2 rounded-full bg-white/60 animate-pulse" />
                    <span className="h-2 w-2 rounded-full bg-white/60 animate-pulse [animation-delay:150ms]" />
                    <span className="h-2 w-2 rounded-full bg-white/60 animate-pulse [animation-delay:300ms]" />
                  </div>
                  <p className="text-[15px] font-medium text-white/70">Transcribing your take…</p>
                </div>
              ) : (
                <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                  <p className="text-[15px] text-white/50">
                    Synced lines appear after recording or transcription
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Anchored bottom transport: Morphing Waveform <-> Playback Line + Mono Clock + [Trash · Play/Pause · Sheet] */}
          <div className="shrink-0">
            <div
              ref={pbWaveWrapRef}
              data-no-swipe="true"
              onPointerDown={handleWaveDown}
              onPointerMove={handleWaveMove}
              onPointerUp={handleWaveUp}
              onPointerCancel={handleWaveUp}
              role="slider"
              aria-label="Audio scrubber"
              aria-valuemin={0}
              aria-valuemax={Math.round(safeDur)}
              aria-valuenow={Math.round(clampedTime)}
              tabIndex={isPlaybackMode ? 0 : -1}
              className="relative w-full cursor-pointer touch-none"
              style={{
                height: isTranscriptExpanded ? '26px' : '50px',
                transition: 'height 400ms cubic-bezier(0.32, 0.72, 0, 1)',
              }}
            >
              <canvas ref={pbCanvasRef} className="block h-full w-full" />
            </div>

            {/* Smaller refined monospace timestamp */}
            <div
              className="mt-2 mb-3.5 text-center text-[15px] leading-none tracking-[0.05em] tabular-nums"
              style={{ fontFamily: 'ui-monospace, "SF Mono", "JetBrains Mono", Menlo, monospace' }}
            >
              <span className="font-medium text-white/95">{pbClock.compact}</span>
              <span className="font-normal text-white/35">{pbClock.frac}</span>
            </div>

            {/* Bottom 3 controls: [Trash] · [Play/Pause] · [Sheet -> Save & Open Editor] */}
            <div className="grid grid-cols-3 items-center px-9">
              <div className="flex justify-start">
                {playbackTarget?.canDelete !== false && (
                <button
                  type="button"
                  data-no-swipe="true"
                  onClick={onTrash}
                  aria-label={playbackTarget?.isFreshTake ? 'Discard take' : 'Delete item'}
                  data-testid="home-playback-trash-btn"
                  className="flex h-11 w-11 items-center justify-center rounded-full text-white/75 hover:text-[#EF5343] transition-colors duration-150 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                >
                  <Trash2 className="h-5 w-5" strokeWidth={1.9} />
                </button>
                )}
              </div>

              <div className="flex justify-center">
                <button
                  type="button"
                  data-no-swipe="true"
                  onClick={onTogglePlay}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  data-testid="home-playback-toggle-btn"
                  className="flex h-12 w-12 items-center justify-center rounded-full text-white transition-colors duration-150 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                >
                  {isPlaying ? (
                    <Pause className="h-[22px] w-[22px] fill-current" />
                  ) : (
                    <Play className="ml-0.5 h-[22px] w-[22px] fill-current" />
                  )}
                </button>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  data-no-swipe="true"
                  onClick={onOpenEditor}
                  aria-label="Open in Editor"
                  data-testid="home-playback-editor-btn"
                  className="flex h-11 w-11 items-center justify-center rounded-full text-white/85 hover:text-white transition-colors duration-150 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                >
                  <FileText className="h-[21px] w-[21px]" strokeWidth={1.9} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
