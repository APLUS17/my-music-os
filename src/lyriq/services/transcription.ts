import { blobToTranscriptionWav, splitTranscriptionWav } from '../utils/audio';
import type { SttPhrase } from '../types';
import { fetchWithTimeout, readApiError } from './ai';

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export interface TakeTranscriptionHints {
  /** Exact take length, so the model keeps its timestamps inside the audio. */
  durationSec?: number;
  /** The singer's written lyrics for this section: used for spelling, never as a substitute for what was sung. */
  writtenLyrics?: string;
  /** True when the caller already supplies a 16 kHz mono WAV built from in-memory PCM. */
  isPreparedWav?: boolean;
}

/**
 * Timed, line-by-line transcription of a finished take. Phrase times are
 * seconds from the start of the audio and only approximate: callers line them
 * up with the vocal itself (see utils/lyricAlign).
 * Returns null when nothing intelligible was transcribed; throws ApiError when
 * the service is unavailable.
 */
export async function transcribeTakeBatch(
  blob: Blob,
  hints: TakeTranscriptionHints = {},
  signal?: AbortSignal
): Promise<SttPhrase[] | null> {
  if (signal?.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError');
  }
  const wav = hints.isPreparedWav ? blob : await blobToTranscriptionWav(blob);
  if (signal?.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError');
  }

  // Long takes are sent in ~100 s pieces (the host rejects bodies over 4.5 MB, ~2m20s of audio), two at a time.
  const pieces = splitTranscriptionWav(await wav.arrayBuffer());
  if (pieces.length === 1) {
    return transcribeWavPiece(wav, hints.durationSec, hints.writtenLyrics, signal);
  }

  const results: (SttPhrase[] | null)[] = new Array(pieces.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < pieces.length) {
      const idx = next++;
      const piece = pieces[idx];
      const pieceSec = (piece.wav.size - 44) / 2 / 16000;
      const phrases = await transcribeWavPiece(piece.wav, pieceSec, hints.writtenLyrics, signal);
      results[idx] = phrases
        ? phrases.map(p => ({ ...p, startSec: p.startSec + piece.startSec, endSec: p.endSec + piece.startSec }))
        : null;
    }
  };
  await Promise.all([worker(), worker()]);

  const merged = results.flatMap(r => r ?? []).sort((a, b) => a.startSec - b.startSec);
  return merged.length > 0 ? merged : null;
}

async function transcribeWavPiece(
  wav: Blob,
  durationSec: number | undefined,
  writtenLyrics: string | undefined,
  signal?: AbortSignal
): Promise<SttPhrase[] | null> {
  const headers: Record<string, string> = {
    'Content-Type': 'audio/wav',
  };
  if (durationSec !== undefined && Number.isFinite(durationSec)) {
    headers['X-Audio-Duration-Sec'] = String(durationSec);
  }
  const trimmedLyrics = writtenLyrics?.trim();
  if (trimmedLyrics) {
    headers['X-Written-Lyrics-B64'] = encodeUtf8Base64(writtenLyrics!.slice(0, 4000));
  }

  const sentAt = performance.now();
  const res = await fetchWithTimeout(
    '/api/transcribe-audio',
    {
      method: 'POST',
      headers,
      body: wav,
    },
    65_000,
    signal
  );
  if (!res.ok) throw await readApiError(res);

  const data = (await res.json()) as { lines?: unknown };
  // Latency breadcrumb for launch testing: total round trip vs time spent at Groq.
  console.info(
    `[lyriq] transcription ${Math.round(performance.now() - sentAt)} ms total, ${res.headers.get('Server-Timing') ?? 'groq n/a'}, ${Math.round(wav.size / 1024)} KB, ${hints.durationSec?.toFixed(1) ?? '?'} s take`
  );
  if (!Array.isArray(data.lines)) return null;

  const phrases: SttPhrase[] = [];
  for (const raw of data.lines) {
    const l = raw as { text?: unknown; startSec?: unknown; endSec?: unknown } | null;
    if (!l || typeof l.text !== 'string' || !l.text.trim()) continue;
    const start = Number(l.startSec);
    const end = Number(l.endSec);
    if (!Number.isFinite(start)) continue;
    phrases.push({
      text: l.text.trim(),
      startSec: Math.max(0, start),
      endSec: Number.isFinite(end) && end > start ? end : start + 2,
    });
  }
  return phrases.length > 0 ? phrases : null;
}
