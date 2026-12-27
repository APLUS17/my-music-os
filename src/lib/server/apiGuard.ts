import { NextResponse } from 'next/server';

/** The `{ error, message }` envelope the editor's client (`lyriq/services/ai.ts`) parses. */
export function jsonError(status: number, code: string, message: string, headers?: Record<string, string>) {
    return NextResponse.json({ error: code, message }, { status, headers });
}

interface Bucket { count: number; resetAt: number }
const buckets = new Map<string, Bucket>();

/**
 * Who is calling. Behind Vercel the platform sets `x-real-ip` itself, so it is preferred. Otherwise the
 * LAST `x-forwarded-for` hop is used: that one is added by our own proxy, while anything before it
 * was written by the caller and can be faked to dodge the limit.
 */
export function clientIp(req: Request): string {
    const real = (req.headers.get('x-real-ip') ?? '').trim();
    if (real) return real;
    const hops = (req.headers.get('x-forwarded-for') ?? '').split(',').map(h => h.trim()).filter(Boolean);
    return hops[hops.length - 1] || 'unknown';
}

/**
 * Best-effort per-IP limit. Auth is off, so this is what stands between the
 * public internet and your Groq quota. On serverless each instance keeps its own
 * counters, so treat it as a speed bump, not a guarantee. Use `scope` to keep separate
 * windows (e.g. per minute and per hour) from sharing one counter.
 */
export function rateLimit(req: Request, max = 30, windowMs = 60_000, now = Date.now(), scope = ''): Response | null {
    const ip = `${scope}|${clientIp(req)}`;
    const entry = buckets.get(ip);
    if (!entry || entry.resetAt <= now) {
        buckets.set(ip, { count: 1, resetAt: now + windowMs });
        // Keep the map from growing forever.
        if (buckets.size > 5000) for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
        return null;
    }
    entry.count++;
    if (entry.count > max) {
        return jsonError(429, 'rate_limited', 'Too many requests. Try again shortly.', {
            'Retry-After': String(Math.ceil((entry.resetAt - now) / 1000)),
        });
    }
    return null;
}

/** Test hook. */
export function resetRateLimits(): void {
    buckets.clear();
}

export function groqKey(): string {
    return process.env.GROQ_API_KEY ?? '';
}

export function geminiKey(): string {
    return process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY || '';
}

/**
 * Embeddings send song text to Google, and nothing in the app shows the result yet (Songbooks is hidden),
 * so they are opt-in: a Gemini key alone is not enough. Set ENABLE_EMBEDDINGS=1 once Songbooks ships
 * and /privacy says so.
 */
export function embeddingsEnabled(): boolean {
    return process.env.ENABLE_EMBEDDINGS === '1' && Boolean(geminiKey());
}

/** What this deployment can do. Transcription (Groq) and embeddings (Gemini); the rest stay local. */
export function serverFeatures() {
    const transcription = Boolean(groqKey());
    return { transcription, arrangement: false, suggestions: false, embeddings: embeddingsEnabled() };
}

export function decodeBase64Utf8(b64: string | null): string {
    if (!b64) return '';
    try {
        return Buffer.from(b64, 'base64').toString('utf8');
    } catch {
        return '';
    }
}

/** Written lyrics as a single-line spelling hint for the speech model. */
export function lyricsToPrompt(raw: string, maxChars = 600): string {
    return raw
        .replace(/[\u0000-\u001F\u007F]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, maxChars);
}

/**
 * The old studio (`/classic`) and its routes are switched off for the public demo: they had no
 * rate limit and would spend the Groq/Gemini keys for anyone. Set ENABLE_CLASSIC=1 to bring them back.
 */
export function classicDisabled(): Response | null {
    if (process.env.ENABLE_CLASSIC === '1') return null;
    return jsonError(404, 'not_found', 'This endpoint is turned off.');
}
