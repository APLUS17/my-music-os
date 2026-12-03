import type { SongSession, SongStage } from '../types';

/**
 * Pure helpers for the home screen: which sessions are songs vs. ideas, how they
 * sort, filter and read out. No React in here so it is easy to test.
 */

export const ABOUT_MAX_LENGTH = 2000;

/** Show the search field once there are this many songs. */
export const SEARCH_MIN_SONGS = 6;

export const STAGE_OPTIONS: { id: SongStage | 'unset'; label: string }[] = [
  { id: 'unset', label: 'Not set' },
  { id: 'exploring', label: 'Still figuring it out' },
  { id: 'finishing', label: 'Want to finish it' },
  { id: 'releasing', label: 'Releasing it' },
  { id: 'for-another', label: 'For another artist' },
];

export function stageLabel(stage: SongStage | undefined): string | null {
  if (!stage) return null;
  return STAGE_OPTIONS.find((o) => o.id === stage)?.label ?? null;
}

export type SongView = 'all' | 'pinned' | 'beat' | 'takes';

export const SONG_VIEWS: { id: SongView; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'pinned', label: 'Pinned' },
  { id: 'beat', label: 'Has beat' },
  { id: 'takes', label: 'Has takes' },
];

export function sessionTime(session: SongSession): number {
  return session.updatedAtTimestamp ?? session.createdAt ?? 0;
}

export function takeCount(session: SongSession): number {
  return session.sections.reduce((n, s) => n + (s.voiceNotes?.length ?? 0), 0);
}

/** True once a song has a custom title, lyrics, a recorded take, or an attached beat. */
export function isSessionStarted(session: SongSession): boolean {
  if (session.isCustomTitle && session.title?.trim() && session.title.trim() !== 'Untitled Track') {
    return true;
  }
  if (session.importedBeat) return true;
  return session.sections.some(
    (s) => (s.text && s.text.trim().length > 0) || (s.voiceNotes && s.voiceNotes.length > 0),
  );
}

function newestFirst(a: SongSession, b: SongSession): number {
  return sessionTime(b) - sessionTime(a);
}

/** Songs: started, not an idea. Pinned first, then most recent. */
export function songsOf(sessions: SongSession[]): SongSession[] {
  return sessions
    .filter((s) => !s.isIdea && isSessionStarted(s))
    .sort((a, b) => Number(!!b.isFavorite) - Number(!!a.isFavorite) || newestFirst(a, b));
}

/** Every real started session (songs + ideas together), unorganized, newest first. */
export function allLibrarySessions(sessions: SongSession[]): SongSession[] {
  return sessions
    .filter((s) => isSessionStarted(s))
    .sort((a, b) => Number(!!b.isFavorite) - Number(!!a.isFavorite) || newestFirst(a, b));
}

export type SongCategoryKind = 'Lyrics' | 'Melody' | 'Beat';

export interface SongCategoryStatus {
  hasLyrics: boolean;
  hasMelody: boolean;
  hasBeat: boolean;
  labels: SongCategoryKind[];
}

/** Derives Lyrics / Melody / Beat presence so cards show what the user has started. */
export function songCategories(session: SongSession): SongCategoryStatus {
  const hasLyrics = session.sections.some((s) => Boolean(s.text && s.text.trim().length > 0));
  const hasMelody = takeCount(session) > 0;
  const hasBeat = Boolean(session.importedBeat && !session.importedBeat.isStarter);
  const labels: SongCategoryKind[] = [];
  if (hasLyrics) labels.push('Lyrics');
  if (hasMelody) labels.push('Melody');
  if (hasBeat) labels.push('Beat');
  return { hasLyrics, hasMelody, hasBeat, labels };
}

/** Ideas waiting in the inbox. Empty drafts stay hidden. Most recent first. */
export function ideasOf(sessions: SongSession[]): SongSession[] {
  return sessions.filter((s) => s.isIdea && isSessionStarted(s)).sort(newestFirst);
}

/** The song to offer under "Recent": the most recently touched one, ignoring pins. */
export function recentSong(sessions: SongSession[]): SongSession | undefined {
  return sessions
    .filter((s) => !s.isIdea && isSessionStarted(s))
    .sort(newestFirst)[0];
}

/** First non-empty line of lyrics, or ''. */
export function firstLine(session: SongSession): string {
  for (const section of session.sections) {
    const line = section.text
      ?.split('\n')
      .map((l) => l.trim())
      .find(Boolean);
    if (line) return line;
  }
  return '';
}

/** Every word the user typed or a take transcript holds, lowercased, for search. */
function searchText(session: SongSession): string {
  const parts: string[] = [session.title ?? '', session.about ?? ''];
  for (const section of session.sections) {
    parts.push(section.text ?? '');
    for (const take of section.voiceNotes ?? []) parts.push(take.transcript ?? '');
  }
  return parts.join('\n').toLowerCase();
}

export function filterSongs(songs: SongSession[], view: SongView, query = ''): SongSession[] {
  const q = query.trim().toLowerCase();
  return songs.filter((s) => {
    if (view === 'pinned' && !s.isFavorite) return false;
    if (view === 'beat' && !s.importedBeat) return false;
    if (view === 'takes' && takeCount(s) === 0) return false;
    if (q && !searchText(s).includes(q)) return false;
    return true;
  });
}

/** "Today", "Yesterday", a weekday this week, else a short date. */
export function dateLine(session: SongSession, now: Date = new Date()): string {
  const t = sessionTime(session);
  if (!t) return session.updatedAt || '';
  const d = new Date(t);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

/** "2 min ago", "3 hr ago", then falls back to dateLine. */
export function agoLine(session: SongSession, nowMs: number = Date.now()): string {
  const t = sessionTime(session);
  if (!t) return session.updatedAt || '';
  const mins = Math.floor((nowMs - t) / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  return dateLine(session, new Date(nowMs));
}

/** One line under a song title: "Beat · 3 takes · Today". */
export function songMeta(session: SongSession, now: Date = new Date()): string {
  const parts: string[] = [];
  if (session.importedBeat) parts.push('Beat');
  const takes = takeCount(session);
  if (takes > 0) parts.push(`${takes} ${takes === 1 ? 'take' : 'takes'}`);
  parts.push(dateLine(session, now));
  return parts.join(' · ');
}

export type IdeaKind = 'voice' | 'line';

/** An idea is a voice idea when it holds a take, otherwise a written line. */
export function ideaKind(session: SongSession): IdeaKind {
  return takeCount(session) > 0 ? 'voice' : 'line';
}

/** Seconds of the first take of an idea, or 0. */
export function ideaDurationSec(session: SongSession): number {
  for (const section of session.sections) {
    const take = section.voiceNotes?.[0];
    if (take) return Math.max(0, Math.round(take.duration || 0));
  }
  return 0;
}

export function formatDuration(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** What an idea reads as in the list: its first lyric line, a take transcript, or a label. */
export function ideaPreview(session: SongSession): string {
  const line = firstLine(session);
  if (line) return line;
  for (const section of session.sections) {
    for (const take of section.voiceNotes ?? []) {
      const text = take.transcript?.trim();
      if (text) return text;
    }
  }
  return ideaKind(session) === 'voice' ? 'Voice idea' : 'Untitled idea';
}

/** Trims and caps "about" text; empty becomes undefined so it isn't stored. */
export function cleanAbout(text: string): string | undefined {
  const trimmed = text.trim().slice(0, ABOUT_MAX_LENGTH);
  return trimmed.length > 0 ? trimmed : undefined;
}
