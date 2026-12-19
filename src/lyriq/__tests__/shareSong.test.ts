// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { SongSession } from '../types';
import { latestTake, lyricsText } from '../utils/shareSong';

const song = {
  title: 'Night Drive',
  sections: [
    { id: 'a', type: 'verse', text: ' line one\nline two ', voiceNotes: [{ id: 't1', createdAt: 1, audioBlob: new Blob(['a']) }] },
    { id: 'b', type: 'pre-chorus', text: '', voiceNotes: [] },
    { id: 'c', type: 'hook', text: 'sing it', voiceNotes: [{ id: 't2', createdAt: 5, audioBlob: new Blob(['b']) }, { id: 't3', createdAt: 9 }] },
  ],
} as unknown as SongSession;

describe('shareSong', () => {
  it('writes labelled lyrics and skips empty sections', () => {
    expect(lyricsText(song)).toBe('Night Drive\n\n[Verse]\nline one\nline two\n\n[Hook]\nsing it');
  });
  it('picks the newest take that has audio', () => {
    expect(latestTake(song)?.id).toBe('t2');
  });
  it('falls back to the title for an empty song', () => {
    expect(lyricsText({ title: '', sections: [] })).toBe('Untitled Track');
  });
});
