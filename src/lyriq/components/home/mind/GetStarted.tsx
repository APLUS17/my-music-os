/**
 * The one "Get started" card on Home. Tap it and a small panel walks through the app, moving next
 * to the real control each step points at (Add, a card, Menu) and lighting it up. The card stays on
 * Home until the walkthrough is finished or closed, then never comes back.
 */
import { ArrowRight, Sparkles } from 'lucide-react';
import { primaryBtn } from '../BottomSheet';
import { SERIF } from './ItemCard';

export const GET_STARTED_KEY = 'lyriq.home.getStarted.v2';

export function isGetStartedDone(): boolean {
  try { return localStorage.getItem(GET_STARTED_KEY) === 'done'; } catch { return false; }
}
export function markGetStartedDone() {
  try { localStorage.setItem(GET_STARTED_KEY, 'done'); } catch { /* ignore */ }
}

/** The control a step lights up. */
export type WalkTarget = 'add' | 'card' | 'menu';

export interface WalkStep {
  title: string;
  body: string;
  target: WalkTarget;
}

export const WALK_STEPS: WalkStep[] = [
  { title: 'Add anything', body: 'Tap Add to record a hum, write lyrics, drop in a beat or jot a line. Whatever you add lands on this page.', target: 'add' },
  { title: 'Tap a card to open it', body: 'Every card is a piece of a song. Tap one to open it in the editor, where the song comes together.', target: 'card' },
  { title: 'Menu has the rest', body: 'Back up your songs, change the look, and replay this tour any time.', target: 'menu' },
];

export function GetStartedCard({ onStart }: { onStart: () => void }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onStart}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onStart(); } }}
      className="mb-2.5 mt-4 block w-full break-inside-avoid rounded-[10px] bg-[var(--lq-ink)] p-4 text-left text-[var(--lq-bg)] cursor-pointer md:max-w-sm"
      data-testid="get-started"
    >
      <span className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] uppercase opacity-60">
        <Sparkles className="h-3 w-3" aria-hidden="true" /> Get started
      </span>
      <span className="mt-2 block text-[19px] leading-snug" style={{ fontFamily: SERIF }}>Drop a beat. Write the song.</span>
      <span className="mt-1.5 block text-[13px] leading-snug opacity-70">A quick tour of where everything goes.</span>
      <span className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold">
        Show me <ArrowRight className="h-3.5 w-3.5" />
      </span>
    </div>
  );
}

/** The panel that follows the walkthrough: near the pill for Add, at the top otherwise. */
export function WalkthroughPanel({ step, index, total, onNext, onClose }: { step: WalkStep; index: number; total: number; onNext: () => void; onClose: () => void }) {
  const last = index === total - 1;
  const place = step.target === 'add'
    ? 'bottom-[calc(7.5rem+env(safe-area-inset-bottom))]'
    : step.target === 'menu'
      ? 'top-[calc(3.75rem+env(safe-area-inset-top))]'
      : 'top-[calc(9rem+env(safe-area-inset-top))]';
  return (
    <div
      key={index}
      className={`fixed inset-x-3 ${place} z-[55] mx-auto max-w-sm rounded-2xl border border-[var(--lq-keyline)] bg-[var(--lq-surface)] p-4 text-[var(--lq-ink)] shadow-2xl transition-all`}
      role="dialog"
      aria-label={step.title}
      data-testid="walkthrough"
    >
      <p className="text-[11px] font-semibold tracking-[0.12em] text-[var(--lq-muted)] uppercase">{index + 1} of {total}</p>
      <p className="mt-1 text-[18px] font-semibold">{step.title}</p>
      <p className="mt-1 text-[14px] leading-snug text-[var(--lq-muted)]">{step.body}</p>
      <div className="mt-3 flex items-center gap-2">
        <button type="button" onClick={onClose} className="min-h-[40px] px-3 text-sm text-[var(--lq-muted)] hover:text-[var(--lq-ink)] cursor-pointer">
          {last ? 'Close' : 'Skip'}
        </button>
        <span className="flex-1" />
        <button type="button" onClick={onNext} className={`${primaryBtn} min-h-[40px]`}>{last ? 'Done' : 'Next'}</button>
      </div>
    </div>
  );
}
