'use client';

import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

interface SideMenuDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

/**
 * Left-sliding side drawer for the Library menu.
 * Supports swipe-left-to-dismiss with velocity detection and Escape key dismissal.
 */
export default function SideMenuDrawer({
  open,
  onClose,
  title,
  children,
}: SideMenuDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <>
          <motion.div
            key="side-scrim"
            className="fixed inset-0 z-[60] bg-[rgb(0_0_0/0.55)]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
          />
          <motion.aside
            key="side-drawer"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="fixed inset-y-0 left-0 z-[61] flex w-[min(82vw,300px)] flex-col border-r border-white/12 bg-[#0b101d] px-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] pl-[calc(0.75rem+env(safe-area-inset-left))] text-[#f5f7fc] shadow-2xl"
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 40 }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={{ left: 0.45, right: 0 }}
            onDragEnd={(_, info) => {
              if (info.offset.x < -70 || info.velocity.x < -450) onClose();
            }}
          >
            <div className="flex shrink-0 items-center justify-between px-2 pb-3">
              <p
                className="text-base font-semibold tracking-[0.14em] text-[#e6eeff] uppercase"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {title}
              </p>
              <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="flex h-11 w-11 -mr-1 items-center justify-center rounded-full text-[#8e9db8] hover:bg-white/[0.06] hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto">
              {children}
            </div>
          </motion.aside>
        </>
      ) : null}
    </AnimatePresence>
  );
}
