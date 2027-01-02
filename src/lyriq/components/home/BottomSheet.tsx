import { useRef, type ReactNode } from 'react';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { X } from 'lucide-react';
import { useDialogFocus } from '../../hooks/useDialogFocus';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  /** Accessible name and the heading shown at the top. */
  title: string;
  /** Hide the × button; the handle, drag and backdrop tap still close it. */
  hideClose?: boolean;
  children: ReactNode;
}

/** Drag-to-dismiss bottom sheet used across the home screen. */
export default function BottomSheet({
  open,
  onClose,
  title,
  hideClose,
  children,
}: BottomSheetProps) {
  // The sheet is dragged by its header only (handle or title row), so the list inside can scroll freely.
  const dragControls = useDragControls();
  const sheetRef = useRef<HTMLDivElement>(null);
  useDialogFocus(open, sheetRef, onClose);
  return (
    <AnimatePresence>
      {open ? (
        <>
          <motion.div
            key="scrim"
            aria-hidden
            className="fixed inset-0 z-[60] bg-[rgb(0_0_0/0.52)] backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            onClick={onClose}
          />
          <motion.div
            key="sheet"
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="fixed inset-x-0 bottom-0 z-[61] mx-auto flex max-h-[88svh] w-full max-w-md flex-col rounded-t-3xl border border-b-0 border-[var(--lq-keyline)] bg-[var(--lq-surface)] px-3 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-[var(--lq-ink)] shadow-2xl"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 400, damping: 38, mass: 0.9 }}
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 72 || info.velocity.y > 320) onClose();
            }}
          >
            <div
              className="shrink-0 touch-none"
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                dragControls.start(e);
              }}
            >
            <div className="mx-auto mb-2 h-1 w-9 shrink-0 rounded-full bg-[rgb(var(--lq-ink-rgb)/0.2)]" />
            <div className="flex shrink-0 items-center justify-between px-3 pb-1">
              <p
                className="min-w-0 truncate text-[17px] font-semibold tracking-[-0.01em]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {title}
              </p>
              {hideClose ? null : <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--lq-muted)] hover:text-[var(--lq-ink)] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>}
            </div>
            </div>
            <div className="min-h-0 overflow-y-auto overscroll-contain">{children}</div>
          </motion.div>
        </>
      ) : null}
    </AnimatePresence>
  );
}

/** Shared classes so every sheet row and button looks the same. */
export const sheetRow =
  'flex w-full min-h-[48px] items-center gap-3 rounded-xl px-3 text-left text-[15px] transition-colors hover:bg-[rgb(var(--lq-ink-rgb)/0.06)] disabled:opacity-40 cursor-pointer';
export const primaryBtn =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[var(--lq-cta)] px-5 text-sm font-semibold text-[var(--lq-on-cta)] transition-colors hover:bg-[var(--lq-cta-hover)] disabled:opacity-40 cursor-pointer';
