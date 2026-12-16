import { useEffect, useRef } from 'react';

function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

interface WakeLockSentinelLike { release: () => Promise<void>; addEventListener?: (t: 'release', cb: () => void) => void }
type WakeLockNav = Navigator & { wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> } };

/** Keeps the screen on while `active` (recording or playing), and takes the lock back after the tab returns from the background. */
export function useScreenWakeLock(active: boolean): void {
  useEffect(() => {
    const nav = navigator as WakeLockNav;
    if (!active || !nav.wakeLock) return;
    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;

    const acquire = async () => {
      try {
        const s = await nav.wakeLock!.request('screen');
        if (cancelled) { void s.release().catch(() => undefined); return; }
        sentinel = s;
        s.addEventListener?.('release', () => { if (sentinel === s) sentinel = null; });
      } catch { /* denied (low battery, hidden tab): the screen simply may dim */ }
    };
    // The browser drops the lock when the page is hidden; ask again when it is back.
    const onVisible = () => { if (document.visibilityState === 'visible' && !sentinel) void acquire(); };
    void acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      const s = sentinel;
      sentinel = null;
      if (s) void s.release().catch(() => undefined);
    };
  }, [active]);
}

/** Shows the song on the lock screen and lets play/pause there control playback. */
export function useMediaSessionControls(opts: { title: string; playing: boolean; onTogglePlay: () => void }): void {
  const { title, playing, onTogglePlay } = opts;
  const playingRef = useLatest(playing);
  const onToggleRef = useLatest(onTogglePlay);
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: title || 'Untitled song',
      artist: 'LYRIQ',
      artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }],
    });
  }, [title]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }, [playing]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    // Both actions toggle: the handler only acts when the state differs from what was asked.
    const play = () => { if (!playingRef.current) onToggleRef.current(); };
    const pause = () => { if (playingRef.current) onToggleRef.current(); };
    try { ms.setActionHandler('play', play); ms.setActionHandler('pause', pause); } catch { /* unsupported action */ }
    return () => {
      try { ms.setActionHandler('play', null); ms.setActionHandler('pause', null); } catch { /* ignore */ }
    };
  }, []);

}


/** Below this much free space a take can fail to save, so say so up front. */
export const LOW_STORAGE_BYTES = 150 * 1024 * 1024;

export async function checkLowStorage(): Promise<{ low: boolean; freeBytes: number } | null> {
  try {
    const est = await navigator.storage?.estimate?.();
    if (!est || typeof est.quota !== 'number' || typeof est.usage !== 'number') return null;
    const freeBytes = est.quota - est.usage;
    return { low: freeBytes < LOW_STORAGE_BYTES, freeBytes };
  } catch {
    return null;
  }
}

/** Shares an audio file with the phone's share sheet. Returns false when sharing is not possible. */
export async function shareAudioFile(blob: Blob, name: string): Promise<boolean> {
  const ext = blob.type.includes('wav') ? 'wav' : blob.type.includes('mp4') ? 'm4a' : blob.type.includes('mpeg') ? 'mp3' : 'wav';
  const file = new File([blob], `${name.replace(/[^\w\- ]+/g, '').trim() || 'take'}.${ext}`, { type: blob.type || 'audio/wav' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (!nav.share || !nav.canShare?.({ files: [file] })) return false;
  try {
    await nav.share({ files: [file], title: name });
    return true;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return true; // the singer closed the sheet
    return false;
  }
}
