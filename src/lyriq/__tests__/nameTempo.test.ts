import { describe, expect, it } from 'vitest';
import { parseBareNumbersFromName, pickNameTempo } from '../services/beatImport';

describe('pickNameTempo', () => {
  it('uses a bare name number that fits the measured tempo by a simple ratio', () => {
    expect(pickNameTempo('LS.s09 176 E Major.wav', 88.3)).toBe(176);
    expect(pickNameTempo('x 130 Bm.wav', 86.9)).toBe(130);
  });
  it('ignores numbers that do not relate to the measured tempo', () => {
    expect(pickNameTempo('Track 2024.wav', 120)).toBeUndefined();
    expect(pickNameTempo('Take 3.wav', 120)).toBeUndefined();
    expect(pickNameTempo('beat 150.wav', 120)).toBeUndefined();
  });
  it('lists tempo-like numbers in order and drops out-of-range ones', () => {
    expect(parseBareNumbersFromName('A 12 140 Cm 2024.wav')).toEqual([140]);
  });
});
