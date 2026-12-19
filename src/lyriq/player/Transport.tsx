'use client';

import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import type { AudioEngine } from './cdx/audio/engine';
import { fmtTime } from './cdx/audio/tracks';
import { useEngineClock, useEngineEvents } from './useEngine';

/** Play, skip and seek. The same bar sits under both player styles. */
export default function Transport({ engine, hasTracks, onPlay }: { engine: AudioEngine; hasTracks: boolean; onPlay: () => void }) {
  useEngineEvents(engine);
  const { time, duration } = useEngineClock(engine);
  const frac = duration > 0 ? Math.min(1, time / duration) : 0;
  const btn = 'flex h-12 w-12 items-center justify-center rounded-full text-[var(--lq-ink)] disabled:opacity-30 cursor-pointer';

  return (
    <div className="shrink-0 border-t border-[var(--lq-keyline)] bg-[var(--lq-bg)] px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
      <input
        type="range"
        min={0}
        max={1000}
        value={Math.round(frac * 1000)}
        disabled={!hasTracks || duration <= 0}
        onChange={e => engine.seek(Number(e.target.value) / 1000)}
        aria-label="Seek"
        className="h-6 w-full cursor-pointer accent-[var(--lq-accent)] disabled:opacity-30"
      />
      <div className="mt-0.5 flex justify-between text-[11px] tabular-nums text-[var(--lq-muted)]">
        <span>{fmtTime(time)}</span>
        <span>{fmtTime(duration || undefined)}</span>
      </div>
      <div className="mt-1 flex items-center justify-center gap-6">
        <button type="button" className={btn} disabled={!hasTracks} aria-label="Previous" onClick={() => { engine.unlock(); engine.prev(); }}>
          <SkipBack className="h-6 w-6" />
        </button>
        <button
          type="button"
          disabled={!hasTracks}
          aria-label={engine.playing ? 'Pause' : 'Play'}
          onClick={onPlay}
          className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--lq-ink)] text-[var(--lq-bg)] disabled:opacity-30 cursor-pointer"
        >
          {engine.playing ? <Pause className="h-7 w-7" /> : <Play className="h-7 w-7 translate-x-0.5" />}
        </button>
        <button type="button" className={btn} disabled={!hasTracks} aria-label="Next" onClick={() => { engine.unlock(); engine.next(); }}>
          <SkipForward className="h-6 w-6" />
        </button>
      </div>
    </div>
  );
}
