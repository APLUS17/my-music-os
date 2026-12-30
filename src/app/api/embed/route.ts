import { NextRequest, NextResponse } from 'next/server';
import { embeddingsEnabled, geminiKey, jsonError, rateLimit } from '@/lib/server/apiGuard';

export const maxDuration = 30;

const EMBED_MODEL = 'gemini-embedding-2';
const EMBED_DIMS = 256;
const MAX_TEXTS = 64;
const MAX_CHARS = 2000;

/**
 * Meaning vectors for LYRIQ Mind (songbooks + related bits).
 * Body: `{ texts: string[] }` (<= 64, each cut to 2,000 chars).
 * Response: `{ model, dims, vectors: number[][] }`, unit length, same order.
 * The client caches vectors on the device, so each line is embedded once.
 */
export async function POST(req: NextRequest) {
    const limited = rateLimit(req, 20, 60_000);
    if (limited) return limited;
    const apiKey = geminiKey();
    if (!embeddingsEnabled()) return jsonError(503, 'ai_unavailable', 'Embeddings are not configured on this server.');

    let body: { texts?: unknown };
    try { body = await req.json(); } catch { return jsonError(400, 'bad_request', 'Body must be JSON.'); }
    const texts = Array.isArray(body.texts) ? body.texts.filter((t): t is string => typeof t === 'string') : [];
    if (!texts.length) return jsonError(400, 'bad_request', 'Send { texts: string[] }.');
    if (texts.length > MAX_TEXTS) return jsonError(413, 'too_many', `At most ${MAX_TEXTS} texts per call.`);

    try {
        // Plain REST call, so the app needs no Google SDK.
        const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${EMBED_MODEL}:batchEmbedContents`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
            body: JSON.stringify({
                requests: texts.map(t => ({
                    model: `models/${EMBED_MODEL}`,
                    // gemini-embedding-2 takes the task as a prefix; clustering, symmetric on both sides.
                    content: { parts: [{ text: `task: clustering | query: ${t.slice(0, MAX_CHARS) || ' '}` }] },
                    outputDimensionality: EMBED_DIMS,
                })),
            }),
            signal: AbortSignal.timeout(25_000),
        });
        if (!upstream.ok) throw new Error(`upstream ${upstream.status}`);
        const res = (await upstream.json()) as { embeddings?: { values?: number[] }[] };
        const vectors = (res.embeddings ?? []).map(e => normalize(e.values ?? []));
        if (vectors.length !== texts.length) return jsonError(502, 'upstream', 'Embedding service returned a partial result.');
        return NextResponse.json({ model: EMBED_MODEL, dims: EMBED_DIMS, vectors });
    } catch (err) {
        console.error('[embed]', err instanceof Error ? err.message : err);
        return jsonError(502, 'upstream', 'Embedding service failed.');
    }
}

function normalize(v: number[]): number[] {
    let n = 0;
    for (const x of v) n += x * x;
    n = Math.sqrt(n) || 1;
    return v.map(x => Math.round((x / n) * 1e5) / 1e5);
}
