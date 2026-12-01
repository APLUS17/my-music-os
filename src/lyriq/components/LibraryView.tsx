import { useCallback, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Disc3,
  Heart,
  Loader2,
  Music2,
  PenLine,
  Plus,
  Settings2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  HeroCarousel,
  type HeroCarouselItem,
} from '@/components/ui/hero-carousel';
import type { ImportedBeat, SongSession } from '../types';
import LookSettingsSheet from './LookSettingsSheet';

/** Optional public feedback link (form, email, Discord). Hidden when unset. */
const FEEDBACK_URL = process.env.NEXT_PUBLIC_FEEDBACK_URL || '';
const DEVICE_NOTE = 'Songs and beats are saved on this device only.';

export type LibraryTab = 'songs' | 'beats';
type LibraryFilter = 'all' | 'songs' | 'beats';

export interface LibraryViewProps {
  sessions: SongSession[];
  activeSessionId: string;
  beats: ImportedBeat[];
  onCloseLibrary: () => void;
  onSelectSession: (id: string) => void;
  onCreateSession: () => void;
  onDeleteSession: (id: string) => void;
  onRenameSession?: (id: string, title: string) => void;
  onToggleFavoriteSession?: (id: string) => void;
  onImportBeatFiles: (files: FileList | File[]) => Promise<void>;
  onDeleteBeat: (beatId: string) => void;
  onRenameBeat?: (beatId: string, newName: string) => void;
  onToggleFavoriteBeat?: (beatId: string) => void;
  onUseBeatInCurrentSong: (beat: ImportedBeat) => void;
  onCreateSongWithBeat: (beat: ImportedBeat) => void;
  isImportingBeat?: boolean;
}

const BEAT_PREFIX = 'beat:';

// Curated dark studio, vinyl, synth, and moody atmospheric cover art from Unsplash
const COVER_ART_POOL = [
  'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1511379938547-c1f69419868d?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1571330735066-03aaa9429d89?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1459749411175-04bf5292ceea?auto=format&fit=crop&w=900&q=80',
  'https://images.unsplash.com/photo-1516280440614-37939bbacd81?auto=format&fit=crop&w=900&q=80',
];

// Accents the hero backdrop grades to, picked per song so each swipe swings the color.
// A song's own `coverAccent` wins when it has one.
const ACCENT_POOL = [
  '#7b61ff',
  '#ff4114',
  '#00c8ff',
  '#e5231b',
  '#2f7bff',
  '#ff2f9c',
  '#4356c8',
  '#14a37f',
  '#ff9f1c',
  '#ff3b6b',
];

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function getCoverForId(id: string): string {
  return COVER_ART_POOL[hashString(id) % COVER_ART_POOL.length];
}

function getAccentForId(id: string): string {
  return ACCENT_POOL[hashString(`${id}:accent`) % ACCENT_POOL.length];
}

/** "SAT NOV 15", like the hero's date label. */
function formatShortDate(ms: number | undefined): string | undefined {
  if (!ms || !Number.isFinite(ms)) return undefined;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return undefined;
  return d
    .toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
    .replace(/,/g, '')
    .toUpperCase();
}

function sessionTimestamp(session: SongSession): number | undefined {
  if (session.updatedAtTimestamp) return session.updatedAtTimestamp;
  const parsed = Date.parse(session.updatedAt);
  if (Number.isFinite(parsed)) return parsed;
  return session.createdAt;
}

/** Break a title into two balanced lines for the editorial headline. */
function headlineFor(title: string): string {
  const words = title.trim().split(/\s+/);
  if (words.length < 2 || title.length < 9) return title;
  let best = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ').length;
    const b = words.slice(i).join(' ').length;
    const diff = Math.abs(a - b);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return `${words.slice(0, best).join(' ')}\n${words.slice(best).join(' ')}`;
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function getFirstLyricLine(session: SongSession): string | undefined {
  for (const section of session.sections) {
    const rawLines = (section.text || '').split(/\r?\n/);
    for (const raw of rawLines) {
      const trimmed = raw.trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
  }
  return undefined;
}

/** Returns true once a song has a custom title, lyrics, a recorded take, or an attached beat. */
function isSessionStarted(session: SongSession): boolean {
  if (
    session.isCustomTitle &&
    session.title?.trim() &&
    session.title.trim() !== 'Untitled Track'
  ) {
    return true;
  }
  if (session.importedBeat) return true;
  return session.sections.some(
    (s) =>
      (s.text && s.text.trim().length > 0) ||
      (s.voiceNotes && s.voiceNotes.length > 0),
  );
}

interface LibrarySlide extends HeroCarouselItem {
  id: string;
  kind: 'song' | 'beat';
  /** Plain title, for the menu and labels (the slide title may hold a line break). */
  name: string;
  isFavorite?: boolean;
}

export default function LibraryView({
  sessions,
  activeSessionId,
  beats,
  onCloseLibrary,
  onSelectSession,
  onCreateSession,
  onDeleteSession,
  onRenameSession,
  onToggleFavoriteSession,
  onImportBeatFiles,
  onDeleteBeat,
  onRenameBeat,
  onUseBeatInCurrentSong,
  onCreateSongWithBeat,
  isImportingBeat = false,
}: LibraryViewProps) {
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const beatInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);

  const startedSessions = useMemo(
    () => sessions.filter(isSessionStarted),
    [sessions],
  );

  const beatByKey = useMemo(() => {
    const map = new Map<string, ImportedBeat>();
    for (const beat of beats) {
      map.set(`${BEAT_PREFIX}${beat.id}`, beat);
    }
    return map;
  }, [beats]);

  const items = useMemo<LibrarySlide[]>(() => {
    const songItems: LibrarySlide[] = startedSessions.map((session) => {
      const name = session.title?.trim() || 'Untitled Track';
      const meta: string[] = [];
      const date = formatShortDate(sessionTimestamp(session));
      if (date) meta.push(date);
      const sectionCount = session.sections.length;
      if (sectionCount > 0) {
        meta.push(`${sectionCount} ${sectionCount === 1 ? 'SECTION' : 'SECTIONS'}`);
      }
      if (session.importedBeat?.duration) {
        meta.push(formatDuration(session.importedBeat.duration));
      } else if (session.bpm) {
        meta.push(`${session.bpm} BPM`);
      }

      const firstLine = getFirstLyricLine(session);
      const credit = firstLine
        ? `“${truncate(firstLine, 34)}”`
        : session.importedBeat?.name
          ? `ON ${truncate(session.importedBeat.name, 28)}`
          : 'BY YOU.';

      return {
        id: session.id,
        kind: 'song',
        name,
        title: headlineFor(name),
        image: getCoverForId(session.id),
        credit,
        meta,
        accent: session.coverAccent || getAccentForId(session.id),
        isFavorite: session.isFavorite,
      };
    });

    const beatItems: LibrarySlide[] = beats.map((beat) => {
      const key = `${BEAT_PREFIX}${beat.id}`;
      const name = beat.name?.trim() || 'Untitled Beat';
      const meta: string[] = [];
      if (beat.bpm) meta.push(`${Math.round(beat.bpm)} BPM`);
      if (beat.key) meta.push(beat.key);
      if (beat.duration > 0) meta.push(formatDuration(beat.duration));
      return {
        id: key,
        kind: 'beat',
        name,
        title: headlineFor(name),
        image: getCoverForId(key),
        credit: 'BEAT.',
        meta,
        accent: getAccentForId(key),
      };
    });

    if (filter === 'songs') return songItems;
    if (filter === 'beats') return beatItems;
    return [...songItems, ...beatItems];
  }, [startedSessions, beats, filter]);

  // Focus the song you came from; otherwise the newest first slide.
  const [index, setIndex] = useState(() => {
    const at = items.findIndex((it) => it.id === activeSessionId);
    return at >= 0 ? at : 0;
  });
  const focusedIndex = Math.min(index, Math.max(0, items.length - 1));
  const focused = items[focusedIndex];
  const focusedBeat = focused ? beatByKey.get(focused.id) : undefined;

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    setRenaming(null);
    setConfirmDelete(false);
  }, []);

  const handleStartSong = useCallback(() => {
    // Reuse an existing untouched blank draft instead of creating a duplicate
    const blankDraft = sessions.find((s) => !isSessionStarted(s));
    if (blankDraft) {
      onSelectSession(blankDraft.id);
      return;
    }
    onCreateSession();
  }, [sessions, onSelectSession, onCreateSession]);

  const openSlide = useCallback(
    (slide: LibrarySlide | undefined) => {
      if (!slide) return;
      const beat = beatByKey.get(slide.id);
      if (beat) {
        onUseBeatInCurrentSong(beat);
        return;
      }
      onSelectSession(slide.id);
    },
    [beatByKey, onSelectSession, onUseBeatInCurrentSong],
  );

  const handleRename = (value: string) => {
    if (!focused) return;
    const trimmed = value.trim();
    if (focusedBeat) {
      if (trimmed) onRenameBeat?.(focusedBeat.id, trimmed);
    } else {
      onRenameSession?.(focused.id, trimmed);
    }
    setRenaming(null);
  };

  const handleDelete = () => {
    if (!focused) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    if (focusedBeat) onDeleteBeat(focusedBeat.id);
    else onDeleteSession(focused.id);
    closeMenu();
  };

  const handleBeatFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = event.target.files;
    if (files && files.length > 0) {
      await onImportBeatFiles(files);
    }
    event.target.value = '';
  };

  const handleDragEnter = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFile(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDraggingFile(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFile(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await onImportBeatFiles(e.dataTransfer.files);
    }
  };

  const emptyConfig = useMemo(() => {
    if (filter === 'beats') {
      return {
        icon: Disc3,
        title: 'No beats yet',
        description:
          'Upload an MP3, WAV, or M4A instrumental to auto-arrange sections and write over.',
      };
    }
    if (filter === 'songs') {
      return {
        icon: PenLine,
        title: 'No songs started yet',
        description:
          'Write your first lyric or record a vocal take to add a song to your library.',
      };
    }
    return {
      icon: Music2,
      title: 'Your library is empty',
      description:
        'Start a new song or drop in a beat to build your studio catalog.',
    };
  }, [filter]);

  const EmptyIcon = emptyConfig.icon;

  const primaryBtn =
    'inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--lq-cta)] px-5 text-sm font-semibold text-[var(--lq-on-cta)] transition-colors hover:bg-[var(--lq-cta-hover)] cursor-pointer';
  const glassBtn =
    'inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-sm font-medium backdrop-blur-md transition-colors cursor-pointer';
  const sheetRow =
    'flex w-full min-h-[48px] items-center gap-3 rounded-xl px-3 text-left text-[15px] transition-colors hover:bg-[rgb(var(--lq-ink-rgb)/0.06)] disabled:opacity-40 cursor-pointer';

  return (
    <div
      className="relative h-svh w-full overflow-hidden bg-[var(--lq-bg)] text-[var(--lq-ink)]"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={beatInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
        multiple
        onChange={handleBeatFileChange}
        className="hidden"
      />

      {items.length > 0 ? (
        <HeroCarousel
          items={items}
          index={focusedIndex}
          onIndexChange={setIndex}
          onActivate={(i) => openSlide(items[i])}
          brand="LYRIQ"
          backgroundImage="/lyrq-cover.jpg"
          label={filter === 'beats' ? 'Beats' : filter === 'songs' ? 'Songs' : 'Library'}
          onBack={onCloseLibrary}
          backLabel="Studio"
          onMenu={() => setMenuOpen(true)}
          className="h-svh"
          actions={
            focused ? (
              <>
                {focusedBeat ? (
                  <button
                    type="button"
                    onClick={() => onCreateSongWithBeat(focusedBeat)}
                    className={glassBtn}
                    style={{ backgroundColor: 'rgb(255 255 255 / 0.14)', color: '#f5f5f7' }}
                  >
                    <Plus className="h-4 w-4" />
                    <span>New song</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => openSlide(focused)}
                  className={primaryBtn}
                >
                  <span>{focusedBeat ? 'Use beat' : 'Open'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </>
            ) : null
          }
        />
      ) : (
        <div className="flex h-full w-full flex-col">
          <header className="flex items-center justify-between px-4 pt-[calc(1rem+env(safe-area-inset-top))] sm:px-8">
            <button
              type="button"
              onClick={onCloseLibrary}
              className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-[var(--lq-muted)] transition-colors hover:text-[var(--lq-ink)] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Studio</span>
            </button>
            <span
              className="text-sm font-semibold tracking-[0.06em]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              LYRIQ
            </span>
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              className="inline-flex min-h-[44px] items-center text-sm font-medium text-[var(--lq-muted)] transition-colors hover:text-[var(--lq-ink)] cursor-pointer"
            >
              Menu
            </button>
          </header>
          <div className="flex flex-1 items-center justify-center px-6">
            <div className="flex max-w-sm flex-col items-center text-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--lq-keyline)] bg-[var(--lq-surface)] text-[var(--lq-accent)]">
                <EmptyIcon className="h-5 w-5" />
              </div>
              <h2
                className="text-2xl font-semibold tracking-tight"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {emptyConfig.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--lq-muted)]">
                {emptyConfig.description}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button type="button" onClick={handleStartSong} className={primaryBtn}>
                  <Plus className="h-4 w-4" />
                  <span>Start a song</span>
                </button>
                <button
                  type="button"
                  onClick={() => beatInputRef.current?.click()}
                  disabled={isImportingBeat}
                  className={`${glassBtn} border border-[var(--lq-keyline)] bg-[var(--lq-surface)] disabled:opacity-50`}
                >
                  {isImportingBeat ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  <span>Upload beat</span>
                </button>
              </div>
              {filter !== 'all' ? (
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className="mt-4 min-h-[44px] text-xs text-[var(--lq-muted)] underline underline-offset-4 cursor-pointer"
                >
                  Show everything
                </button>
              ) : (
                <p className="mt-4 font-mono text-[11px] text-[var(--lq-muted)]">
                  Or drag &amp; drop an audio file anywhere
                </p>
              )}
              <p className="mt-6 text-[11px] text-[var(--lq-muted)]">{DEVICE_NOTE}</p>
            </div>
          </div>
        </div>
      )}

      {/* Menu: actions for the focused song or beat, plus library-wide ones. */}
      <AnimatePresence>
        {menuOpen ? (
          <>
            <motion.div
              key="scrim"
              className="fixed inset-0 z-[60] bg-[rgb(0_0_0/0.5)]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeMenu}
            />
            <motion.div
              key="sheet"
              role="dialog"
              aria-modal="true"
              aria-label="Library menu"
              className="fixed inset-x-0 bottom-0 z-[61] mx-auto w-full max-w-md rounded-t-3xl border border-b-0 border-[var(--lq-keyline)] bg-[var(--lq-surface)] px-3 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-[var(--lq-ink)] shadow-2xl"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 38 }}
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.6 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 80 || info.velocity.y > 500) closeMenu();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') closeMenu();
              }}
            >
              <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-[rgb(var(--lq-ink-rgb)/0.2)]" />
              <div className="flex items-center justify-between px-3 pb-1">
                <div className="min-w-0">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lq-muted)]">
                    {focused ? (focused.kind === 'beat' ? 'Beat' : 'Song') : 'Library'}
                  </p>
                  <p
                    className="truncate text-lg font-semibold"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {focused?.name ?? 'Library'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeMenu}
                  aria-label="Close menu"
                  className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--lq-muted)] hover:text-[var(--lq-ink)] cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {focused ? (
                <div className="py-1">
                  {renaming !== null ? (
                    <form
                      className="flex items-center gap-2 px-1 py-1"
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleRename(renaming);
                      }}
                    >
                      <input
                        autoFocus
                        value={renaming}
                        onChange={(e) => setRenaming(e.target.value)}
                        aria-label="New name"
                        className="min-h-[44px] flex-1 rounded-xl border border-[var(--lq-keyline)] bg-[var(--lq-bg)] px-3 text-base text-[var(--lq-ink)] outline-none focus:border-[var(--lq-accent)]"
                      />
                      <button type="submit" className={primaryBtn}>
                        Save
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={sheetRow}
                        onClick={() => {
                          closeMenu();
                          openSlide(focused);
                        }}
                      >
                        <ArrowRight className="h-4 w-4 text-[var(--lq-accent)]" />
                        {focusedBeat ? 'Use in current song' : 'Open song'}
                      </button>
                      {focusedBeat ? (
                        <button
                          type="button"
                          className={sheetRow}
                          onClick={() => {
                            closeMenu();
                            onCreateSongWithBeat(focusedBeat);
                          }}
                        >
                          <Plus className="h-4 w-4 text-[var(--lq-muted)]" />
                          New song with this beat
                        </button>
                      ) : null}
                      {(focusedBeat ? onRenameBeat : onRenameSession) ? (
                        <button
                          type="button"
                          className={sheetRow}
                          onClick={() => setRenaming(focused.name)}
                        >
                          <PenLine className="h-4 w-4 text-[var(--lq-muted)]" />
                          Rename
                        </button>
                      ) : null}
                      {!focusedBeat && onToggleFavoriteSession ? (
                        <button
                          type="button"
                          className={sheetRow}
                          onClick={() => onToggleFavoriteSession(focused.id)}
                        >
                          <Heart
                            className="h-4 w-4 text-[var(--lq-muted)]"
                            fill={focused.isFavorite ? 'currentColor' : 'none'}
                          />
                          {focused.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className={`${sheetRow} text-[#ff453a]`}
                        disabled={!focusedBeat && sessions.length <= 1}
                        onClick={handleDelete}
                      >
                        <Trash2 className="h-4 w-4" />
                        {confirmDelete
                          ? `Tap again to delete ${focusedBeat ? 'beat' : 'song'}`
                          : `Delete ${focusedBeat ? 'beat' : 'song'}`}
                      </button>
                    </>
                  )}
                </div>
              ) : null}

              <div className="my-1 h-px bg-[var(--lq-keyline)]" />
              <div className="py-1">
                <button
                  type="button"
                  className={sheetRow}
                  onClick={() => {
                    closeMenu();
                    handleStartSong();
                  }}
                >
                  <Plus className="h-4 w-4 text-[var(--lq-muted)]" />
                  New song
                </button>
                <button
                  type="button"
                  className={sheetRow}
                  disabled={isImportingBeat}
                  onClick={() => {
                    closeMenu();
                    beatInputRef.current?.click();
                  }}
                >
                  {isImportingBeat ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[var(--lq-muted)]" />
                  ) : (
                    <Upload className="h-4 w-4 text-[var(--lq-muted)]" />
                  )}
                  Import beat
                </button>
                <button
                  type="button"
                  className={sheetRow}
                  onClick={() => {
                    closeMenu();
                    setLookOpen(true);
                  }}
                >
                  <Settings2 className="h-4 w-4 text-[var(--lq-muted)]" />
                  Settings
                  <span className="ml-auto text-xs text-[var(--lq-muted)]">Theme &amp; font</span>
                </button>
              </div>

              <div
                role="tablist"
                aria-label="Show"
                className="mx-1 mt-1 grid grid-cols-3 gap-1 rounded-xl bg-[var(--lq-bg)] p-1"
              >
                {(['all', 'songs', 'beats'] as const).map((tab) => {
                  const active = filter === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setFilter(tab);
                        setIndex(0);
                        setRenaming(null);
                        setConfirmDelete(false);
                      }}
                      className={`min-h-[40px] rounded-lg text-sm font-medium capitalize transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--lq-elevated)] text-[var(--lq-ink)]'
                          : 'text-[var(--lq-muted)] hover:text-[var(--lq-ink)]'
                      }`}
                    >
                      {tab}
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 px-2 text-center text-[11px] text-[var(--lq-muted)]">
                {DEVICE_NOTE}
                {FEEDBACK_URL ? (
                  <>
                    {' '}
                    <a
                      href={FEEDBACK_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-4 hover:text-[var(--lq-ink)]"
                    >
                      Send feedback
                    </a>
                  </>
                ) : null}
              </p>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>

      <LookSettingsSheet open={lookOpen} onClose={() => setLookOpen(false)} />

      {/* Drag-and-drop overlay for audio files */}
      {isDraggingFile && (
        <div className="pointer-events-none fixed inset-4 z-50 flex flex-col items-center justify-center rounded-3xl border border-dashed border-[var(--lq-accent)] bg-[rgb(0_0_0/0.8)] backdrop-blur-md">
          <Upload className="mb-3 h-7 w-7 text-[var(--lq-accent)]" />
          <p className="text-sm font-medium text-[#f5f5f7]">
            Drop audio to add to your Beat Library
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#a1a1a6]">
            MP3 · WAV · M4A · FLAC
          </p>
        </div>
      )}
    </div>
  );
}
