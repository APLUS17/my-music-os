import type { SongSession, Take } from '../types';

/** Lyrics as plain text, one labelled block per section. Empty sections are skipped. */
export function lyricsText(session: Pick<SongSession, 'title' | 'sections'>): string {
  const title = session.title?.trim() || 'Untitled Track';
  const blocks = session.sections
    .map(sec => ({ label: sec.type.replace(/-/g, ' '), text: (sec.text || '').trim() }))
    .filter(b => b.text)
    .map(b => `[${b.label.charAt(0).toUpperCase()}${b.label.slice(1)}]\n${b.text}`);
  return blocks.length ? `${title}\n\n${blocks.join('\n\n')}` : title;
}

/** The newest take that still has audio, so sharing sends something a producer can play. */
export function latestTake(session: Pick<SongSession, 'sections'>): Take | null {
  let best: Take | null = null;
  for (const sec of session.sections) {
    for (const t of sec.voiceNotes ?? []) {
      if (!t.audioBlob) continue;
      if (!best || (t.createdAt ?? 0) >= (best.createdAt ?? 0)) best = t;
    }
  }
  return best;
}

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/** Opens the share sheet with lyrics (and the latest take as a file). Falls back to copying the lyrics. */
export async function shareSong(session: SongSession): Promise<ShareResult> {
  const text = lyricsText(session);
  const take = latestTake(session);
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  try {
    if (nav?.share) {
      if (take?.audioBlob) {
        const name = `${(session.title || 'LYRIQ take').replace(/[^\w\- ]+/g, '').trim() || 'LYRIQ take'}.wav`;
        const file = new File([take.audioBlob], name, { type: take.audioBlob.type || 'audio/wav' });
        if (nav.canShare?.({ files: [file] })) {
          await nav.share({ files: [file], text, title: session.title || 'LYRIQ' });
          return 'shared';
        }
      }
      await nav.share({ text, title: session.title || 'LYRIQ' });
      return 'shared';
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return 'cancelled';
  }
  try {
    await nav?.clipboard?.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
