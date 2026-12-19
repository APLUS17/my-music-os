/**
 * The card's menu: its title and a short list of actions. Tapping the card itself opens the editor,
 * so this only opens from the card's "more" button and has no open button, preview or close button.
 */
import { useEffect, useState } from 'react';
import { Info, Pin, PinOff, Share2, Trash2 } from 'lucide-react';
import type { LibraryItem } from '../../../utils/mind';
import BottomSheet from '../BottomSheet';
import { itemTitle } from './ItemCard';

interface Props {
  item: LibraryItem | null;
  onClose: () => void;
  onWrite: (id: string) => void;
  onTogglePin: (sessionId: string) => void;
  onSongInfo: (sessionId: string) => void;
  onTurnIntoSong: (sessionId: string) => void;
  onDelete: (sessionId: string) => void;
  onShare?: (sessionId: string) => void;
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

const row = 'flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-left text-[16px] whitespace-nowrap hover:bg-[rgb(var(--lq-ink-rgb)/0.06)] cursor-pointer';

export default function ItemSheet({ item, onClose, onWrite, onTogglePin, onSongInfo, onTurnIntoSong, onDelete, onShare }: Props) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => setConfirmDelete(false), [item?.bit.id]);

  const it = item;
  const isSessionItem = !!it?.session && it.bit.id === it.session.id;

  return (
    <BottomSheet open={!!it} onClose={onClose} title={it ? itemTitle(it) : ''} hideClose>
      {it ? (
        <div className="px-1 pb-2">
          {isSessionItem ? (
            <>
              <button type="button" onClick={() => onTogglePin(it.session!.id)} className={row}>
                {it.pinned ? <PinOff className="h-4 w-4 text-[var(--lq-muted)]" /> : <Pin className="h-4 w-4 text-[var(--lq-muted)]" />}
                {it.pinned ? 'Unpin' : 'Pin'}
              </button>
              {it.session!.isIdea ? (
                <button type="button" onClick={() => onTurnIntoSong(it.session!.id)} className={row}>
                  <Info className="h-4 w-4 text-[var(--lq-muted)]" />
                  Turn into song
                </button>
              ) : (
                <button type="button" onClick={() => onSongInfo(it.session!.id)} className={row}>
                  <Info className="h-4 w-4 text-[var(--lq-muted)]" />
                  Song info
                </button>
              )}
              {onShare ? (
                <button type="button" onClick={() => onShare(it.session!.id)} className={row}>
                  <Share2 className="h-4 w-4 text-[var(--lq-muted)]" />
                  Share
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  if (!confirmDelete) return setConfirmDelete(true);
                  onDelete(it.session!.id);
                }}
                className={`${row} text-[#ff453a]`}
              >
                <Trash2 className="h-4 w-4" />
                {confirmDelete ? 'Tap again to delete' : 'Delete'}
              </button>
            </>
          ) : (
            <button type="button" onClick={() => onWrite(it.bit.id)} className={row}>
              {writeLabel(it)}
            </button>
          )}
        </div>
      ) : null}
    </BottomSheet>
  );
}
