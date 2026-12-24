import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Mic, Music2, PenLine, Plus, Type, X } from 'lucide-react';

interface AddFabProps {
  onLyrics: () => void;
  onBeats: () => void;
  onRecord: () => void;
  /** Optional: jot a line straight onto the home without opening the editor. */
  onQuickLine?: () => void;
  /** Sit above a bottom tab bar instead of the screen edge. */
  raised?: boolean;
  /** Sit inside the bottom tab bar (smaller, so it never covers the screen above). */
  docked?: boolean;
  /** Draw attention to it (Get started walkthrough). */
  pulse?: boolean;
  /** Bump to open the menu from outside (walkthrough's last step). */
  openRequest?: number;
}

const row =
  'flex w-full min-h-[48px] items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium text-[var(--lq-ink)] transition-colors hover:bg-[rgb(var(--lq-ink-rgb)/0.08)] cursor-pointer';

/** Centered pill at the bottom. Tap to open a small menu: Lyrics, Beats, Record. */
export default function AddFab({ onLyrics, onBeats, onRecord, onQuickLine, raised = false, docked = false, pulse = false, openRequest = 0 }: AddFabProps) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (openRequest > 0) setOpen(true);
  }, [openRequest]);

  const pick = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  return (
    <>
      <AnimatePresence>
        {open ? (
          <motion.div
            key="scrim"
            className="fixed inset-0 z-30 bg-[rgb(0_0_0/0.45)]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
          />
        ) : null}
      </AnimatePresence>

      <div
        className={`fixed ${docked ? 'bottom-[calc(0.5rem+env(safe-area-inset-bottom))]' : raised ? 'bottom-[calc(4.5rem+env(safe-area-inset-bottom))]' : 'bottom-[calc(1.25rem+env(safe-area-inset-bottom))]'} left-1/2 z-40 flex -translate-x-1/2 flex-col items-center`}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
      >
        <AnimatePresence>
          {open ? (
            <motion.div
              key="menu"
              role="menu"
              aria-label="Add"
              className="mb-3 w-60 origin-bottom rounded-2xl border border-[var(--lq-keyline)] bg-[var(--lq-elevated)] p-1.5 shadow-2xl"
              initial={{ opacity: 0, y: 12, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.92 }}
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            >
              <button
                type="button"
                role="menuitem"
                className={row}
                onClick={pick(onLyrics)}
              >
                <PenLine className="h-[18px] w-[18px] text-[var(--lq-muted)]" />
                Lyrics
              </button>
              {onQuickLine ? (
                <button
                  type="button"
                  role="menuitem"
                  className={row}
                  onClick={pick(onQuickLine)}
                >
                  <Type className="h-[18px] w-[18px] text-[var(--lq-muted)]" />
                  Quick line
                </button>
              ) : null}
              <button
                type="button"
                role="menuitem"
                className={row}
                onClick={pick(onBeats)}
              >
                <Music2 className="h-[18px] w-[18px] text-[var(--lq-muted)]" />
                Beats
              </button>
              <button
                type="button"
                role="menuitem"
                className={row}
                onClick={pick(onRecord)}
              >
                <Mic className="h-[18px] w-[18px] text-[#ff453a]" />
                Record
              </button>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <button
          type="button"
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={() => setOpen((v) => !v)}
          className={`inline-flex ${docked ? 'min-h-[44px] px-5' : 'min-h-[52px] px-7'} items-center gap-2 rounded-full bg-[var(--lq-accent-strong,var(--lq-accent))] text-[15px] font-semibold text-[var(--lq-on-cta)] shadow-lg transition-transform active:scale-95 cursor-pointer${pulse ? ' ring-4 ring-[var(--lq-accent)]/40 animate-pulse' : ''}`}
        >
          {open ? <X className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
          {open ? 'Close' : 'Add'}
        </button>
      </div>
    </>
  );
}
