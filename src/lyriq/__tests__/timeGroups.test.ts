// @vitest-environment node
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { groupByTime, inTab, weekStart } from '../components/home/mind/timeGroups';
import type { LibraryItem } from '../utils/mind';

const NOW = new Date(2026, 11, 17, 12).getTime(); // Thu Dec 17 2026
const day = (d: number, m = 11, y = 2026) => new Date(y, m, d, 9).getTime();
const mk = (id: string, createdAt: number, kind: 'song' | 'take' | 'beat' | 'line' = 'line', idea = false): LibraryItem =>
  ({ bit: { id, kind, createdAt, text: '' }, type: 'ideas', session: kind === 'beat' ? undefined : ((idea ? { title: 'Untitled Track', sections: [{ text: '', voiceNotes: [{ id: 't' }] }], importedBeat: null } : { title: 'Named', isCustomTitle: true, sections: [], importedBeat: null }) as never) } as unknown as LibraryItem);

test('weeks start on Monday', () => {
  assert.equal(new Date(weekStart(NOW)).getDate(), 14);
});

test('groups This week, Last week, then months, newest first', () => {
  const g = groupByTime([mk('a', day(3)), mk('b', day(15)), mk('c', day(10)), mk('d', day(20, 10)), mk('e', day(2, 3, 2026))], NOW);
  assert.deepEqual(g.map(x => x.label), ['This week', 'Last week', 'December', 'November', 'April']);
  assert.deepEqual(g.map(x => x.items[0].bit.id), ['b', 'c', 'a', 'd', 'e']);
});

test('a take recorded just now lands at the top of This week', () => {
  const g = groupByTime([mk('old', day(15)), mk('new', NOW - 1000, 'take', true)], NOW);
  assert.equal(g[0].label, 'This week');
  assert.equal(g[0].items[0].bit.id, 'new');
});

test('tabs: songs hold songs and their takes, ideas hold the rest except beats, which have their own', () => {
  const song = mk('s', NOW, 'song');
  const songTake = mk('t1', NOW, 'take', false);
  const ideaTake = mk('t2', NOW, 'take', true);
  const beat = mk('b', NOW, 'beat');
  assert.deepEqual([song, songTake, ideaTake, beat].map(i => inTab(i, 'songs')), [true, true, false, false]);
  assert.deepEqual([song, songTake, ideaTake, beat].map(i => inTab(i, 'ideas')), [false, false, true, false]);
  assert.deepEqual([song, songTake, ideaTake, beat].map(i => inTab(i, 'beats')), [false, false, false, true]);
  assert.ok([song, ideaTake].every(i => inTab(i, 'all')));
});
