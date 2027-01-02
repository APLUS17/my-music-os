/**
 * The one "Get started" card on an empty Home. "Show me" walks through the basic flow in three
 * short steps, in the same order as the Beat / Song / Record buttons. Those are open underneath and
 * the one each step is about stays lit.
 * Finish or skip it once and it never comes back. `?onboarding=1` shows it again, even with songs.
 */
import { useState } from 'react';
import { ArrowRight, Music, Plus } from 'lucide-react';
import { SERIF } from './ItemCard';

export const GET_STARTED_KEY = 'lyriq.home.getStarted.v3';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export function isGetStartedDone(storage: StorageLike | null = typeof window === 'undefined' ? null : window.localStorage): boolean {
  try { return storage?.getItem(GET_STARTED_KEY) === 'done'; } catch { return false; }
}

export function markGetStartedDone(storage: StorageLike | null = typeof window === 'undefined' ? null : window.localStorage): void {
  try { storage?.setItem(GET_STARTED_KEY, 'done'); } catch { /* private mode: it just shows again next time */ }
}

export const GET_STARTED_STEPS = [
  { id: 'beat', title: 'Pick a beat', body: 'Ours or yours.' },
  { id: 'song', title: 'Write your lyrics', body: 'Type while it plays.' },
  { id: 'record', title: 'Record it', body: 'Every take is saved.' },
] as const;

export type GetStartedStep = (typeof GET_STARTED_STEPS)[number]['id'];

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60';

/** The same glyphs as the buttons below the card. */
function StepIcon({ id }: { id: GetStartedStep }) {
  if (id === 'beat') return <Music className="h-6 w-6" strokeWidth={2} />;
  if (id === 'song') return <Plus className="h-6 w-6" strokeWidth={2.5} />;
  return <span className="block h-6 w-6 rounded-full bg-[#E54836]" />;
}

export default function GetStarted({ onStep, onDone }: {
  /** A step is showing: open the Beat / Song / Record buttons and light up this one. */
  onStep: (step: GetStartedStep) => void;
  onDone: () => void;
}) {
  const [index, setIndex] = useState<number | null>(null);
  const goTo = (next: number) => { setIndex(next); onStep(GET_STARTED_STEPS[next].id); };
  const card = 'w-full rounded-[24px] bg-[var(--lq-home-card)] border border-[var(--lq-home-card-border)] px-6';

  if (index === null) {
    return (
      <button
        type="button"
        onClick={() => goTo(0)}
        data-testid="get-started"
        className={`${card} ${focusRing} block cursor-pointer touch-manipulation py-7 text-left`}
      >
        <span className="block text-[24px] leading-snug text-[var(--lq-ink)]" style={{ fontFamily: SERIF }}>
          Drop a beat. Write the song.
        </span>
        <span className="mt-4 inline-flex items-center gap-1.5 text-[15px] font-semibold text-[var(--lq-ink)]">
          Show me <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </span>
      </button>
    );
  }

  const step = GET_STARTED_STEPS[index];
  const last = index === GET_STARTED_STEPS.length - 1;
  return (
    <div role="group" aria-label="How it works" data-testid="get-started-steps" className={`${card} pt-6 pb-3`}>
      <div aria-live="polite" className="min-h-[106px]">
        <span className="flex h-6 items-center justify-between text-[var(--lq-ink)]">
          <span aria-hidden="true"><StepIcon id={step.id} /></span>
          <span className="text-[13px] tabular-nums text-[var(--lq-muted)]">{index + 1} of {GET_STARTED_STEPS.length}</span>
        </span>
        <p className="mt-4 text-[22px] leading-snug text-[var(--lq-ink)]" style={{ fontFamily: SERIF }}>{step.title}</p>
        <p className="mt-1 text-[15px] leading-snug text-[var(--lq-muted)]">{step.body}</p>
      </div>
      <div className="-mx-3 mt-2 flex items-center justify-between">
        <button
          type="button"
          onClick={onDone}
          className={`min-h-[44px] rounded-full px-3 text-[15px] text-[var(--lq-muted)] hover:text-[var(--lq-ink)] transition-colors cursor-pointer touch-manipulation ${focusRing} ${last ? 'invisible' : ''}`}
        >
          Skip
        </button>
        <button
          type="button"
          onClick={() => (last ? onDone() : goTo(index + 1))}
          className={`min-h-[44px] rounded-full px-3 text-[15px] font-semibold text-[var(--lq-ink)] cursor-pointer touch-manipulation ${focusRing}`}
        >
          {last ? 'Start' : 'Next'}
        </button>
      </div>
    </div>
  );
}
