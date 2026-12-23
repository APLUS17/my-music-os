// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { SongSection, SongSession } from '../types';
import {
  agoLine,
  cleanAbout,
  filterSongs,
  formatDuration,
  ideaDurationSec,
  ideaKind,
  ideaPreview,
  ideasOf,
  isIdeaSession,
  recentSong,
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

const named = (id: string, over: Partial<SongSession> = {}) =>
  session({ id, title: `Song ${id}`, isCustomTitle: true, sections: [section(`line ${id}`)], ...over });

describe('isIdeaSession (an idea is a state, not a type)', () => {
  it('a lone line, a lone hum, or a bare beat is an idea', () => {
    expect(isIdeaSession(session({ id: 'line', sections: [section('walking home')] }))).toBe(true);
    expect(isIdeaSession(session({ id: 'hum', sections: [section('', 1)] }))).toBe(true);
    expect(isIdeaSession(session({ id: 'beat', importedBeat: beat }))).toBe(true);
  });

  it('a beat that only named the song is still just a beat', () => {
    expect(isIdeaSession(session({ id: 'b', title: 'Night Drive', isCustomTitle: true, importedBeat: beat }))).toBe(true);
  });

  it('two kinds of content make a song', () => {
    expect(isIdeaSession(session({ id: 'a', importedBeat: beat, sections: [section('', 1)] }))).toBe(false);
    expect(isIdeaSession(session({ id: 'b', sections: [section('hello', 1)] }))).toBe(false);
    expect(isIdeaSession(session({ id: 'c', importedBeat: beat, sections: [section('hello')] }))).toBe(false);
  });

  it('a title of its own makes a song, and the old isIdea flag is ignored', () => {
    expect(isIdeaSession(named('t'))).toBe(false);
    expect(isIdeaSession(named('t', { isIdea: true }))).toBe(false);
    expect(isIdeaSession(session({ id: 'x', isIdea: false, sections: [section('one line')] }))).toBe(true);
  });

  it('adding the second piece promotes it, no tap needed', () => {
    const hum = session({ id: 'h', sections: [section('', 1)] });
    expect(isIdeaSession(hum)).toBe(true);
    expect(isIdeaSession({ ...hum, sections: [section('now with words', 1)] })).toBe(false);
  });
});

describe('songsOf / ideasOf', () => {
  it('hides untouched blank drafts and splits songs from ideas', () => {
    const list = [
      session({ id: 'blank' }),
      named('song', { updatedAtTimestamp: 10 }),
      session({ id: 'idea', sections: [section('', 1)], updatedAtTimestamp: 20 }),
    ];
    expect(songsOf(list).map((s) => s.id)).toEqual(['song']);
    expect(ideasOf(list).map((s) => s.id)).toEqual(['idea']);
  });

  it('puts pinned songs first, then newest', () => {
    const list = [
      named('old', { updatedAtTimestamp: 1 }),
      named('new', { updatedAtTimestamp: 9 }),
      named('pin', { updatedAtTimestamp: 2, isFavorite: true }),
    ];
    expect(songsOf(list).map((s) => s.id)).toEqual(['pin', 'new', 'old']);
  });

  it('recentSong ignores pins and ideas', () => {
    const list = [
      named('pin', { updatedAtTimestamp: 2, isFavorite: true }),
      named('new', { updatedAtTimestamp: 9 }),
      session({ id: 'idea', sections: [section('x')], updatedAtTimestamp: 99 }),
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
});
