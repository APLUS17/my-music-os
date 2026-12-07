/** Scores the engine against the labels: pairwise clustering F1, purity, related precision@k. */
import { relatedTo, runMind } from '../engine';
import type { MindOptions } from '../types';
import type { LabeledBit } from './fixtures';

export interface BenchScore {
    pairPrecision: number;
    pairRecall: number;
    pairF1: number;
    purity: number;
    /** Share of the top-3 related bits that a writer would agree belong together. */
    relatedP3: number;
    songbooks: number;
    loose: number;
    names: string[];
}

export function scoreBench(bits: LabeledBit[], opts: MindOptions = {}): BenchScore {
    const label = new Map(bits.map(b => [b.id, b.group]));
    const res = runMind(bits, opts);
    const cluster = new Map<string, string>();
    res.songbooks.forEach(sb => sb.bitIds.forEach(id => cluster.set(id, sb.id)));
    res.looseIds.forEach(id => cluster.set(id, `loose:${id}`));

    let tp = 0, fp = 0, fn = 0;
    const ids = bits.map(b => b.id);
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        const sameC = cluster.get(ids[i]) === cluster.get(ids[j]);
        const sameL = label.get(ids[i]) === label.get(ids[j]);
        if (sameC && sameL) tp++; else if (sameC) fp++; else if (sameL) fn++;
    }
    const pairPrecision = tp / Math.max(1, tp + fp);
    const pairRecall = tp / Math.max(1, tp + fn);

    let pure = 0;
    for (const sb of res.songbooks) {
        const c = new Map<string, number>();
        sb.bitIds.forEach(id => c.set(label.get(id)!, (c.get(label.get(id)!) ?? 0) + 1));
        pure += Math.max(...c.values());
    }
    const clustered = res.songbooks.reduce((n, sb) => n + sb.bitIds.length, 0);

    let hit = 0, total = 0;
    for (const b of bits) {
        for (const r of relatedTo(res.index, b.id, 3)) { total++; if (label.get(r.id) === b.group) hit++; }
    }
    const r3 = (x: number) => Math.round(x * 1000) / 1000;
    return {
        pairPrecision: r3(pairPrecision),
        pairRecall: r3(pairRecall),
        pairF1: r3(2 * pairPrecision * pairRecall / Math.max(1e-9, pairPrecision + pairRecall)),
        purity: r3(pure / Math.max(1, clustered)),
        relatedP3: r3(hit / Math.max(1, total)),
        songbooks: res.songbooks.length,
        loose: res.looseIds.length,
        names: res.songbooks.map(s => `${s.name} (${s.bitIds.length})`),
    };
}
