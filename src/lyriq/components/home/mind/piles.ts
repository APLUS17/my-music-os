import type { LibraryItem, Songbook } from '../../../utils/mind';
import { isSongItem } from './timeGroups';

/**
 * natural: sorted by what the card is or when it was made (Newest, Voice takes, Beats).
 * grouped: sorted by what the cards are about or belong to (Songs, and LYRIQ's songbooks).
 * They get different shades on Home so you can tell "by type and time" from "by meaning".
 */
export type PileTone = 'natural' | 'grouped';

export interface Pile {
  id: string;
  label: string;
  tone: PileTone;
  /** Newest first. */
  items: LibraryItem[];
}

export const NEWEST_COUNT = 12;

const newestFirst = (a: LibraryItem, b: LibraryItem) => b.bit.createdAt - a.bit.createdAt;

/** Newest always shows. Other piles need two cards, so one card never looks like a stack. */
export function buildPiles(items: LibraryItem[], songbooks: Songbook[] = []): Pile[] {
  const sorted = [...items].sort(newestFirst);
  const byId = new Map(sorted.map(i => [i.bit.id, i]));
  const piles: Pile[] = [
    { id: 'newest', label: 'Newest', tone: 'natural', items: sorted.slice(0, NEWEST_COUNT) },
    { id: 'voice', label: 'Voice takes', tone: 'natural', items: sorted.filter(i => i.bit.kind === 'take') },
    { id: 'beats', label: 'Beats', tone: 'natural', items: sorted.filter(i => i.bit.kind === 'beat') },
    { id: 'songs', label: 'Finished songs', tone: 'grouped', items: sorted.filter(isSongItem) },
  ];
  for (const sb of songbooks) {
    const members = sb.bitIds.map(id => byId.get(id)).filter((i): i is LibraryItem => !!i).sort(newestFirst);
    if (members.length >= 2) piles.push({ id: `sb:${sb.id}`, label: sb.name, tone: 'grouped', items: members });
  }
  return piles.filter(p => (p.id === 'newest' ? p.items.length > 0 : p.items.length >= 2));
}
