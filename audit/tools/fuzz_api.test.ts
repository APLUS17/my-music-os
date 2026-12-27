import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as transcribePost } from '../../src/app/api/transcribe-audio/route';
import { POST as embedPost } from '../../src/app/api/embed/route';
import { resetRateLimits } from '../../src/lib/server/apiGuard';

describe('Phase 2 API Input Fuzzing (isolated, mocked upstream)', () => {
  const origEnv = { ...process.env };
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    resetRateLimits();
    process.env.GROQ_API_KEY = 'gsk_test_mock_only_never_sent';
    process.env.GEMINI_API_KEY = 'AIza_test_mock_only_never_sent';
    process.env.ENABLE_EMBEDDINGS = '1'; // embeddings are opt-in now (see apiGuard.embeddingsEnabled)
  });

  afterEach(() => {
    process.env = { ...origEnv };
    globalThis.fetch = origFetch;
    vi.restoreAllMocks();
  });

  function makeReq(
    url: string,
    body: BodyInit | null,
    headers: Record<string, string> = {}
  ): NextRequest {
    return new NextRequest(url, {
      method: 'POST',
      body: body ?? undefined,
      headers: { 'x-forwarded-for': '198.51.100.1', ...headers },
    });
  }

  it('fuzzes /api/transcribe-audio with empty, oversized, wrong content-type, non-WAV, truncated WAV, huge duration, malformed/huge/unicode lyrics hint', async () => {
    const fetchSpy = vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ text: 'ok', words: [], segments: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const report: Array<{ case: string; status: number; forwardedToGroq: boolean; body: unknown }> = [];

    const cases: Array<{ name: string; body: Uint8Array; headers: Record<string, string> }> = [
      { name: 'empty-body', body: new Uint8Array(0), headers: { 'content-type': 'audio/wav' } },
      { name: 'oversized-12mb+1', body: new Uint8Array(12_000_001), headers: { 'content-type': 'audio/wav' } },
      { name: 'wrong-content-type-text', body: new TextEncoder().encode('hello world'), headers: { 'content-type': 'text/plain' } },
      { name: 'non-wav-random-bytes', body: new Uint8Array([0xde, 0xad, 0xbe, 0xef, 1, 2, 3, 4]), headers: { 'content-type': 'audio/wav' } },
      { name: 'truncated-wav-12bytes', body: new TextEncoder().encode('RIFF\x24\x00\x00\x00WAVE'), headers: { 'content-type': 'audio/wav' } },
      { name: 'huge-duration-header', body: new TextEncoder().encode('RIFF\x24\x00\x00\x00WAVEfmt '), headers: { 'content-type': 'audio/wav', 'x-audio-duration-sec': '999999999999' } },
      { name: 'negative-nan-duration', body: new TextEncoder().encode('RIFF\x24\x00\x00\x00WAVEfmt '), headers: { 'content-type': 'audio/wav', 'x-audio-duration-sec': 'NaN' } },
      { name: 'malformed-b64-lyrics', body: new TextEncoder().encode('RIFF\x24\x00\x00\x00WAVEfmt '), headers: { 'content-type': 'audio/wav', 'x-written-lyrics-b64': '!!!not-valid-base64%%%' } },
      { name: 'unicode-emoji-lyrics', body: new TextEncoder().encode('RIFF\x24\x00\x00\x00WAVEfmt '), headers: { 'content-type': 'audio/wav', 'x-written-lyrics-b64': Buffer.from('🔥🎵 مرحبا 日本語 <script>alert(1)</script>').toString('base64') } },
      { name: 'very-long-hint-100kb', body: new TextEncoder().encode('RIFF\x24\x00\x00\x00WAVEfmt '), headers: { 'content-type': 'audio/wav', 'x-written-lyrics-b64': Buffer.from('A'.repeat(100_000)).toString('base64') } },
    ];

    for (const c of cases) {
      fetchSpy.mockClear();
      const res = await transcribePost(makeReq('http://localhost:3000/api/transcribe-audio', Buffer.from(c.body), c.headers));
      const json = await res.json().catch(() => null);
      report.push({
        case: c.name,
        status: res.status,
        forwardedToGroq: fetchSpy.mock.calls.length > 0,
        body: json,
      });
      // Must NEVER return 500 stack trace
      expect(res.status).not.toBe(500);
    }

    // Also test upstream Groq returning non-JSON 502 HTML -> does route crash with 500?!
    fetchSpy.mockResolvedValueOnce(
      new Response('<html>502 Bad Gateway</html>', { status: 200, headers: { 'content-type': 'text/html' } })
    );
    let html200Status = 0;
    try {
      const resHtml = await transcribePost(makeReq('http://localhost:3000/api/transcribe-audio', Buffer.from([1, 2, 3, 4]), { 'content-type': 'audio/wav' }));
      html200Status = resHtml.status;
    } catch {
      html200Status = -500; // unhandled SyntaxError in res.json()!
    }
    report.push({ case: 'upstream-200-invalid-json', status: html200Status, forwardedToGroq: true, body: null });

    console.log('FUZZ_TRANSCRIBE_REPORT=' + JSON.stringify(report));
    expect(report.length).toBeGreaterThan(5);
  });

  it('fuzzes /api/embed with malformed JSON, non-array, empty, >64 texts, non-string elements', async () => {
    const cases = [
      { name: 'invalid-json', body: '{bad json' },
      { name: 'empty-obj', body: '{}' },
      { name: 'empty-texts', body: JSON.stringify({ texts: [] }) },
      { name: 'non-string-elements', body: JSON.stringify({ texts: [123, null, { a: 1 }] }) },
      { name: '65-texts-over-limit', body: JSON.stringify({ texts: Array.from({ length: 65 }, (_, i) => `line ${i}`) }) },
    ];
    const out: Array<{ case: string; status: number; body: unknown }> = [];
    for (const c of cases) {
      const res = await embedPost(makeReq('http://localhost:3000/api/embed', c.body, { 'content-type': 'application/json' }));
      out.push({ case: c.name, status: res.status, body: await res.json().catch(() => null) });
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
    }
    console.log('FUZZ_EMBED_REPORT=' + JSON.stringify(out));
  });
});
