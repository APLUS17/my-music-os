import type { ImportedBeat, SongSession, Take } from '../types';

/**
 * Local persistence for songs and their audio.
 *
 * Song structure is stored as one JSON-like record; audio (beats and takes)
 * goes in a separate object store as Blobs, keyed by id, so saving a lyric
 * edit never rewrites megabytes of audio.
 */

const DB_NAME = 'lyriq';
const DB_VERSION = 1;
const META_STORE = 'meta';
const BLOB_STORE = 'blobs';
const WORKSPACE_KEY = 'workspace';
const SCHEMA_VERSION = 1;

type StoredTake = Omit<Take, 'audioUrl' | 'audioBlob'> & { blobKey?: string };
type StoredBeat = Omit<ImportedBeat, 'audioUrl' | 'audioBlob'> & { blobKey?: string };
type StoredSession = Omit<SongSession, 'sections' | 'importedBeat'> & {
  sections: Array<Omit<SongSession['sections'][number], 'voiceNotes'> & { voiceNotes: StoredTake[] }>;
  importedBeat: StoredBeat | null;
};

export interface StoredWorkspace {
  version: number;
  activeSessionId: string;
  sessions: StoredSession[];
  beats?: StoredBeat[];
  savedAt: number;
}

const WIPE_AUDIO_MARKER_KEY = 'lyriq_wiped_audio_beat_user_req_v1';

export interface LoadedWorkspace {
  workspace: StoredWorkspace;
  blobs: Map<string, Blob>;
}

/** Blob keys already written, so unchanged audio isn't rewritten on every save. */
const persistedBlobKeys = new Set<string>();
let persistRequested = false;

/**
 * Set when saved data existed but could not be fully read (damaged record, unknown version, a song skipped).
 * While set, saving never deletes audio that the current workspace doesn't mention: that audio may belong
 * to the songs we couldn't read, and deleting it would make the damage permanent.
 */
let pruneFrozen = false;
export function freezeBlobPruning(): void { pruneFrozen = true; }
export function isBlobPruningFrozen(): boolean { return pruneFrozen; }
/** Test hook. */
export function resetBlobPruningFreeze(): void { pruneFrozen = false; }

/** Which stored audio keys a save may delete: the ones nothing refers to, unless pruning is frozen. */
export function keysToPrune(existing: string[], referenced: { has(key: string): boolean }, frozen: boolean): string[] {
  return frozen ? [] : existing.filter(k => !referenced.has(k));
}

export function beatBlobKey(beatId: string): string {
  return `beat:${beatId}`;
}

export function takeBlobKey(takeId: string): string {
  return `take:${takeId}`;
}

export interface BlobUrlRegistryOptions {
  createObjectURL?: (blob: Blob) => string;
  revokeObjectURL?: (url: string) => void;
}

interface BlobUrlEntry {
  url: string;
  blob: Blob;
  refCount: number;
}

/**
 * Reference-counted registry for `blob:` object URLs so duplicate URLs are not
 * allocated for the same audio asset and URLs are only revoked once no longer
 * referenced by active state or undo/redo history.
 */
export class BlobUrlRegistry {
  private readonly entries = new Map<string, BlobUrlEntry>();
  private readonly createObjectURL: (blob: Blob) => string;
  private readonly revokeObjectURL: (url: string) => void;

  constructor(options: BlobUrlRegistryOptions = {}) {
    this.createObjectURL = options.createObjectURL ?? ((blob: Blob) => URL.createObjectURL(blob));
    this.revokeObjectURL = options.revokeObjectURL ?? ((url: string) => URL.revokeObjectURL(url));
  }

  acquire(id: string, blob: Blob): string {
    const existing = this.entries.get(id);
    if (existing) {
      if (existing.blob === blob) {
        existing.refCount += 1;
        return existing.url;
      }
      this.revokeObjectURL(existing.url);
    }

    const url = this.createObjectURL(blob);
    this.entries.set(id, { url, blob, refCount: 1 });
    return url;
  }

  get(id: string): string | undefined {
    return this.entries.get(id)?.url;
  }

  has(id: string): boolean {
    return this.entries.has(id);
  }

  get size(): number {
    return this.entries.size;
  }

  release(id: string): void {
    const existing = this.entries.get(id);
    if (!existing) return;
    existing.refCount -= 1;
    if (existing.refCount <= 0) {
      this.entries.delete(id);
      this.revokeObjectURL(existing.url);
    }
  }

  syncActiveIds(activeIds: ReadonlySet<string>): number {
    let revoked = 0;
    for (const [id, entry] of this.entries) {
      if (!activeIds.has(id)) {
        this.entries.delete(id);
        this.revokeObjectURL(entry.url);
        revoked += 1;
      }
    }
    return revoked;
  }

  clear(): void {
    for (const entry of this.entries.values()) {
      this.revokeObjectURL(entry.url);
    }
    this.entries.clear();
  }
}

export const blobUrlRegistry = new BlobUrlRegistry();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE);
      if (!db.objectStoreNames.contains(BLOB_STORE)) db.createObjectStore(BLOB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open storage'));
    req.onblocked = () => reject(new Error('Storage is blocked by another tab'));
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Storage write failed'));
    tx.onabort = () => reject(tx.error ?? new Error('Storage write was aborted'));
  });
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Audio is normally stored as a Blob; some browsers need the `{ data, type }` fallback form. Reads both. */
function asBlob(value: unknown): Blob | undefined {
  if (!value) return undefined;
  if (value instanceof Blob) return value;
  const v = value as { data?: unknown; type?: unknown };
  if (v.data instanceof ArrayBuffer) return new Blob([v.data], { type: typeof v.type === 'string' ? v.type : '' });
  return undefined;
}

/** Writes one audio blob in its own transaction. Tries a Blob first, then an ArrayBuffer copy (WebKit can refuse Blobs). */
async function putAudio(db: IDBDatabase, key: string, blob: Blob): Promise<boolean> {
  try {
    const tx = db.transaction(BLOB_STORE, 'readwrite');
    tx.objectStore(BLOB_STORE).put(blob, key);
    await done(tx);
    return true;
  } catch {
    try {
      const data = await blob.arrayBuffer();
      const tx = db.transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).put({ data, type: blob.type }, key);
      await done(tx);
      return true;
    } catch (err) {
      console.warn('Could not save one audio file:', key, err);
      return false;
    }
  }
}

/** Returns the saved workspace and its audio, or null if nothing is stored (or storage is unavailable). */
export async function loadWorkspace(): Promise<LoadedWorkspace | null> {
  let db: IDBDatabase;
  try {
    db = await openDb();
  } catch {
    return null;
  }
  try {
    const tx = db.transaction([META_STORE, BLOB_STORE], 'readonly');
    const workspace = (await request(tx.objectStore(META_STORE).get(WORKSPACE_KEY))) as StoredWorkspace | undefined;
    if (!workspace) return null;
    if (workspace.version !== SCHEMA_VERSION || !Array.isArray(workspace.sessions) || workspace.sessions.length === 0) {
      // Something is stored but we can't use it: keep its audio until the person decides.
      freezeBlobPruning();
      return null;
    }
    const blobStore = tx.objectStore(BLOB_STORE);
    const keys = (await request(blobStore.getAllKeys())) as string[];
    const blobs = new Map<string, Blob>();
    for (const key of keys) {
      const blob = asBlob(await request(blobStore.get(key)));
      if (blob) {
        blobs.set(key, blob);
        persistedBlobKeys.add(key);
      }
    }
    return { workspace, blobs };
  } catch (err) {
    console.warn('Could not read saved songs:', err);
    freezeBlobPruning();
    return null;
  } finally {
    db.close();
  }
}

/** Rebuilds live sessions and beat catalog (with fresh object URLs) from stored data. */
export function rehydrateSessions({ workspace, blobs }: LoadedWorkspace): {
  sessions: SongSession[];
  activeSessionId: string;
  beats: ImportedBeat[];
} {
  const beatUrlCache = new Map<string, ImportedBeat>();

  const rehydrateBeat = (storedBeat: StoredBeat | null | undefined): ImportedBeat | null => {
    if (!storedBeat) return null;
    const cached = beatUrlCache.get(storedBeat.id);
    if (cached) {
      // Preserve cached arrangement / grid metadata if either copy has it.
      if (!cached.arrangement && storedBeat.arrangement) {
        cached.arrangement = storedBeat.arrangement;
      }
      if (cached.gridOriginSec === undefined && storedBeat.gridOriginSec !== undefined) {
        cached.gridOriginSec = storedBeat.gridOriginSec;
      }
      if (cached.bpmConfidence === undefined && storedBeat.bpmConfidence !== undefined) {
        cached.bpmConfidence = storedBeat.bpmConfidence;
      }
      return cached;
    }
    const beatBlob = storedBeat.blobKey ? blobs.get(storedBeat.blobKey) : undefined;
    if (!beatBlob) return null;
    const { blobKey: _k, ...rest } = storedBeat;
    const beat: ImportedBeat = {
      ...rest,
      audioBlob: beatBlob,
      audioUrl: blobUrlRegistry.acquire(beatBlobKey(storedBeat.id), beatBlob),
    };
    beatUrlCache.set(beat.id, beat);
    return beat;
  };

  // Rehydrate catalog beats first so cached Vault arrangements and grid metadata win.
  const beatsMap = new Map<string, ImportedBeat>();
  for (const storedBeat of workspace.beats ?? []) {
    const hydrated = rehydrateBeat(storedBeat);
    if (hydrated) beatsMap.set(hydrated.id, hydrated);
  }

  const hydrate = (s: StoredSession): SongSession => {
    const beat = rehydrateBeat(s.importedBeat);
    if (beat && !beatsMap.has(beat.id)) {
      beatsMap.set(beat.id, beat);
    }
    return {
      ...s,
      importedBeat: beat,
      sections: s.sections.map(sec => ({
        ...sec,
        voiceNotes: sec.voiceNotes.map((t): Take => {
          const { blobKey, ...rest } = t;
          const blob = blobKey ? blobs.get(blobKey) : undefined;
          return blob ? { ...rest, audioBlob: blob, audioUrl: blobUrlRegistry.acquire(takeBlobKey(t.id), blob) } : rest;
        }),
      })),
    };
  };

  // One damaged song must not take the whole library down: restore the rest and keep the damaged one's audio.
  const sessions: SongSession[] = [];
  let skipped = 0;
  for (const stored of workspace.sessions) {
    try {
      sessions.push(hydrate(stored));
    } catch (err) {
      skipped += 1;
      console.warn('Skipped an unreadable song:', stored?.id, err);
    }
  }
  if (skipped > 0) freezeBlobPruning();
  if (sessions.length === 0) throw new Error('No readable songs in this backup or workspace.');

  const active = sessions.some(s => s.id === workspace.activeSessionId) ? workspace.activeSessionId : sessions[0].id;
  return { sessions, activeSessionId: active, beats: Array.from(beatsMap.values()) };
}

/** Converts live songs and beats into their stored shape, collecting every audio blob they reference. */
export function toStoredWorkspace(
  sessions: SongSession[],
  activeSessionId: string,
  beats: ImportedBeat[] = []
): { workspace: StoredWorkspace; referenced: Map<string, Blob> } {
  const referenced = new Map<string, Blob>();

  const toStoredBeat = (beat: ImportedBeat): StoredBeat => {
    const { audioUrl: _u, audioBlob, ...rest } = beat;
    const blobKey = audioBlob ? beatBlobKey(beat.id) : undefined;
    if (audioBlob && blobKey) referenced.set(blobKey, audioBlob);
    return { ...rest, blobKey };
  };

  const stored: StoredSession[] = sessions.map(s => {
    const importedBeat = s.importedBeat ? toStoredBeat(s.importedBeat) : null;
    return {
      ...s,
      importedBeat,
      sections: s.sections.map(sec => ({
        ...sec,
        voiceNotes: (sec.voiceNotes || []).map((t): StoredTake => {
          const { audioUrl: _u, audioBlob, ...rest } = t;
          const blobKey = audioBlob ? takeBlobKey(t.id) : undefined;
          if (audioBlob && blobKey) referenced.set(blobKey, audioBlob);
          return { ...rest, blobKey };
        }),
      })),
    };
  });

  const workspace: StoredWorkspace = {
    version: SCHEMA_VERSION,
    activeSessionId,
    sessions: stored,
    beats: beats.map(toStoredBeat),
    savedAt: Date.now(),
  };
  return { workspace, referenced };
}

/** Writes all songs and standalone beats. Audio blobs are only written when new; orphaned blobs are removed. */
export async function saveWorkspace(
  sessions: SongSession[],
  activeSessionId: string,
  beats: ImportedBeat[] = []
): Promise<void> {
  const { workspace, referenced } = toStoredWorkspace(sessions, activeSessionId, beats);

  const db = await openDb();
  try {
    const existingKeys = (await request(db.transaction(BLOB_STORE, 'readonly').objectStore(BLOB_STORE).getAllKeys())) as string[];

    // 1. Audio first, one file per transaction, so a file the browser refuses can't take the lyrics down with it.
    const failed: string[] = [];
    for (const [key, blob] of referenced) {
      if (persistedBlobKeys.has(key) && existingKeys.includes(key)) continue;
      if (await putAudio(db, key, blob)) persistedBlobKeys.add(key);
      else failed.push(key);
    }

    // 2. The songs and lyrics always get saved, even if some audio could not be.
    const metaTx = db.transaction(META_STORE, 'readwrite');
    metaTx.objectStore(META_STORE).put(workspace, WORKSPACE_KEY);
    await done(metaTx);

    // 3. Only now remove audio nothing refers to (and never while recovering from unreadable data).
    const doomed = keysToPrune(existingKeys, referenced, pruneFrozen);
    if (doomed.length) {
      try {
        const tx = db.transaction(BLOB_STORE, 'readwrite');
        for (const key of doomed) {
          tx.objectStore(BLOB_STORE).delete(key);
          persistedBlobKeys.delete(key);
        }
        await done(tx);
      } catch (err) {
        console.warn('Could not clean up old audio:', err); // harmless: tried again on the next save
      }
    }

    if (failed.length) throw new Error(`${failed.length} audio file(s) could not be saved`);
  } finally {
    db.close();
  }

  // Ask the browser once (on first save) not to evict this origin's storage under pressure.
  if (!persistRequested) {
    persistRequested = true;
    try { await navigator.storage?.persist?.(); } catch { /* best effort */ }
  }
}

export function hasAudioWipeMarker(): boolean {
  try {
    return Boolean(window.localStorage.getItem(WIPE_AUDIO_MARKER_KEY));
  } catch {
    return true; // If localStorage is blocked, avoid wiping user state repeatedly.
  }
}

export function markAudioWiped(): void {
  try {
    window.localStorage.setItem(WIPE_AUDIO_MARKER_KEY, 'true');
  } catch {
    // Storage blocked: non-fatal.
  }
}
