import { useState } from 'react';
import {
  ArrowLeft,
  Mic,
  MoreHorizontal,
  PenLine,
  Plus,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { SongSession } from '../../types';
import {
  agoLine,
  formatDuration,
  ideaDurationSec,
  ideaKind,
  ideaPreview,
} from '../../utils/library';
import BottomSheet, { sheetRow } from './BottomSheet';

interface IdeasScreenProps {
  ideas: SongSession[];
  onBack: () => void;
  onOpenIdea: (id: string) => void;
  onTurnIntoSong: (id: string) => void;
  onDelete: (id: string) => void;
  onQuickIdea: () => void;
}

/** The inbox: one-off takes and lines, waiting to be turned into songs. */
export default function IdeasScreen({
  ideas,
  onBack,
  onOpenIdea,
  onTurnIntoSong,
  onDelete,
  onQuickIdea,
}: IdeasScreenProps) {
  const [menuId, setMenuId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const menuIdea = ideas.find((i) => i.id === menuId) ?? null;

  const closeMenu = () => {
    setMenuId(null);
    setConfirmDelete(false);
  };

  return (
    <div className="relative h-svh w-full overflow-y-auto bg-[var(--lq-bg)] text-[var(--lq-ink)]">
      <header className="sticky top-0 z-20 flex items-center gap-1 bg-[var(--lq-bg)] px-2 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to home"
          className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--lq-ink)] cursor-pointer"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1
          className="text-xl font-semibold"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Ideas
        </h1>
        <span className="ml-auto pr-3 text-sm text-[var(--lq-muted)]">
          {ideas.length > 0 ? `${ideas.length} to sort` : ''}
        </span>
      </header>

      {ideas.length === 0 ? (
        <div className="mx-auto mt-16 max-w-xs px-6 text-center">
          <p
            className="text-lg font-semibold"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Nothing waiting
          </p>
          <p className="mt-1 text-sm text-[var(--lq-muted)]">
            Catch a line or a hum here when you don't know where it belongs yet.
            Sort it into a song later.
          </p>
        </div>
      ) : (
        <ul className="space-y-2 px-4 pb-32">
          {ideas.map((idea) => {
            const voice = ideaKind(idea) === 'voice';
            const secs = ideaDurationSec(idea);
            return (
              <li
                key={idea.id}
                className="flex items-center rounded-2xl border border-[var(--lq-keyline)] bg-[var(--lq-surface)]"
              >
                <button
                  type="button"
                  onClick={() => onOpenIdea(idea.id)}
                  className="flex min-h-[64px] min-w-0 flex-1 items-center gap-3 px-3 text-left cursor-pointer"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[rgb(var(--lq-ink-rgb)/0.08)] text-[var(--lq-ink)]">
                    {voice ? (
                      <Mic className="h-[18px] w-[18px]" />
                    ) : (
                      <PenLine className="h-[18px] w-[18px]" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-medium">
                      {ideaPreview(idea)}
                    </span>
                    <span className="block truncate text-xs text-[var(--lq-muted)]">
                      {agoLine(idea)} ·{' '}
                      {voice ? `voice ${formatDuration(secs)}` : 'line'}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setMenuId(idea.id)}
                  aria-label={`More for ${ideaPreview(idea)}`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--lq-muted)] hover:text-[var(--lq-ink)] cursor-pointer"
                >
                  <MoreHorizontal className="h-5 w-5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <button
        type="button"
        onClick={onQuickIdea}
        className="fixed right-5 bottom-[calc(1.5rem+env(safe-area-inset-bottom))] z-30 inline-flex min-h-[52px] items-center gap-2 rounded-full bg-[var(--lq-accent)] px-5 text-[15px] font-semibold text-[var(--lq-on-cta)] shadow-lg transition-transform active:scale-95 cursor-pointer"
      >
        <Plus className="h-5 w-5" />
        New idea
      </button>

      <BottomSheet
        open={menuIdea !== null}
        onClose={closeMenu}
        title={menuIdea ? ideaPreview(menuIdea) : 'Idea'}
      >
        {menuIdea ? (
          <div className="py-1">
            <button
              type="button"
              className={sheetRow}
              onClick={() => {
                onTurnIntoSong(menuIdea.id);
                closeMenu();
              }}
            >
              <Wand2 className="h-4 w-4 text-[var(--lq-muted)]" />
              Turn into song
            </button>
            <button
              type="button"
              className={`${sheetRow} text-[#ff453a]`}
              onClick={() => {
                if (!confirmDelete) return setConfirmDelete(true);
                onDelete(menuIdea.id);
                closeMenu();
              }}
            >
              <Trash2 className="h-4 w-4" />
              {confirmDelete ? 'Tap again to delete idea' : 'Delete idea'}
            </button>
          </div>
        ) : null}
      </BottomSheet>
    </div>
  );
}
