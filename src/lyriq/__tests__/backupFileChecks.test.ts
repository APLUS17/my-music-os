// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseBackup } from '../utils/backup';

describe('backup file checks', () => {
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
