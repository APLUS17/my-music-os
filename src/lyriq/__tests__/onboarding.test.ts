import { describe, expect, it } from 'vitest';
import {
  hasRealSongs,
  isReplayRequested,
  isUntouchedBlankSong,
  markTipSeen,
  ONBOARDING_STORAGE_KEY,
  pickCoachTip,
  readOnboardingState,
  readSeenTips,
  shouldShowOnboarding,
  titleFromLine,
  toggleGoal,
  writeOnboardingState,
} from '../utils/onboarding';

function memoryStorage(init: Record<string, string> = {}) {
  const data = new Map(Object.entries(init));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const blank = { importedBeat: null, sections: [{ text: '  ', voiceNotes: [] }] };
const withWords = { importedBeat: null, sections: [{ text: 'hello', voiceNotes: [] }] };
const withBeat = { importedBeat: { id: 'b' }, sections: [{ text: '', voiceNotes: [] }] };
const withTake = { importedBeat: null, sections: [{ text: '', voiceNotes: [{ id: 't' }] }] };

describe('onboarding gate', () => {
  it('shows only on a device that never finished it and has no real songs', () => {
    expect(shouldShowOnboarding({ done: false, hasSongs: false, replay: false })).toBe(true);
    expect(shouldShowOnboarding({ done: true, hasSongs: false, replay: false })).toBe(false);
    expect(shouldShowOnboarding({ done: false, hasSongs: true, replay: false })).toBe(false);
  });
  it('replay always shows, even with songs', () => {
    expect(shouldShowOnboarding({ done: true, hasSongs: true, replay: true })).toBe(true);
  });
  it('reads ?onboarding=1', () => {
    expect(isReplayRequested('?onboarding=1')).toBe(true);
    expect(isReplayRequested('?theme=linear&onboarding=1')).toBe(true);
    expect(isReplayRequested('?onboarding=0')).toBe(false);
    expect(isReplayRequested('')).toBe(false);
  });
});

describe('untouched blank songs', () => {
  it('a song with no words, beat or takes is blank', () => {
    expect(isUntouchedBlankSong(blank)).toBe(true);
    expect(isUntouchedBlankSong(withWords)).toBe(false);
    expect(isUntouchedBlankSong(withBeat)).toBe(false);
    expect(isUntouchedBlankSong(withTake)).toBe(false);
  });
  it('the fresh-browser blank song does not count as having songs', () => {
    expect(hasRealSongs(null)).toBe(false);
    expect(hasRealSongs([blank])).toBe(false);
    expect(hasRealSongs([blank, withWords])).toBe(true);
  });
});

describe('answers', () => {
  it('pick up to 2: a third pick drops the oldest, tapping again removes', () => {
    expect(toggleGoal([], 'write')).toEqual(['write']);
    expect(toggleGoal(['write'], 'record')).toEqual(['write', 'record']);
    expect(toggleGoal(['write', 'record'], 'finish')).toEqual(['record', 'finish']);
    expect(toggleGoal(['write', 'record'], 'write')).toEqual(['record']);
  });
  it('round-trips state and ignores junk', () => {
    const s = memoryStorage();
    writeOnboardingState({ done: true, goals: ['write', 'explore'], finishedAt: 5 }, s);
    expect(readOnboardingState(s)).toEqual({ done: true, goals: ['write', 'explore'], finishedAt: 5, skipped: undefined });
    expect(readOnboardingState(memoryStorage({ [ONBOARDING_STORAGE_KEY]: '{not json' }))).toBeNull();
    expect(readOnboardingState(memoryStorage({ [ONBOARDING_STORAGE_KEY]: '{"done":true,"goals":["x","record"]}' }))?.goals).toEqual(['record']);
    expect(readOnboardingState(null)).toBeNull();
  });
});

describe('titleFromLine', () => {
  it('trims and drops trailing punctuation', () => {
    expect(titleFromLine('  Phone on silent, heart on loud... ')).toBe('Phone on silent, heart on loud');
    expect(titleFromLine('')).toBe('');
  });
  it('cuts long lines on a word', () => {
    const t = titleFromLine('I keep the porch light on for you every single night of the year');
    expect(t.length).toBeLessThanOrEqual(40);
    expect(t).toBe('I keep the porch light on for you every');
  });
});

describe('coach tip', () => {
  it('points to the mic without a beat or when recording is the goal', () => {
    expect(pickCoachTip(['write'], false).id).toBe('first-mic');
    expect(pickCoachTip(['record', 'write'], true).id).toBe('first-mic');
  });
  it('follows the first goal with a beat', () => {
    expect(pickCoachTip(['write'], true).id).toBe('first-rhymes');
    expect(pickCoachTip(['finish'], true).id).toBe('first-sections');
    expect(pickCoachTip([], true).id).toBe('first-play');
  });
  it('remembers seen tips once', () => {
    const s = memoryStorage();
    markTipSeen('a', s);
    markTipSeen('a', s);
    markTipSeen('b', s);
    expect(readSeenTips(s)).toEqual(['a', 'b']);
  });
});
