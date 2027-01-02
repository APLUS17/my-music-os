import type { SongSection } from '../types';

/**
 * Brings back a deleted stanza without losing what was written since.
 * `restored` is the song as it was before the delete; `current` is the song now.
 * Stanzas that still exist keep their current words and type, and a stanza added since is kept at the end.
 */
export function restoreStanza(restored: SongSection[], current: SongSection[]): SongSection[] {
  const known = new Set(restored.map(s => s.id));
  const merged = restored.map(s => {
    const live = current.find(c => c.id === s.id);
    return live ? { ...s, text: live.text, type: live.type } : s;
  });
  const addedSince = current.filter(c => !known.has(c.id) && (c.text.trim() || c.voiceNotes?.length));
  return [...merged, ...addedSince];
}
