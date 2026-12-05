/**
 * One audio element for the whole home: tapping play on a card stops whatever else was
 * playing. Takes and beats are already object URLs (restored from IndexedDB on load).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface CardAudio {
    playingId: string | null;
    /** 0..1 of the playing item. */
    progress: number;
    toggle: (id: string, url: string | undefined) => void;
    stop: () => void;
    error: string | null;
}

export function useCardAudio(): CardAudio {
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const [playingId, setPlayingId] = useState<string | null>(null);
    const [progress, setProgress] = useState(0);
    const [error, setError] = useState<string | null>(null);

    const stop = useCallback(() => {
        const a = audioRef.current;
        if (a) { a.pause(); a.currentTime = 0; }
        setPlayingId(null);
        setProgress(0);
    }, []);

    const toggle = useCallback((id: string, url: string | undefined) => {
        setError(null);
        if (!url) { setError('This audio is still loading.'); return; }
        let a = audioRef.current;
        if (!a) {
            a = new Audio();
            a.preload = 'auto';
            audioRef.current = a;
        }
        if (playingId === id && !a.paused) { a.pause(); setPlayingId(null); return; }
        if (playingId !== id || a.src !== url) {
            a.src = url;
            setProgress(0);
        }
        const el = a;
        el.ontimeupdate = () => {
            const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
            setProgress(d ? el.currentTime / d : 0);
        };
        el.onended = () => { setPlayingId(null); setProgress(0); };
        el.play().then(() => setPlayingId(id)).catch(() => {
            setPlayingId(null);
            setError('Could not play this one.');
        });
    }, [playingId]);

    useEffect(() => () => { audioRef.current?.pause(); audioRef.current = null; }, []);

    return { playingId, progress, toggle, stop, error };
}
