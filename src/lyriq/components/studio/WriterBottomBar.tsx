'use client';

import { memo, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { Play, Pause, SlidersHorizontal, ChevronLeft } from 'lucide-react';

export interface WriterBottomBarProps {
  currentTime: number;
  totalDuration: number;
  hasAudio: boolean;
  isPlaying: boolean;
  isRecording: boolean;
  isCountingDown: boolean;
  countdownVal: number | null;
  onSeekToTime: (timeSec: number) => void;
  onOpenLyricView: () => void;
  onToggleMixerSheet: () => void;
  onTogglePlay: () => void;
  onToggleRecord: () => void;
}

/**
 * Demo-inspired dock-free Writer bottom row:
 * - Edge-to-edge playback line with leading dot right above the icons (draggable to scrub).
 * - Bare transparent bottom row: [< ≡ Lyric View]  [Sliders]  [Play/Pause]  [● Record].
 */
function WriterBottomBar({
  currentTime,
  totalDuration,
  hasAudio,
  isPlaying,
  isRecording,
  isCountingDown,
  countdownVal,
  onSeekToTime,
  onOpenLyricView,
  onToggleMixerSheet,
  onTogglePlay,
  onToggleRecord,
}: WriterBottomBarProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const scrubbingRef = useRef(false);

  const effectiveDuration = Math.max(1, totalDuration);
  const pct = Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100));
  const showLine = isRecording || isPlaying || currentTime > 0.05 || hasAudio;

  const seekFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el || isRecording || isCountingDown) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeekToTime(ratio * effectiveDuration);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isRecording || isCountingDown) return;
    scrubbingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    seekFromClientX(e.clientX);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    seekFromClientX(e.clientX);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="w-full shrink-0 select-none bg-[var(--lq-bg)]">
      {/* Edge-to-edge Demo playback line with leading dot */}
      <div
        className={`w-full transition-opacity duration-200 ${
          showLine ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div
          ref={trackRef}
          role="slider"
          aria-label="Song playback progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(effectiveDuration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={e => {
            if (isRecording || isCountingDown) return;
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              onSeekToTime(Math.min(effectiveDuration, currentTime + 5));
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault();
              onSeekToTime(Math.max(0, currentTime - 5));
            }
          }}
          className={`w-full h-7 flex items-center relative touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--lq-accent)]/60 ${
            isRecording || isCountingDown ? 'cursor-default' : 'cursor-pointer'
          }`}
        >
          <div className="w-full h-[3px] relative overflow-visible bg-[var(--lq-keyline)]/75">
            <div
              className="h-full rounded-r-full bg-[var(--lq-ink)]"
              style={{ width: `${pct}%` }}
            />
            <span
              className="w-2.5 h-2.5 rounded-full absolute top-1/2 -translate-y-1/2 -translate-x-1/2 bg-[var(--lq-ink)] shadow-sm pointer-events-none"
              style={{ left: `clamp(5px, ${pct}%, calc(100% - 5px))` }}
            />
          </div>
        </div>
      </div>

      {/* Bare bottom row — no floating dock container */}
      <footer className="max-w-xl mx-auto w-full px-6 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex items-center justify-between text-[var(--lq-ink)]">
        {/* Left: Flip to Lyric View (< ≡) */}
        <button
          type="button"
          onClick={onOpenLyricView}
          aria-label="Switch to Lyric View"
          title="Lyric View"
          className="h-11 px-2 -ml-1 rounded-full flex items-center gap-1 opacity-90 hover:opacity-100 transition-[opacity,color] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
        >
          <ChevronLeft className="w-4 h-4" strokeWidth={2} />
          <svg
            width="21"
            height="21"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            aria-hidden="true"
          >
            <line x1="5" y1="7" x2="19" y2="7" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="7" y1="17" x2="17" y2="17" />
          </svg>
        </button>

        {/* Center-left: Open minimal Lyric Studio mixer/tracks sheet */}
        <button
          type="button"
          onClick={onToggleMixerSheet}
          aria-label="Open tracks and recording sheet"
          title="Tracks & takes"
          className="w-11 h-11 rounded-full flex items-center justify-center opacity-85 hover:opacity-100 transition-[opacity,color] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
        >
          <SlidersHorizontal className="w-5 h-5" strokeWidth={1.9} />
        </button>

        {/* Center-right: Play / Pause */}
        <button
          type="button"
          onClick={onTogglePlay}
          data-guide="play"
          disabled={isRecording || isCountingDown}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          className="w-11 h-11 rounded-full flex items-center justify-center opacity-85 hover:opacity-100 transition-[opacity,color] duration-150 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
        >
          {isPlaying && !isRecording ? (
            <Pause className="w-5 h-5 fill-current" />
          ) : (
            <Play className="w-5 h-5 fill-current ml-0.5" />
          )}
        </button>

        {/* Right: Demo crisp circular Record button */}
        <button
          type="button"
          onClick={onToggleRecord}
          data-guide="record"
          aria-label={
            isCountingDown
              ? 'Cancel count-in'
              : isRecording
                ? 'Stop recording'
                : 'Start recording'
          }
          title={isRecording ? 'Stop recording' : 'Record take'}
          className="w-11 h-11 rounded-full flex items-center justify-center transition-opacity duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
        >
          <span
            className={`w-8 h-8 rounded-full border-[1.5px] flex items-center justify-center transition-colors ${
              isCountingDown ? 'border-amber-400' : 'border-[var(--lq-ink)]'
            }`}
          >
            {isCountingDown ? (
              <span className="text-xs font-bold tabular-nums text-amber-400 animate-pulse">
                {countdownVal ?? 4}
              </span>
            ) : (
              <span
                className={`bg-[#E25845] transition-[width,height,border-radius] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                  isRecording
                    ? 'w-3 h-3 rounded-[3px] animate-pulse'
                    : 'w-6 h-6 rounded-full'
                }`}
              />
            )}
          </span>
        </button>
      </footer>
    </div>
  );
}

export default memo(WriterBottomBar);
