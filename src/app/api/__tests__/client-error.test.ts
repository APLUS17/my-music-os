// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../client-error/route';
import { resetRateLimits } from '@/lib/server/apiGuard';

function req(body: string, headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost/api/client-error', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.10', ...headers },
    body,
  });
}

describe('/api/client-error', () => {
  beforeEach(() => {
    resetRateLimits();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs sanitized metadata and returns 204 no-store', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await POST(
      req(
        JSON.stringify({
          source: 'boundary',
          path: '/player?token=secret#hash',
          message: 'TypeError:\nboom',
          detail: 'at LyriqApp (app.js:12)',
        }),
        { 'user-agent': 'Mozilla/5.0 iPhone' },
      ),
    );

    expect(res.status).toBe(204);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(spy).toHaveBeenCalledTimes(1);
    const [prefix, payloadStr] = spy.mock.calls[0];
    expect(prefix).toBe('[lyriq-client-error]');
    expect(JSON.parse(String(payloadStr))).toEqual({
      source: 'boundary',
      path: '/player',
      message: 'TypeError: boom',
      detail: 'at LyriqApp (app.js:12)',
      ua: 'Mozilla/5.0 iPhone',
    });
  });

  it('rejects empty, malformed, or oversized payloads', async () => {
    expect((await POST(req(''))).status).toBe(400);
    expect((await POST(req('not-json'))).status).toBe(400);
    expect((await POST(req(JSON.stringify({ source: 'error', message: '   ' })))).status).toBe(400);
    expect((await POST(req(JSON.stringify({ source: 'error', message: 'x'.repeat(2500) })))).status).toBe(413);
  });

  it('rate limits bursts per IP', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (let i = 0; i < 10; i++) {
      const res = await POST(req(JSON.stringify({ source: 'error', message: `err ${i}` })));
      expect(res.status).toBe(204);
    }
    const limited = await POST(req(JSON.stringify({ source: 'error', message: 'err 11' })));
    expect(limited.status).toBe(429);
  });
});
