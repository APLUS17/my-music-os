import { describe, it, expect } from 'vitest';
import { vocalMakeupGain } from '../mixer';

describe('vocalMakeupGain', () => {
  it('lifts a quiet take toward the target peak', () => {
    expect(vocalMakeupGain(0.35)).toBeCloseTo(2, 5);
  });
  it('never turns a loud take down', () => {
    expect(vocalMakeupGain(0.9)).toBe(1);
    expect(vocalMakeupGain(1)).toBe(1);
  });
  it('caps the lift so a near-silent take is not blown up', () => {
    expect(vocalMakeupGain(0.01)).toBe(4);
  });
  it('leaves silence and bad numbers alone', () => {
    expect(vocalMakeupGain(0)).toBe(1);
    expect(vocalMakeupGain(NaN)).toBe(1);
  });
});
