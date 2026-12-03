'use client';

import type { CSSProperties } from 'react';

/**
 * The reward on the Saved step: the first line as a lyric card, its words lighting up one
 * by one while the chosen beat plays underneath. Words go static when motion is reduced.
 */
export default function SavedCard({ line, beatName, playing }: { line: string; beatName: string; playing: boolean }) {
  const words = line.trim() ? line.trim().split(/\s+/) : [];
  return (
    <div className="lq-rise overflow-hidden rounded-3xl border border-ios-border bg-ios-card p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <span data-lq="section-label" className="rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-500">
          Verse
        </span>
        {beatName && <span className="truncate text-[12px] text-ios-secondary">{beatName}</span>}
      </div>
      {words.length > 0 ? (
        <p data-lq="lyric" className="text-[24px] font-medium leading-snug tracking-tight">
          {words.map((w, i) => (
            <span key={i} style={{ '--i': i } as CSSProperties} className="lq-word">
              {w}{' '}
            </span>
          ))}
        </p>
      ) : (
        <p data-lq="lyric" className="text-[22px] leading-snug text-ios-tertiary">
          Your first verse goes here
        </p>
      )}
      <div className="mt-4 flex h-6 items-end gap-[3px]" aria-hidden>
        {Array.from({ length: 28 }, (_, i) => (
          <span
            key={i}
            style={{ '--i': i, '--d': `${0.8 + (i % 4) * 0.2}s`, height: `${40 + ((i * 37) % 60)}%`, animationPlayState: playing ? 'running' : 'paused' } as CSSProperties}
            className={`lq-eq-bar flex-1 rounded-full ${playing ? 'bg-amber-500' : 'bg-ios-elevated'}`}
          />
        ))}
      </div>
    </div>
  );
}
