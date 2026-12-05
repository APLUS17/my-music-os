/**
 * LYRIQ Mind engine: bits in, songbooks + web links + auto tags out. Pure, offline,
 * deterministic (same bits, same answer). See README.md for the why.
 */
import { getRhymeKey } from '../rhyme';
import { keyCloseness, keyName, parseKey, tempoBand, tempoCloseness } from './music';
import { COMMON_LYRIC, lineEndings, terms, themesOf } from './text';
import type {
    Bit, BitFeatures, Edge, MindOptions, MindResult, Reason, Relation, Songbook, TimeOfDay,
} from './types';

export const DEFAULTS = {
    linksPerBit: 5,
    minEdgeScore: 0.12,
    clusterThreshold: 0.16,
    minSongbookSize: 2,
} as const;

/** Two bits kept within this many minutes count as one writing session. */
const SESSION_MIN = 30;
/** Share of a song's relations its takes inherit. */
const SONG_INHERIT = 0.85;

type Sparse = Map<string, number>;

export interface MindIndex {
    bits: Bit[];
    byId: Map<string, number>;
    features: BitFeatures[];
    tfidf: Sparse[];
    themeVec: Sparse[];
    idf: Map<string, number>;
    /** Mean embedding cosine across the library (0 without embeddings). */
    embBase: number;
    /** Dense similarity matrix, row-major n*n, filled lazily for the whole set. */
    sim: Float32Array;
}

// ---------------------------------------------------------------------------
// Features
// ---------------------------------------------------------------------------

export function timeOfDay(ms: number): TimeOfDay {
    const h = new Date(ms).getHours();
    if (h < 5) return 'late-night';
    if (h < 12) return 'morning';
    if (h < 18) return 'afternoon';
    return h >= 23 ? 'late-night' : 'evening';
}

function domainOf(url?: string): string | undefined {
    if (!url) return undefined;
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return undefined; }
}

export function featuresOf(bit: Bit): BitFeatures {
    const text = [bit.title ?? '', bit.text].join('\n');
    const t = terms(text);
    const rhymes = new Set<string>();
    for (const w of lineEndings(bit.text)) {
        const k = getRhymeKey(w);
        // Generic suffix keys ("GEN_ing") are too loose to call two bits related.
        if (k && !k.startsWith('GEN_')) rhymes.add(k);
    }
    return {
        id: bit.id,
        terms: t,
        themes: themesOf(t),
        rhymes,
        key: parseKey(bit.key) ?? undefined,
        bpm: bit.bpm,
        timeOfDay: timeOfDay(bit.createdAt),
        domain: domainOf(bit.url),
    };
}

// ---------------------------------------------------------------------------
// Vectors
// ---------------------------------------------------------------------------

function normalize(v: Sparse): Sparse {
    let n = 0;
    for (const x of v.values()) n += x * x;
    n = Math.sqrt(n);
    if (!n) return v;
    const out = new Map<string, number>();
    for (const [k, x] of v) out.set(k, x / n);
    return out;
}

function dot(a: Sparse, b: Sparse): number {
    const [s, l] = a.size <= b.size ? [a, b] : [b, a];
    let d = 0;
    for (const [k, x] of s) { const y = l.get(k); if (y) d += x * y; }
    return d;
}

function denseCos(a?: number[], b?: number[]): number | null {
    if (!a || !b || a.length !== b.length || !a.length) return null;
    let d = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
    return na && nb ? d / Math.sqrt(na * nb) : null;
}

/** Share of the content score that comes from embeddings when every bit has one. */
export let EMB_WEIGHT = 0.4;
export function setEmbWeight(w: number) { EMB_WEIGHT = w; }

/** Average pairwise embedding cosine (sampled for big libraries). */
function embeddingBase(bits: Bit[]): number {
    const withE = bits.filter(b => b.embedding?.length);
    if (withE.length < 2) return 0;
    let s = 0, c = 0;
    const step = Math.max(1, Math.floor(withE.length / 200));
    for (let i = 0; i < withE.length; i += step) for (let j = i + step; j < withE.length; j += step) {
        const v = denseCos(withE[i].embedding, withE[j].embedding);
        if (v !== null) { s += v; c++; }
    }
    return c ? Math.min(0.9, Math.max(0, s / c)) : 0;
}

function buildIdf(features: BitFeatures[]): Map<string, number> {
    const df = new Map<string, number>();
    for (const f of features) for (const t of f.terms.keys()) df.set(t, (df.get(t) ?? 0) + 1);
    const n = features.length;
    const idf = new Map<string, number>();
    for (const [t, d] of df) idf.set(t, Math.log((n + 1) / (d + 1)) + 1);
    return idf;
}

function tfidfOf(f: BitFeatures, idf: Map<string, number>): Sparse {
    const v = new Map<string, number>();
    // Unseen words (placing a new bit) get the rarest weight.
    const maxIdf = Math.max(1, ...idf.values());
    for (const [t, c] of f.terms) v.set(t, (1 + Math.log(c)) * (idf.get(t) ?? maxIdf) * (COMMON_LYRIC.has(t) ? 0.5 : 1));
    return normalize(v);
}

// ---------------------------------------------------------------------------
// Similarity
// ---------------------------------------------------------------------------

interface Pair { score: number; reasons: Reason[] }

function jaccard(a: Set<string>, b: Set<string>): number {
    if (!a.size || !b.size) return 0;
    let i = 0;
    for (const x of a) if (b.has(x)) i++;
    return i / (a.size + b.size - i);
}

function sharedTopWords(a: Sparse, b: Sparse, n = 2): string[] {
    const shared: Array<[string, number]> = [];
    for (const [k, x] of a) { const y = b.get(k); if (y) shared.push([k, x * y]); }
    return shared.sort((p, q) => q[1] - p[1] || p[0].localeCompare(q[0])).slice(0, n).map(p => p[0]);
}

function topSharedTheme(a: Sparse, b: Sparse): string | null {
    let best: string | null = null, bv = 0;
    for (const [k, x] of a) { const y = b.get(k); if (y && x * y > bv) { bv = x * y; best = k; } }
    return best;
}

/**
 * How related two bits are, 0..1, and why. Words and meaning carry most of it
 * (like Eden/mymind); same song or beat are hard links (like Obsidian's links);
 * key, tempo and session are the "sounds like" part (like Spotify's audio features).
 */
export function pairScore(ix: MindIndex, i: number, j: number): Pair {
    const A = ix.bits[i], B = ix.bits[j];
    const fa = ix.features[i], fb = ix.features[j];
    const reasons: Reason[] = [];

    const text = dot(ix.tfidf[i], ix.tfidf[j]);
    const theme = dot(ix.themeVec[i], ix.themeVec[j]);
    const raw = denseCos(A.embedding, B.embedding);
    // Sentence models put unrelated lines around 0.1-0.3, not 0: rescale against this
    // library's own average so "meaning" only counts above the background.
    const emb = raw === null ? null : Math.max(0, (raw - ix.embBase) / (1 - ix.embBase));
    const content = emb === null
        ? 0.62 * text + 0.38 * theme
        : (1 - EMB_WEIGHT) * (0.62 * text + 0.38 * theme) + EMB_WEIGHT * emb;

    const rhyme = jaccard(fa.rhymes, fb.rhymes);
    const key = keyCloseness(fa.key, fb.key);
    const tempo = tempoCloseness(fa.bpm, fb.bpm);
    const session = Math.abs(A.createdAt - B.createdAt) <= SESSION_MIN * 60_000 ? 1 : 0;
    const sameSong = !!A.songId && A.songId === B.songId || A.kind === 'song' && B.songId === A.id || B.kind === 'song' && A.songId === B.id;
    const sameBeat = !!A.beatId && A.beatId === B.beatId;
    const sameDomain = !!fa.domain && fa.domain === fb.domain;

    let score = 0.78 * content + 0.08 * rhyme + 0.05 * key + 0.05 * tempo + 0.04 * session;
    if (sameSong) score += 0.35;
    if (sameBeat) score += 0.2;
    if (sameDomain) score += 0.05;
    score = Math.min(1, score);

    if (sameSong) reasons.push({ kind: 'same-song' });
    if (sameBeat) reasons.push({ kind: 'same-beat' });
    if (text > 0.08) {
        const w = sharedTopWords(ix.tfidf[i], ix.tfidf[j]);
        if (w.length) reasons.push({ kind: 'words', words: w });
    }
    if (theme > 0.3) {
        const t = topSharedTheme(ix.themeVec[i], ix.themeVec[j]);
        if (t) reasons.push({ kind: 'theme', theme: t });
    }
    if (emb !== null && emb > 0.45 && text < 0.08) reasons.push({ kind: 'meaning' });
    if (rhyme > 0) reasons.push({ kind: 'rhyme' });
    if (key >= 0.8 && fa.key) reasons.push({ kind: 'key', key: keyName(fa.key) });
    if (tempo === 1 && fa.bpm) reasons.push({ kind: 'tempo', bpm: Math.round(fa.bpm) });
    if (session && !sameSong) reasons.push({ kind: 'same-session' });
    return { score, reasons };
}

// ---------------------------------------------------------------------------
// Index
// ---------------------------------------------------------------------------

export function buildIndex(bits: Bit[]): MindIndex {
    // Stable order so results don't depend on how the caller sorted the bits.
    const sorted = [...bits].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    const features = sorted.map(featuresOf);
    const idf = buildIdf(features);
    const ix: MindIndex = {
        bits: sorted,
        byId: new Map(sorted.map((b, i) => [b.id, i])),
        features,
        tfidf: features.map(f => tfidfOf(f, idf)),
        themeVec: features.map(f => normalize(new Map(f.themes))),
        idf,
        sim: new Float32Array(sorted.length * sorted.length),
        embBase: embeddingBase(sorted),
    };
    const n = sorted.length;
    for (let i = 0; i < n; i++) {
        ix.sim[i * n + i] = 1;
        for (let j = i + 1; j < n; j++) {
            const s = pairScore(ix, i, j).score;
            ix.sim[i * n + j] = s;
            ix.sim[j * n + i] = s;
        }
    }
    // Link propagation (Obsidian-style): a take inherits most of its song's relations,
    // so a wordless hum recorded inside "Neon" sits near what Neon is about.
    for (let t = 0; t < n; t++) {
        const songIdx = sorted[t].songId ? ix.byId.get(sorted[t].songId!) : undefined;
        if (songIdx === undefined) continue;
        for (let k = 0; k < n; k++) {
            if (k === t || k === songIdx) continue;
            const inherited = SONG_INHERIT * ix.sim[songIdx * n + k];
            if (inherited > ix.sim[t * n + k]) { ix.sim[t * n + k] = inherited; ix.sim[k * n + t] = inherited; }
        }
    }
    return ix;
}

// ---------------------------------------------------------------------------
// Web links
// ---------------------------------------------------------------------------

/** Each bit keeps its strongest few links above the floor; the union is the web. */
export function buildEdges(ix: MindIndex, linksPerBit: number = DEFAULTS.linksPerBit, minScore: number = DEFAULTS.minEdgeScore): Edge[] {
    const n = ix.bits.length;
    const keep = new Set<string>();
    for (let i = 0; i < n; i++) {
        const row: Array<[number, number]> = [];
        for (let j = 0; j < n; j++) if (j !== i && ix.sim[i * n + j] >= minScore) row.push([j, ix.sim[i * n + j]]);
        row.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
        for (const [j] of row.slice(0, linksPerBit)) keep.add(i < j ? `${i}:${j}` : `${j}:${i}`);
    }
    const edges: Edge[] = [];
    for (const k of keep) {
        const [i, j] = k.split(':').map(Number);
        const p = pairScore(ix, i, j);
        const [a, b] = [ix.bits[i].id, ix.bits[j].id].sort();
        edges.push({ a, b, score: round(p.score), reasons: p.reasons });
    }
    return edges.sort((x, y) => y.score - x.score || x.a.localeCompare(y.a) || x.b.localeCompare(y.b));
}

const round = (x: number) => Math.round(x * 1000) / 1000;

// ---------------------------------------------------------------------------
// Songbooks (clusters)
// ---------------------------------------------------------------------------

/**
 * Average-linkage agglomerative clustering on the similarity matrix, stopping when
 * the closest two groups are less alike than `threshold`. Deterministic.
 * Uses a best-neighbour cache, so typical cost is ~O(n^2).
 */
export function clusterIndices(ix: MindIndex, threshold: number): number[][] {
    const n = ix.bits.length;
    if (!n) return [];
    const sim = Float64Array.from(ix.sim);
    const size = new Array(n).fill(1);
    const members: number[][] = Array.from({ length: n }, (_, i) => [i]);
    const active = new Array(n).fill(true);
    const best = new Array(n).fill(-1);
    const bestVal = new Array(n).fill(-Infinity);

    const recompute = (i: number) => {
        best[i] = -1; bestVal[i] = -Infinity;
        for (let k = 0; k < n; k++) {
            if (k === i || !active[k]) continue;
            const v = sim[i * n + k];
            if (v > bestVal[i]) { bestVal[i] = v; best[i] = k; }
        }
    };
    for (let i = 0; i < n; i++) recompute(i);

    for (;;) {
        let i = -1, v = -Infinity;
        for (let k = 0; k < n; k++) if (active[k] && bestVal[k] > v) { v = bestVal[k]; i = k; }
        if (i < 0 || v < threshold) break;
        const j = best[i];
        // Merge j into i.
        for (let k = 0; k < n; k++) {
            if (!active[k] || k === i || k === j) continue;
            const s = (size[i] * sim[i * n + k] + size[j] * sim[j * n + k]) / (size[i] + size[j]);
            sim[i * n + k] = s; sim[k * n + i] = s;
        }
        size[i] += size[j];
        members[i].push(...members[j]);
        active[j] = false;
        recompute(i);
        for (let k = 0; k < n; k++) {
            if (!active[k] || k === i) continue;
            if (best[k] === i || best[k] === j) recompute(k);
            else if (sim[k * n + i] > bestVal[k]) { bestVal[k] = sim[k * n + i]; best[k] = i; }
        }
    }
    return members.filter((_, i) => active[i]).map(m => m.sort((a, b) => a - b));
}

function avgSimTo(ix: MindIndex, i: number, group: number[]): number {
    const n = ix.bits.length;
    let s = 0, c = 0;
    for (const j of group) if (j !== i) { s += ix.sim[i * n + j]; c++; }
    return c ? s / c : 0;
}

/** The most typical bit: highest average similarity to the rest, earliest on ties. */
function focusOf(ix: MindIndex, group: number[]): number {
    let best = group[0], bv = -1;
    for (const i of group) { const v = avgSimTo(ix, i, group); if (v > bv + 1e-9) { bv = v; best = i; } }
    return best;
}

// ---------------------------------------------------------------------------
// Names (c-TF-IDF + what the bits share)
// ---------------------------------------------------------------------------

export const THEME_NAMES: Record<string, string> = {
    night: 'Late nights', love: 'Love', heartbreak: 'Heartbreak', water: 'Water', fire: 'Fire',
    road: 'On the road', home: 'Home', money: 'Money', faith: 'Faith', party: 'Party',
    time: 'Time', self: 'Who I am', city: 'The city', nature: 'Outside', war: 'Fight',
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Distinctive words of a group: frequent inside, rare outside, shared by several bits. */
function keywordsOf(ix: MindIndex, group: number[], n = 4): string[] {
    const inDocs = new Map<string, number>();
    for (const i of group) for (const t of ix.features[i].terms.keys()) inDocs.set(t, (inDocs.get(t) ?? 0) + 1);
    const scored: Array<[string, number]> = [];
    for (const [t, d] of inDocs) {
        if (group.length > 1 && d < 2) continue;
        scored.push([t, (d / group.length) * (ix.idf.get(t) ?? 1)]);
    }
    return scored.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(s => s[0]);
}

function share<T>(group: number[], get: (i: number) => T | undefined): { value: T; frac: number } | null {
    const c = new Map<T, number>();
    for (const i of group) { const v = get(i); if (v !== undefined && v !== null) c.set(v, (c.get(v) ?? 0) + 1); }
    let best: T | null = null, bn = 0;
    for (const [v, k] of c) if (k > bn) { bn = k; best = v; }
    return best === null ? null : { value: best, frac: bn / group.length };
}

/** A short human name, in priority order. Never a hashtag. */
export function nameGroup(ix: MindIndex, group: number[]): { name: string; keywords: string[] } {
    const keywords = keywordsOf(ix, group);
    const bit = (i: number) => ix.bits[i];

    // 1. Built around one song (it and its takes are a third or more): use its title.
    const song = share(group, i => bit(i).kind === 'song' ? bit(i).id : bit(i).songId);
    if (song && song.frac >= 0.34 && group.some(i => bit(i).id === song.value)) {
        const s = ix.bits.find(b => b.id === song.value && b.title);
        if (s?.title) return { name: s.title, keywords };
    }
    // 2. A theme most bits touch.
    const themeCount = new Map<string, number>();
    for (const i of group) for (const [t, w] of ix.features[i].themes) if (w >= 1) themeCount.set(t, (themeCount.get(t) ?? 0) + 1);
    const topTheme = [...themeCount].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    // 3. A word most bits share.
    if (keywords.length) {
        const k = keywords[0];
        const d = group.filter(i => ix.features[i].terms.has(k)).length;
        if (d / group.length >= 0.5 && (!topTheme || d >= topTheme[1])) return { name: cap(k), keywords };
    }
    if (topTheme && topTheme[1] / group.length >= 0.5) return { name: THEME_NAMES[topTheme[0]] ?? cap(topTheme[0]), keywords };
    // 4. Hummed late at night.
    const tod = share(group, i => ix.features[i].timeOfDay);
    const takes = group.filter(i => bit(i).kind === 'take').length / group.length;
    if (tod && tod.value === 'late-night' && tod.frac >= 0.7) return { name: takes >= 0.5 ? 'Hummed after midnight' : 'After midnight', keywords };
    // 5. Same key / tempo.
    const key = share(group, i => ix.features[i].key ? keyName(ix.features[i].key!) : undefined);
    const band = share(group, i => tempoBand(ix.features[i].bpm) ?? undefined);
    if (key && key.frac >= 0.6) return { name: band && band.frac >= 0.6 ? `${key.value}, ${band.value}` : `In ${key.value}`, keywords };
    if (keywords.length) return { name: cap(keywords[0]), keywords };
    if (takes >= 0.6) return { name: 'Hums', keywords };
    return { name: 'Loose thread', keywords };
}

// ---------------------------------------------------------------------------
// Stability: keep ids and names when the songbook is mostly the same bits
// ---------------------------------------------------------------------------

function matchPrevious(groups: string[][], previous: Songbook[] = []): Array<Songbook | null> {
    const pairs: Array<[number, number, number]> = [];
    groups.forEach((g, gi) => {
        const gs = new Set(g);
        previous.forEach((p, pi) => {
            const inter = p.bitIds.filter(id => gs.has(id)).length;
            const jac = inter / (g.length + p.bitIds.length - inter);
            if (jac >= 0.4) pairs.push([gi, pi, jac]);
        });
    });
    pairs.sort((a, b) => b[2] - a[2] || a[0] - b[0] || a[1] - b[1]);
    const out: Array<Songbook | null> = groups.map(() => null);
    const usedP = new Set<number>();
    for (const [gi, pi] of pairs) {
        if (out[gi] || usedP.has(pi)) continue;
        out[gi] = previous[pi];
        usedP.add(pi);
    }
    return out;
}

// ---------------------------------------------------------------------------
// Auto tags
// ---------------------------------------------------------------------------

export function autoTagsOf(bit: Bit, f: BitFeatures): string[] {
    const tags: string[] = [bit.kind];
    const themes = [...f.themes].filter(([, w]) => w >= 1).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 2);
    for (const [t] of themes) tags.push(t);
    if (f.key) tags.push(keyName(f.key));
    const band = tempoBand(f.bpm);
    if (band) tags.push(band);
    tags.push(f.timeOfDay);
    if (bit.section && bit.section !== 'none') tags.push(bit.section);
    if (f.domain) tags.push(f.domain);
    return tags;
}

// ---------------------------------------------------------------------------
// Public: the whole run
// ---------------------------------------------------------------------------

export function runMind(bits: Bit[], opts: MindOptions = {}): MindResult & { index: MindIndex } {
    const o = { ...DEFAULTS, ...opts };
    const ix = buildIndex(bits);
    const edges = buildEdges(ix, o.linksPerBit, o.minEdgeScore);

    const raw = clusterIndices(ix, o.clusterThreshold);
    const groups = raw.filter(g => g.length >= o.minSongbookSize);
    const looseIdx = raw.filter(g => g.length < o.minSongbookSize).flat();

    // A lone bit joins a songbook it clearly fits (a bit softer than the merge cut).
    const finalLoose: number[] = [];
    for (const i of looseIdx) {
        let bg = -1, bv = 0;
        groups.forEach((g, gi) => { const v = avgSimTo(ix, i, g); if (v > bv) { bv = v; bg = gi; } });
        if (bg >= 0 && bv >= o.clusterThreshold * 0.8) groups[bg].push(i);
        else finalLoose.push(i);
    }

    const idGroups = groups.map(g => g.map(i => ix.bits[i].id));
    const prev = matchPrevious(idGroups, opts.previous);
    const usedNames = new Set<string>();
    const songbooks: Songbook[] = groups.map((g, gi) => {
        const focus = focusOf(ix, g);
        const named = nameGroup(ix, g);
        let name = prev[gi]?.name ?? named.name;
        if (usedNames.has(name)) {
            const alt = named.keywords.find(k => !usedNames.has(`${name} · ${cap(k)}`) && cap(k) !== name);
            name = alt ? `${name} · ${cap(alt)}` : `${name} ${gi + 1}`;
        }
        usedNames.add(name);
        return {
            id: prev[gi]?.id ?? `sb-${ix.bits[focus].id}`,
            name,
            bitIds: [...g].sort((a, b) => a - b).map(i => ix.bits[i].id),
            focusId: ix.bits[focus].id,
            keywords: named.keywords,
        };
    }).sort((a, b) => b.bitIds.length - a.bitIds.length || a.name.localeCompare(b.name));

    const autoTags = new Map<string, string[]>();
    ix.bits.forEach((b, i) => autoTags.set(b.id, autoTagsOf(b, ix.features[i])));

    return {
        songbooks,
        looseIds: finalLoose.sort((a, b) => a - b).map(i => ix.bits[i].id),
        edges,
        autoTags,
        index: ix,
    };
}

/**
 * Related bits for the focus card / "Already in your songbook", strongest first,
 * with a diversity pass (MMR) so five near-copies of one line don't crowd the list.
 */
export function relatedTo(ix: MindIndex, id: string, n = 6, minScore: number = DEFAULTS.minEdgeScore): Relation[] {
    const i = ix.byId.get(id);
    if (i === undefined) return [];
    const N = ix.bits.length;
    const cands = [];
    for (let j = 0; j < N; j++) if (j !== i && ix.sim[i * N + j] >= minScore) cands.push(j);
    const picked: number[] = [];
    const lambda = 0.75;
    while (picked.length < n && cands.length) {
        let bi = 0, bv = -Infinity;
        cands.forEach((j, ci) => {
            const redundancy = picked.length ? Math.max(...picked.map(p => ix.sim[j * N + p])) : 0;
            const v = lambda * ix.sim[i * N + j] - (1 - lambda) * redundancy;
            if (v > bv + 1e-12) { bv = v; bi = ci; }
        });
        picked.push(cands.splice(bi, 1)[0]);
    }
    return picked.map(j => {
        const p = pairScore(ix, i, j);
        return { id: ix.bits[j].id, score: round(p.score), reasons: p.reasons };
    });
}

/**
 * Where a just-kept bit lands, without re-running everything: the songbook it fits
 * best (or loose), plus its related bits. Re-run `runMind` later (idle time) to settle.
 */
export function placeBit(ix: MindIndex, songbooks: Songbook[], bit: Bit, threshold: number = DEFAULTS.clusterThreshold * 0.8): { songbookId: string | null; related: Relation[] } {
    const tmp = buildIndex([...ix.bits.filter(b => b.id !== bit.id), bit]);
    let best: string | null = null, bv = 0;
    for (const sb of songbooks) {
        const idx = sb.bitIds.map(id => tmp.byId.get(id)).filter((x): x is number => x !== undefined);
        const v = avgSimTo(tmp, tmp.byId.get(bit.id)!, idx);
        if (v > bv) { bv = v; best = sb.id; }
    }
    return { songbookId: bv >= threshold ? best : null, related: relatedTo(tmp, bit.id, 6) };
}

/**
 * Shuffle: one bit to land on. Favors older and less-seen bits (resurfacing), never
 * the current one. `rng` is injectable for tests.
 */
export function shuffleBit(bits: Bit[], opts: { excludeId?: string; seenCount?: Map<string, number>; now?: number; rng?: () => number } = {}): Bit | null {
    const pool = bits.filter(b => b.id !== opts.excludeId);
    if (!pool.length) return null;
    const now = opts.now ?? Date.now();
    const rng = opts.rng ?? Math.random;
    const w = pool.map(b => {
        const ageDays = Math.max(0, (now - b.createdAt) / 86_400_000);
        const seen = opts.seenCount?.get(b.id) ?? 0;
        return (1 + Math.log1p(ageDays)) / (1 + seen);
    });
    const total = w.reduce((a, b) => a + b, 0);
    let r = rng() * total;
    for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return pool[i]; }
    return pool[pool.length - 1];
}
