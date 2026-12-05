/**
 * Meaning vectors for LYRIQ Mind, cached on the device so each line is sent once.
 * Off (bits pass through untouched) when the server has no embedding key or is offline:
 * the engine works on words + themes alone and simply gets better when vectors arrive.
 */
import type { Bit } from '../utils/mind';
import { fetchWithTimeout, getAiFeatures } from './ai';

const CACHE_KEY = 'lyriq.mind.emb.v1';
const MAX_CACHED = 3000;
const BATCH = 64;

type Cache = Record<string, string>; // text hash -> base64 Float32Array

/** Short stable hash (FNV-1a, two seeds) of the text that gets embedded. */
export function textHash(s: string): string {
    let a = 0x811c9dc5, b = 0x01000193 ^ s.length;
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        a = Math.imul(a ^ c, 0x01000193);
        b = Math.imul(b ^ c, 0x5bd1e995);
    }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

export function embedText(bit: Bit): string {
    return [bit.title ?? '', bit.text].join('\n').trim();
}

function encode(v: number[]): string {
    const bytes = new Uint8Array(new Float32Array(v).buffer);
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
}
function decode(b64: string): number[] {
    const s = atob(b64);
    const bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return Array.from(new Float32Array(bytes.buffer));
}

function readCache(): Cache {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') as Cache; } catch { return {}; }
}
function writeCache(c: Cache) {
    const keys = Object.keys(c);
    // Oldest entries first in insertion order: drop from the front when over the cap.
    if (keys.length > MAX_CACHED) for (const k of keys.slice(0, keys.length - MAX_CACHED)) delete c[k];
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch { /* storage full: run without caching */ }
}

/** Bits with `embedding` filled from cache, fetching what's missing. Never throws. */
export async function withEmbeddings(bits: Bit[], opts: { fetchImpl?: typeof fetch; signal?: AbortSignal } = {}): Promise<Bit[]> {
    const cache = readCache();
    const missing = new Map<string, string>(); // hash -> text
    for (const b of bits) {
        const t = embedText(b);
        if (t.length < 3) continue;
        const h = textHash(t);
        if (!cache[h]) missing.set(h, t);
    }
    if (missing.size) {
        const features = opts.fetchImpl ? { embeddings: true } : await getAiFeatures(opts.signal);
        if (features?.embeddings) {
            const entries = [...missing];
            for (let i = 0; i < entries.length; i += BATCH) {
                const chunk = entries.slice(i, i + BATCH);
                try {
                    const init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ texts: chunk.map(c => c[1]) }) };
                    const res = opts.fetchImpl ? await opts.fetchImpl('/api/embed', init) : await fetchWithTimeout('/api/embed', init, 15_000, opts.signal);
                    if (!res.ok) break;
                    const { vectors } = (await res.json()) as { vectors: number[][] };
                    chunk.forEach(([h], k) => { if (vectors[k]?.length) cache[h] = encode(vectors[k]); });
                } catch {
                    break; // offline or slow: use what we have
                }
            }
            writeCache(cache);
        }
    }
    // Only use vectors when every bit with text has one, so scores stay comparable.
    const out = bits.map(b => {
        const t = embedText(b);
        const v = t.length >= 3 ? cache[textHash(t)] : undefined;
        return v ? { ...b, embedding: decode(v) } : b;
    });
    const withText = out.filter(b => embedText(b).length >= 3);
    return withText.every(b => b.embedding) ? out : bits;
}
