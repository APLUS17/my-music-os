import { memo, useRef } from 'react';
import { Music2, Pause, Pin, Play } from 'lucide-react';
import { TYPE_COLORS, TYPE_SHORT, type LibraryItem } from '../../../utils/mind';
import { formatDuration } from '../../../utils/library';
import { accentFor, coverGradient, initialOf } from '../cover';

export const SERIF = 'var(--font-reading, "Newsreader", "Iowan Old Style", Georgia, ui-serif, serif)';

/** "Just now", "12 min", "3 hr", "Dec 2". */
export function agoShort(ms: number, now = Date.now()): string {
  if (!ms) return '';
  const mins = Math.floor((now - ms) / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const d = new Date(ms);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) });
}

/** Display title for any item. */
export function itemTitle(it: LibraryItem): string {
  const b = it.bit;
  if (b.kind === 'song') return b.title?.trim() || 'Untitled Track';
  if (b.kind === 'beat') return b.title || 'Beat';
  if (b.title?.trim() && b.title !== 'Untitled Track') return b.title.trim();
  const first = b.text.split('\n').map(l => l.trim()).find(Boolean);
  if (first) return first.length > 60 ? `${first.slice(0, 57)}…` : first;
  if (b.kind === 'take') return it.session && !it.session.isIdea ? `Take in ${it.session.title || 'a song'}` : 'Voice idea';
  return 'Untitled';
}

/** Bars for a take without a stored waveform: steady, seeded by id. */
export function barsFor(it: LibraryItem, n = 28): number[] {
  const wf = it.take?.waveform ?? it.beat?.waveform;
  if (wf && wf.length >= 4) {
    const out: number[] = [];
    const step = wf.length / n;
    let max = 0;
    for (let i = 0; i < n; i++) {
      const v = Math.abs(wf[Math.floor(i * step)] ?? 0);
      out.push(v);
      if (v > max) max = v;
    }
    return out.map(v => (max > 0 ? 0.15 + 0.85 * (v / max) : 0.3));
  }
  let h = 0;
  for (const c of it.bit.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return Array.from({ length: n }, (_, i) => {
    h = (h * 1103515245 + 12345) >>> 0;
    return 0.2 + 0.8 * Math.abs(Math.sin(i * 0.7 + (h % 100) / 30));
  });
}

interface Props {
  item: LibraryItem;
  songbookName?: string;
  playing: boolean;
  progress: number;
  highlight?: boolean;
  onOpen: (id: string) => void;
  onPlay: (it: LibraryItem) => void;
  /** Long-press / right-click: the card's own menu (pin, delete). */
  onMore?: (id: string) => void;
}

/** The card's keyboard and screen-reader way in (cards hold their own play buttons, so the card itself can't be a button). */
function OpenButton({ title, onOpen }: { title: string; onOpen: () => void }) {
  return (
    <button type="button" onClick={e => { e.stopPropagation(); onOpen(); }} className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:inset-0 focus-visible:rounded-[10px] focus-visible:outline-2 focus-visible:outline-[var(--lq-accent)]">
      Open {title}
    </button>
  );
}

function Caption({ item, songbookName }: { item: LibraryItem; songbookName?: string }) {
  return (
    <span className="mt-2.5 flex items-center gap-1.5 text-[11px] text-[var(--lq-muted)]">
      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: TYPE_COLORS[item.type] }} />
      {songbookName === '' ? null : <><span className="truncate">{songbookName ?? TYPE_SHORT[item.type]}</span><span aria-hidden="true">·</span></>}
      <span className="shrink-0">{agoShort(item.bit.createdAt)}</span>
      {item.pinned ? <Pin className="ml-auto h-3 w-3 shrink-0 fill-current" aria-label="Pinned" /> : null}
    </span>
  );
}

/** Long-press (touch) or right-click opens the card's menu; a normal tap still opens the card. */
function useMore(onMore: ((id: string) => void) | undefined, id: string) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const clear = () => { if (timer.current != null) { window.clearTimeout(timer.current); timer.current = null; } };
  if (!onMore) return {};
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      fired.current = false;
      clear();
      timer.current = window.setTimeout(() => { fired.current = true; onMore(id); }, 480);
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerMove: clear,
    onPointerCancel: clear,
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); onMore(id); },
    onClickCapture: (e: React.MouseEvent) => { if (fired.current) { fired.current = false; e.stopPropagation(); e.preventDefault(); } },
  };
}

/** A take or idea with no words yet: just the shape of what was said, how long, and when. */
function Waveform({ item, playing, progress, tone }: { item: LibraryItem; playing: boolean; progress: number; tone: string }) {
  const bars = barsFor(item);
  return (
    <span className="flex h-12 w-full items-center gap-[2px]" aria-hidden="true">
      {bars.map((h, i) => (
        <span
          key={i}
          className="flex-1 rounded-full"
          style={{ height: `${Math.round(h * 100)}%`, background: playing && i / bars.length <= progress ? tone : 'rgb(var(--lq-ink-rgb) / 0.22)' }}
        />
      ))}
    </span>
  );
}

function ItemCardInner({ item, songbookName, playing, progress, highlight, onOpen, onPlay, onMore }: Props) {
  const b = item.bit;
  const title = itemTitle(item);
  const base =
    'relative mb-2.5 block w-full break-inside-avoid rounded-[10px] text-left transition-[box-shadow,transform] duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--lq-accent)]';
  const ring = highlight ? ' ring-2 ring-[var(--lq-accent)]' : '';
  const open = () => onOpen(b.id);
  const more = useMore(onMore, b.id);

  // A loose beat: no title, the groove is the card. BPM big, bars below.
  if (b.kind === 'beat' && !item.session) {
    const bpm = b.bpm ? Math.round(b.bpm) : null;
    return (
      <div onClick={open} {...more} className={`${base}${ring} bg-[var(--lq-surface)] p-3.5`} data-testid="card" data-card="beat">
        <OpenButton title={title} onOpen={open} />
        <span className="flex items-start justify-between gap-2">
          <span>
            <span className="block text-[34px] leading-none font-light tabular-nums text-[var(--lq-ink)]">{bpm ?? '—'}</span>
            <span className="mt-1 block text-[10px] font-semibold tracking-[0.14em] uppercase text-[var(--lq-muted)]">BPM{b.key ? ` · ${b.key}` : ''}</span>
          </span>
          {item.beat?.audioUrl ? (
            <button
              type="button"
              onClick={e => { e.stopPropagation(); onPlay(item); }}
              aria-label={playing ? 'Pause beat' : 'Play beat'}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--lq-ink)] text-[var(--lq-bg)] cursor-pointer"
            >
              {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
            </button>
          ) : null}
        </span>
        <span className="mt-3 block"><Waveform item={item} playing={playing} progress={progress} tone={TYPE_COLORS.songs} /></span>
        <span className="mt-2 block truncate text-[12px] text-[var(--lq-muted)]">{title}</span>
        <Caption item={item} songbookName="Beat" />
      </div>
    );
  }

  if (item.type === 'songs') {
    const accent = item.session ? accentFor(item.session.id, item.session.coverAccent) : accentFor(b.id);
    const meta = [b.kind === 'beat' ? 'Beat' : item.beat ? 'Beat' : null, b.bpm ? `${Math.round(b.bpm)} BPM` : null, b.key ?? null].filter(Boolean).join(' · ');
    return (
      <div onClick={open} {...more} className={`${base}${ring} overflow-hidden bg-[var(--lq-surface)]`} data-testid="card">
        <OpenButton title={title} onOpen={open} />
        <span className="relative flex aspect-square w-full items-center justify-center text-5xl font-semibold text-[rgb(245_245_247/0.85)]" style={{ background: coverGradient(accent) }}>
          <span aria-hidden="true">{b.kind === 'beat' ? <Music2 className="h-10 w-10" /> : initialOf(title)}</span>
          {item.beat?.audioUrl ? (
            <button
              type="button"
              onClick={e => { e.stopPropagation(); onPlay(item); }}
              aria-label={playing ? `Pause ${title}` : `Play the beat of ${title}`}
              className="absolute right-2.5 bottom-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-[rgb(0_0_0/0.45)] text-white backdrop-blur-md cursor-pointer"
            >
              {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
            </button>
          ) : null}
        </span>
        <span className="block px-3 pt-2.5 pb-3">
          <span className="block truncate text-[15px] font-semibold text-[var(--lq-ink)]">{title}</span>
          {meta ? <span className="block truncate text-xs text-[var(--lq-muted)]">{meta}</span> : null}
          <Caption item={item} songbookName={songbookName} />
        </span>
      </div>
    );
  }

  if (item.type === 'recordings') {
    const bars = barsFor(item);
    const heard = b.text.trim();
    return (
      <div onClick={open} {...more} className={`${base}${ring} bg-[var(--lq-surface)] p-3`} data-testid="card" data-card="take">
        <OpenButton title={title} onOpen={open} />
        <span className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={e => { e.stopPropagation(); onPlay(item); }}
            aria-label={playing ? 'Pause' : 'Play recording'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white cursor-pointer"
            style={{ background: TYPE_COLORS.recordings }}
          >
            {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
          </button>
          <span className="flex h-9 flex-1 items-center gap-[2px]" aria-hidden="true">
            {bars.map((h, i) => (
              <span
                key={i}
                className="flex-1 rounded-full"
                style={{
                  height: `${Math.round(h * 100)}%`,
                  background: playing && i / bars.length <= progress ? TYPE_COLORS.recordings : 'rgb(var(--lq-ink-rgb) / 0.22)',
                }}
              />
            ))}
          </span>
          {b.durationSec ? <span className="shrink-0 text-[11px] tabular-nums text-[var(--lq-muted)]">{formatDuration(Math.round(b.durationSec))}</span> : null}
        </span>
        {heard ? (
          <span className="mt-2.5 block text-[15px] leading-snug text-[var(--lq-ink)] italic line-clamp-4" style={{ fontFamily: SERIF }}>
            “{heard}”
          </span>
        ) : null}
        <Caption item={item} songbookName={songbookName ?? ''} />
      </div>
    );
  }

  if (item.type === 'ideas') {
    return (
      <div onClick={open} {...more} className={`${base}${ring} bg-[var(--lq-ink)] p-3.5 text-[var(--lq-bg)]`} data-testid="card">
        <OpenButton title={title} onOpen={open} />
        <span className="block text-[10px] font-semibold tracking-[0.14em] uppercase opacity-60">Idea</span>
        <span className="mt-1.5 block text-[17px] leading-snug line-clamp-6" style={{ fontFamily: SERIF }}>{b.text || title}</span>
        <span className="mt-2.5 block text-[11px] opacity-60">{songbookName ? `${songbookName} · ` : ''}{agoShort(b.createdAt)}</span>
      </div>
    );
  }

  // Lyrics
  return (
    <div onClick={open} {...more} className={`${base}${ring} bg-[var(--lq-surface)] p-3.5`} data-testid="card" data-card="lyrics">
      <OpenButton title={title} onOpen={open} />
      <span className="block whitespace-pre-line text-[16px] leading-[1.4] text-[var(--lq-ink)] line-clamp-[8]" style={{ fontFamily: SERIF }}>
        {b.text || title}
      </span>
      <Caption item={item} songbookName={songbookName} />
    </div>
  );
}

const ItemCard = memo(ItemCardInner);
export default ItemCard;
