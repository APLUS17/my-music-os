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

  const forged = (header: unknown, body = '') => {
    const h = new TextEncoder().encode(JSON.stringify(header));
    const len = new Uint8Array(4);
    new DataView(len.buffer).setUint32(0, h.length);
    return new Blob(['LYRIQBK1', len, h, body]);
  };
  const ws = { sessions: [], beats: [], activeSessionId: '' };

  it('rejects a backup whose blob list has a negative size', async () => {
    const f = forged({ format: 'lyriq-backup', version: 1, exportedAt: 1, workspace: ws, blobs: [{ key: 'take:x', type: 'audio/wav', size: -100 }] });
    await expect(parseBackup(f)).rejects.toThrow('not a LYRIQ backup');
  });

  it('rejects a blob list that is not a list, and non-audio blob types', async () => {
    await expect(parseBackup(forged({ format: 'lyriq-backup', version: 1, exportedAt: 1, workspace: ws, blobs: { a: 1 } }))).rejects.toThrow('not a LYRIQ backup');
    await expect(parseBackup(forged({ format: 'lyriq-backup', version: 1, exportedAt: 1, workspace: ws, blobs: [{ key: 'take:x', type: 'text/html', size: 3 }] }, 'abc'))).rejects.toThrow('not a LYRIQ backup');
  });

  it('rejects an absurd header length', async () => {
    const len = new Uint8Array(4);
    new DataView(len.buffer).setUint32(0, 0xffffffff);
    await expect(parseBackup(new Blob(['LYRIQBK1', len, 'x']))).rejects.toThrow('not a LYRIQ backup');
  });
});
