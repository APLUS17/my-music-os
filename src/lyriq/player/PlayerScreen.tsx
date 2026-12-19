'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { AudioEngine } from './cdx/audio/engine';
import { setQueue, TRACKS } from './cdx/audio/tracks';
import { deckWindow, toTrackDef } from './deck';
import { loadLibraryTracks, type LibraryTrack } from './library';
import SimplePlayer from './SimplePlayer';
import Transport from './Transport';

const CdxStage = dynamic(() => import('./CdxStage'), { ssr: false });

type Style = 'simple' | 'cdx';
const STYLE_KEY = 'lyriq_player_style';
const SKIN_KEY = 'lyriq_player_skin';

function readPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return allowed.includes(v as T) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

/** A standalone player for the library's beats and takes. It never opens the editor or lyric view. */
export default function PlayerScreen() {
  const engine = useMemo(() => new AudioEngine(), []);
  const [tracks, setTracks] = useState<LibraryTrack[] | null>(null);
  const [style, setStyle] = useState<Style>('simple');
  const [skin, setSkin] = useState('monolith');
  const [, setTick] = useState(0);
  const tracksRef = useRef<LibraryTrack[]>([]);

  useEffect(() => {
    setStyle(readPref<Style>(STYLE_KEY, ['simple', 'cdx'], 'simple'));
    setSkin(readPref(SKIN_KEY, ['monolith', 'atlas', 'lacaille', 'prism', 'bootleg'], 'monolith'));
    let live = true;
    loadLibraryTracks().then(list => {
      if (!live) return;
      tracksRef.current = list;
      setQueue(list.map(toTrackDef));
      engine.syncQueue(0);
      setTracks(list);
    }).catch(() => live && setTracks([]));
    return () => {
      live = false;
      engine.dispose();
      setQueue([]);
    };
  }, [engine]);

  /** Fill the engine's queue for a style: everything for Simple, five slots from the current one for CDX. */
  const applyQueue = useCallback((next: Style) => {
    const all = tracksRef.current;
    if (!all.length) return;
    const currentId = TRACKS[engine.trackIndex]?.id;
    const at = Math.max(0, all.findIndex(t => t.id === currentId));
    const time = engine.time;
    const wasPlaying = engine.playing;
    const list = next === 'cdx' ? deckWindow(all, at) : all;
    const newIndex = next === 'cdx' ? 0 : at;
    setQueue(list.map(toTrackDef));
    engine.syncQueue(newIndex);
    if (wasPlaying || time > 0) engine.resumeAt(newIndex, time, wasPlaying);
  }, [engine]);

  const chooseStyle = (next: Style) => {
    if (next === style) return;
    applyQueue(next);
    setStyle(next);
    try { localStorage.setItem(STYLE_KEY, next); } catch { /* remembering the style is a bonus */ }
  };

  const chooseSkin = (id: string) => {
    setSkin(id);
    try { localStorage.setItem(SKIN_KEY, id); } catch { /* ignore */ }
  };

  const playPause = () => {
    engine.unlock();
    engine.toggle();
    setTick(n => n + 1);
  };

  const selectFromList = (index: number) => {
    engine.unlock();
    engine.load(index, true);
  };

  const empty = tracks !== null && tracks.length === 0;
  const seg = (active: boolean) => `h-9 rounded-full px-4 text-[14px] cursor-pointer ${active ? 'bg-[var(--lq-ink)] text-[var(--lq-bg)]' : 'text-[var(--lq-ink)]'}`;

  return (
    <div className="flex h-dvh flex-col bg-[var(--lq-bg)] text-[var(--lq-ink)]">
      <header className="flex shrink-0 items-center gap-2 px-3 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2">
        <Link href="/" aria-label="Back to Home" className="flex h-11 w-11 items-center justify-center rounded-full cursor-pointer">
          <ChevronLeft className="h-6 w-6" />
        </Link>
        <h1 className="flex-1 text-[17px] font-semibold">Player</h1>
        <div role="tablist" aria-label="Player style" className="flex rounded-full bg-[var(--lq-surface)] p-0.5">
          <button type="button" role="tab" aria-selected={style === 'simple'} className={seg(style === 'simple')} onClick={() => chooseStyle('simple')}>Simple</button>
          <button type="button" role="tab" aria-selected={style === 'cdx'} className={seg(style === 'cdx')} onClick={() => chooseStyle('cdx')}>CDX-2089</button>
        </div>
      </header>

      {tracks === null ? (
        <div className="flex flex-1 items-center justify-center text-[15px] text-[var(--lq-muted)]">Loading your library…</div>
      ) : empty ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-8 text-center">
          <p className="text-[17px]">No beats or takes yet.</p>
          <p className="text-[15px] text-[var(--lq-muted)]">Import a beat or record a take on Home, then come back to listen.</p>
        </div>
      ) : style === 'simple' ? (
        <SimplePlayer engine={engine} tracks={tracks} onSelect={selectFromList} />
      ) : (
        <CdxStage engine={engine} skin={skin} onSkin={chooseSkin} />
      )}

      <Transport engine={engine} hasTracks={!!tracks?.length} onPlay={playPause} />
    </div>
  );
}
