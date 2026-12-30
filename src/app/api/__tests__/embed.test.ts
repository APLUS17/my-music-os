// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { resetRateLimits } from '@/lib/server/apiGuard';

const embedContent = vi.fn();
vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    const body = JSON.parse(init.body);
    const out = await embedContent({ contents: body.requests.map((r: { content: { parts: { text: string }[] } }) => r.content.parts[0].text) });
    return { ok: true, json: async () => out };
});
const { POST } = await import('../embed/route');

const req = (body: unknown) => new NextRequest('http://localhost/api/embed', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '5.5.5.5' }, body: JSON.stringify(body),
});

describe('/api/embed', () => {
    const saved = process.env.GOOGLE_API_KEY;
    beforeEach(() => { resetRateLimits(); embedContent.mockReset(); });
    afterEach(() => { delete process.env.ENABLE_EMBEDDINGS; if (saved === undefined) delete process.env.GOOGLE_API_KEY; else process.env.GOOGLE_API_KEY = saved; });

    it('says unavailable without a Gemini key', async () => {
        delete process.env.GOOGLE_API_KEY; delete process.env.GEMINI_API_KEY;
        const res = await POST(req({ texts: ['a'] }));
        expect(res.status).toBe(503);
        expect(await res.json()).toMatchObject({ error: 'ai_unavailable' });
    });

    it('rejects a bad body and too many texts', async () => {
        process.env.GOOGLE_API_KEY = 'k'; process.env.ENABLE_EMBEDDINGS = '1';
        expect((await POST(req({}))).status).toBe(400);
        expect((await POST(req({ texts: Array(65).fill('x') }))).status).toBe(413);
    });

    it('returns unit vectors in order, with the clustering task prefix', async () => {
        process.env.GOOGLE_API_KEY = 'k'; process.env.ENABLE_EMBEDDINGS = '1';
        embedContent.mockResolvedValue({ embeddings: [{ values: [3, 4] }, { values: [0, 2] }] });
        const res = await POST(req({ texts: ['porch light', 'ocean'] }));
        expect(await res.json()).toEqual({ model: 'gemini-embedding-2', dims: 256, vectors: [[0.6, 0.8], [0, 1]] });
        expect(embedContent.mock.calls[0][0].contents).toEqual(['task: clustering | query: porch light', 'task: clustering | query: ocean']);
    });

    it('reports upstream failures without leaking details', async () => {
        process.env.GOOGLE_API_KEY = 'k'; process.env.ENABLE_EMBEDDINGS = '1';
        embedContent.mockRejectedValue(new Error('quota exceeded for key k'));
        const res = await POST(req({ texts: ['a'] }));
        expect(res.status).toBe(502);
        expect(JSON.stringify(await res.json())).not.toContain('quota');
    });

    it('stays off with a key but without ENABLE_EMBEDDINGS, so lyrics never leave the device by accident', async () => {
        process.env.GOOGLE_API_KEY = 'k';
        delete process.env.ENABLE_EMBEDDINGS;
        const res = await POST(req({ texts: ['a lyric'] }));
        expect(res.status).toBe(503);
        expect(embedContent).not.toHaveBeenCalled();
    });
});
