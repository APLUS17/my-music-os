import { useState } from 'react';
import type { SongSession, SongStage } from '../../types';
import {
  ABOUT_MAX_LENGTH,
  STAGE_OPTIONS,
  takeCount,
} from '../../utils/library';
import BottomSheet, { primaryBtn } from './BottomSheet';
import { accentFor, coverGradient, initialOf } from './cover';

export interface SongInfoPatch {
  title: string;
  stage: SongStage | undefined;
  about: string;
}

interface SongInfoSheetProps {
  song: SongSession | null;
  onClose: () => void;
  onSave: (id: string, patch: SongInfoPatch) => void;
}

const fieldClass =
  'w-full rounded-xl border border-[var(--lq-keyline)] bg-[var(--lq-bg)] px-3 text-base text-[var(--lq-ink)] outline-none focus:border-[var(--lq-accent)]';

/** Title, where the song stands, and what it's about. Optional, saved on demand. */
export default function SongInfoSheet({
  song,
  onClose,
  onSave,
}: SongInfoSheetProps) {
  return (
    <BottomSheet open={song !== null} onClose={onClose} title="Song info">
      {/* Keyed by id so the form resets for each song. */}
      {song ? (
        <Form key={song.id} song={song} onSave={onSave} onClose={onClose} />
      ) : null}
    </BottomSheet>
  );
}

function Form({
  song,
  onSave,
  onClose,
}: {
  song: SongSession;
  onSave: SongInfoSheetProps['onSave'];
  onClose: () => void;
}) {
  const [title, setTitle] = useState(
    song.title === 'Untitled Track' ? '' : song.title,
  );
  const [stage, setStage] = useState<SongStage | 'unset'>(
    song.stage ?? 'unset',
  );
  const [about, setAbout] = useState(song.about ?? '');
  const takes = takeCount(song);

  return (
    <form
      className="space-y-4 px-3 pt-2 pb-1"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(song.id, {
          title,
          stage: stage === 'unset' ? undefined : stage,
          about,
        });
        onClose();
      }}
    >
      <div className="flex items-center gap-3">
        <div
          aria-hidden="true"
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-2xl font-semibold text-[rgb(245_245_247/0.85)]"
          style={{
            background: coverGradient(accentFor(song.id, song.coverAccent)),
          }}
        >
          {initialOf(title || song.title)}
        </div>
        <div className="min-w-0 flex-1">
          <label htmlFor="song-info-title" className="sr-only">
            Song title
          </label>
          <input
            id="song-info-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Untitled Track"
            className={`${fieldClass} min-h-[44px]`}
          />
          <p className="mt-1 truncate px-1 text-xs text-[var(--lq-muted)]">
            {song.importedBeat ? song.importedBeat.name : 'No beat'} · {takes}{' '}
            {takes === 1 ? 'take' : 'takes'}
          </p>
        </div>
      </div>

      <div>
        <label
          htmlFor="song-info-stage"
          className="mb-1 block text-xs font-medium text-[var(--lq-muted)]"
        >
          Where it stands
        </label>
        <select
          id="song-info-stage"
          value={stage}
          onChange={(e) => setStage(e.target.value as SongStage | 'unset')}
          className={`${fieldClass} min-h-[44px]`}
        >
          {STAGE_OPTIONS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor="song-info-about"
          className="mb-1 block text-xs font-medium text-[var(--lq-muted)]"
        >
          What it's about <span className="font-normal">(optional)</span>
        </label>
        <textarea
          id="song-info-about"
          value={about}
          onChange={(e) => setAbout(e.target.value.slice(0, ABOUT_MAX_LENGTH))}
          rows={4}
          placeholder="A line or two: the feeling, the story, who it's for."
          className={`${fieldClass} py-2.5`}
        />
        <p className="mt-1 text-right text-[11px] text-[var(--lq-muted)]">
          {about.length}/{ABOUT_MAX_LENGTH}
        </p>
      </div>

      <button type="submit" className={`${primaryBtn} w-full`}>
        Save
      </button>
    </form>
  );
}
