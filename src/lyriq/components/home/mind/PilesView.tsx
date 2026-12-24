/**
 * Home as card piles. Each pile is a few cards stacked and slightly turned; tap one and it opens
 * into the grid of its cards. Piles made by type or time sit on a tinted shade, piles made by
 * meaning on the plain card shade. The only text on a pile is its name and how many it holds.
 */
import type { Pile } from './piles';
import { accentFor, coverGradient } from '../cover';
import { SERIF } from './ItemCard';

function hash(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

interface Props {
  piles: Pile[];
  onOpen: (id: string) => void;
}

export default function PilesView({ piles, onOpen }: Props) {
  return (
    <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-3 lg:grid-cols-4" data-testid="piles">
      {piles.map(p => {
        const h = hash(p.id);
        const natural = p.tone === 'natural';
        const face = natural
          ? 'bg-[rgb(var(--lq-accent-rgb)/0.14)] border-[rgb(var(--lq-accent-rgb)/0.38)]'
          : 'bg-[var(--lq-surface)] border-[var(--lq-keyline)]';
        const back = natural ? 'bg-[rgb(var(--lq-accent-rgb)/0.07)]' : 'bg-[var(--lq-elevated)]';
        const tilt = ((h % 7) - 3) * 0.9;
        const height = 128 + (h % 4) * 14 + Math.min(p.items.length, 6) * 3;
        const top = p.items[0];
        const accent = accentFor(top.bit.id, top.session?.coverAccent);
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => onOpen(p.id)}
            aria-label={`${p.label}, ${p.items.length}`}
            data-testid="pile"
            data-tone={p.tone}
            className="lq-no-press group relative block w-full text-left cursor-pointer"
            style={{ height }}
          >
            {p.items.length > 2 ? (
              <span aria-hidden="true" className={`absolute inset-0 rounded-[18px] border border-transparent ${back} transition-transform duration-200 group-active:scale-[0.98]`} style={{ transform: `rotate(${tilt - 5}deg) translate(-5px, 3px)` }} />
            ) : null}
            {p.items.length > 1 ? (
              <span aria-hidden="true" className={`absolute inset-0 rounded-[18px] border ${back} border-[var(--lq-keyline)] transition-transform duration-200 group-active:scale-[0.98]`} style={{ transform: `rotate(${tilt + 4}deg) translate(4px, 2px)` }} />
            ) : null}
            <span className={`absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[18px] border p-3.5 transition-transform duration-200 group-active:scale-[0.98] ${face}`} style={{ transform: `rotate(${tilt * 0.4}deg)` }}>
              <span aria-hidden="true" className="h-9 w-9 rounded-full opacity-90" style={{ background: coverGradient(accent) }} />
              <span>
                <span className="block text-[18px] leading-[1.15] font-light italic text-[var(--lq-ink)]" style={{ fontFamily: SERIF }}>{p.label}</span>
                <span className="mt-1 block text-[12px] tabular-nums text-[var(--lq-muted)]">{p.items.length}</span>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
