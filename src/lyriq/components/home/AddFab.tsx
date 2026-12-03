import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Headphones, Mic, PenLine, Plus, X } from 'lucide-react';

interface AddFabProps {
  onWrite: () => void;
  onListen: () => void;
  onRecord: () => void;
}

const row =
  'flex w-full min-h-[48px] items-center gap-3 rounded-xl px-3.5 text-left text-[15px] font-medium text-[#f5f7fc] transition-colors hover:bg-white/[0.08] cursor-pointer';

/**
 * Single centered CTA at the bottom of the 3D orbit library.
 * Expands into three intentional creative entry points:
 *   - Write: open a blank lyric sheet in the editor
 *   - Listen: upload or play a beat in the clean music player
 *   - Record: open the distraction-free recorder (saves as a floating card)
 */
export default function AddFab({ onWrite, onListen, onRecord }: AddFabProps) {
  const [open, setOpen] = useState(false);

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
            className="fixed inset-0 z-30 bg-[rgb(3_5_10/0.58)] backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setOpen(false)}
          />
        ) : null}
      </AnimatePresence>

      <div
        className="fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex -translate-x-1/2 flex-col items-center"
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
      >
        <AnimatePresence>
          {open ? (
            <motion.div
              key="menu"
              role="menu"
              aria-label="Create or listen"
              className="mb-3 w-64 origin-bottom rounded-2xl border border-white/15 bg-[#0e1526]/92 p-1.5 backdrop-blur-lg shadow-2xl"
              initial={{ opacity: 0, y: 10, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 440, damping: 34 }}
            >
              <button
                type="button"
                role="menuitem"
                className={row}
                onClick={pick(onWrite)}
              >
                <PenLine className="h-[18px] w-[18px] text-[#b9d0ff]" />
                <span className="flex flex-col">
                  <span>Write</span>
                  <span className="text-[11px] font-normal text-[#8e9db8]">Open blank lyric sheet</span>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className={row}
                onClick={pick(onListen)}
              >
                <Headphones className="h-[18px] w-[18px] text-[#9fc2ff]" />
                <span className="flex flex-col">
                  <span>Listen</span>
                  <span className="text-[11px] font-normal text-[#8e9db8]">Upload &amp; play a beat</span>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className={row}
                onClick={pick(onRecord)}
              >
                <Mic className="h-[18px] w-[18px] text-[#ff5a52]" />
                <span className="flex flex-col">
                  <span>Record</span>
                  <span className="text-[11px] font-normal text-[#8e9db8]">Catch a melody card</span>
                </span>
              </button>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <button
          type="button"
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex min-h-[52px] items-center gap-2 rounded-full border border-white/25 bg-[#e6eeff] px-7 text-[15px] font-semibold text-[#090e1a] shadow-lg transition-[transform,background-color] active:scale-95 hover:bg-white cursor-pointer"
        >
          {open ? <X className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
          {open ? 'Close' : 'Start'}
        </button>
      </div>
    </>
  );
}
