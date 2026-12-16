// @vitest-environment node
import { test, vi, afterEach } from 'vitest';
import assert from 'node:assert/strict';
import { encodeWAV } from '../utils/audio';
import { transcribeTakeBatch } from '../services/transcription';

afterEach(() => vi.unstubAllGlobals());

test('a 6 minute take is sent in pieces under 4.5 MB and the lyrics come back in order on the take timeline', async () => {
  const rate = 16000;
  const wav = encodeWAV(new Float32Array(rate * 360).fill(0.2), rate);
  const sizes: number[] = [];
  const fetchMock = vi.fn(async (_url: string, init: { body: Blob }) => {
    sizes.push(init.body.size);
    // every piece "hears" one line at its own 1 s mark
    return new Response(JSON.stringify({ lines: [{ text: `line ${sizes.length}`, startSec: 1, endSec: 2 }] }), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);

  const phrases = await transcribeTakeBatch(wav, { durationSec: 360, isPreparedWav: true });

  assert.ok(fetchMock.mock.calls.length >= 4, `expected 4+ requests, got ${fetchMock.mock.calls.length}`);
  for (const size of sizes) assert.ok(size < 4_500_000, `request body ${size} bytes is over the host limit`);
  assert.ok(phrases && phrases.length === fetchMock.mock.calls.length);
  for (let i = 1; i < phrases!.length; i++) assert.ok(phrases![i].startSec > phrases![i - 1].startSec + 50, 'pieces must be offset along the take');
});
