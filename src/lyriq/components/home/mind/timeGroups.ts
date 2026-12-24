import type { LibraryItem } from '../../../utils/mind';
import { isIdeaSession } from '../../../utils/library';

export type HomeTab = 'all' | 'ideas' | 'beats' | 'songs';

export interface TimeGroup {
  key: string;
  label: string;
  items: LibraryItem[];
}

/** Songs tab: finished songs and the takes inside them. Beats have their own tab; everything else (ideas, loose takes, lines) is an Idea. */
export function isSongItem(it: LibraryItem): boolean {
  if (it.bit.kind === 'song') return true;
  return it.bit.kind === 'take' && !!it.session && !isIdeaSession(it.session);
}

export function inTab(it: LibraryItem, tab: HomeTab): boolean {
  if (tab === 'all') return true;
  if (tab === 'songs') return isSongItem(it);
  if (tab === 'beats') return !isSongItem(it) && it.bit.kind === 'beat';
  return !isSongItem(it) && it.bit.kind !== 'beat';
}

/** Monday 00:00 (local) of the week containing `ms`. */
export function weekStart(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

/**
 * Newest first, grouped "This week", "Last week", then one group per month
 * ("November 2026"; the year is dropped for the current year). Items with no date sink to "Earlier".
 */
export function groupByTime(items: LibraryItem[], now = Date.now()): TimeGroup[] {
  const sorted = [...items].sort((a, b) => b.bit.createdAt - a.bit.createdAt);
  const thisWeek = weekStart(now);
  const lastWeek = weekStart(thisWeek - 1);
  const thisYear = new Date(now).getFullYear();
  const groups: TimeGroup[] = [];
  const put = (key: string, label: string, it: LibraryItem) => {
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) {
      g = { key, label, items: [] };
      groups.push(g);
    }
    g.items.push(it);
  };
  for (const it of sorted) {
    const t = it.bit.createdAt;
    if (!t) put('earlier', 'Earlier', it);
    else if (t >= thisWeek) put('this-week', 'This week', it);
    else if (t >= lastWeek) put('last-week', 'Last week', it);
    else {
      const d = new Date(t);
      const label = d.toLocaleDateString(undefined, { month: 'long', ...(d.getFullYear() !== thisYear ? { year: 'numeric' } : {}) });
      put(`${d.getFullYear()}-${d.getMonth()}`, label, it);
    }
  }
  return groups;
}
