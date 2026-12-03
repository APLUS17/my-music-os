import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Loader2, Pause, Play, Plus } from 'lucide-react';
import type { ImportedBeat } from '../../types';
import { formatDuration } from '../../utils/library';

interface BeatsScreenProps {
  beats: ImportedBeat[];
  isImporting?: boolean;
  onBack: () => void;
  onImport: () => void;
  onStartSong: (beat: ImportedBeat) => void;
}

function beatLine(beat: ImportedBeat): string {
  const parts: string[] = [];
  if (beat.bpm) parts.push(`${Math.round(beat.bpm)} BPM`);
  if (beat.key) parts.push(beat.key);
  if (beat.duration) parts.push(formatDuration(Math.round(beat.duration)));
  if (beat.isStarter) parts.push('starter');
  return parts.join(' · ');
}

/** The audio page: every uploaded beat, with a play button and a way to start a song on it. */
export default function BeatsScreen({
  beats,
  isImporting = false,
  onBack,
  onImport,
  onStartSong,
}: BeatsScreenProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);

  useEffect(
    () => () => {
      audioRef.current?.pause();
      audioRef.current = null;
    },
    [],
  );

  const toggle = (beat: ImportedBeat) => {
    if (playingId === beat.id) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }
    audioRef.current?.pause();
    const audio = new Audio(beat.audioUrl);
    audio.onended = () => setPlayingId(null);
    audioRef.current = audio;
    setPlayingId(beat.id);
    audio.play().catch(() => setPlayingId(null));
  };

  return (
    <div className="relative h-svh w-full overflow-y-auto bg-[var(--lq-bg)] text-[var(--lq-ink)]">
      <header className="sticky top-0 z-20 flex items-center gap-1 bg-[var(--lq-bg)] px-2 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to home"
          className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--lq-ink)] cursor-pointer"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1
          className="text-xl font-semibold"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Beats
        </h1>
        <span className="ml-auto pr-3 text-sm text-[var(--lq-muted)]">
          {beats.length === 1 ? '1 beat' : `${beats.length} beats`}
        </span>
      </header>

      {beats.length === 0 ? (
        <div className="mx-auto mt-16 max-w-xs px-6 text-center">
          <p
            className="text-lg font-semibold"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            No beats yet
          </p>
          <p className="mt-1 text-sm text-[var(--lq-muted)]">
            Import a beat and it lives here, ready to write on.
          </p>
        </div>
      ) : (
        <ul className="space-y-2 px-4 pb-32">
          {beats.map((beat) => {
            const playing = playingId === beat.id;
            return (
              <li
                key={beat.id}
                className="flex items-center gap-3 rounded-2xl bg-[var(--lq-surface)] p-3"
              >
                <button
                  type="button"
                  onClick={() => toggle(beat)}
                  aria-label={`${playing ? 'Pause' : 'Play'} ${beat.name}`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--lq-cta)] text-[var(--lq-on-cta)] cursor-pointer"
                >
                  {playing ? (
                    <Pause className="h-4 w-4" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{beat.name}</p>
                  <p className="truncate text-xs text-[var(--lq-muted)]">
                    {beatLine(beat)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    audioRef.current?.pause();
                    onStartSong(beat);
                  }}
                  className="shrink-0 rounded-full border border-[var(--lq-keyline)] px-3 py-2 text-xs font-semibold cursor-pointer"
                >
                  Write on it
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <button
        type="button"
        onClick={onImport}
        disabled={isImporting}
        className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-1/2 z-30 flex min-h-[48px] -translate-x-1/2 items-center gap-2 rounded-full bg-[var(--lq-cta)] px-6 text-sm font-semibold text-[var(--lq-on-cta)] shadow-lg cursor-pointer"
      >
        {isImporting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Plus className="h-4 w-4" />
        )}
        Import a beat
      </button>
    </div>
  );
}
