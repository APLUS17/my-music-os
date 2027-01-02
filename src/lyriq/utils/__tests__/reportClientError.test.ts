import { describe, expect, it } from 'vitest';
import { stripQuoted } from '../reportClientError';

describe('crash report privacy', () => {
  it('drops text the browser quotes from song data', () => {
    expect(stripQuoted('Unexpected token \'p\', "porch light "... is not valid JSON')).not.toContain('porch');
    expect(stripQuoted('bad value "cut off lyric')).not.toContain('lyric');
  });
  it('keeps ordinary messages readable', () => {
    expect(stripQuoted("Cannot read properties of undefined (reading 'text')")).toBe("Cannot read properties of undefined (reading 'text')");
  });
});
