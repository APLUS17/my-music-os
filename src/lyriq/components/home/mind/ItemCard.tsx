import { memo, useRef } from 'react';
import { MoreHorizontal, Music2, Pause, Pin, Play } from 'lucide-react';
import { TYPE_COLORS, type LibraryItem } from '../../../utils/mind';
import { formatDuration, isIdeaSession } from '../../../utils/library';
import { accentFor, coverGradient, initialOf } from '../cover';
import { shortBeatTitle } from '../BeatsSheet';

export const SERIF = 'var(--font-reading, "Newsreader", "Iowan Old Style", Georgia, ui-serif, serif)';

/** "Just now", "12 min ago", "3 hr ago", "Dec 2". */
export function agoShort(ms: number, now = Date.now()): string {
  if (!ms) return '';
  const mins = Math.floor((now - ms) / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const d = new Date(ms);
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}),
  });
}

/** Display title for any item (full title kept for accessibility and Studio detail). */
export function itemTitle(it: LibraryItem): string {
  const b = it.bit;
  if (b.kind === 'song') return b.title?.trim() || 'Untitled Track';
  if (b.kind === 'beat') return b.title || 'Beat';
  if (b.title?.trim() && b.title !== 'Untitled Track') return b.title.trim();
  const first = b.text.split('\n').map(l => l.trim()).find(Boolean);
  if (first) return first.length > 60 ? `${first.slice(0, 57)}…` : first;
  if (b.kind === 'take') return it.session && !isIdeaSession(it.session) ? `Take in ${it.session.title || 'a song'}` : 'Voice idea';
  return 'Untitled';
}

/** Compact musical cue ("158 · C Maj") without redundant type words. */
function compactCardMusicalMeta(bpm?: number, key?: string): string {
  const parts: string[] = [];
  if (bpm) parts.push(`${Math.round(bpm)}`);
  if (key) {
    parts.push(key.replace(/\bMajor\b/i, 'Maj').replace(/\bMinor\b/i, 'Min'));
  }
  return parts.join(' · ');
}

/** Collapses empty vertical voids in lyric previews so text cards hug their actual line count. */
function compactLyricLines(raw: string): string {
  return raw
    .split('\n')
    .map(l => l.trimEnd())
    .filter((l, idx, arr) => l.trim().length > 0 || (idx > 0 && idx < arr.length - 1 && arr[idx - 1].trim().length > 0))
    .join('\n')
    .trim();
}

/** Bars for a take without a stored waveform: steady, seeded by id. */
export function barsFor(it: LibraryItem, n = 26): number[] {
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
    return out.map(v => (max > 0 ? 0.16 + 0.84 * (v / max) : 0.3));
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
  /** Long-press / right-click / subtle hover menu (pin, info, share, delete). */
  onMore?: (id: string) => void;
}

function OpenButton({ title, onOpen }: { title: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={e => {
        e.stopPropagation();
        onOpen();
      }}
      className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:inset-0 focus-visible:rounded-2xl focus-visible:outline-2 focus-visible:outline-[var(--lq-accent)]"
    >
      Open {title}
    </button>
  );
}

/** Quiet, hover/focus-revealed corner button (long-press / context-menu opens the same sheet on touch). */
function SubtleMoreButton({ onMore, id }: { onMore?: (id: string) => void; id: string }) {
  if (!onMore) return null;
  return (
    <button
      type="button"
      aria-label="More"
      onClick={e => {
        e.stopPropagation();
        onMore(id);
      }}
      className="absolute top-1.5 right-1.5 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-md opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
    >
      <MoreHorizontal className="h-4 w-4" />
    </button>
  );
}

function Waveform({ item, playing, progress, tone }: { item: LibraryItem; playing: boolean; progress: number; tone: string }) {
  const bars = barsFor(item);
  return (
    <span className="flex h-10 w-full items-center gap-[2px]" aria-hidden="true">
      {bars.map((h, i) => (
        <span
          key={i}
          className="flex-1 rounded-full"
          style={{
            height: `${Math.round(h * 100)}%`,
            background: playing && i / bars.length <= progress ? tone : 'rgb(var(--lq-ink-rgb) / 0.22)',
          }}
        />
      ))}
    </span>
  );
}

function ItemCardInner({ item, songbookName, playing, progress, highlight, onOpen, onPlay, onMore }: Props) {
  const b = item.bit;
  const fullTitle = itemTitle(item);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handlePointerDown = () => {
    if (!onMore) return;
    longPressFiredRef.current = false;
    clearLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressFiredRef.current = true;
      onMore(b.id);
    }, 450);
  };

  const handleClick = () => {
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return;
    }
    onOpen(b.id);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    if (!onMore) return;
    e.preventDefault();
    onMore(b.id);
  };

  const base =
    'group relative block w-full rounded-[14px] text-left transition-[box-shadow,transform] duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--lq-accent)] select-none';
  const ring = highlight ? ' ring-2 ring-[var(--lq-accent)]' : '';
  const cardEvents = {
    onClick: handleClick,
    onPointerDown: handlePointerDown,
    onPointerUp: clearLongPress,
    onPointerLeave: clearLongPress,
    onPointerCancel: clearLongPress,
    onContextMenu: handleContextMenu,
  };

  // 1. Standalone Beat Card: BPM hero + inline play button, clean short title, zero duplicate type labels
  if (b.kind === 'beat' && !item.session) {
    const bpm = b.bpm ? Math.round(b.bpm) : null;
    const displayName = shortBeatTitle(fullTitle);
    const when = agoShort(b.createdAt);
    return (
      <div {...cardEvents} className={`${base}${ring} bg-[var(--lq-surface)] border border-[var(--lq-keyline)] p-3.5`} data-testid="card" data-card="beat">
        <OpenButton title={fullTitle} onOpen={() => onOpen(b.id)} />
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0">
            <span className="block text-[30px] leading-none font-light tabular-nums text-[var(--lq-ink)]">{bpm ?? '—'}</span>
            <span className="mt-1 block text-[11px] font-medium tracking-[0.1em] uppercase text-[var(--lq-muted)] truncate">
              {b.key ? `BPM · ${b.key.replace(/\bMajor\b/i, 'Maj').replace(/\bMinor\b/i, 'Min')}` : 'BPM'}
            </span>
          </span>
          {item.beat?.audioUrl ? (
            <button
              type="button"
              onClick={e => { e.stopPropagation(); onPlay(item); }}
              aria-label={playing ? 'Pause beat' : 'Play beat'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--lq-ink)] text-[var(--lq-bg)] active:scale-95 transition-transform cursor-pointer"
            >
              {playing ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />}
            </button>
          ) : null}
        </span>
        <span className="mt-3 block"><Waveform item={item} playing={playing} progress={progress} tone={TYPE_COLORS.songs} /></span>
        <span className="mt-2.5 flex items-center justify-between gap-2">
          <span className="truncate text-[13px] font-medium text-[var(--lq-ink)]">{displayName}</span>
          {when ? <span className="shrink-0 text-[11px] text-[var(--lq-muted)]">{when}</span> : null}
        </span>
      </div>
    );
  }

  // 2. Song / Beat-backed Song Card: art cover with top-right [▶], short clean title, single compact meta line (no double "Beat" + "Song" stack)
  if (item.type === 'songs') {
    const accent = item.session ? accentFor(item.session.id, item.session.coverAccent) : accentFor(b.id);
    const displayName = item.beat || b.kind === 'beat' ? shortBeatTitle(fullTitle) : fullTitle;
    const musical = compactCardMusicalMeta(b.bpm, b.key);
    const when = agoShort(b.createdAt);
    const footerLine = [songbookName || null, musical || null, when || null].filter(Boolean).join(' · ');

    return (
      <div {...cardEvents} className={`${base}${ring} overflow-hidden bg-[var(--lq-surface)] border border-[var(--lq-keyline)]`} data-testid="card">
        <OpenButton title={fullTitle} onOpen={() => onOpen(b.id)} />
        <span
          className="relative flex aspect-[4/3] w-full items-center justify-center text-4xl font-semibold text-[rgb(245_245_247/0.85)]"
          style={{ background: coverGradient(accent) }}
        >
          <span aria-hidden="true">{b.kind === 'beat' || item.beat ? <Music2 className="h-9 w-9" /> : initialOf(displayName)}</span>
          {item.beat?.audioUrl ? (
            <button
              type="button"
              onClick={e => { e.stopPropagation(); onPlay(item); }}
              aria-label={playing ? `Pause ${displayName}` : `Play ${displayName}`}
              className="absolute top-2.5 right-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md active:scale-95 transition-transform cursor-pointer"
            >
              {playing ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />}
            </button>
          ) : (
            <SubtleMoreButton onMore={onMore} id={b.id} />
          )}
          {item.pinned ? (
            <span className="absolute top-2.5 left-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-md">
              <Pin className="h-3 w-3 fill-current" aria-label="Pinned" />
            </span>
          ) : null}
        </span>
        <span className="block px-3 py-2.5">
          <span className="block truncate text-[14px] font-semibold text-[var(--lq-ink)]" title={fullTitle}>
            {displayName}
          </span>
          {footerLine ? (
            <span className="mt-0.5 block truncate text-[11px] tabular-nums text-[var(--lq-muted)]">
              {footerLine}
            </span>
          ) : null}
        </span>
      </div>
    );
  }

  // 3. Take / Recording Card: compact play + waveform, clean transcript without smart quotes, duration paired cleanly beside timestamp
  if (item.type === 'recordings') {
    const bars = barsFor(item, 22);
    const heard = b.text.trim();
    const durLabel = b.durationSec ? formatDuration(Math.max(1, Math.round(b.durationSec))) : '';
    const when = agoShort(b.createdAt);
    const footerLine = [durLabel || null, when || null].filter(Boolean).join(' · ');

    return (
      <div {...cardEvents} className={`${base}${ring} bg-[var(--lq-surface)] border border-[var(--lq-keyline)] p-3`} data-testid="card" data-card="take">
        <OpenButton title={fullTitle} onOpen={() => onOpen(b.id)} />
        <SubtleMoreButton onMore={onMore} id={b.id} />
        <span className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={e => { e.stopPropagation(); onPlay(item); }}
            aria-label={playing ? 'Pause' : 'Play recording'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white active:scale-95 transition-transform cursor-pointer"
            style={{ background: TYPE_COLORS.recordings }}
          >
            {playing ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />}
          </button>
          <span className="flex h-8 flex-1 items-center gap-[2px]" aria-hidden="true">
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
        </span>
        {heard ? (
          <span className="mt-2.5 block text-[14px] leading-snug text-[var(--lq-ink)] line-clamp-3">
            {heard}
          </span>
        ) : null}
        <span className="mt-2 flex items-center gap-1.5 text-[11px] tabular-nums text-[var(--lq-muted)]">
          <span className="truncate">{footerLine}</span>
          {item.pinned ? <Pin className="ml-auto h-3 w-3 shrink-0 fill-current" aria-label="Pinned" /> : null}
        </span>
      </div>
    );
  }

  // 4. Idea Card: tight text hugging line count, no noisy corner chrome
  if (item.type === 'ideas') {
    const cleanText = compactLyricLines(b.text || fullTitle);
    return (
      <div {...cardEvents} className={`${base}${ring} bg-[var(--lq-ink)] p-3.5 text-[var(--lq-bg)]`} data-testid="card">
        <OpenButton title={fullTitle} onOpen={() => onOpen(b.id)} />
        <SubtleMoreButton onMore={onMore} id={b.id} />
        <span className="block whitespace-pre-line text-[16px] leading-[1.38] line-clamp-6" style={{ fontFamily: SERIF }}>
          {cleanText}
        </span>
        <span className="mt-2 flex items-center gap-1.5 text-[11px] opacity-60">
          <span>{songbookName ? `${songbookName} · ` : ''}{agoShort(b.createdAt)}</span>
          {item.pinned ? <Pin className="ml-auto h-3 w-3 shrink-0 fill-current" aria-label="Pinned" /> : null}
        </span>
      </div>
    );
  }

  // 5. Lyrics Card: serif typography already communicates "Lyrics" — drop redundant label, hug actual line count tightly!
  const cleanLyrics = compactLyricLines(b.text || fullTitle);
  return (
    <div {...cardEvents} className={`${base}${ring} bg-[var(--lq-surface)] border border-[var(--lq-keyline)] p-3.5`} data-testid="card" data-card="lyrics">
      <OpenButton title={fullTitle} onOpen={() => onOpen(b.id)} />
      <SubtleMoreButton onMore={onMore} id={b.id} />
      <span className="block whitespace-pre-line text-[15px] leading-[1.42] text-[var(--lq-ink)] line-clamp-6" style={{ fontFamily: SERIF }}>
        {cleanLyrics}
      </span>
      <span className="mt-2 flex items-center gap-1.5 text-[11px] text-[var(--lq-muted)]">
        <span>{songbookName ? `${songbookName} · ` : ''}{agoShort(b.createdAt)}</span>
        {item.pinned ? <Pin className="ml-auto h-3 w-3 shrink-0 fill-current" aria-label="Pinned" /> : null}
      </span>
    </div>
  );
}

const ItemCard = memo(ItemCardInner);
export default ItemCard;
