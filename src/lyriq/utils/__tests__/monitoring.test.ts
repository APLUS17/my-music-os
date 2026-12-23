import { describe, expect, it } from 'vitest';
import { labelsLookLikeHeadphones } from '../settings';

describe('labelsLookLikeHeadphones', () => {
  it('spots AirPods and headsets', () => {
    expect(labelsLookLikeHeadphones(['iPhone Microphone', "Ayo's AirPods Pro"])).toBe(true);
    expect(labelsLookLikeHeadphones(['Headset Microphone'])).toBe(true);
  });
  it('treats the phone speaker and empty labels as speaker', () => {
    expect(labelsLookLikeHeadphones(['iPhone Microphone', 'iPhone Speaker'])).toBe(false);
    expect(labelsLookLikeHeadphones(['', ''])).toBe(false);
  });
});
