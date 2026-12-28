import { describe, expect, it } from 'vitest';
import type { BeatAnalysis, SongSection } from '../types';
import { buildAutoSections, fitAutoSections } from '../utils/autoSections';
import { missingLines } from '../utils/insertLines';

const sec = (id: string, patch: Partial<SongSection> = {}): SongSection => ({
  id, type: 'verse', repetitions: 1, isLooping: false, text: '', placeholder: '', voiceNotes: [], ...patch,
});
const detected: BeatAnalysis['sections'] = [
  { type: 'intro', title: 'Intro', startTimeSec: 0, endTimeSec: 10 },
  { type: 'hook', title: 'Hook', startTimeSec: 10, endTimeSec: 30 },
  { type: 'verse', title: 'Verse', startTimeSec: 30, endTimeSec: 60 },
];
const auto = buildAutoSections(detected, 1);
const take = { id: 't' } as SongSection['voiceNotes'][number];

describe('fitAutoSections', () => {
  it('fills a blank song and keeps its section id', () => {
    const out = fitAutoSections([sec('a')], auto, true)!;
    expect(out.map(s => s.type)).toEqual(['intro', 'hook', 'verse']);
    expect(out[0].id).toBe('a');
  });
  it('moves words typed while waiting into the verse', () => {
    const out = fitAutoSections([sec('a', { text: 'My line' })], auto, true)!;
    expect(out.map(s => s.text)).toEqual(['', '', 'My line']);
    expect(out[2]).toMatchObject({ id: 'a', startTimeSec: 30, endTimeSec: 60 });
  });
  it('uses the first section after the intro when there is no verse', () => {
    const out = fitAutoSections([sec('a', { text: 'x' })], auto.slice(0, 2), true)!;
    expect(out[1].text).toBe('x');
  });
  it('leaves songs with earlier words, takes or hand-moved sections alone', () => {
    expect(fitAutoSections([sec('a', { text: 'x' })], auto, false)).toBeNull();
    expect(fitAutoSections([sec('a', { voiceNotes: [take] })], auto, true)).toBeNull();
    expect(fitAutoSections([sec('a', { isUserModified: true })], auto, true)).toBeNull();
    expect(fitAutoSections([sec('a', { text: 'x' }), sec('b')], auto, true)).toBeNull();
    expect(fitAutoSections([sec('a')], [], true)).toBeNull();
  });
});

describe('missingLines', () => {
  it('skips lines already written, ignoring case and spaces', () => {
    expect(missingLines('One line\n\n two LINE ', ['one line', 'Two line', 'Three'])).toEqual(['Three']);
  });
  it('keeps a repeated line until it is written as often as it is sung', () => {
    expect(missingLines('Oh', ['Oh', 'Oh', ' '])).toEqual(['Oh']);
    expect(missingLines('', ['Oh', 'Oh'])).toEqual(['Oh', 'Oh']);
  });
});
