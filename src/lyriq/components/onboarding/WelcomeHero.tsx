'use client';

import type { CSSProperties } from 'react';

const LINES = ['Phone on silent, heart on loud', 'Counting headlights on the ceiling', 'Out all night chasing the light'];
// Heights (0..1) of a fixed pseudo-waveform; the CSS animation breathes each bar.
const BARS = Array.from({ length: 34 }, (_, i) => 0.28 + 0.72 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.55)));

/**
 * The Welcome visual: a beat's waveform breathing, with lyric lines lighting up in turn over it.
 * It's the product in one glance. Theme tokens only; lines hold still when motion is reduced.
 */
export default function WelcomeHero() {
  return (
    <div className="w-full select-none" aria-hidden>
      <div className="mb-4 flex items-center gap-2">
        <span data-lq="section-label" className="rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-500">
          Verse
        </span>
        <span className="font-mono text-[11px] tabular-nums text-ios-tertiary">0:00</span>
      </div>
      <div className="space-y-3">
        {LINES.map((l, i) => (
          <p
            key={l}
            data-lq="lyric"
            style={{ '--i': i } as CSSProperties}
            className="lq-hero-line text-[22px] font-medium leading-snug tracking-tight text-ios-text"
          >
            {l}
          </p>
        ))}
      </div>
      <div className="mt-7 flex h-16 items-center gap-[3px]">
        {BARS.map((h, i) => (
          <span
            key={i}
            style={{ '--i': i, '--d': `${0.9 + (i % 5) * 0.17}s`, height: `${h * 100}%` } as CSSProperties}
            className="lq-eq-bar flex-1 rounded-full bg-amber-500/80"
          />
        ))}
      </div>
    </div>
  );
}
