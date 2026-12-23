/**
 * Everything the artist has kept, as home items: each one is a Bit for the engine plus the
 * pieces the home needs to show and play it (the song, the take, the beat).
 *
 * - An idea with words: Lyrics (or Ideas, when it reads like a song idea). Typed.
 * - An idea that is only a take: Recordings. Recorded.
 * - A song: Songs and beats. File when it has a beat, else Typed.
 * - Every take inside a song: Recordings, linked to its song. Recorded.
 * - A library beat no song uses yet: Songs and beats. File.
 * Inspo and Link have no storage yet, so they never appear (the home shows empty states).
 */
import type { ImportedBeat, SongSession, Take } from '../../types';
import { isIdeaSession, isSessionStarted, sessionTime } from '../library';
import { looksLikeConcept, typeOfBit, type ItemType } from './display';
import type { Bit } from './types';

export interface LibraryItem {
    bit: Bit;
    type: ItemType;
    /** The session this opens in the editor (the song for a take inside a song). */
    sessionId?: string;
    session?: SongSession;
    take?: Take;
    beat?: ImportedBeat;
    pinned?: boolean;
}

function lyricsOf(s: SongSession): string {
    return s.sections.map(x => x.text?.trim() ?? '').filter(Boolean).join('\n');
}

function takesOf(s: SongSession): { take: Take; section: string }[] {
    return s.sections.flatMap(x => (x.voiceNotes ?? []).filter(t => t.hasRecorded !== false).map(take => ({ take, section: x.type })));
}

/** "trap_beat_140bpm_final.wav" -> "trap beat 140bpm final". */
export function cleanBeatName(name: string): string {
    return name.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Beat';
}

function item(bit: Bit, rest: Omit<LibraryItem, 'bit' | 'type'>): LibraryItem {
    return { bit, type: typeOfBit(bit), ...rest };
}

export function itemsFromLibrary(sessions: SongSession[], beats: ImportedBeat[] = []): LibraryItem[] {
    const out: LibraryItem[] = [];
    const usedBeatIds = new Set<string>();

    for (const s of sessions) {
        if (s.importedBeat?.id) usedBeatIds.add(s.importedBeat.id);
        if (!isSessionStarted(s)) continue;
        const createdAt = s.createdAt ?? sessionTime(s);
        const beatId = s.importedBeat?.id;
        const bpm = s.importedBeat?.bpm ?? (s.importedBeat ? s.bpm : undefined);
        const key = s.importedBeat?.key;
        const lyrics = lyricsOf(s);
        const takes = takesOf(s);

        if (isIdeaSession(s)) {
            const first = takes[0]?.take;
            const transcripts = takes.map(t => t.take.transcript?.trim() ?? '').filter(Boolean);
            const kind: Bit['kind'] = !lyrics && first ? 'take' : looksLikeConcept(lyrics) ? 'concept' : !lyrics && s.importedBeat ? 'beat' : 'line';
            out.push(item({
                id: s.id,
                kind,
                source: kind === 'take' ? 'recorded' : kind === 'beat' ? 'file' : 'typed',
                title: s.isCustomTitle ? s.title : undefined,
                text: [lyrics, ...transcripts].filter(Boolean).join('\n'),
                createdAt,
                beatId, bpm, key,
                durationSec: first?.duration,
            }, { sessionId: s.id, session: s, take: kind === 'take' ? first : undefined, beat: s.importedBeat ?? undefined, pinned: s.isFavorite }));
            continue;
        }

        out.push(item({
            id: s.id,
            kind: 'song',
            source: s.importedBeat ? 'file' : 'typed',
            title: s.title,
            text: [s.about ?? '', lyrics].filter(Boolean).join('\n'),
            createdAt,
            beatId, bpm, key,
        }, { sessionId: s.id, session: s, beat: s.importedBeat ?? undefined, pinned: s.isFavorite }));

        for (const { take, section } of takes) {
            out.push(item({
                id: `${s.id}:${take.id}`,
                kind: 'take',
                source: 'recorded',
                title: take.name,
                text: take.transcript?.trim() ?? '',
                createdAt: take.createdAt ?? createdAt,
                songId: s.id,
                beatId: take.beatId ?? beatId,
                bpm, key,
                durationSec: take.duration,
                section,
            }, { sessionId: s.id, session: s, take }));
        }
    }

    for (const b of beats) {
        if (usedBeatIds.has(b.id) || b.isStarter) continue;
        out.push(item({
            id: `beat:${b.id}`,
            kind: 'beat',
            source: 'file',
            title: cleanBeatName(b.name),
            text: '',
            createdAt: b.createdAt ?? 0,
            beatId: b.id,
            bpm: b.bpm,
            key: b.key,
            durationSec: b.duration,
        }, { beat: b, pinned: b.isFavorite }));
    }
    return out;
}
