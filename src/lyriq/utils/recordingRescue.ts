/**
 * Crash safety for a take in progress.
 *
 * While recording, raw audio is copied to a small separate IndexedDB every few
 * seconds. A clean stop clears it. If the tab crashes, the phone locks up or the
 * browser reloads mid-take, the next launch finds the leftover audio and the app
 * offers it back as a take. At most the last few seconds are lost.
 */

const DB_NAME = 'lyriq-rescue';
const STORE = 'chunks';
const META_KEY = 'meta';
const FLUSH_SEC = 3;

export interface RescueMeta {
  sectionId: string;
  startSec: number;
  sampleRate: number;
  startedAt: number;
}

let pending: Float32Array[] = [];
let pendingSamples = 0;
let meta: RescueMeta | null = null;
let seq = 0;
let writing: Promise<void> = Promise.resolve();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function write(fn: (store: IDBObjectStore) => void): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Begins a fresh rescue copy for a take that is about to be recorded. */
export function beginRescue(info: Omit<RescueMeta, 'sampleRate' | 'startedAt'>): void {
  pending = [];
  pendingSamples = 0;
  seq = 0;
  meta = { ...info, sampleRate: 0, startedAt: Date.now() };
  writing = writing.then(() => write(s => s.clear())).catch(() => {});
}

function flush(): void {
  if (!meta || pending.length === 0) return;
  const merged = new Float32Array(pendingSamples);
  let o = 0;
  for (const c of pending) { merged.set(c, o); o += c.length; }
  pending = [];
  pendingSamples = 0;
  const key = `c${String(seq++).padStart(8, '0')}`;
  const snapshot = meta;
  writing = writing
    .then(() => write(s => { s.put(merged, key); s.put(snapshot, META_KEY); }))
    .catch(() => { /* rescue is best effort; never disturb recording */ });
}

/** Called for every captured chunk. Cheap: copies and writes only every few seconds. */
export function pushRescueChunk(chunk: Float32Array, sampleRate: number): void {
  if (!meta) return;
  if (!meta.sampleRate) meta = { ...meta, sampleRate };
  pending.push(chunk.slice());
  pendingSamples += chunk.length;
  if (pendingSamples >= sampleRate * FLUSH_SEC) flush();
}

/** Drops the rescue copy after the take has been saved (or deliberately discarded). */
export function clearRescue(): void {
  meta = null;
  pending = [];
  pendingSamples = 0;
  writing = writing.then(() => write(s => s.clear())).catch(() => {});
}

/** Reads whatever a previous, unfinished recording left behind. Returns null when there is nothing usable. */
export async function readRescue(): Promise<{ meta: RescueMeta; pcm: Float32Array } | null> {
  let db: IDBDatabase;
  try { db = await openDb(); } catch { return null; }
  try {
    const store = db.transaction(STORE, 'readonly').objectStore(STORE);
    const keys = await new Promise<IDBValidKey[]>((res, rej) => { const r = store.getAllKeys(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const m = await new Promise<RescueMeta | undefined>((res, rej) => { const r = store.get(META_KEY); r.onsuccess = () => res(r.result as RescueMeta | undefined); r.onerror = () => rej(r.error); });
    const chunkKeys = keys.filter(k => k !== META_KEY).map(String).sort();
    if (!m || !m.sampleRate || chunkKeys.length === 0) return null;
    const parts: Float32Array[] = [];
    let total = 0;
    for (const k of chunkKeys) {
      const part = await new Promise<Float32Array | undefined>((res, rej) => { const r = store.get(k); r.onsuccess = () => res(r.result as Float32Array | undefined); r.onerror = () => rej(r.error); });
      if (part) { parts.push(part); total += part.length; }
    }
    if (total / m.sampleRate < 1) return null;
    const pcm = new Float32Array(total);
    let o = 0;
    for (const p of parts) { pcm.set(p, o); o += p.length; }
    return { meta: m, pcm };
  } catch {
    return null;
  } finally {
    db.close();
  }
}
