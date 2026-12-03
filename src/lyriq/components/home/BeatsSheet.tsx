import { Loader2, Music2, Upload } from 'lucide-react';
import type { ImportedBeat } from '../../types';
import BottomSheet, { sheetRow } from './BottomSheet';

interface BeatsSheetProps {
  open: boolean;
  beats: ImportedBeat[];
  isImporting?: boolean;
  onClose: () => void;
  onPick: (beat: ImportedBeat) => void;
  onImport: () => void;
}

function beatLine(beat: ImportedBeat): string {
  const parts: string[] = [];
  if (beat.bpm) parts.push(`${Math.round(beat.bpm)} BPM`);
  if (beat.key) parts.push(beat.key);
  if (beat.isStarter) parts.push('starter');
  return parts.join(' · ');
}

/** Pick a beat to start a song on, or bring your own. */
export default function BeatsSheet({
  open,
  beats,
  isImporting = false,
  onClose,
  onPick,
  onImport,
}: BeatsSheetProps) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Start from a beat">
      <div className="py-1">
        <button
          type="button"
          className={sheetRow}
          disabled={isImporting}
          onClick={onImport}
        >
          {isImporting ? (
            <Loader2 className="h-4 w-4 animate-spin text-[var(--lq-muted)]" />
          ) : (
            <Upload className="h-4 w-4 text-[var(--lq-muted)]" />
          )}
          Import your own beat
        </button>
        <div className="my-1 h-px bg-[var(--lq-keyline)]" />
        {beats.length === 0 ? (
          <p className="px-3 py-4 text-sm text-[var(--lq-muted)]">
            No beats yet. Import one to begin.
          </p>
        ) : (
          beats.map((beat) => (
            <button
              key={beat.id}
              type="button"
              className={sheetRow}
              onClick={() => onPick(beat)}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[rgb(var(--lq-ink-rgb)/0.08)]">
                <Music2 className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium">{beat.name}</span>
                <span className="block truncate text-xs text-[var(--lq-muted)]">
                  {beatLine(beat)}
                </span>
              </span>
            </button>
          ))
        )}
      </div>
    </BottomSheet>
  );
}
