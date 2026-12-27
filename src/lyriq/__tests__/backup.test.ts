// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { SongSession } from '../types';
import { buildBackup, mergeBackup, parseBackup } from '../utils/backup';

function song(id: string, withTake = false): SongSession {
  return {
    id,
    title: `Song ${id}`,
    bpm: 90,
    importedBeat: null,
    sections: [
      {
        id: `${id}-s1`,
        type: 'verse',
        text: 'hello',
        voiceNotes: withTake
          ? [{ id: `${id}-t1`, audioBlob: new Blob(['voice-bytes'], { type: 'audio/wav' }), audioUrl: 'blob:x' } as never]
          : [],
      } as never,
    ],
  } as unknown as SongSession;
}

describe('backup file', () => {
  it('round-trips songs and take audio', async () => {
    const blob = buildBackup([song('a', true), song('b')], 'a', []);
    const loaded = await parseBackup(blob);
    expect(loaded.workspace.sessions.map(s => s.id)).toEqual(['a', 'b']);
    const key = 'take:a-t1';
    expect(await loaded.blobs.get(key)!.text()).toBe('voice-bytes');
    expect(loaded.blobs.get(key)!.type).toBe('audio/wav');
  });

  it('rejects files that are not backups', async () => {
    await expect(parseBackup(new Blob(['nope nope nope nope']))).rejects.toThrow('not a LYRIQ backup');
  });

  it('rejects a truncated backup', async () => {
    const blob = buildBackup([song('a', true)], 'a', []);
    await expect(parseBackup(blob.slice(0, blob.size - 3))).rejects.toThrow('cut short');
  });

  it('merge keeps existing songs and only adds new ones', async () => {
    const loaded = await parseBackup(buildBackup([song('a'), song('b')], 'a', []));
    // rehydrate needs object URLs only for audio; none here
    const merged = mergeBackup(loaded, [song('a')], []);
    expect(merged.sessions.map(s => s.id)).toEqual(['a', 'b']);
    expect(merged.addedSongs).toBe(1);
  });

  it('keeps the first song when restoring onto a fresh browser that already has a blank song with the same id', async () => {
    const mine = song('session-1', true);
    const blank = { ...song('session-1'), title: 'Untitled Track', sections: [{ ...song('x').sections[0], text: '' }] } as SongSession;
    const loaded = await parseBackup(buildBackup([mine], 'session-1', []));
    const merged = mergeBackup(loaded, [blank], []);
    expect(merged.addedSongs).toBe(1);
    const restored = merged.sessions.find(s => s.id !== 'session-1')!;
    expect(restored.sections[0].text).toBe('hello');
    expect(restored.sections[0].voiceNotes).toHaveLength(1);
  });

  it('does not duplicate a song that is already here', async () => {
    const a = { ...song('a'), createdAt: 111 } as SongSession;
    const loaded = await parseBackup(buildBackup([a], 'a', []));
    const merged = mergeBackup(loaded, [a], []);
    expect(merged.sessions).toHaveLength(1);
    expect(merged.addedSongs).toBe(0);
  });

  it('restores a different song that shares an id with one already here, under a new id', async () => {
    const theirs = { ...song('a'), createdAt: 111 } as SongSession;
    const mine = { ...song('a'), createdAt: 222, title: 'Other' } as SongSession;
    const loaded = await parseBackup(buildBackup([theirs], 'a', []));
    const merged = mergeBackup(loaded, [mine], []);
    expect(merged.sessions).toHaveLength(2);
    expect(new Set(merged.sessions.map(s => s.id)).size).toBe(2);
  });
});
