// @vitest-environment node
import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
    MymindClient, MymindError, mymindConfigFromEnv, parseRateLimit, retryAfterSec, signMymindToken,
} from '../mymind';
import { GET as healthGET } from '@/app/api/mymind/health/route';
import { resetRateLimits } from '../apiGuard';

const SECRET = Buffer.from('this is a secret').toString('base64');
const cfg = { keyId: 'kid_test', secret: SECRET, baseUrl: 'https://api.example.test' };
const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

describe('signMymindToken', () => {
    it('makes an HS256 JWT bound to method + path with a 5 minute expiry', () => {
        const token = signMymindToken(cfg, 'get', '/objects', 1_700_000_000_000);
        const [h, p, s] = token.split('.');
        expect(decode(h)).toEqual({ alg: 'HS256', kid: 'kid_test' });
        expect(decode(p)).toEqual({ method: 'GET', path: '/objects', iat: 1_700_000_000, exp: 1_700_000_300 });
        const expected = createHmac('sha256', Buffer.from(SECRET, 'base64')).update(`${h}.${p}`).digest('base64url');
        expect(s).toBe(expected);
    });
});

describe('config', () => {
    it('is null unless both key id and secret are set', () => {
        expect(mymindConfigFromEnv({ MYMIND_KEY_ID: 'a' })).toBeNull();
        expect(mymindConfigFromEnv({ MYMIND_KEY_ID: 'a', MYMIND_KEY_SECRET: 'b' }))
            .toEqual({ keyId: 'a', secret: 'b', baseUrl: 'https://api.mymind.com' });
    });
});

describe('rate limits', () => {
    it('parses the RateLimit header and waits on the exhausted policy only', () => {
        const p = parseRateLimit('"burst";r=0;t=12, "sustained";r=9000;t=86400');
        expect(p).toEqual([{ name: 'burst', remaining: 0, resetSec: 12 }, { name: 'sustained', remaining: 9000, resetSec: 86400 }]);
        expect(retryAfterSec(p)).toBe(12);
        expect(retryAfterSec([])).toBeNull();
        expect(parseRateLimit('garbage')).toEqual([]);
    });
});

describe('MymindClient', () => {
    it('signs the pathname (not the query) and sends User-Agent + Accept', async () => {
        const fetchMock = vi.fn(async () => new Response(JSON.stringify({ matches: [] }), { status: 200 }));
        const client = new MymindClient(cfg, fetchMock as unknown as typeof fetch);
        await client.search('tag:lyrics', { semantic: true });
        const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
        expect(url.toString()).toBe('https://api.example.test/search?q=tag%3Alyrics&semantic=true');
        const headers = init.headers as Record<string, string>;
        expect(headers['User-Agent']).toMatch(/^lyriq\//);
        expect(headers.Accept).toBe('application/json');
        expect(decode(headers.Authorization.replace('Bearer ', '').split('.')[1])).toMatchObject({ method: 'GET', path: '/search' });
    });

    it('turns problem+json into MymindError with retry info', async () => {
        const fetchMock = vi.fn(async () => new Response(
            JSON.stringify({ type: 'RateLimited', status: 429, detail: 'slow down' }),
            { status: 429, headers: { RateLimit: '"burst";r=0;t=30' } },
        ));
        const client = new MymindClient(cfg, fetchMock as unknown as typeof fetch);
        const err = await client.listTags().catch(e => e);
        expect(err).toBeInstanceOf(MymindError);
        expect(err).toMatchObject({ status: 429, type: 'RateLimited', detail: 'slow down' });
        expect(err.retryAfterSec).toBe(30);
    });
});

describe('/api/mymind/health', () => {
    const saved = { id: process.env.MYMIND_KEY_ID, secret: process.env.MYMIND_KEY_SECRET };
    afterEach(() => {
        for (const [k, v] of [['MYMIND_KEY_ID', saved.id], ['MYMIND_KEY_SECRET', saved.secret]] as const) {
            if (v === undefined) delete process.env[k]; else process.env[k] = v;
        }
        vi.unstubAllGlobals();
        resetRateLimits();
    });
    const req = (q = '') => new NextRequest(`http://localhost/api/mymind/health${q}`, { headers: { 'x-forwarded-for': '9.9.9.9' } });

    it('reports not configured without keys', async () => {
        delete process.env.MYMIND_KEY_ID; delete process.env.MYMIND_KEY_SECRET;
        expect(await (await healthGET(req())).json()).toEqual({ configured: false });
    });

    it('does not call out unless live=1, and never echoes the key', async () => {
        process.env.MYMIND_KEY_ID = 'kid'; process.env.MYMIND_KEY_SECRET = SECRET;
        const fetchMock = vi.fn(async () => new Response('[]', { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);
        expect(await (await healthGET(req())).json()).toEqual({ configured: true });
        expect(fetchMock).not.toHaveBeenCalled();
        const live = await healthGET(req('?live=1'));
        const text = await live.text();
        expect(JSON.parse(text)).toEqual({ configured: true, reachable: true });
        expect(text).not.toContain(SECRET);
    });

    it('reports a rejected key as unreachable with the problem type', async () => {
        process.env.MYMIND_KEY_ID = 'kid'; process.env.MYMIND_KEY_SECRET = SECRET;
        vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ type: 'Unauthorized', status: 401, detail: 'x' }), { status: 401 })));
        const res = await healthGET(req('?live=1'));
        expect(res.status).toBe(502);
        expect(await res.json()).toEqual({ configured: true, reachable: false, status: 401, type: 'Unauthorized' });
    });
});
