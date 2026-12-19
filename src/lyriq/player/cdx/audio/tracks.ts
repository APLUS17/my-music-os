/**
 * The deck's queue. The ported CDX-2089 scenes read this list directly, so it is
 * one shared, mutable array: `setQueue` replaces its contents in place.
 */
export interface TrackDef {
  id: string
  title: string
  artist: string
  genre: string
  bpm: number
  /** Object URL of the audio (a beat or a take from the local library). */
  file: string
  /** Cover image URL (data URL generated from the song). */
  art: string
  accent: number
  /** Seconds, when known. MediaRecorder takes report Infinity, so the library's value wins. */
  duration?: number
}

export const TRACKS: TrackDef[] = []

export function setQueue(list: TrackDef[]) {
  TRACKS.splice(0, TRACKS.length, ...list)
}

export const fmtTime = (s: number | undefined) => {
  if (s === undefined || !isFinite(s) || s < 0) return '--:--'
  const m = Math.floor(s / 60)
  const ss = Math.floor(s % 60)
  return `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
}
