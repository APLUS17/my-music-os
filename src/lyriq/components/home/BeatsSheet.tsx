import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Loader2, Play, Square, Upload } from 'lucide-react';
import type { ImportedBeat } from '../../types';
import BottomSheet from './BottomSheet';

interface BeatsSheetProps {
  open: boolean;
  beats: ImportedBeat[];
  isImporting?: boolean;
  onClose: () => void;
  onPick: (beat: ImportedBeat) => void;
  onImport: () => void;
}

/** Shortens raw producer filenames ("LS.s203 - 158 C Major (@loopscope)") into a crisp list label. */
export function shortBeatTitle(name: string): string {
  const noExt = name.replace(/\.[a-z0-9]{2,5}$/i, '').trim();
  // Strip trailing parenthetical producer tags like "(@loopscope)" or "(prod. xyz)"
  let clean = noExt.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s*\[[^\]]*\]\s*/g, ' ');
  // If separated by " - " and the right side looks like BPM/key metadata, keep the left title
  const parts = clean.split(/\s+[-–—]\s+/);
  if (parts.length > 1 && /\b(\d{2,3}\s*(?:bpm)?|[A-G][#b]?\s*(?:maj|major|min|minor|m)?)\b/i.test(parts.slice(1).join(' '))) {
    clean = parts[0];
  }
  clean = clean.replace(/[_\s]+/g, ' ').trim();
  return clean || noExt || 'Beat';
}

/** Compact musical subtitle ("158 · C Maj" or "128 BPM"). */
export function compactBeatMeta(bpm?: number, key?: string, isStarter?: boolean): string {
  const parts: string[] = [];
  if (bpm) parts.push(`${Math.round(bpm)} BPM`);
  if (key) {
    const shortKey = key.replace(/\bMajor\b/i, 'Maj').replace(/\bMinor\b/i, 'Min');
    parts.push(shortKey);
  }
  if (isStarter && parts.length === 0) parts.push('Starter');
  return parts.join(' · ');
}

/** Pick a beat to start a song on, previewing inline or uploading a new audio file. */
export default function BeatsSheet({
  open,
  beats,
  isImporting = false,
  onClose,
  onPick,
  onImport,
}: BeatsSheetProps) {
  const [previewId, setPreviewId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.removeAttribute('src');
      audioRef.current = null;
    }
    setPreviewId(null);
  };

  useEffect(() => {
    if (!open) stopPreview();
    return () => stopPreview();
  }, [open]);

  const togglePreview = (beat: ImportedBeat) => {
    if (!beat.audioUrl) return;
    if (previewId === beat.id) {
      stopPreview();
      return;
    }
    stopPreview();
    const el = new Audio(beat.audioUrl);
    audioRef.current = el;
    el.onended = () => setPreviewId(null);
    el.play()
      .then(() => setPreviewId(beat.id))
      .catch(() => setPreviewId(null));
  };

  const handleClose = () => {
    stopPreview();
    onClose();
  };

  return (
    <BottomSheet open={open} onClose={handleClose} title="Pick a Beat">
      <div className="py-1 space-y-2">
        <button
          type="button"
          disabled={isImporting}
          onClick={() => {
            stopPreview();
            onImport();
          }}
          className="w-full min-h-[48px] px-4 rounded-2xl border border-dashed border-[var(--lq-keyline)] bg-white/[0.03] hover:bg-white/[0.07] flex items-center justify-center gap-2.5 text-sm font-medium text-[var(--lq-ink)] transition-colors cursor-pointer disabled:opacity-50"
        >
          {isImporting ? (
            <Loader2 className="h-4 w-4 animate-spin text-[var(--lq-muted)]" />
          ) : (
            <Upload className="h-4 w-4 text-[var(--lq-muted)]" />
          )}
          <span>{isImporting ? 'Importing beat…' : 'Upload Audio File'}</span>
        </button>

        {beats.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-[var(--lq-muted)]">
            No beats yet. Upload an MP3, WAV, or M4A to start.
          </p>
        ) : (
          <div className="divide-y divide-[var(--lq-keyline)] rounded-2xl border border-[var(--lq-keyline)] overflow-hidden bg-black/15">
            {beats.map((beat, i) => {
              const isPlaying = previewId === beat.id;
              const sub = compactBeatMeta(beat.bpm, beat.key, beat.isStarter);
              return (
                <div
                  key={beat.id}
                  className="flex items-center gap-2.5 px-3 py-2.5"
                >
                  <button
                    type="button"
                    disabled={!beat.audioUrl}
                    onClick={() => togglePreview(beat)}
                    aria-label={isPlaying ? `Stop ${beat.name}` : `Preview ${beat.name}`}
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer disabled:opacity-35 ${
                      isPlaying
                        ? 'bg-[#E25845] text-white'
                        : 'bg-[rgb(var(--lq-ink-rgb)/0.08)] text-[var(--lq-ink)] hover:bg-[rgb(var(--lq-ink-rgb)/0.14)]'
                    }`}
                  >
                    {isPlaying ? (
                      <Square className="h-3.5 w-3.5 fill-current" />
                    ) : (
                      <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[var(--lq-ink)]">
                      {shortBeatTitle(beat.name)}
                    </p>
                    {sub ? (
                      <p className="truncate text-xs tabular-nums text-[var(--lq-muted)]">
                        {sub}
                      </p>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    data-guide={i === 0 ? 'use-beat' : undefined}
                    onClick={() => {
                      stopPreview();
                      onPick(beat);
                    }}
                    className="min-h-[36px] shrink-0 px-3 rounded-full bg-[rgb(var(--lq-ink-rgb)/0.09)] hover:bg-[rgb(var(--lq-ink-rgb)/0.16)] text-xs font-semibold text-[var(--lq-ink)] inline-flex items-center gap-1 transition-[background-color,color] duration-150 cursor-pointer"
                  >
                    <span>Use Beat</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
