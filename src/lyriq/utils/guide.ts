/**
 * First-song walkthrough: which control to point at next. Pure, so it can be tested.
 * The app's own state moves it along (the beat is picked, the line is typed, the take is saved);
 * there is no Next button. `GuideTour` finds the control on screen and draws the box.
 */
export type GuideTarget = 'add' | 'beat' | 'use-beat' | 'card' | 'play' | 'write' | 'record' | 'home';

export interface GuideState {
  inEditor: boolean;
  /** A song was opened since the walkthrough started. */
  hasOpenedSong: boolean;
  hasAudio: boolean;
  isRecording: boolean;
  isCountingDown: boolean;
  played: boolean;
  wrote: boolean;
  recorded: boolean;
}

export interface GuideStep {
  target: GuideTarget;
  text: string;
}

/** Best step first. The first one whose control is on screen and uncovered is shown. */
export function guideSteps(s: GuideState): GuideStep[] {
  if (s.isCountingDown) return [];
  if (!s.inEditor) {
    if (s.isRecording) return [];
    const start: GuideStep[] = [
      { target: 'use-beat', text: 'Use this beat' },
      { target: 'beat', text: 'Pick a beat' },
      { target: 'add', text: 'Start here' },
    ];
    return s.hasOpenedSong ? [{ target: 'card', text: 'Open your song' }, ...start] : start;
  }
  if (s.isRecording) return [{ target: 'record', text: 'Tap to stop' }];
  const left: GuideStep[] = [];
  if (!s.played && s.hasAudio) left.push({ target: 'play', text: 'Press play' });
  if (!s.wrote) left.push({ target: 'write', text: 'Write a line' });
  if (!s.recorded) left.push({ target: 'record', text: 'Now record it' });
  return left.length ? left : [{ target: 'home', text: 'Saved. Back to your songs' }];
}

/** Over once they have recorded in a song and come back to Home. */
export function isGuideFinished(s: GuideState): boolean {
  return !s.inEditor && s.hasOpenedSong && s.recorded;
}
