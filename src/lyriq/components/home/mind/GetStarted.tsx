/**
 * The one card on Home that walks a new user through the app, in place. It sits at the top of
 * Everything (and is the only thing on a brand-new Home). Tap it to move to the next step; after the
 * last step it goes away for good. No other buttons, no overlay.
 */
import { SERIF } from './ItemCard';

export const GET_STARTED_KEY = 'lyriq.home.getStarted.v2';
const STEP_KEY = 'lyriq.home.getStarted.step';

export function isGetStartedDone(): boolean {
  try { return localStorage.getItem(GET_STARTED_KEY) === 'done'; } catch { return false; }
}
export function markGetStartedDone() {
  try { localStorage.setItem(GET_STARTED_KEY, 'done'); } catch { /* ignore */ }
}
export function readGetStartedStep(): number {
  try { return Math.max(0, Number(localStorage.getItem(STEP_KEY)) || 0); } catch { return 0; }
}
export function saveGetStartedStep(i: number) {
  try { localStorage.setItem(STEP_KEY, String(i)); } catch { /* ignore */ }
}

/** Which Home control a step points at. */
export type WalkTarget = 'rec' | 'write' | null;

export interface WalkStep {
  title: string;
  body: string;
  target: WalkTarget;
}

export const WALK_STEPS: WalkStep[] = [
  { title: 'Hum it. Say it.', body: 'Tap Rec and the take lands here as a card. No naming, nothing to set up.', target: 'rec' },
  { title: 'Or write it down.', body: 'Tap the pen for a blank song. Drop a beat in from inside the song.', target: 'write' },
  { title: 'Everything lands here.', body: 'Tap any card to open it in the editor, where the song comes together.', target: null },
];

export function GetStartedCard({ step, onNext }: { step: number; onNext: () => void }) {
  const s = WALK_STEPS[Math.min(step, WALK_STEPS.length - 1)];
  const last = step >= WALK_STEPS.length - 1;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onNext}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNext(); } }}
      aria-label={`${s.title} ${s.body} Tap to ${last ? 'finish' : 'continue'}.`}
      className="mb-2.5 mt-4 block w-full break-inside-avoid rounded-[10px] bg-[var(--lq-ink)] p-4 text-left text-[var(--lq-bg)] cursor-pointer md:max-w-sm"
      data-testid="get-started"
    >
      <span className="block text-[10px] font-semibold tracking-[0.14em] uppercase opacity-60">
        {step + 1} of {WALK_STEPS.length}
      </span>
      <span className="mt-2 block text-[19px] leading-snug" style={{ fontFamily: SERIF }}>{s.title}</span>
      <span className="mt-1.5 block text-[13px] leading-snug opacity-70">{s.body}</span>
      <span className="mt-3 block text-[12px] opacity-50">{last ? 'Tap to finish' : 'Tap to continue'}</span>
    </div>
  );
}
