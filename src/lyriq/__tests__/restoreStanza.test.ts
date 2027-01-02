import { describe, expect, it } from 'vitest';
import { restoreStanza } from '../utils/restoreStanza';
import type { SongSection } from '../types';

const sec = (id: string, text: string, takes = 0) =>
  ({ id, text, type: 'verse', voiceNotes: Array.from({ length: takes }, (_, i) => ({ id: `${id}-t${i}` })) }) as unknown as SongSection;

describe('undo for a deleted stanza', () => {
  it('puts the stanza back in its place with its takes', () => {
    const before = [sec('a', 'one'), sec('b', 'two', 2), sec('c', 'three')];
    const out = restoreStanza(before, [before[0], before[2]]);
    expect(out.map(s => s.id)).toEqual(['a', 'b', 'c']);
    expect(out[1].voiceNotes).toHaveLength(2);
  });
  it('keeps words typed after the delete', () => {
    const before = [sec('a', 'one'), sec('b', 'two')];
    expect(restoreStanza(before, [sec('a', 'one, edited')])[0].text).toBe('one, edited');
  });
  it('keeps a stanza added since, but not an empty placeholder', () => {
    const before = [sec('a', 'one')];
    expect(restoreStanza(before, [sec('new', 'fresh'), sec('blank', '')]).map(s => s.id)).toEqual(['a', 'new']);
  });
});
