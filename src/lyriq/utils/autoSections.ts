import type { BeatAnalysis, SongSection } from '../types';

const hasTakes = (s: SongSection) => (s.voiceNotes?.length ?? 0) > 0;
const hasText = (s: SongSection) => s.text.trim().length > 0;

/** Empty song sections for a beat's detected arrangement. */
export function buildAutoSections(sections: BeatAnalysis['sections'], stamp: number): SongSection[] {
  return sections.map((sec, idx) => ({
    id: `s-auto-${stamp}-${idx}`,
    type: sec.type,
    repetitions: 1,
    isLooping: false,
    text: '',
    placeholder: sec.suggestedLyricsPrompt || `Write ${sec.title || sec.type}...`,
    voiceNotes: [],
    startTimeSec: sec.startTimeSec,
    endTimeSec: sec.endTimeSec,
    isUserModified: false,
    energy: sec.energy,
  }));
}

/**
 * Fits detected sections to the song, or returns null when the song must be left alone
 * (takes, hand-edited boundaries, or words that were there before the beat).
 *
 * `waiting` means the song was blank when the beat arrived and has been waiting for these
 * sections: words typed meanwhile in its single section move into the first verse. The
 * section keeps its id, so the cursor stays where it is.
 */
export function fitAutoSections(
  current: SongSection[],
  auto: SongSection[],
  waiting: boolean
): SongSection[] | null {
  if (auto.length === 0 || current.some(s => s.isUserModified || hasTakes(s))) return null;
  const written = current.filter(hasText);
  if (written.length === 0) {
    const id = current[0]?.id;
    return id ? auto.map((s, i) => (i === 0 ? { ...s, id } : s)) : auto;
  }
  if (!waiting || current.length !== 1) return null;
  const verse = auto.findIndex(s => s.type === 'verse');
  const notIntro = auto.findIndex(s => s.type !== 'intro');
  const target = Math.max(0, verse >= 0 ? verse : notIntro);
  return auto.map((s, i) => (i === target ? { ...s, id: current[0].id, text: current[0].text } : s));
}
