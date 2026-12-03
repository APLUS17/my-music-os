'use client';

import { Lightbulb } from 'lucide-react';

/**
 * One-time tip shown after onboarding lands in the editor. Sits above the dock,
 * clear of the keyboard bar, and closes on "Got it".
 */
export default function CoachTip({ text, onDismiss }: { text: string; onDismiss: () => void }) {
  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-[calc(7.5rem+env(safe-area-inset-bottom))] z-[45] flex justify-center px-4 pointer-events-none animate-fadeIn"
    >
      <div className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-2xl border border-ios-border bg-ios-sheet px-4 py-3 shadow-2xl">
        <Lightbulb className="h-5 w-5 shrink-0 text-amber-500" aria-hidden />
        <p className="min-w-0 flex-1 text-[14px] leading-snug text-ios-text">{text}</p>
        <button
          type="button"
          onClick={onDismiss}
          className="-mr-1 min-h-[44px] shrink-0 rounded-full px-3 text-[14px] font-semibold text-amber-500 hover:bg-amber-500/10 cursor-pointer"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
