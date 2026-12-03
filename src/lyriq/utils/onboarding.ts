/**
 * First-run onboarding: the pure parts (gate, answers, first-idea shape, coach tip).
 * UI lives in components/onboarding/. Nothing here touches songs: App turns a
 * FirstIdea into a song, so where a first idea lands can change in one place.
 */
/** Just what the gate reads, so both live songs and stored records fit. */
export interface SongLike {
  sections: ReadonlyArray<{ text: string; voiceNotes?: ReadonlyArray<unknown> }>;
  importedBeat: unknown;
}

export const ONBOARDING_STORAGE_KEY = 'lyriq.onboarding.v1';
export const TIPS_SEEN_STORAGE_KEY = 'lyriq.tips.seen';
/** `?onboarding=1` replays the intro without touching saved songs. */
export const ONBOARDING_REPLAY_PARAM = 'onboarding';

export type OnboardingGoal = 'write' | 'record' | 'finish' | 'explore';

export const GOAL_OPTIONS: ReadonlyArray<{ id: OnboardingGoal; label: string; hint: string }> = [
  { id: 'write', label: 'Write lyrics', hint: 'Get words down over a beat' },
  { id: 'record', label: 'Record ideas', hint: 'Hum or sing it before it’s gone' },
  { id: 'finish', label: 'Finish songs', hint: 'Turn ideas into full songs' },
  { id: 'explore', label: 'Just exploring', hint: 'See what this is' },
];

export const MAX_GOALS = 2;

/** Original starter lines. Tapping one fills line 1. */
export const STARTER_LINES: readonly string[] = [
  'Phone on silent, heart on loud',
  'I keep the porch light on for you',
  'Counting headlights on the ceiling',
];

export interface OnboardingState {
  done: boolean;
  goals: OnboardingGoal[];
  finishedAt?: number;
  /** True when the person tapped Skip instead of finishing. */
  skipped?: boolean;
}

/** What the flow hands back on finish. App decides where it goes (today: a new song). */
export type FirstIdeaBeat =
  | { kind: 'none' }
  | { kind: 'starter'; beatId: string }
  | { kind: 'file'; file: File };

export interface FirstIdea {
  goals: OnboardingGoal[];
  beat: FirstIdeaBeat;
  /** Empty when they chose "I'll do it later". */
  firstLine: string;
  title: string;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function safeStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readOnboardingState(storage: StorageLike | null = safeStorage()): OnboardingState | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(ONBOARDING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OnboardingState>;
    if (typeof parsed !== 'object' || parsed === null) return null;
    return {
      done: parsed.done === true,
      goals: Array.isArray(parsed.goals) ? parsed.goals.filter(isGoal) : [],
      finishedAt: typeof parsed.finishedAt === 'number' ? parsed.finishedAt : undefined,
      skipped: parsed.skipped === true ? true : undefined,
    };
  } catch {
    return null;
  }
}

export function writeOnboardingState(state: OnboardingState, storage: StorageLike | null = safeStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* private mode or full storage: the intro may show again, which is harmless */
  }
}

export function isOnboardingDone(storage: StorageLike | null = safeStorage()): boolean {
  return readOnboardingState(storage)?.done === true;
}

/** True when the URL asks to replay the intro (`?onboarding=1`). */
export function isReplayRequested(search: string): boolean {
  try {
    return new URLSearchParams(search).get(ONBOARDING_REPLAY_PARAM) === '1';
  } catch {
    return false;
  }
}

/**
 * A song nobody has touched: no words, no beat, no takes. The app makes one on a fresh
 * browser, so it must not count as "has songs" (and onboarding replaces it).
 */
export function isUntouchedBlankSong(s: SongLike): boolean {
  if (s.importedBeat) return false;
  return s.sections.every(sec => !sec.text.trim() && (sec.voiceNotes?.length ?? 0) === 0);
}

export function hasRealSongs(sessions: ReadonlyArray<SongLike> | null | undefined): boolean {
  return Boolean(sessions?.some(s => !isUntouchedBlankSong(s)));
}

/**
 * The gate. Replay always shows. Otherwise only a device that has never finished or
 * skipped the intro AND has no real songs sees it, so existing users never do.
 */
export function shouldShowOnboarding(opts: { done: boolean; hasSongs: boolean; replay: boolean }): boolean {
  if (opts.replay) return true;
  return !opts.done && !opts.hasSongs;
}

/** "Pick up to 2": tapping a picked goal removes it; a third pick drops the oldest. */
export function toggleGoal(goals: readonly OnboardingGoal[], goal: OnboardingGoal, max = MAX_GOALS): OnboardingGoal[] {
  if (goals.includes(goal)) return goals.filter(g => g !== goal);
  const next = [...goals, goal];
  return next.length > max ? next.slice(next.length - max) : next;
}

/** Song name prefilled from the first line: trimmed, trailing punctuation dropped, at most ~40 chars on a word. */
export function titleFromLine(line: string, maxLen = 40): string {
  const clean = line.replace(/\s+/g, ' ').trim().replace(/[\s.,;:!?…\-–—]+$/u, '');
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > maxLen / 2 ? cut.slice(0, lastSpace) : cut).replace(/[\s.,;:!?…\-–—]+$/u, '');
}

export interface CoachTip {
  id: string;
  text: string;
}

/** One tip after landing in the editor, picked from the first goal (and whether there is a beat). */
export function pickCoachTip(goals: readonly OnboardingGoal[], hasBeat: boolean): CoachTip {
  const first = goals[0];
  if (!hasBeat || first === 'record') {
    return {
      id: 'first-mic',
      text: hasBeat ? 'Tap the mic to sing it over the beat.' : 'Tap the mic to hum the melody before it’s gone.',
    };
  }
  if (first === 'write') {
    return { id: 'first-rhymes', text: 'Keep going. While you type, the bar above the keyboard shows your rhymes.' };
  }
  if (first === 'finish') {
    return { id: 'first-sections', text: 'Your beat is split into sections. Write a few lines in each one.' };
  }
  return { id: 'first-play', text: 'Press play to hear your beat under the words.' };
}

export function readSeenTips(storage: StorageLike | null = safeStorage()): string[] {
  if (!storage) return [];
  try {
    const parsed = JSON.parse(storage.getItem(TIPS_SEEN_STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function markTipSeen(id: string, storage: StorageLike | null = safeStorage()): void {
  if (!storage) return;
  const seen = readSeenTips(storage);
  if (seen.includes(id)) return;
  try {
    storage.setItem(TIPS_SEEN_STORAGE_KEY, JSON.stringify([...seen, id]));
  } catch {
    /* ignore */
  }
}

function isGoal(x: unknown): x is OnboardingGoal {
  return x === 'write' || x === 'record' || x === 'finish' || x === 'explore';
}
