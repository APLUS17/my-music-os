import type { ImportedBeat, SongSession } from '../types';
import { loadWorkspace, rehydrateSessions } from '../utils/storage';
import { accentFor } from '../components/home/cover';

/** One playable thing in the library: a beat or a vocal take. */
export interface LibraryTrack {
  id: string;
  title: string;
  /** Second line: the song a take belongs to, or "Beat". */
  subtitle: string;
  kind: 'beat' | 'take';
  url: string;
  duration?: number;
  bpm?: number;
  accent: string;
  createdAt: number;
}

function beatTrack(b: ImportedBeat): LibraryTrack {
  return {
    id: `beat:${b.id}`,
    title: b.name || 'Untitled beat',
    subtitle: 'Beat',
    kind: 'beat',
    url: b.audioUrl,
    duration: b.duration,
    bpm: b.bpm,
    accent: accentFor(b.id),
    createdAt: b.createdAt ?? 0,
  };
}

function takeTracks(s: SongSession): LibraryTrack[] {
  const out: LibraryTrack[] = [];
  for (const sec of s.sections) {
    sec.voiceNotes.forEach((t, i) => {
      if (!t.audioUrl) return;
      out.push({
        id: `take:${t.id}`,
        title: t.name || `${s.title || 'Untitled'} · take ${i + 1}`,
        subtitle: s.title || 'Untitled',
        kind: 'take',
        url: t.audioUrl,
        duration: t.duration > 0 && isFinite(t.duration) ? t.duration : undefined,
        bpm: s.bpm,
        accent: accentFor(s.id, s.coverAccent),
        createdAt: t.createdAt ?? s.createdAt ?? 0,
      });
    });
  }
  return out;
}

/** Reads the saved library (read-only) and returns every beat and take, newest first. */
export async function loadLibraryTracks(): Promise<LibraryTrack[]> {
  const loaded = await loadWorkspace();
  if (!loaded) return [];
  const { sessions, beats } = rehydrateSessions(loaded);
  const seen = new Set<string>();
  const all: LibraryTrack[] = [];
  for (const b of beats) {
    if (b.isStarter || !b.audioUrl) continue;
    seen.add(b.id);
    all.push(beatTrack(b));
  }
  for (const s of sessions) {
    if (s.importedBeat && !seen.has(s.importedBeat.id) && !s.importedBeat.isStarter && s.importedBeat.audioUrl) {
      seen.add(s.importedBeat.id);
      all.push(beatTrack(s.importedBeat));
    }
    all.push(...takeTracks(s));
  }
  return all.sort((a, b) => b.createdAt - a.createdAt);
}
