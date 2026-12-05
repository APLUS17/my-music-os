/**
 * LYRIQ Mind: the engine behind the songbook web. See README.md in this folder.
 */

/** What a kept thing is. Mirrors the five item types in the plan, plus whole songs. */
export type BitKind = 'line' | 'lyrics' | 'take' | 'song' | 'beat' | 'concept' | 'inspiration';

/** Where a bit came from, derived from how it was kept. Never picked by the artist. */
export type BitSource = 'typed' | 'recorded' | 'file' | 'link';

/** One kept thing: a line, a hum/take, a song, a concept, an inspiration link. */
export interface Bit {
    id: string;
    kind: BitKind;
    title?: string;
    /** Words: the line, lyrics, the take's transcript, the concept, a quote. */
    text: string;
    /** ms since epoch. */
    createdAt: number;
    /** Song it belongs to (a take or section inside a song). Ideas have none. */
    songId?: string;
    /** Beat it was written or hummed over. */
    beatId?: string;
    bpm?: number;
    /** e.g. "Am", "C#m", "Eb major". Parsed loosely. */
    key?: string;
    durationSec?: number;
    /** Section type it came from (verse, hook, ...). */
    section?: string;
    /** How it was kept: typed, recorded, a dropped-in file, or a link. */
    source?: BitSource;
    /** Source URL for inspiration. */
    url?: string;
    /** Optional dense vector from an embedding model (same model for every bit). */
    embedding?: number[];
}

/** Derived per bit. Never typed by the artist. */
export interface BitFeatures {
    id: string;
    /** Stemmed content words with counts. */
    terms: Map<string, number>;
    /** Songwriting themes the words touch (night, love, water, ...), with weights. */
    themes: Map<string, number>;
    /** Rhyme keys of line-ending words. */
    rhymes: Set<string>;
    /** Pitch class 0-11 and mode, when the key parses. */
    key?: { pc: number; minor: boolean };
    bpm?: number;
    /** 'late-night' | 'morning' | 'afternoon' | 'evening' from createdAt (local time). */
    timeOfDay: TimeOfDay;
    domain?: string;
}

export type TimeOfDay = 'late-night' | 'morning' | 'afternoon' | 'evening';

/** Why two bits are related, so the UI can say it in one short line. */
export type Reason =
    | { kind: 'same-song' }
    | { kind: 'same-beat' }
    | { kind: 'words'; words: string[] }
    | { kind: 'theme'; theme: string }
    | { kind: 'rhyme' }
    | { kind: 'key'; key: string }
    | { kind: 'tempo'; bpm: number }
    | { kind: 'same-session' }
    | { kind: 'meaning' };

export interface Relation {
    id: string;
    score: number;
    reasons: Reason[];
}

/** A web edge between two bits (a < b by id). */
export interface Edge {
    a: string;
    b: string;
    score: number;
    reasons: Reason[];
}

/** A big category in the web. Made by LYRIQ, never by the artist. */
export interface Songbook {
    /** Stable across re-runs while most of its bits stay together. */
    id: string;
    name: string;
    bitIds: string[];
    /** Most representative bit (highest average similarity inside the songbook). */
    focusId: string;
    /** Top distinctive words / themes, for search and debugging. */
    keywords: string[];
}

export interface MindResult {
    songbooks: Songbook[];
    /** Bits that match no songbook yet ("Just kept"). */
    looseIds: string[];
    edges: Edge[];
    /** Auto tags per bit id: kind, themes, key, tempo band, time of day, section. */
    autoTags: Map<string, string[]>;
}

export interface MindOptions {
    /** Max related links per bit in the web. */
    linksPerBit?: number;
    /** Minimum score for a web link. */
    minEdgeScore?: number;
    /** Average-linkage cut for songbooks: higher = tighter, more songbooks. */
    clusterThreshold?: number;
    /** Smallest songbook; smaller groups go to loose. */
    minSongbookSize?: number;
    /** Previous run, so songbook ids and names stay put. */
    previous?: Songbook[];
}
