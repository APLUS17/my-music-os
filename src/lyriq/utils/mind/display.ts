/**
 * The five things an artist sees in LYRIQ, and where each came from.
 * Names are Ayo's (Dec 5): Lyrics, Recordings, Songs and beats, Ideas, Inspo;
 * sources Typed, Recorded, File, Link.
 */
import type { Bit, BitSource } from './types';

export type ItemType = 'lyrics' | 'recordings' | 'songs' | 'ideas' | 'inspo';

export const ITEM_TYPES: ItemType[] = ['lyrics', 'recordings', 'songs', 'ideas', 'inspo'];

export const TYPE_NAMES: Record<ItemType, string> = {
    lyrics: 'Lyrics',
    recordings: 'Recordings',
    songs: 'Songs and beats',
    ideas: 'Ideas',
    inspo: 'Inspo',
};

/** One-word label for small places (card captions). */
export const TYPE_SHORT: Record<ItemType, string> = {
    lyrics: 'Lyrics',
    recordings: 'Recording',
    songs: 'Song',
    ideas: 'Idea',
    inspo: 'Inspo',
};

export const TYPE_COLORS: Record<ItemType, string> = {
    lyrics: '#E3962B',
    recordings: '#0071E3',
    songs: '#3E9B6B',
    ideas: '#8E5BB5',
    inspo: '#D9577C',
};

export const SOURCES: BitSource[] = ['typed', 'recorded', 'file', 'link'];

export const SOURCE_NAMES: Record<BitSource, string> = {
    typed: 'Typed',
    recorded: 'Recorded',
    file: 'File',
    link: 'Link',
};

export function typeOfBit(bit: Pick<Bit, 'kind'>): ItemType {
    switch (bit.kind) {
        case 'take': return 'recordings';
        case 'song':
        case 'beat': return 'songs';
        case 'concept': return 'ideas';
        case 'inspiration': return 'inspo';
        default: return 'lyrics';
    }
}

export function sourceOfBit(bit: Pick<Bit, 'kind' | 'source' | 'url'>): BitSource {
    if (bit.source) return bit.source;
    if (bit.url || bit.kind === 'inspiration') return 'link';
    if (bit.kind === 'take') return 'recorded';
    if (bit.kind === 'beat') return 'file';
    return 'typed';
}

/**
 * A kept note that reads like a song idea rather than a lyric: "song about my grandma",
 * "what if the hook was a question", "title: Porchlight". Kept short on purpose:
 * anything unclear stays a lyric.
 */
export function looksLikeConcept(text: string): boolean {
    const t = text.trim().toLowerCase();
    if (!t) return false;
    if (/^(idea|concept|title|song idea|hook idea)\s*[:\-–]/.test(t)) return true;
    if (/^(a |the )?(song|track|record) (about|where|that|for)\b/.test(t)) return true;
    if (/^what if\b/.test(t)) return true;
    if (/^(write|make) (a|one|something)\b/.test(t)) return true;
    return false;
}
