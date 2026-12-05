/**
 * Runs LYRIQ Mind over the home items, off the first paint: the grid shows at once and the
 * songbooks arrive a moment later. Songbook ids and names are kept on the device so the web
 * doesn't reshuffle between visits. Meaning vectors are added in the background when the
 * server has an embedding key; without one the engine runs on words, themes and music.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { runMind, type Bit, type MindIndex, type MindResult, type Songbook } from '../../../utils/mind';
import { withEmbeddings } from '../../../services/embeddings';

const SONGBOOKS_KEY = 'lyriq.mind.songbooks.v1';

export type MindState = (MindResult & { index: MindIndex; songbookOf: Map<string, Songbook> }) | null;

function readPrevious(): Songbook[] | undefined {
    try {
        const raw = localStorage.getItem(SONGBOOKS_KEY);
        return raw ? (JSON.parse(raw) as Songbook[]) : undefined;
    } catch {
        return undefined;
    }
}

function writePrevious(books: Songbook[]) {
    try { localStorage.setItem(SONGBOOKS_KEY, JSON.stringify(books)); } catch { /* full: names may change next visit */ }
}

function run(bits: Bit[]): NonNullable<MindState> {
    const result = runMind(bits, { previous: readPrevious() });
    writePrevious(result.songbooks);
    const songbookOf = new Map<string, Songbook>();
    for (const sb of result.songbooks) for (const id of sb.bitIds) songbookOf.set(id, sb);
    return { ...result, songbookOf };
}

/** Same bits (ids + words) as last time? Then the old result still holds. */
function signature(bits: Bit[]): string {
    let s = '';
    for (const b of bits) s += `${b.id}\u0001${b.title ?? ''}\u0001${b.text.length}:${b.text.slice(0, 40)}\u0002`;
    return s;
}

export function useMind(bits: Bit[]): MindState {
    const [state, setState] = useState<MindState>(null);
    const sig = useMemo(() => signature(bits), [bits]);
    const bitsRef = useRef(bits);
    bitsRef.current = bits;

    useEffect(() => {
        const current = bitsRef.current;
        let cancelled = false;
        const ctrl = new AbortController();
        // Let the grid paint first.
        const t = window.setTimeout(() => {
            if (cancelled) return;
            setState(run(current));
            void withEmbeddings(current, { signal: ctrl.signal }).then(withVecs => {
                if (cancelled || !withVecs.some(b => b.embedding)) return;
                setState(run(withVecs));
            });
        }, 0);
        return () => {
            cancelled = true;
            ctrl.abort();
            window.clearTimeout(t);
        };
    }, [sig]);

    return state;
}
