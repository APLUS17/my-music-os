// @vitest-environment node
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { buildPiles, NEWEST_COUNT } from '../components/home/mind/piles';
import type { LibraryItem, Songbook } from '../utils/mind';

const mk = (id: string, createdAt: number, kind: 'song' | 'take' | 'beat' | 'line'): LibraryItem =>
  ({ bit: { id, kind, createdAt, text: '' }, type: 'ideas', session: kind === 'song' ? ({ title: 'Named', isCustomTitle: true, sections: [], importedBeat: null } as never) : undefined } as unknown as LibraryItem);

test('natural piles come first, newest first inside, empty piles are left out', () => {
  const piles = buildPiles([mk('a', 1, 'take'), mk('b', 3, 'beat'), mk('c', 2, 'take'), mk('d', 0, 'beat')]);
  assert.deepEqual(piles.map(p => p.id), ['newest', 'voice', 'beats']);
  assert.deepEqual(piles[0].items.map(i => i.bit.id), ['b', 'c', 'a', 'd']);
  assert.deepEqual(piles[1].items.map(i => i.bit.id), ['c', 'a']);
  assert.ok(piles.every(p => p.tone === 'natural'));
});

test('Newest is capped', () => {
  const many = Array.from({ length: NEWEST_COUNT + 5 }, (_, i) => mk(`x${i}`, i, 'line'));
  assert.equal(buildPiles(many)[0].items.length, NEWEST_COUNT);
});

test('songs and songbooks are the other shade; a songbook with one card is skipped', () => {
  const items = [mk('s', 5, 'song'), mk('s2', 6, 'song'), mk('l1', 4, 'line'), mk('l2', 3, 'line'), mk('l3', 2, 'line')];
  const sbs: Songbook[] = [
    { id: '1', name: 'Night drive', bitIds: ['l1', 'l2', 'zzz'], focusId: 'l1', keywords: [] },
    { id: '2', name: 'Alone', bitIds: ['l3'], focusId: 'l3', keywords: [] },
  ];
  const piles = buildPiles(items, sbs);
  assert.deepEqual(piles.map(p => p.id), ['newest', 'songs', 'sb:1']);
  assert.deepEqual(piles.map(p => p.tone), ['natural', 'grouped', 'grouped']);
  assert.deepEqual(piles[2].items.map(i => i.bit.id), ['l1', 'l2']);
});

test('a pile of one card is not a pile, except Newest', () => {
  const piles = buildPiles([mk('a', 1, 'take'), mk('b', 2, 'beat')]);
  assert.deepEqual(piles.map(p => p.id), ['newest']);
});
