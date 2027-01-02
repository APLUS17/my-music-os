import { describe, expect, it } from 'vitest';
import { buildTranscriptLines, type HomePlaybackTarget } from '../components/home/mind/HomeTray';

const target = (p: Partial<HomePlaybackTarget>): HomePlaybackTarget => ({
  id: 't1', title: 'Take', duration: 6, waveform: [], isFreshTake: false, canDelete: true, ...p,
});
const phrase = (text: string, startSec: number, endSec: number) =>
  ({ text, startSec, endSec }) as NonNullable<HomePlaybackTarget['sttData']>[number];

describe('home transcript timing', () => {
  it('shifts a mid-song take back to its own clock', () => {
    const lines = buildTranscriptLines(
      target({ sttOffsetSec: 40, sttData: [phrase('first line', 41, 43), phrase('second line', 43, 45.5)] }), 6);
    expect(lines.map(l => [l.startSec, l.endSec])).toEqual([[1, 3], [3, 5.5]]);
  });
  it('leaves takes that start at zero alone', () => {
    const lines = buildTranscriptLines(target({ sttData: [phrase('only line', 0.5, 2)] }), 6);
    expect(lines).toEqual([{ text: 'only line', startSec: 0.5, endSec: 2 }]);
  });
  it('never gives a negative start or an empty line', () => {
    const [l] = buildTranscriptLines(target({ sttOffsetSec: 10, sttData: [phrase('early', 9.8, 9.9)] }), 6);
    expect(l.startSec).toBe(0);
    expect(l.endSec).toBeGreaterThan(0);
  });
});
