import { describe, expect, it } from 'vitest';
import { isValidEmail, needsAccessGate } from '../access';

describe('access gate', () => {
  it('asks once, after the first song is saved', () => {
    expect(needsAccessGate({ granted: false, hasSongs: true })).toBe(true);
    expect(needsAccessGate({ granted: false, hasSongs: false })).toBe(false);
    expect(needsAccessGate({ granted: true, hasSongs: true })).toBe(false);
  });
  it('validates emails loosely', () => {
    expect(isValidEmail(' a@b.co ')).toBe(true);
    expect(isValidEmail('a@b')).toBe(false);
    expect(isValidEmail('no spaces@x.com')).toBe(false);
    expect(isValidEmail('')).toBe(false);
  });
});
