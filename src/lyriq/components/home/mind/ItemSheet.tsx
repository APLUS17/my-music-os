/**
 * The opened card: the whole thing, where LYRIQ put it, what it goes with, and one way
 * into the editor. Nothing to fill in or sort.
 */
import { useEffect, useState } from 'react';
import { Info, Pause, Pin, PinOff, Play, Sparkles, Trash2 } from 'lucide-react';
import { TYPE_COLORS, TYPE_SHORT, describeReason, relatedTo, type LibraryItem } from '../../../utils/mind';
import { formatDuration } from '../../../utils/library';
import BottomSheet, { primaryBtn } from '../BottomSheet';
import { SERIF, agoShort, barsFor, itemTitle } from './ItemCard';
import type { MindState } from './useMind';
import type { CardAudio } from './useCardAudio';

interface Props {
  item: LibraryItem | null;
  mind: MindState;
  byId: Map<string, LibraryItem>;
  audio: CardAudio;
  onClose: () => void;
  onOpenItem: (id: string) => void;
  onWrite: (id: string) => void;
  onTogglePin: (sessionId: string) => void;
  onSongInfo: (sessionId: string) => void;
  onTurnIntoSong: (sessionId: string) => void;
  onDelete: (sessionId: string) => void;
}

export function writeLabel(it: LibraryItem): string {
  if (it.bit.kind === 'song') return 'Open song';
  if (it.bit.kind === 'beat') return 'Write over this beat';
  if (it.bit.kind === 'take' && it.session && !it.session.isIdea) return 'Open its song';
  return 'Write with this';
}

export function playUrl(it: LibraryItem): string | undefined {
  return it.take?.audioUrl ?? it.beat?.audioUrl;
}

export default function ItemSheet({ item, mind, byId, audio, onClose, onOpenItem, onWrite, onTogglePin, onSongInfo, onTurnIntoSong, onDelete }: Props) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => setConfirmDelete(false), [item?.bit.id]);

  const it = item;
  const related = it && mind ? relatedTo(mind.index, it.bit.id, 6).filter(r => byId.has(r.id)).slice(0, 4) : [];
  const book = it && mind ? mind.songbookOf.get(it.bit.id) : undefined;
  const isSessionItem = !!it?.session && it.bit.id === it.session.id;
  const url = it ? playUrl(it) : undefined;
  const playing = !!it && audio.playingId === it.bit.id;

  return (
    <BottomSheet open={!!it} onClose={onClose} title={it ? itemTitle(it) : ''}>
      {it ? (
        <div className="px-3 pb-2">
          <p className="flex items-center gap-1.5 text-xs text-[var(--lq-muted)]">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: TYPE_COLORS[it.type] }} aria-hidden="true" />
            {TYPE_SHORT[it.type]} · {agoShort(it.bit.createdAt)}
            {it.bit.bpm ? ` · ${Math.round(it.bit.bpm)} BPM` : ''}
            {it.bit.key ? ` · ${it.bit.key}` : ''}
          </p>

          {url ? (
            <div className="mt-3 flex items-center gap-3 rounded-2xl bg-[rgb(var(--lq-ink-rgb)/0.05)] p-2.5">
              <button
                type="button"
                onClick={() => audio.toggle(it.bit.id, url)}
                aria-label={playing ? 'Pause' : 'Play'}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white cursor-pointer"
                style={{ background: it.type === 'recordings' ? TYPE_COLORS.recordings : TYPE_COLORS.songs }}
              >
                {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
              </button>
              <span className="flex h-9 flex-1 items-center gap-[2px]" aria-hidden="true">
                {barsFor(it, 40).map((h, i, arr) => (
                  <span key={i} className="flex-1 rounded-full" style={{ height: `${Math.round(h * 100)}%`, background: playing && i / arr.length <= audio.progress ? 'var(--lq-ink)' : 'rgb(var(--lq-ink-rgb) / 0.2)' }} />
                ))}
              </span>
              {it.bit.durationSec ? <span className="shrink-0 text-xs tabular-nums text-[var(--lq-muted)]">{formatDuration(Math.round(it.bit.durationSec))}</span> : null}
            </div>
          ) : null}
          {audio.error && url ? <p className="mt-1.5 text-xs text-[#ff453a]">{audio.error}</p> : null}

          {it.bit.text ? (
            <p className={`mt-3 whitespace-pre-line text-[17px] leading-[1.5] text-[var(--lq-ink)] ${it.type === 'recordings' ? 'italic' : ''}`} style={{ fontFamily: SERIF }}>
              {it.bit.text}
            </p>
          ) : null}

          {book ? (
            <p className="mt-4 flex items-center gap-1.5 text-[13px] text-[var(--lq-muted)]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> LYRIQ put this in <span className="font-medium text-[var(--lq-ink)]">{book.name}</span>
            </p>
          ) : null}

          {related.length ? (
            <div className="mt-4">
              <p className="text-[11px] font-semibold tracking-[0.12em] text-[var(--lq-muted)] uppercase">Goes with</p>
              <ul className="mt-1.5">
                {related.map(r => {
                  const other = byId.get(r.id)!;
                  return (
                    <li key={r.id}>
                      <button type="button" onClick={() => onOpenItem(r.id)} className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-2 text-left hover:bg-[rgb(var(--lq-ink-rgb)/0.06)] cursor-pointer">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: TYPE_COLORS[other.type] }} aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate text-[15px]">{itemTitle(other)}</span>
                        <span className="shrink-0 text-xs text-[var(--lq-muted)]">{r.reasons[0] ? describeReason(r.reasons[0]) : ''}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          <button type="button" onClick={() => onWrite(it.bit.id)} className={`${primaryBtn} mt-5 w-full text-[15px]`}>
            {writeLabel(it)}
          </button>

          {isSessionItem ? (
            <div className="mt-3 flex items-center justify-center gap-1 text-[13px] text-[var(--lq-muted)]">
              <button type="button" onClick={() => onTogglePin(it.session!.id)} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3 hover:text-[var(--lq-ink)] cursor-pointer">
                {it.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                {it.pinned ? 'Unpin' : 'Pin'}
              </button>
              {it.session!.isIdea ? (
                <button type="button" onClick={() => onTurnIntoSong(it.session!.id)} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3 hover:text-[var(--lq-ink)] cursor-pointer">
                  Turn into song
                </button>
              ) : (
                <button type="button" onClick={() => onSongInfo(it.session!.id)} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3 hover:text-[var(--lq-ink)] cursor-pointer">
                  <Info className="h-3.5 w-3.5" /> Song info
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (!confirmDelete) return setConfirmDelete(true);
                  onDelete(it.session!.id);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-[#ff453a] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {confirmDelete ? 'Tap again to let go' : 'Let go'}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </BottomSheet>
  );
}
