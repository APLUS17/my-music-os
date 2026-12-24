import type { LibraryItem } from '../../../utils/mind';

export interface Pile {
  id: string;
  label: string;
  /** Newest first. */
  items: LibraryItem[];
}

export const NEWEST_COUNT = 12;

const newestFirst = (a: LibraryItem, b: LibraryItem) => b.bit.createdAt - a.bit.createdAt;

/** Newest always shows. Other piles need two cards, so one card never looks like a stack. */
export function buildPiles(items: LibraryItem[]): Pile[] {
  const sorted = [...items].sort(newestFirst);
  const piles: Pile[] = [
    { id: 'newest', label: 'Newest', items: sorted.slice(0, NEWEST_COUNT) },
    { id: 'voice', label: 'Voice takes', items: sorted.filter(i => i.bit.kind === 'take') },
    { id: 'beats', label: 'Beats', items: sorted.filter(i => i.bit.kind === 'beat') },
  ];
  return piles.filter(p => (p.id === 'newest' ? p.items.length > 0 : p.items.length >= 2));
}
