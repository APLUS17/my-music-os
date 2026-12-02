import { useCallback, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpLeft,
  GalleryHorizontal,
  Heart,
  List,
  Loader2,
  Menu,
  MoreHorizontal,
  PenLine,
  Plus,
  Settings2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  HeroCarousel,
  gradientImage,
  type HeroCarouselItem,
} from '@/components/ui/hero-carousel';
import type { ImportedBeat, SongSession } from '../types';
import LookSettingsSheet from './LookSettingsSheet';

/** Optional public feedback link (form, email, Discord). Hidden when unset. */
const FEEDBACK_URL = process.env.NEXT_PUBLIC_FEEDBACK_URL || '';
const DEVICE_NOTE = 'Songs and beats are saved on this device only.';

export type LibraryTab = 'songs' | 'beats';
type LibraryLayout = 'carousel' | 'list';
const LAYOUT_KEY = 'lyriq.library.layout';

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

/** Id of the "+ New" card that always leads the carousel. */
const NEW_ID = '__new__';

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

/** Artwork for the "+ New" card: a plus on a soft gradient, no photo. */
function newCardImage(): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='600' height='800'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#2a2a2e'/><stop offset='1' stop-color='#0a0a0b'/></linearGradient></defs><rect width='600' height='800' fill='url(#g)'/><rect x='292' y='250' width='16' height='120' rx='8' fill='#f5f5f7'/><rect x='240' y='302' width='120' height='16' rx='8' fill='#f5f5f7'/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function sessionTime(session: SongSession): number {
  return session.updatedAtTimestamp ?? session.createdAt ?? 0;
}

/** "Today", "Yesterday", a weekday this week, else a short date. */
function dateLine(session: SongSession): string {
  const t = sessionTime(session);
  if (!t) return session.updatedAt || '';
  const d = new Date(t);
  const now = new Date();
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

function readLayout(): LibraryLayout {
  try {
    return window.localStorage.getItem(LAYOUT_KEY) === 'list' ? 'list' : 'carousel';
  } catch {
    return 'carousel';
  }
}

interface LibrarySlide extends HeroCarouselItem {
  id: string;
  /** Plain title, for the menu and labels (the slide title may hold a line break). */
  name: string;
  isFavorite?: boolean;
}

/** Carousel | List switch. `onPhoto` keeps it light-on-dark over the carousel art. */
function LayoutToggle({
  layout,
  onChange,
  onPhoto = false,
}: {
  layout: LibraryLayout;
  onChange: (next: LibraryLayout) => void;
  onPhoto?: boolean;
}) {
  const options: { id: LibraryLayout; label: string; Icon: typeof List }[] = [
    { id: 'carousel', label: 'Carousel', Icon: GalleryHorizontal },
    { id: 'list', label: 'List', Icon: List },
  ];
  return (
    <div
      role="radiogroup"
      aria-label="Library layout"
      className={`inline-flex items-center gap-0.5 rounded-full p-0.5 ${
        onPhoto
          ? 'bg-[rgb(0_0_0/0.35)] backdrop-blur-md'
          : 'bg-[rgb(var(--lq-ink-rgb)/0.08)]'
      }`}
    >
      {options.map(({ id, label, Icon }) => {
        const active = layout === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={label}
            onClick={() => onChange(id)}
            className={`flex h-9 w-11 items-center justify-center rounded-full transition-colors cursor-pointer ${
              onPhoto
                ? active
                  ? 'bg-[rgb(255_255_255/0.22)] text-[#f5f5f7]'
                  : 'text-[rgb(245_245_247/0.65)]'
                : active
                  ? 'bg-[var(--lq-elevated)] text-[var(--lq-ink)] shadow-sm'
                  : 'text-[var(--lq-muted)]'
            }`}
          >
            <Icon className="h-[18px] w-[18px]" />
          </button>
        );
      })}
    </div>
  );
}

export default function LibraryView({
  sessions,
  activeSessionId,
  onCloseLibrary,
  onSelectSession,
  onCreateSession,
  onDeleteSession,
  onRenameSession,
  onToggleFavoriteSession,
  onImportBeatFiles,
  isImportingBeat = false,
}: LibraryViewProps) {
  const [layout, setLayoutState] = useState<LibraryLayout>(readLayout);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  /** Song the menu acts on. List rows set it; the carousel uses the focused card. */
  const [menuSongId, setMenuSongId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const beatInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);

  const setLayout = useCallback((next: LibraryLayout) => {
    setLayoutState(next);
    try {
      window.localStorage.setItem(LAYOUT_KEY, next);
    } catch {
      // Storage blocked: the choice just lasts this visit.
    }
  }, []);

  const startedSessions = useMemo(
    () =>
      sessions
        .filter(isSessionStarted)
        .sort((a, b) => sessionTime(b) - sessionTime(a)),
    [sessions],
  );

  const songSlides = useMemo<LibrarySlide[]>(
    () =>
      startedSessions.map((session) => {
        const name = session.title?.trim() || 'Untitled Track';
        return {
          id: session.id,
          name,
          title: headlineFor(name),
          image: getCoverForId(session.id),
          accent: session.coverAccent || getAccentForId(session.id),
          isFavorite: session.isFavorite,
        };
      }),
    [startedSessions],
  );

  // Songs only. The "+ New" card always leads.
  const items = useMemo<LibrarySlide[]>(
    () => [
      {
        id: NEW_ID,
        name: 'New song',
        title: 'New\nsong',
        image: newCardImage(),
        accent: '#6e6e73',
      },
      ...songSlides,
    ],
    [songSlides],
  );

  // Focus the song you came from; otherwise the newest song (or "+ New").
  const [index, setIndex] = useState(() => {
    const at = items.findIndex((it) => it.id === activeSessionId);
    if (at >= 0) return at;
    return items.length > 1 ? 1 : 0;
  });
  const focusedIndex = Math.min(index, Math.max(0, items.length - 1));
  const focused = items[focusedIndex];
  const focusedIsNew = focused?.id === NEW_ID;

  const menuSong = useMemo<LibrarySlide | undefined>(() => {
    if (menuSongId) return songSlides.find((s) => s.id === menuSongId);
    if (layout === 'carousel' && focused && focused.id !== NEW_ID) return focused;
    return undefined;
  }, [menuSongId, songSlides, layout, focused]);

  const openMenu = useCallback((songId: string | null = null) => {
    setMenuSongId(songId);
    setMenuOpen(true);
  }, []);

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    setMenuSongId(null);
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
      if (slide.id === NEW_ID) {
        handleStartSong();
        return;
      }
      onSelectSession(slide.id);
    },
    [handleStartSong, onSelectSession],
  );

  const handleRename = (value: string) => {
    if (!menuSong) return;
    onRenameSession?.(menuSong.id, value.trim());
    setRenaming(null);
  };

  const handleDelete = () => {
    if (!menuSong) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    onDeleteSession(menuSong.id);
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

  const primaryBtn =
    'inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--lq-cta)] px-5 text-sm font-semibold text-[var(--lq-on-cta)] transition-colors hover:bg-[var(--lq-cta-hover)] cursor-pointer';
  const sheetRow =
    'flex w-full min-h-[48px] items-center gap-3 rounded-xl px-3 text-left text-[15px] transition-colors hover:bg-[rgb(var(--lq-ink-rgb)/0.06)] disabled:opacity-40 cursor-pointer';
  const barBtn =
    'inline-flex min-h-[44px] items-center gap-1 text-[15px] font-medium text-[var(--lq-muted)] transition-colors hover:text-[var(--lq-ink)] cursor-pointer';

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

      {layout === 'carousel' ? (
        <>
          <HeroCarousel
            items={items}
            index={focusedIndex}
            onIndexChange={setIndex}
            onActivate={(i) => openSlide(items[i])}
            brand="LYRIQ"
            backgroundImage="/lyrq-wallpaper.jpg"
            label="Songs"
            onBack={onCloseLibrary}
            backLabel="Studio"
            onMenu={() => openMenu()}
            className="h-svh"
          />
          {/* Layout switch, just under the top bar. */}
          <div className="pointer-events-none absolute inset-x-0 top-[calc(4.25rem+env(safe-area-inset-top))] z-20 flex justify-center">
            <div className="pointer-events-auto">
              <LayoutToggle layout={layout} onChange={setLayout} onPhoto />
            </div>
          </div>
          {/* One fixed action under the strip, for whichever card is in the middle. */}
          <div className="pointer-events-none absolute inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex justify-center">
            <button
              type="button"
              onClick={() => openSlide(focused)}
              className={`pointer-events-auto ${primaryBtn} min-w-[180px] justify-center`}
            >
              {focusedIsNew ? (
                <>
                  <Plus className="h-4 w-4" />
                  <span>Start a song</span>
                </>
              ) : (
                <>
                  <span>Open song</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </>
      ) : (
        <div className="flex h-full w-full flex-col">
          <header className="flex items-center justify-between px-4 pt-[calc(0.75rem+env(safe-area-inset-top))]">
            <button type="button" onClick={onCloseLibrary} className={barBtn}>
              <ArrowUpLeft className="h-4 w-4" />
              <span>Studio</span>
            </button>
            <LayoutToggle layout={layout} onChange={setLayout} />
            <button
              type="button"
              onClick={() => openMenu()}
              aria-haspopup="dialog"
              className={barBtn}
            >
              <span>Menu</span>
              <Menu className="h-4 w-4" />
            </button>
          </header>

          <h1
            className="px-5 pt-6 pb-3 text-[34px] font-bold leading-tight tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Songs
          </h1>

          <ul className="flex-1 overflow-y-auto px-3 pb-[calc(7rem+env(safe-area-inset-bottom))]">
            {songSlides.length === 0 ? (
              <li className="px-2 pt-10 text-center text-sm text-[var(--lq-muted)]">
                No songs yet. Tap + to start one.
              </li>
            ) : null}
            {songSlides.map((song) => {
              const session = startedSessions.find((s) => s.id === song.id)!;
              return (
                <li key={song.id} className="flex items-center">
                  <button
                    type="button"
                    onClick={() => onSelectSession(song.id)}
                    className="flex min-w-0 flex-1 items-center gap-4 rounded-2xl px-2 py-2 text-left transition-colors hover:bg-[rgb(var(--lq-ink-rgb)/0.05)] cursor-pointer"
                  >
                    <img
                      src={song.image}
                      alt=""
                      draggable={false}
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (img.dataset.fallback) return;
                        img.dataset.fallback = '1';
                        img.src = gradientImage(song.accent);
                      }}
                      className="h-16 w-16 shrink-0 rounded-xl border border-[var(--lq-keyline)] object-cover"
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-[17px] font-semibold">
                        {song.name}
                      </span>
                      <span className="block truncate text-[15px] text-[var(--lq-muted)]">
                        {dateLine(session)}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openMenu(song.id)}
                    aria-label={`More for ${song.name}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--lq-muted)] hover:text-[var(--lq-ink)] cursor-pointer"
                  >
                    <MoreHorizontal className="h-5 w-5" />
                  </button>
                </li>
              );
            })}
          </ul>

          <button
            type="button"
            onClick={handleStartSong}
            aria-label="New song"
            className="fixed right-5 bottom-[calc(1.5rem+env(safe-area-inset-bottom))] z-30 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--lq-accent)] text-[var(--lq-on-cta)] shadow-lg transition-transform active:scale-95 cursor-pointer"
          >
            <Plus className="h-7 w-7" />
          </button>
        </div>
      )}

      {/* Menu: actions for one song, plus library-wide ones. */}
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
                    {menuSong ? 'Song' : 'Library'}
                  </p>
                  <p
                    className="truncate text-lg font-semibold"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {menuSong?.name ?? 'Library'}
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

              {menuSong ? (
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
                          const song = menuSong;
                          closeMenu();
                          openSlide(song);
                        }}
                      >
                        <ArrowRight className="h-4 w-4 text-[var(--lq-accent)]" />
                        Open song
                      </button>
                      {onRenameSession ? (
                        <button
                          type="button"
                          className={sheetRow}
                          onClick={() => setRenaming(menuSong.name)}
                        >
                          <PenLine className="h-4 w-4 text-[var(--lq-muted)]" />
                          Rename
                        </button>
                      ) : null}
                      {onToggleFavoriteSession ? (
                        <button
                          type="button"
                          className={sheetRow}
                          onClick={() => onToggleFavoriteSession(menuSong.id)}
                        >
                          <Heart
                            className="h-4 w-4 text-[var(--lq-muted)]"
                            fill={menuSong.isFavorite ? 'currentColor' : 'none'}
                          />
                          {menuSong.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className={`${sheetRow} text-[#ff453a]`}
                        disabled={sessions.length <= 1}
                        onClick={handleDelete}
                      >
                        <Trash2 className="h-4 w-4" />
                        {confirmDelete ? 'Tap again to delete song' : 'Delete song'}
                      </button>
                    </>
                  )}
                </div>
              ) : null}

              {menuSongId ? null : (
                <>
                  {menuSong ? <div className="my-1 h-px bg-[var(--lq-keyline)]" /> : null}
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
                </>
              )}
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
