/**
 * The app's data -> bits. Ideas become one bit each; a song becomes one `song` bit
 * (title + about + lyrics) plus a `take` bit per transcribed take, linked by songId,
 * so a hum recorded inside "Porchlight" sits next to Porchlight in the web.
 */
import type { SongSession } from '../../types';
import { isIdeaSession, isSessionStarted, sessionTime, takeCount } from '../library';
import type { Bit } from './types';

function lyricsOf(s: SongSession): string {
    return s.sections.map(x => x.text?.trim() ?? '').filter(Boolean).join('\n');
}

export function bitsFromSessions(sessions: SongSession[]): Bit[] {
    const bits: Bit[] = [];
    for (const s of sessions) {
        if (!isSessionStarted(s)) continue;
        const createdAt = s.createdAt ?? sessionTime(s);
        const beatId = s.importedBeat?.id;
        const bpm = s.importedBeat?.bpm ?? s.bpm;
        const key = s.importedBeat?.key;
        const lyrics = lyricsOf(s);

        if (isIdeaSession(s)) {
            const transcripts = s.sections.flatMap(x => (x.voiceNotes ?? []).map(t => t.transcript?.trim() ?? '')).filter(Boolean);
            const firstTake = s.sections.flatMap(x => x.voiceNotes ?? [])[0];
            bits.push({
                id: s.id,
                kind: takeCount(s) > 0 && !lyrics ? 'take' : 'line',
                title: s.isCustomTitle ? s.title : undefined,
                text: [lyrics, ...transcripts].filter(Boolean).join('\n'),
                createdAt,
                beatId, bpm, key,
                durationSec: firstTake?.duration,
            });
            continue;
        }

        bits.push({
            id: s.id,
            kind: 'song',
            title: s.title,
            text: [s.about ?? '', lyrics].filter(Boolean).join('\n'),
            createdAt,
            beatId, bpm, key,
        });
        for (const section of s.sections) {
            for (const take of section.voiceNotes ?? []) {
                const text = take.transcript?.trim();
                if (!text) continue;
                bits.push({
                    id: `${s.id}:${take.id}`,
                    kind: 'take',
                    title: take.name,
                    text,
                    createdAt: take.createdAt ?? createdAt,
                    songId: s.id,
                    beatId: take.beatId ?? beatId,
                    bpm, key,
                    durationSec: take.duration,
                    section: section.type,
                });
            }
        }
    }
    return bits;
}
