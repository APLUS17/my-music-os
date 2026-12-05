import { describe, expect, it } from 'vitest';
import { itemsFromLibrary, looksLikeConcept, sourceOfBit, typeOfBit, TYPE_NAMES, SOURCE_NAMES, cleanBeatName } from '../utils/mind';
import type { ImportedBeat, SongSession } from '../types';

const sec = (text: string, takes: Partial<SongSession['sections'][number]['voiceNotes'][number]>[] = []) => ({
  id: `s${Math.random()}`, type: 'verse', title: 'Verse', repetitions: 1, isLooping: false, text,
  voiceNotes: takes.map((t, i) => ({ id: `t${i}`, duration: 4, waveform: [1, 2, 3, 4], ...t })),
}) as unknown as SongSession['sections'][number];

const session = (p: Partial<SongSession>): SongSession => ({
  id: 'x', title: 'Untitled Track', isCustomTitle: false, updatedAt: '', updatedAtTimestamp: 1, createdAt: 1000,
  bpm: 120, sections: [sec('')], importedBeat: null, ...p,
}) as SongSession;

const beat = (id: string, extra: Partial<ImportedBeat> = {}): ImportedBeat => ({ id, name: `${id}_beat_140bpm.wav`, audioUrl: `blob:${id}`, duration: 120, waveform: [], ...extra });

describe('home names', () => {
  it('uses Ayo\'s type and source names', () => {
    expect(Object.values(TYPE_NAMES)).toEqual(['Lyrics', 'Recordings', 'Songs and beats', 'Ideas', 'Inspo']);
    expect(Object.values(SOURCE_NAMES)).toEqual(['Typed', 'Recorded', 'File', 'Link']);
  });
  it('maps kinds to types and sources', () => {
    expect(typeOfBit({ kind: 'line' })).toBe('lyrics');
    expect(typeOfBit({ kind: 'take' })).toBe('recordings');
    expect(typeOfBit({ kind: 'beat' })).toBe('songs');
    expect(typeOfBit({ kind: 'concept' })).toBe('ideas');
    expect(typeOfBit({ kind: 'inspiration' })).toBe('inspo');
    expect(sourceOfBit({ kind: 'inspiration' })).toBe('link');
    expect(sourceOfBit({ kind: 'beat' })).toBe('file');
  });
  it('spots song ideas but leaves lyrics alone', () => {
    expect(looksLikeConcept('song about my grandma\'s porch')).toBe(true);
    expect(looksLikeConcept('What if the hook was a question')).toBe(true);
    expect(looksLikeConcept('Idea: a breakup song from the car\'s view')).toBe(true);
    expect(looksLikeConcept('porch light on, nobody home')).toBe(false);
    expect(looksLikeConcept('the song plays on the radio')).toBe(false);
  });
  it('cleans beat file names', () => {
    expect(cleanBeatName('trap_beat-140bpm_final.wav')).toBe('trap beat 140bpm final');
  });
});

describe('itemsFromLibrary', () => {
  it('turns ideas, songs, takes and unused beats into home items', () => {
    const items = itemsFromLibrary([
      session({ id: 'idea1', isIdea: true, sections: [sec('porch light on')] }),
      session({ id: 'idea2', isIdea: true, sections: [sec('', [{ transcript: 'hmm hmm city', audioUrl: 'blob:t' }])] }),
      session({ id: 'idea3', isIdea: true, sections: [sec('song about leaving town')] }),
      session({ id: 'song1', title: 'Porchlight', isCustomTitle: true, importedBeat: beat('b1', { bpm: 92 }), sections: [sec('verse words', [{ transcript: '' }])] }),
      session({ id: 'blank' }),
    ], [beat('b1'), beat('b2'), beat('starter', { isStarter: true })]);
    const by = Object.fromEntries(items.map(i => [i.bit.id, i]));
    expect(Object.keys(by).sort()).toEqual(['beat:b2', 'idea1', 'idea2', 'idea3', 'song1', 'song1:t0'].sort());
    expect(by.idea1.type).toBe('lyrics');
    expect(by.idea1.bit.source).toBe('typed');
    expect(by.idea2.type).toBe('recordings');
    expect(by.idea2.take?.audioUrl).toBe('blob:t');
    expect(by.idea3.type).toBe('ideas');
    expect(by.song1.type).toBe('songs');
    expect(by.song1.bit.source).toBe('file');
    expect(by['song1:t0'].sessionId).toBe('song1');
    expect(by['song1:t0'].bit.songId).toBe('song1');
    expect(by['beat:b2'].beat?.id).toBe('b2');
    expect(by['beat:b2'].bit.source).toBe('file');
  });
});
