import { describe, expect, it, vi } from 'vitest';
import { keyCloseness, parseKey, tempoBand, tempoCloseness } from '../utils/mind/music';
import { stem, terms, themesOf } from '../utils/mind/text';
import { describeReason, placeBit, relatedTo, runMind, shuffleBit, bitsFromSessions } from '../utils/mind';
import { BENCH_BITS, HOLDOUT_BITS } from '../utils/mind/bench/fixtures';
import { scoreBench } from '../utils/mind/bench/metrics';
import type { Bit } from '../utils/mind';
import type { SongSession } from '../types';

describe('music', () => {
    it('parses keys loosely and scores circle-of-fifths closeness', () => {
        expect(parseKey('Am')).toEqual({ pc: 9, minor: true });
        expect(parseKey('Eb major')).toEqual({ pc: 3, minor: false });
        expect(parseKey('C#m')).toEqual({ pc: 1, minor: true });
        expect(parseKey('F#')).toEqual({ pc: 6, minor: false });
        expect(parseKey('Bbmin')).toEqual({ pc: 10, minor: true });
        expect(parseKey('nope')).toBeNull();
        expect(keyCloseness(parseKey('Am')!, parseKey('C')!)).toBe(0.8); // relative
        expect(keyCloseness(parseKey('C')!, parseKey('G')!)).toBe(0.5); // a fifth
        expect(keyCloseness(parseKey('C')!, parseKey('F#')!)).toBe(0);
    });
    it('treats half and double time as the same tempo', () => {
        expect(tempoCloseness(70, 140)).toBe(1);
        expect(tempoCloseness(90, 95)).toBeCloseTo(0.5);
        expect(tempoCloseness(90, 120)).toBe(0);
        expect(tempoBand(150)).toBe('fast');
        expect(tempoBand(45)).toBe('mid-tempo'); // 90 in double time
    });
});

describe('text', () => {
    it('stems word families together and drops filler', () => {
        expect(stem('dreaming')).toBe(stem('dreams'));
        expect(stem('running')).toBe('run');
        expect([...terms('oh yeah baby, I keep dreaming of the ocean').keys()]).toEqual(['keep', 'dream', 'ocean']);
    });
    it('maps different words to the same theme', () => {
        expect(themesOf(terms('the tide')).get('water')).toBeGreaterThan(0);
        expect(themesOf(terms('drowning')).get('water')).toBeGreaterThan(0);
    });
});

describe('runMind', () => {
    it('is deterministic whatever order the bits come in', () => {
        const a = runMind(BENCH_BITS);
        const b = runMind([...BENCH_BITS].reverse());
        expect(b.songbooks).toEqual(a.songbooks);
        expect(b.edges).toEqual(a.edges);
    });

    it('names songbooks like a person would, never with hashtags', () => {
        const names = runMind(BENCH_BITS).songbooks.map(s => s.name);
        expect(names).toContain('Porchlight'); // built around the song
        expect(names).toContain('Hummed after midnight'); // wordless takes at 2am on one beat
        expect(names.every(n => !n.includes('#'))).toBe(true);
    });

    it('keeps songbook ids and names when a new bit arrives', () => {
        const first = runMind(BENCH_BITS);
        const extra: Bit = { id: 'new-ocean', kind: 'line', text: 'sinking slow beneath your waves', createdAt: Date.UTC(2026, 10, 20) };
        const second = runMind([...BENCH_BITS, extra], { previous: first.songbooks });
        const before = new Map(first.songbooks.map(s => [s.id, s.name]));
        for (const sb of second.songbooks) if (before.has(sb.id)) expect(sb.name).toBe(before.get(sb.id));
        const water = second.songbooks.find(s => s.bitIds.includes('line-ocean-1'))!;
        expect(water.bitIds).toContain('new-ocean');
        expect(before.get(water.id)).toBe(water.name);
    });

    it('explains every web link and keeps each bit to a few links', () => {
        const res = runMind(BENCH_BITS);
        expect(res.edges.length).toBeGreaterThan(0);
        for (const e of res.edges) expect(e.reasons.length).toBeGreaterThan(0);
        const deg = new Map<string, number>();
        for (const e of res.edges) { deg.set(e.a, (deg.get(e.a) ?? 0) + 1); deg.set(e.b, (deg.get(e.b) ?? 0) + 1); }
        // Union of each bit's top 5, so a popular bit can exceed 5, but not run away.
        expect(Math.max(...deg.values())).toBeLessThanOrEqual(12);
    });

    it('gives auto tags without the artist typing any', () => {
        const tags = runMind(BENCH_BITS).autoTags;
        expect(tags.get('hum-1')).toEqual(expect.arrayContaining(['take', 'F#m', 'fast', 'late-night']));
        expect(tags.get('line-ocean-2')).toContain('water');
    });

    it('handles empty and single inputs', () => {
        expect(runMind([])).toMatchObject({ songbooks: [], looseIds: [], edges: [] });
        const one = runMind([{ id: 'x', kind: 'line', text: 'hello moon', createdAt: 0 }]);
        expect(one.looseIds).toEqual(['x']);
    });
});

describe('related + placement + shuffle', () => {
    it('related bits come with reasons the UI can print', () => {
        const res = runMind(BENCH_BITS);
        const rel = relatedTo(res.index, 'take-porch-2', 3);
        expect(rel[0].reasons.map(describeReason)).toContain('same song');
        expect(rel.every(r => r.id !== 'take-porch-2')).toBe(true);
    });

    it('places a just-kept line into the right songbook without a full re-run', () => {
        const res = runMind(BENCH_BITS);
        const placed = placeBit(res.index, res.songbooks, { id: 'n1', kind: 'line', text: 'counting money in the back seat', createdAt: Date.UTC(2026, 10, 1) });
        expect(res.songbooks.find(s => s.id === placed.songbookId)?.name).toBe('Money');
        const lost = placeBit(res.index, res.songbooks, { id: 'n2', kind: 'line', text: 'xylophone quantum', createdAt: 0 });
        expect(lost.songbookId).toBeNull();
    });

    it('shuffle never repeats the current bit and favors older, unseen bits', () => {
        const bits: Bit[] = [
            { id: 'old', kind: 'line', text: 'a', createdAt: 0 },
            { id: 'new', kind: 'line', text: 'b', createdAt: 100 * 86_400_000 },
            { id: 'cur', kind: 'line', text: 'c', createdAt: 0 },
        ];
        let seq = 0; const rng = () => (seq++ % 10) / 10 + 0.05;
        const picks = Array.from({ length: 200 }, () => shuffleBit(bits, { excludeId: 'cur', now: 100 * 86_400_000, rng })!.id);
        expect(picks).not.toContain('cur');
        expect(picks.filter(p => p === 'old').length).toBeGreaterThan(picks.filter(p => p === 'new').length);
        expect(shuffleBit([bits[2]], { excludeId: 'cur' })).toBeNull();
    });
});

describe('bitsFromSessions', () => {
    it('turns ideas and songs (with transcribed takes) into linked bits', () => {
        const take = { id: 't1', duration: 4, waveform: [], transcript: 'porch light on', createdAt: 5 };
        const sessions = [
            { id: 's1', title: 'Porchlight', isCustomTitle: true, updatedAt: '', createdAt: 1, bpm: 84, importedBeat: null,
              sections: [{ id: 'a', type: 'verse', repetitions: 1, isLooping: false, text: 'leave it on', placeholder: '', voiceNotes: [take] }] },
            { id: 'i1', title: 'x', isIdea: true, updatedAt: '', createdAt: 2, bpm: 90, importedBeat: null,
              sections: [{ id: 'b', type: 'verse', repetitions: 1, isLooping: false, text: 'a stray line', placeholder: '', voiceNotes: [] }] },
            { id: 'empty', title: 'Untitled Track', updatedAt: '', bpm: 90, importedBeat: null, sections: [] },
        ] as unknown as SongSession[];
        const bits = bitsFromSessions(sessions);
        expect(bits.map(b => [b.id, b.kind, b.songId])).toEqual([
            ['s1', 'song', undefined], ['s1:t1', 'take', 's1'], ['i1', 'line', undefined],
        ]);
    });
});

describe('accuracy benchmark', () => {
    // Floors, not targets: a change that drops below these made grouping worse.
    it('tuning set', () => {
        const s = scoreBench(BENCH_BITS);
        expect(s.pairF1).toBeGreaterThanOrEqual(0.95);
        expect(s.relatedP3).toBeGreaterThanOrEqual(0.9);
    });
    it('held-out set (never tuned on)', () => {
        const s = scoreBench(HOLDOUT_BITS);
        expect(s.pairF1).toBeGreaterThanOrEqual(0.78);
        expect(s.purity).toBeGreaterThanOrEqual(0.9);
        expect(s.relatedP3).toBeGreaterThanOrEqual(0.9);
    });
    it('stays fast on a big library (600 bits)', () => {
        const big: Bit[] = Array.from({ length: 600 }, (_, i) => ({ ...BENCH_BITS[i % BENCH_BITS.length], id: `b${i}`, songId: undefined, createdAt: i * 3_600_000 }));
        const t = performance.now();
        runMind(big);
        expect(performance.now() - t).toBeLessThan(4000);
    });
});

describe('embeddings cache', () => {
    it('fetches missing vectors once, caches them, and falls back cleanly', async () => {
        const { withEmbeddings } = await import('../services/embeddings');
        localStorage.clear();
        const bits: Bit[] = [
            { id: 'a', kind: 'line', text: 'porch light', createdAt: 0 },
            { id: 'b', kind: 'line', text: 'ocean wave', createdAt: 0 },
        ];
        const fetchImpl = vi.fn(async (_u: unknown, init?: RequestInit) => {
            const { texts } = JSON.parse(String(init?.body));
            return new Response(JSON.stringify({ vectors: texts.map((_: string, i: number) => [i, 1]) }));
        });
        const first = await withEmbeddings(bits, { fetchImpl: fetchImpl as unknown as typeof fetch });
        expect(first.map(b => b.embedding)).toEqual([[0, 1], [1, 1]]);
        await withEmbeddings(bits, { fetchImpl: fetchImpl as unknown as typeof fetch });
        expect(fetchImpl).toHaveBeenCalledTimes(1); // second run is all cache

        localStorage.clear();
        const down = vi.fn(async () => new Response('', { status: 503 }));
        const plain = await withEmbeddings(bits, { fetchImpl: down as unknown as typeof fetch });
        expect(plain.every(b => !b.embedding)).toBe(true);
    });
});

// Live check of real embeddings against the labels. Run against a deployment with a key:
// MIND_EMBED_URL=https://<preview>/api/embed npx vitest run src/lyriq/__tests__/mind.test.ts
describe.skipIf(!process.env.MIND_EMBED_URL)('accuracy with live embeddings', () => {
    it('scores both sets with meaning vectors', async () => {
        const all = [...BENCH_BITS, ...HOLDOUT_BITS];
        const vecs: number[][] = [];
        for (let i = 0; i < all.length; i += 64) {
            const res = await fetch(process.env.MIND_EMBED_URL!, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ texts: all.slice(i, i + 64).map(b => [b.title ?? '', b.text].join('\n').trim()) }) });
            vecs.push(...((await res.json()) as { vectors: number[][] }).vectors);
        }
        const E = new Map(all.map((b, i) => [b.id, vecs[i]]));
        const add = (bs: typeof BENCH_BITS) => bs.map(b => ({ ...b, embedding: E.get(b.id) }));
        console.log('tuning', scoreBench(add(BENCH_BITS)), 'held-out', scoreBench(add(HOLDOUT_BITS)));
    }, 60_000);
});
