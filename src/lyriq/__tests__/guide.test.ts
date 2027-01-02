import { describe, expect, it } from 'vitest';
import { guideSteps, isGuideFinished, type GuideState } from '../utils/guide';

const fresh: GuideState = { inEditor: false, hasOpenedSong: false, hasAudio: false, isRecording: false, isCountingDown: false, played: false, wrote: false, recorded: false };
const editor: GuideState = { ...fresh, inEditor: true, hasOpenedSong: true, hasAudio: true };
const first = (s: GuideState) => guideSteps(s)[0]?.target;

describe('first-song walkthrough', () => {
  it('starts on Home with the plus button, the beat button and a beat', () => {
    expect(guideSteps(fresh).map(s => s.target)).toEqual(['use-beat', 'beat', 'add']);
  });
  it('moves on only when each thing has been done: play, write, record, home', () => {
    expect(first(editor)).toBe('play');
    expect(first({ ...editor, played: true })).toBe('write');
    expect(first({ ...editor, played: true, wrote: true })).toBe('record');
    expect(first({ ...editor, played: true, wrote: true, recorded: true })).toBe('home');
  });
  it('skips play when the song has no beat', () => {
    expect(first({ ...editor, hasAudio: false })).toBe('write');
  });
  it('points at stop while recording and keeps quiet during the count-in', () => {
    expect(guideSteps({ ...editor, isRecording: true })).toEqual([{ target: 'record', text: 'Tap to stop' }]);
    expect(guideSteps({ ...editor, isCountingDown: true })).toEqual([]);
    expect(guideSteps({ ...fresh, isRecording: true })).toEqual([]);
  });
  it('points back at the song if they leave early, and ends at Home after a take', () => {
    const home = { ...editor, inEditor: false };
    expect(first(home)).toBe('card');
    expect(isGuideFinished(home)).toBe(false);
    expect(isGuideFinished({ ...home, recorded: true })).toBe(true);
    expect(isGuideFinished({ ...editor, recorded: true })).toBe(false);
  });
});
