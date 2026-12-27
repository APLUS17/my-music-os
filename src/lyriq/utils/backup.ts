import type { ImportedBeat, SongSession } from '../types';
import { isUntouchedBlankSong } from './onboarding';
import { toStoredWorkspace, rehydrateSessions, type LoadedWorkspace, type StoredWorkspace } from './storage';

/**
 * One-file backup of every song, take and beat.
 *
 * Layout: 8-byte magic "LYRIQBK1", 4-byte big-endian header length, a JSON header
 * (workspace + list of audio blobs), then the audio blobs back to back.
 * No dependencies, so it works offline and stays easy to inspect.
 */

const MAGIC = 'LYRIQBK1';
/** The header is only song text and a blob list, so even a huge library stays far below this. */
const MAX_HEADER_BYTES = 64 * 1024 * 1024;
const FORMAT = 'lyriq-backup';

interface BackupHeader {
  format: typeof FORMAT;
  version: 1;
  exportedAt: number;
  workspace: StoredWorkspace;
  blobs: Array<{ key: string; type: string; size: number }>;
}

export function backupFileName(date = new Date()): string {
  return `lyriq-backup-${date.toISOString().slice(0, 10)}.lyriqbackup`;
}

export function buildBackup(sessions: SongSession[], activeSessionId: string, beats: ImportedBeat[]): Blob {
  const { workspace, referenced } = toStoredWorkspace(sessions, activeSessionId, beats);
  const entries = Array.from(referenced.entries());
  const header: BackupHeader = {
    format: FORMAT,
    version: 1,
    exportedAt: Date.now(),
    workspace,
    blobs: entries.map(([key, blob]) => ({ key, type: blob.type, size: blob.size })),
  };
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  const lenBytes = new Uint8Array(4);
  new DataView(lenBytes.buffer).setUint32(0, headerBytes.length);
  return new Blob([MAGIC, lenBytes, headerBytes, ...entries.map(([, b]) => b)], { type: 'application/octet-stream' });
}

/** Reads a backup file. Throws an Error with a plain message when the file is not a LYRIQ backup. */
export async function parseBackup(file: Blob): Promise<LoadedWorkspace> {
  const bad = () => new Error('That file is not a LYRIQ backup.');
  const head = new Uint8Array(await file.slice(0, MAGIC.length + 4).arrayBuffer());
  if (head.length < MAGIC.length + 4 || new TextDecoder().decode(head.slice(0, MAGIC.length)) !== MAGIC) throw bad();
  const headerLen = new DataView(head.buffer).getUint32(MAGIC.length);
  const headerStart = MAGIC.length + 4;
  if (headerLen > MAX_HEADER_BYTES || headerStart + headerLen > file.size) throw bad();

  let header: BackupHeader;
  try {
    header = JSON.parse(await file.slice(headerStart, headerStart + headerLen).text());
  } catch {
    throw bad();
  }
  if (header.format !== FORMAT || header.version !== 1 || !header.workspace || !Array.isArray(header.workspace.sessions)) throw bad();

  if (header.blobs !== undefined && !Array.isArray(header.blobs)) throw bad();

  const blobs = new Map<string, Blob>();
  let offset = headerStart + headerLen;
  for (const b of header.blobs ?? []) {
    // A bad entry (negative or fractional size, odd key, non-audio type) means the file was edited or is not ours.
    if (!b || typeof b.key !== 'string' || !Number.isSafeInteger(b.size) || b.size < 0) throw bad();
    if (typeof b.type !== 'string' || (b.type !== '' && !b.type.startsWith('audio/') && b.type !== 'video/mp4' && b.type !== 'application/octet-stream')) throw bad();
    if (offset + b.size > file.size) throw new Error('This backup is cut short. Try exporting it again.');
    blobs.set(b.key, file.slice(offset, offset + b.size, b.type));
    offset += b.size;
  }
  return { workspace: header.workspace, blobs };
}

/** True when two songs with the same id are the same song (same creation time, or same title and words). */
function looksLikeSameSong(a: SongSession, b: SongSession): boolean {
  if (a.createdAt !== undefined && b.createdAt !== undefined) return a.createdAt === b.createdAt;
  const words = (s: SongSession) => s.sections.map(sec => sec.text).join('\n');
  return a.title === b.title && words(a) === words(b);
}

function freshId(base: string, taken: Set<string>): string {
  let id = '';
  do {
    id = `${base}-restored-${Math.random().toString(36).slice(2, 8)}`;
  } while (taken.has(id));
  return id;
}

/**
 * Adds the songs and beats of a backup to what is already here.
 * A song that is already here (same id, same song) is kept as it is. A different song that happens to
 * share an id, like the blank "Untitled Track" every fresh browser starts with, is restored under a new id.
 */
export function mergeBackup(
  loaded: LoadedWorkspace,
  existingSessions: SongSession[],
  existingBeats: ImportedBeat[]
): { sessions: SongSession[]; beats: ImportedBeat[]; addedSongs: number } {
  const restored = rehydrateSessions(loaded);
  const existingById = new Map(existingSessions.map(s => [s.id, s]));
  const taken = new Set(existingById.keys());
  const haveBeat = new Set(existingBeats.map(b => b.id));
  const newSessions: SongSession[] = [];
  for (const s of restored.sessions) {
    const here = existingById.get(s.id);
    if (!here) {
      newSessions.push(s);
      taken.add(s.id);
    } else if (isUntouchedBlankSong(here) || !looksLikeSameSong(here, s)) {
      if (isUntouchedBlankSong(s)) continue; // nothing to restore
      const id = freshId(s.id, taken);
      taken.add(id);
      newSessions.push({ ...s, id });
    }
  }
  const newBeats = restored.beats.filter(b => !haveBeat.has(b.id));
  return {
    sessions: [...existingSessions, ...newSessions],
    beats: [...existingBeats, ...newBeats],
    addedSongs: newSessions.length,
  };
}
