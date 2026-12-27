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
});
