// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { SongSection, SongSession } from '../types';
import {
  agoLine,
  allLibrarySessions,
  cleanAbout,
  filterSongs,
  formatDuration,
  ideaDurationSec,
  ideaKind,
  ideaPreview,
  ideasOf,
  recentSong,
  songCategories,
  songMeta,
  songsOf,
} from '../utils/library';

function section(text = '', takes = 0, transcript?: string): SongSection {
  return {
    id: `sec-${Math.random()}`,
    type: 'verse',
    repetitions: 1,
    isLooping: false,
    text,
    placeholder: '',
    voiceNotes: Array.from({ length: takes }, (_, i) => ({
      id: `take-${i}`,
      duration: 23.4,
      waveform: [],
      transcript,
    })),
  };
}

function session(over: Partial<SongSession> & { id: string }): SongSession {
  return {
    title: 'Untitled Track',
    updatedAt: '',
    bpm: 120,
    sections: [section()],
    importedBeat: null,
    ...over,
  };
}

const beat = { id: 'b', name: 'Night Drive', audioUrl: '', duration: 8, waveform: [] };

describe('songsOf / ideasOf', () => {
  it('hides untouched blank drafts and splits songs from ideas', () => {
    const list = [
      session({ id: 'blank' }),
      session({ id: 'song', sections: [section('hello')], updatedAtTimestamp: 10 }),
      session({ id: 'idea', isIdea: true, sections: [section('', 1)], updatedAtTimestamp: 20 }),
      session({ id: 'blank-idea', isIdea: true }),
    ];
    expect(songsOf(list).map((s) => s.id)).toEqual(['song']);
    expect(ideasOf(list).map((s) => s.id)).toEqual(['idea']);
  });

  it('puts pinned songs first, then newest', () => {
    const list = [
      session({ id: 'old', sections: [section('a')], updatedAtTimestamp: 1 }),
      session({ id: 'new', sections: [section('b')], updatedAtTimestamp: 9 }),
      session({ id: 'pin', sections: [section('c')], updatedAtTimestamp: 2, isFavorite: true }),
    ];
    expect(songsOf(list).map((s) => s.id)).toEqual(['pin', 'new', 'old']);
  });

  it('recentSong ignores pins and ideas', () => {
    const list = [
      session({ id: 'pin', sections: [section('c')], updatedAtTimestamp: 2, isFavorite: true }),
      session({ id: 'new', sections: [section('b')], updatedAtTimestamp: 9 }),
      session({ id: 'idea', isIdea: true, sections: [section('x')], updatedAtTimestamp: 99 }),
    ];
    expect(recentSong(list)?.id).toBe('new');
    expect(recentSong([session({ id: 'blank' })])).toBeUndefined();
  });
});

describe('filterSongs', () => {
  const songs = [
    session({ id: 'a', title: 'Midnight Run', isCustomTitle: true, importedBeat: beat }),
    session({ id: 'b', sections: [section('I walk the night alone', 2, 'la la')], isFavorite: true }),
    session({ id: 'c', sections: [section('coffee')], about: 'a song about mornings' }),
  ];

  it('filters by view', () => {
    expect(filterSongs(songs, 'beat').map((s) => s.id)).toEqual(['a']);
    expect(filterSongs(songs, 'takes').map((s) => s.id)).toEqual(['b']);
    expect(filterSongs(songs, 'pinned').map((s) => s.id)).toEqual(['b']);
    expect(filterSongs(songs, 'all')).toHaveLength(3);
  });

  it('searches title, lyrics, transcripts and about', () => {
    expect(filterSongs(songs, 'all', 'midnight').map((s) => s.id)).toEqual(['a']);
    expect(filterSongs(songs, 'all', 'NIGHT alone').map((s) => s.id)).toEqual(['b']);
    expect(filterSongs(songs, 'all', 'la la').map((s) => s.id)).toEqual(['b']);
    expect(filterSongs(songs, 'all', 'mornings').map((s) => s.id)).toEqual(['c']);
    expect(filterSongs(songs, 'all', 'zzz')).toEqual([]);
  });

  it('combines view and query', () => {
    expect(filterSongs(songs, 'pinned', 'midnight')).toEqual([]);
  });
});

describe('readouts', () => {
  const now = new Date(2026, 11, 3, 12, 0, 0);

  it('songMeta joins beat, takes and date', () => {
    const s = session({
      id: 'x',
      importedBeat: beat,
      sections: [section('a', 3)],
      updatedAtTimestamp: now.getTime(),
    });
    expect(songMeta(s, now)).toBe('Beat · 3 takes · Today');
    const one = session({ id: 'y', sections: [section('a', 1)], updatedAtTimestamp: now.getTime() });
    expect(songMeta(one, now)).toBe('1 take · Today');
  });

  it('agoLine counts minutes then hours', () => {
    const t = now.getTime();
    expect(agoLine(session({ id: 'a', updatedAtTimestamp: t - 30_000 }), t)).toBe('Just now');
    expect(agoLine(session({ id: 'a', updatedAtTimestamp: t - 2 * 60_000 }), t)).toBe('2 min ago');
    expect(agoLine(session({ id: 'a', updatedAtTimestamp: t - 3 * 3_600_000 }), t)).toBe('3 hr ago');
  });

  it('describes ideas', () => {
    const voice = session({ id: 'v', isIdea: true, sections: [section('', 1)] });
    const line = session({ id: 'l', isIdea: true, sections: [section('walking home\nmore')] });
    expect(ideaKind(voice)).toBe('voice');
    expect(ideaKind(line)).toBe('line');
    expect(ideaPreview(voice)).toBe('Voice idea');
    expect(ideaPreview(line)).toBe('walking home');
    expect(ideaDurationSec(voice)).toBe(23);
    expect(formatDuration(23)).toBe('0:23');
    expect(formatDuration(125)).toBe('2:05');
  });

  it('cleanAbout trims, caps and drops empty text', () => {
    expect(cleanAbout('   ')).toBeUndefined();
    expect(cleanAbout('  hi  ')).toBe('hi');
    expect(cleanAbout('x'.repeat(2500))).toHaveLength(2000);
  });

  it('allLibrarySessions merges songs and ideas without blanks', () => {
    const list = [
      session({ id: 'blank' }),
      session({ id: 'song', sections: [section('hello')], updatedAtTimestamp: 10 }),
      session({ id: 'idea', isIdea: true, sections: [section('', 1)], updatedAtTimestamp: 20 }),
    ];
    expect(allLibrarySessions(list).map((s) => s.id)).toEqual(['idea', 'song']);
  });

  it('songCategories detects Lyrics, Melody, and non-starter Beat', () => {
    expect(songCategories(session({ id: 'empty' })).labels).toEqual([]);
    expect(songCategories(session({ id: 'l', sections: [section('verse line')] })).labels).toEqual(['Lyrics']);
    expect(songCategories(session({ id: 'm', sections: [section('', 1)] })).labels).toEqual(['Melody']);
    expect(songCategories(session({ id: 'b', importedBeat: beat })).labels).toEqual(['Beat']);
    expect(
      songCategories(session({ id: 'starter', importedBeat: { ...beat, isStarter: true } })).labels,
    ).toEqual([]);
    expect(
      songCategories(session({ id: 'all', sections: [section('hook', 2)], importedBeat: beat })).labels,
    ).toEqual(['Lyrics', 'Melody', 'Beat']);
  });
});
