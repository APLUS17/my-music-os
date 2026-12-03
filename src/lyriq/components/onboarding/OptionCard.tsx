'use client';

import type { CSSProperties, ReactNode } from 'react';
import { Check } from 'lucide-react';

/** A tappable choice row used by the goal and beat steps. */
export default function OptionCard({
  label,
  hint,
  selected,
  onClick,
  leading,
  trailing,
  role = 'checkbox',
  index = 0,
}: {
  label: string;
  hint?: string;
  selected: boolean;
  onClick: () => void;
  leading?: ReactNode;
  /** Replaces the check mark (e.g. a play button). */
  trailing?: ReactNode;
  role?: 'checkbox' | 'radio';
  /** Position in the list, for the staggered entrance. */
  index?: number;
}) {
  return (
    <div style={{ '--i': index } as CSSProperties} className="lq-rise">
    <div
      className={`${selected ? 'lq-bump ' : ''}flex w-full items-center gap-3 rounded-2xl border px-4 transition-colors ${
        selected ? 'border-amber-500 bg-amber-500/10' : 'border-ios-border bg-ios-card hover:bg-ios-elevated/40'
      }`}
    >
      <button
        type="button"
        role={role}
        aria-checked={selected}
        onClick={onClick}
        className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 py-3 text-left cursor-pointer"
      >
        {leading && <span className="shrink-0">{leading}</span>}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] font-medium text-ios-text">{label}</span>
          {hint && <span className="mt-0.5 block truncate text-[13px] text-ios-secondary">{hint}</span>}
        </span>
        {!trailing && (
          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors duration-200 ${
              selected ? 'border-amber-500 bg-amber-500 text-[var(--lq-on-accent)]' : 'border-ios-elevated'
            }`}
            aria-hidden
          >
            {selected && <Check className="lq-pop h-3.5 w-3.5" strokeWidth={3} />}
          </span>
        )}
      </button>
      {trailing}
    </div>
    </div>
  );
}
