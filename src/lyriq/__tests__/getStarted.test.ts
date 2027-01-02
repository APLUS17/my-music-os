import { describe, expect, it } from 'vitest';
import { GET_STARTED_KEY, GET_STARTED_STEPS, isGetStartedDone, markGetStartedDone } from '../components/home/mind/GetStarted';

describe('Get started card', () => {
  it('shows until it is finished or skipped, then stays away', () => {
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    expect(isGetStartedDone(storage)).toBe(false);
    markGetStartedDone(storage);
    expect(data.get(GET_STARTED_KEY)).toBe('done');
    expect(isGetStartedDone(storage)).toBe(true);
  });
  it('survives blocked storage', () => {
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(isGetStartedDone(blocked)).toBe(false);
    expect(() => markGetStartedDone(blocked)).not.toThrow();
    expect(isGetStartedDone(null)).toBe(false);
  });
  it('follows the order of the Beat / Song / Record buttons', () => {
    expect(GET_STARTED_STEPS.map(s => s.id)).toEqual(['beat', 'song', 'record']);
  });
});
