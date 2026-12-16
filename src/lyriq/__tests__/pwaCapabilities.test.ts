import { describe, it, expect, vi, afterEach } from 'vitest';
import { checkLowStorage, shareAudioFile, LOW_STORAGE_BYTES } from '../hooks/usePwaCapabilities';

afterEach(() => vi.unstubAllGlobals());

describe('checkLowStorage', () => {
  it('flags low space', async () => {
    vi.stubGlobal('navigator', { storage: { estimate: async () => ({ quota: 1000 * 1024 * 1024, usage: 1000 * 1024 * 1024 - LOW_STORAGE_BYTES + 1 }) } });
    expect((await checkLowStorage())?.low).toBe(true);
  });
  it('is quiet when there is room or no support', async () => {
    vi.stubGlobal('navigator', { storage: { estimate: async () => ({ quota: 5e9, usage: 1e6 }) } });
    expect((await checkLowStorage())?.low).toBe(false);
    vi.stubGlobal('navigator', {});
    expect(await checkLowStorage()).toBeNull();
  });
});

describe('shareAudioFile', () => {
  it('returns false when the browser cannot share files', async () => {
    vi.stubGlobal('navigator', {});
    expect(await shareAudioFile(new Blob(['x'], { type: 'audio/wav' }), 'take')).toBe(false);
  });
  it('shares a named wav file', async () => {
    const share = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { share, canShare: () => true });
    expect(await shareAudioFile(new Blob(['x'], { type: 'audio/wav' }), 'My take!')).toBe(true);
    const arg = (share.mock.calls[0] as unknown as [{ files: File[] }])[0];
    expect(arg.files[0].name).toBe('My take.wav');
  });
});
