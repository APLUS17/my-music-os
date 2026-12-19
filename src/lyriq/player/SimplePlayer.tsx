'use client';

import type { AudioEngine } from './cdx/audio/engine';
import { TRACKS } from './cdx/audio/tracks';
import type { LibraryTrack } from './library';
import { useEngineEvents } from './useEngine';

/** The plain LYRIQ look: big cover for what is playing, then the whole library to pick from. */
export default function SimplePlayer({ engine, tracks, onSelect }: { engine: AudioEngine; tracks: LibraryTrack[]; onSelect: (index: number) => void }) {
  useEngineEvents(engine);
  const current = TRACKS[engine.trackIndex]?.id;
  const nowIdx = tracks.findIndex(t => t.id === current);
  const now = nowIdx >= 0 ? tracks[nowIdx] : tracks[0];

  return (
    <div className="flex-1 overflow-y-auto">
      {now ? (
        <div className="mx-auto flex max-w-md flex-col items-center px-6 pt-4 pb-6 text-center">
          <div
            className="flex aspect-square w-full max-w-[280px] items-center justify-center rounded-3xl text-7xl font-semibold text-white/90"
            style={{ background: `linear-gradient(155deg, ${now.accent} 0%, ${now.accent}99 38%, #0a0a0b 100%)` }}
          >
            {(now.title.trim().charAt(0) || '♪').toUpperCase()}
          </div>
          <h2 className="mt-5 text-[22px] font-semibold text-[var(--lq-ink)]">{now.title}</h2>
          <p className="text-[15px] text-[var(--lq-muted)]">{now.subtitle}{now.bpm ? ` · ${Math.round(now.bpm)} BPM` : ''}</p>
        </div>
      ) : null}
      <ul className="mx-auto max-w-md px-3 pb-6">
        {tracks.map((t, i) => (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => onSelect(i)}
              className={`flex min-h-[56px] w-full items-center gap-3 rounded-xl px-3 text-left cursor-pointer ${t.id === now?.id ? 'bg-[var(--lq-surface)]' : ''}`}
            >
              <span className="h-10 w-10 shrink-0 rounded-lg" style={{ background: `linear-gradient(155deg, ${t.accent}, #0a0a0b)` }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] text-[var(--lq-ink)]">{t.title}</span>
                <span className="block truncate text-[13px] text-[var(--lq-muted)]">{t.subtitle}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
