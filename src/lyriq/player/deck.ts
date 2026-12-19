import type { TrackDef } from './cdx/audio/tracks';
import type { LibraryTrack } from './library';

/** Accent as the 0xRRGGBB number the 3D scenes use. */
function accentNum(hex: string): number {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  return Number.isFinite(n) ? n : 0x2997ff;
}

/** A square cover for the 3D disc: accent gradient into black with the title's first letter. */
export function coverDataUrl(title: string, accent: string): string {
  if (typeof document === 'undefined') return '';
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  if (!g) return '';
  const grad = g.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, accent);
  grad.addColorStop(1, '#0a0a0b');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.font = '700 260px -apple-system, Inter, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText((title.trim().charAt(0) || '♪').toUpperCase(), 256, 280);
  return c.toDataURL('image/jpeg', 0.85);
}

export function toTrackDef(t: LibraryTrack): TrackDef {
  return {
    id: t.id,
    title: t.title.toUpperCase(),
    artist: t.subtitle.toUpperCase(),
    genre: t.kind === 'beat' ? 'BEAT' : 'VOCAL TAKE',
    bpm: t.bpm ? Math.round(t.bpm) : 0,
    file: t.url,
    art: coverDataUrl(t.title, t.accent),
    accent: accentNum(t.accent),
    duration: t.duration,
  };
}

/** The 3D decks are built around five slots: the current track plus the next four (wrapping). */
export const DECK_SIZE = 5;
export function deckWindow(all: LibraryTrack[], startIndex: number): LibraryTrack[] {
  const n = Math.min(DECK_SIZE, all.length);
  return Array.from({ length: n }, (_, i) => all[(startIndex + i) % all.length]);
}
