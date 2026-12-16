/**
 * The one card a new home shows: "Get started". Tapping it walks through the app in place,
 * pointing at the real controls (Add, Everything, Songbooks, opening a card). It stays at the
 * top of Everything until the walkthrough is finished or closed, then never comes back.
 */
import { ArrowRight, Sparkles } from 'lucide-react';
import { primaryBtn } from '../BottomSheet';
import { SERIF } from './ItemCard';

export const GET_STARTED_KEY = 'lyriq.home.getStarted.v1';

export function isGetStartedDone(): boolean {
  try { return localStorage.getItem(GET_STARTED_KEY) === 'done'; } catch { return false; }
}
export function markGetStartedDone() {
  try { localStorage.setItem(GET_STARTED_KEY, 'done'); } catch { /* ignore */ }
}

/** What each step points at, so the home can light that control up. */
export type WalkTarget = 'add' | 'everything' | 'songbooks' | 'card' | null;

export interface WalkStep {
  title: string;
  body: string;
  target: WalkTarget;
}

export const WALK_STEPS: WalkStep[] = [
  {
    title: 'Add anything',
    body: 'Tap Add to write lyrics, record a hum, drop in a beat, or jot a quick line. Whatever you add lands here.',
    target: 'add',
  },
  {
    title: 'Everything, in one place',
    body: 'Lines, recordings, songs and beats all show up in Everything. No folders, nothing to name or tag.',
    target: 'everything',
  },
  {
    title: 'Songbooks sort themselves',
    body: 'LYRIQ groups your pieces by what they’re about, the beat, the key and the words, and links the ones that go together.',
    target: 'songbooks',
  },
  {
    title: 'Write with it',
    body: 'Tap any card to open it, then Write with this to take it into the editor, where the full song comes together.',
    target: 'card',
  },
];

export function GetStartedCard({ onStart, compact = false }: { onStart: () => void; compact?: boolean }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onStart}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onStart(); } }}
      className={`mb-2.5 block w-full break-inside-avoid rounded-[10px] bg-[var(--lq-ink)] p-4 text-left text-[var(--lq-bg)] cursor-pointer ${compact ? 'max-w-xs' : ''}`}
      data-testid="get-started"
    >
      <span className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] uppercase opacity-60">
        <Sparkles className="h-3 w-3" aria-hidden="true" /> Get started
      </span>
      <span className="mt-2 block text-[19px] leading-snug" style={{ fontFamily: SERIF }}>
        Your songbook starts here.
      </span>
      <span className="mt-1.5 block text-[13px] leading-snug opacity-70">
        A one-minute tour of where your lines, hums and beats go.
      </span>
      <span className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold">
        Show me <ArrowRight className="h-3.5 w-3.5" />
      </span>
    </div>
  );
}

/** The walkthrough card that floats above the home while a step is showing. */
export function WalkthroughPanel({ step, index, total, onNext, onClose }: { step: WalkStep; index: number; total: number; onNext: () => void; onClose: () => void }) {
  const last = index === total - 1;
  return (
    <div
      className="fixed inset-x-3 top-[calc(4rem+env(safe-area-inset-top))] z-[55] mx-auto max-w-sm rounded-2xl border border-[var(--lq-keyline)] bg-[var(--lq-surface)] p-4 text-[var(--lq-ink)] shadow-2xl"
      role="dialog"
      aria-label={step.title}
      data-testid="walkthrough"
    >
      <p className="text-[11px] font-semibold tracking-[0.12em] text-[var(--lq-muted)] uppercase">
        {index + 1} of {total}
      </p>
      <p className="mt-1 text-[18px] font-semibold">{step.title}</p>
      <p className="mt-1 text-[14px] leading-snug text-[var(--lq-muted)]">{step.body}</p>
      <div className="mt-3 flex items-center gap-2">
        <button type="button" onClick={onClose} className="min-h-[40px] px-3 text-sm text-[var(--lq-muted)] hover:text-[var(--lq-ink)] cursor-pointer">
          {last ? 'Close' : 'Skip'}
        </button>
        <span className="flex-1" />
        <button type="button" onClick={onNext} className={`${primaryBtn} min-h-[40px]`}>
          {last ? 'Add my first piece' : 'Next'}
        </button>
      </div>
    </div>
  );
}
