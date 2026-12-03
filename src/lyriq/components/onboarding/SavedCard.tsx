'use client';

import type { CSSProperties } from 'react';
import SiriWave from './SiriWave';

/**
 * The reward on the Saved step: the first line as a lyric card, its words lighting up one
 * by one with the shader wave under it while the chosen beat plays. Words go static when motion is reduced.
 */
export default function SavedCard({ line, beatName }: { line: string; beatName: string }) {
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
      <div className="mt-4 h-[72px] overflow-hidden rounded-2xl bg-black">
        <SiriWave renderScale={0.5} className="h-full w-full" />
      </div>
    </div>
  );
}
