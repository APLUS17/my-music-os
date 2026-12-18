import { Mic, PenLine } from 'lucide-react';

interface AddFabProps {
  /** Starts recording right away; the take lands on Home as a card. */
  onRecord: () => void;
  /** Opens a blank song in the editor. */
  onWrite: () => void;
  /** Sit above a bottom tab bar instead of the screen edge. */
  raised?: boolean;
  /** Sit inside the bottom tab bar. */
  docked?: boolean;
  /** Ring the button the walkthrough card is talking about. */
  highlight?: 'rec' | 'write' | null;
}

/** Two buttons, no menu: Rec and Write. */
export default function AddFab({ onRecord, onWrite, raised = false, docked = false, highlight = null }: AddFabProps) {
  const pos = docked ? 'bottom-[calc(0.5rem+env(safe-area-inset-bottom))]' : raised ? 'bottom-[calc(4.5rem+env(safe-area-inset-bottom))]' : 'bottom-[calc(1.25rem+env(safe-area-inset-bottom))]';
  const size = docked ? 'min-h-[44px]' : 'min-h-[52px]';
  return (
    <div className={`fixed ${pos} left-1/2 z-40 flex -translate-x-1/2 items-center gap-3`}>
      <button
        type="button"
        onClick={onWrite}
        aria-label="Write a song"
        className={`inline-flex ${size} ${docked ? 'w-[44px]' : 'w-[52px]'} items-center justify-center rounded-full bg-[var(--lq-elevated)] text-[var(--lq-ink)] shadow-lg transition-transform active:scale-95 cursor-pointer${highlight === 'write' ? ' ring-4 ring-[var(--lq-accent)]/40 animate-pulse' : ''}`}
      >
        <PenLine className="h-5 w-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onRecord}
        aria-label="Record"
        className={`inline-flex ${size} items-center gap-2 rounded-full bg-[#ff453a] ${docked ? 'px-5' : 'px-7'} text-[15px] font-semibold text-white shadow-lg transition-transform active:scale-95 cursor-pointer${highlight === 'rec' ? ' ring-4 ring-[var(--lq-accent)]/40 animate-pulse' : ''}`}
      >
        <Mic className="h-5 w-5" aria-hidden="true" />
        Rec
      </button>
    </div>
  );
}
