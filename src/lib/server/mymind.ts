/**
 * Server-only client for the mymind API (https://access.mymind.com/api).
 *
 * Groundwork for LYRIQ's mymind-style organization. Nothing in the UI calls it yet.
 *
 * Auth (per the docs): every request carries a fresh HS256 JWT, signed with the
 * access key's base64 secret, with header `{ alg, kid }` and claims
 * `{ method, path, iat, exp }`. The token is bound to one method + path, so it is
 * minted per request and lives 5 minutes.
 *
 * The secret must never reach the browser: this file imports `node:crypto` and
 * reads non-`NEXT_PUBLIC_` env vars, so only import it from route handlers or
 * server actions.
 */
import { createHmac } from 'node:crypto';

if (typeof window !== 'undefined') {
    throw new Error('lib/server/mymind is server-only. Call it from an API route or server action.');
}

export const MYMIND_DEFAULT_BASE = 'https://api.mymind.com';
const USER_AGENT = 'lyriq/0.1 (+https://github.com/aplus17/my-music-os)';

// ---------------------------------------------------------------------------
// Types (only the fields the docs list; extra fields pass through untyped)
// ---------------------------------------------------------------------------

export type Uid = string;
/** ISO timestamp string as returned by the API. */
export type Timestamp = string;

export interface ObjectTag { id?: Uid; name: string }
export interface ObjectSpace { id: Uid }
export interface ObjectNote { id?: Uid; content?: unknown }
export interface BlobReference { [key: string]: unknown }

export interface MymindObject {
    id: Uid;
    title: string;
    summary: string;
    tags: ObjectTag[];
    bumped: Timestamp;
    created: Timestamp;
    modified: Timestamp;
    blob?: BlobReference;
    content?: unknown;
    mainEntity?: unknown;
    screenshot?: BlobReference;
    spaces?: ObjectSpace[];
    notes?: ObjectNote[];
    source?: { url: string };
    deleted?: Timestamp;
}

export interface MymindSpace {
    id: Uid;
    name: string;
    color?: string;
    created: Timestamp;
    objects?: ObjectSpace[];
}

export interface MymindTag { name: string; count: number; modified: Timestamp }

export interface SearchMatch { id: Uid; score: number; semanticScore?: number }
export interface SearchResult { matches: SearchMatch[] }

export interface SearchOptions {
    /** Max results, API caps at 2500. */
    limit?: number;
    /** Match by meaning instead of exact terms. */
    semantic?: boolean;
    semanticBoost?: number;
}

/** Exactly one of `url` or `content` (uploading a blob needs multipart, not wired here). */
export type CreateObjectInput =
    { title?: string; tags?: ObjectTag[]; spaces?: ObjectSpace[] } &
    ({ url: string; content?: never } | { content: string; url?: never });

export interface RateLimitPolicy { name: string; remaining: number; resetSec: number }

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface MymindConfig {
    keyId: string;
    /** Base64 secret exactly as mymind shows it. */
    secret: string;
    baseUrl?: string;
}

/** Reads `MYMIND_KEY_ID` / `MYMIND_KEY_SECRET` (and optional `MYMIND_API_BASE`). Null when not set. */
export function mymindConfigFromEnv(env: Record<string, string | undefined> = process.env): MymindConfig | null {
    const keyId = env.MYMIND_KEY_ID?.trim();
    const secret = env.MYMIND_KEY_SECRET?.trim();
    if (!keyId || !secret) return null;
    return { keyId, secret, baseUrl: env.MYMIND_API_BASE?.trim() || MYMIND_DEFAULT_BASE };
}

export function mymindConfigured(env: Record<string, string | undefined> = process.env): boolean {
    return mymindConfigFromEnv(env) !== null;
}

// ---------------------------------------------------------------------------
// Signing
// ---------------------------------------------------------------------------

const b64url = (s: string | Buffer) => Buffer.from(s).toString('base64url');

/**
 * One request's bearer token. `path` is the pathname only (e.g. `/objects`);
 * the docs' example signs the bare path, so query strings are left out.
 */
export function signMymindToken(
    cfg: Pick<MymindConfig, 'keyId' | 'secret'>,
    method: string,
    path: string,
    nowMs = Date.now(),
    ttlSec = 300,
): string {
    const iat = Math.floor(nowMs / 1000);
    const header = b64url(JSON.stringify({ alg: 'HS256', kid: cfg.keyId }));
    const payload = b64url(JSON.stringify({ method: method.toUpperCase(), path, iat, exp: iat + ttlSec }));
    const data = `${header}.${payload}`;
    const sig = createHmac('sha256', Buffer.from(cfg.secret, 'base64')).update(data).digest('base64url');
    return `${data}.${sig}`;
}

// ---------------------------------------------------------------------------
// Errors + rate limits
// ---------------------------------------------------------------------------

/** RFC 9457 problem from mymind. Branch on `type` (e.g. `NotFound`, `RateLimited`), not `detail`. */
export class MymindError extends Error {
    constructor(
        readonly status: number,
        readonly type: string,
        readonly detail: string,
        readonly rateLimit: RateLimitPolicy[] = [],
    ) {
        super(`mymind ${status} ${type}: ${detail}`);
        this.name = 'MymindError';
    }

    /** Seconds to wait before retrying a 429, per the docs' rule. Null if not rate limited. */
    get retryAfterSec(): number | null {
        return this.status === 429 ? retryAfterSec(this.rateLimit) : null;
    }
}

/**
 * Parses the `RateLimit` header, e.g. `"burst";r=0;t=12, "sustained";r=9000;t=86400`.
 * Unknown shapes yield an empty list rather than throwing.
 */
export function parseRateLimit(header: string | null): RateLimitPolicy[] {
    if (!header) return [];
    const out: RateLimitPolicy[] = [];
    for (const item of header.split(',')) {
        const [rawName, ...params] = item.trim().split(';');
        const name = rawName?.trim().replace(/^"|"$/g, '');
        if (!name) continue;
        const kv = Object.fromEntries(params.map(p => p.trim().split('=').map(s => s.trim())));
        const remaining = Number(kv.r);
        const resetSec = Number(kv.t);
        if (Number.isFinite(remaining) && Number.isFinite(resetSec)) out.push({ name, remaining, resetSec });
    }
    return out;
}

/** Docs: wait for the largest reset among the exhausted policies only. */
export function retryAfterSec(policies: RateLimitPolicy[]): number | null {
    const exhausted = policies.filter(p => p.remaining <= 0);
    if (!exhausted.length) return null;
    return Math.max(...exhausted.map(p => p.resetSec));
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

type Query = Record<string, string | number | boolean | undefined>;

export class MymindClient {
    private readonly baseUrl: string;

    constructor(private readonly cfg: MymindConfig, private readonly fetchImpl: typeof fetch = fetch) {
        this.baseUrl = (cfg.baseUrl ?? MYMIND_DEFAULT_BASE).replace(/\/+$/, '');
    }

    /** Signed request. Returns parsed JSON (or `{}` on an empty body). Throws `MymindError` on non-2xx. */
    async request<T>(method: string, path: string, opts: { query?: Query; body?: unknown; accept?: string } = {}): Promise<T> {
        const url = new URL(this.baseUrl + path);
        for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));

        const headers: Record<string, string> = {
            Authorization: `Bearer ${signMymindToken(this.cfg, method, url.pathname)}`,
            'User-Agent': USER_AGENT,
            Accept: opts.accept ?? 'application/json',
        };
        let body: string | undefined;
        if (opts.body !== undefined) {
            headers['Content-Type'] = 'application/json';
            body = JSON.stringify(opts.body);
        }

        const res = await this.fetchImpl(url, { method: method.toUpperCase(), headers, body, cache: 'no-store' });
        const text = await res.text();
        if (!res.ok) {
            let problem: { type?: string; detail?: string } = {};
            try { problem = JSON.parse(text); } catch { /* not JSON */ }
            throw new MymindError(
                res.status,
                problem.type ?? 'HttpError',
                problem.detail ?? (text.slice(0, 200) || res.statusText),
                parseRateLimit(res.headers.get('RateLimit')),
            );
        }
        if (!text) return {} as T;
        if (opts.accept && !opts.accept.includes('json')) return text as T;
        return JSON.parse(text) as T;
    }

    // Objects --------------------------------------------------------------

    /** All objects (or a keyword-filtered set with `q`). Costs 1 to 250 credits. */
    listObjects(opts: { q?: string; spaceId?: Uid; limit?: number } = {}) {
        return this.request<MymindObject[]>('GET', '/objects', { query: opts });
    }

    getObject(id: Uid) {
        return this.request<MymindObject>('GET', `/objects/${encodeURIComponent(id)}`);
    }

    /** Text content as Markdown (422 for non-text objects). */
    getObjectMarkdown(id: Uid) {
        return this.request<string>('GET', `/objects/${encodeURIComponent(id)}/content`, { accept: 'text/markdown' });
    }

    /** Needs a Full access key. 201 = created, 200 = matched an existing object. */
    createObject(input: CreateObjectInput) {
        return this.request<MymindObject>('POST', '/objects', { body: input });
    }

    /** Needs a Full access key. */
    addTags(id: Uid, tags: string[]) {
        return this.request<Record<string, never>>('POST', `/objects/${encodeURIComponent(id)}/tags`, {
            body: tags.map(name => ({ name })),
        });
    }

    // Search / spaces / tags ----------------------------------------------

    /** Ranked ids. Filters (`tag:`, `type:`, ...) go inside `q`. Costs 10 to 250 credits. */
    search(q: string, opts: SearchOptions = {}) {
        return this.request<SearchResult>('GET', '/search', { query: { q, ...opts } });
    }

    listSpaces() {
        return this.request<MymindSpace[]>('GET', '/spaces');
    }

    /** Most recently used first. 5 credits, so it doubles as the auth check. */
    listTags() {
        return this.request<MymindTag[]>('GET', '/tags');
    }
}

/** Client from env vars, or null when mymind is not configured on this deployment. */
export function mymindFromEnv(fetchImpl?: typeof fetch): MymindClient | null {
    const cfg = mymindConfigFromEnv();
    return cfg ? new MymindClient(cfg, fetchImpl) : null;
}
