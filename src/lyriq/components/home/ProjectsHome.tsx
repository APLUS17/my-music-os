import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Info,
  Loader2,
  Menu,
  Pause,
  Pin,
  PinOff,
  Search,
  Settings2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ImportedBeat, SongSession, Take } from '../../types';
import {
  SEARCH_MIN_SONGS,
  allLibrarySessions,
  filterSongs,
} from '../../utils/library';
import LookSettingsSheet from '../LookSettingsSheet';
import AddFab from './AddFab';
import BottomSheet, { sheetRow } from './BottomSheet';
import ListenScreen from './ListenScreen';
import OrbitGallery from './OrbitGallery';
import QuickRecordScreen from './QuickRecordScreen';
import SongInfoSheet, { type SongInfoPatch } from './SongInfoSheet';

/** Optional public feedback link (form, email, Discord). Hidden when unset. */
const FEEDBACK_URL = process.env.NEXT_PUBLIC_FEEDBACK_URL || '';
const DEVICE_NOTE = 'Songs are saved on this device only.';

export interface ProjectsHomeProps {
  sessions: SongSession[];
  beats: ImportedBeat[];
  onOpenSession: (id: string) => void;
  onCreateSong: () => void;
  /** Saves a recorded melody take directly as a floating card in the 3D orbit (stays out of editor). */
  onSaveRecordingCard: (take: Take, title?: string) => void;
  /** Uploads & decodes a beat for the Listen music player without opening the editor. */
  onUploadBeatToListen: (files: FileList | File[]) => Promise<ImportedBeat | null>;
  /** Saves an uploaded beat as a floating Beat card in the 3D orbit (stays out of editor). */
  onSaveBeatCard: (beat: ImportedBeat) => void;
  /** Opens a beat directly in the lyric editor dock when the user chooses Write on beat. */
  onStartSongWithBeat: (beat: ImportedBeat) => void;
  isImportingBeat?: boolean;
  onTogglePin: (id: string) => void;
  onUpdateSongInfo: (id: string, patch: SongInfoPatch) => void;
  onDeleteSession: (id: string) => void;
}

/** First playable audio URL for a card preview: recorded melody take first, otherwise attached beat. */
function previewAudioUrlOf(song: SongSession): string | null {
  for (const sec of song.sections) {
    const take = sec.voiceNotes?.find((t) => Boolean(t.audioUrl));
    if (take?.audioUrl) return take.audioUrl;
  }
  if (song.importedBeat && !song.importedBeat.isStarter && song.importedBeat.audioUrl) {
    return song.importedBeat.audioUrl;
  }
  return null;
}

export default function ProjectsHome({
  sessions,
  beats,
  onOpenSession,
  onCreateSong,
  onSaveRecordingCard,
  onUploadBeatToListen,
  onSaveBeatCard,
  onStartSongWithBeat,
  isImportingBeat = false,
  onTogglePin,
  onUpdateSongInfo,
  onDeleteSession,
}: ProjectsHomeProps) {
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const [listenOpen, setListenOpen] = useState(false);
  const [recordOpen, setRecordOpen] = useState(false);
  const [songMenuId, setSongMenuId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [infoId, setInfoId] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [previewingId, setPreviewingId] = useState<string | null>(null);

  const beatInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const dragDepthRef = useRef(0);

  // Every real started song/melody/beat-project lives together in one unorganized 3D orbit.
  const allSongs = useMemo(() => allLibrarySessions(sessions), [sessions]);
  const realBeats = useMemo(() => beats.filter((b) => !b.isStarter), [beats]);
  const shown = useMemo(
    () => (query.trim() ? filterSongs(allSongs, 'all', query) : allSongs),
    [allSongs, query],
  );

  const menuSong = allSongs.find((s) => s.id === songMenuId) ?? null;
  const infoSong = sessions.find((s) => s.id === infoId) ?? null;
  const previewSong = allSongs.find((s) => s.id === previewingId) ?? null;

  const stopPreview = useCallback(() => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.onended = null;
      previewAudioRef.current.removeAttribute('src');
      previewAudioRef.current = null;
    }
    setPreviewingId(null);
  }, []);

  useEffect(() => stopPreview, [stopPreview]);

  const handleTogglePreview = useCallback(
    (id: string) => {
      if (previewingId === id) {
        stopPreview();
        return;
      }
      const song = allSongs.find((s) => s.id === id);
      const url = song ? previewAudioUrlOf(song) : null;
      if (!url) return;

      stopPreview();
      const audio = new Audio(url);
      audio.onended = () => setPreviewingId(null);
      audio
        .play()
        .then(() => setPreviewingId(id))
        .catch(() => setPreviewingId(null));
      previewAudioRef.current = audio;
    },
    [allSongs, previewingId, stopPreview],
  );

  const handleOpenCard = useCallback(
    (id: string) => {
      stopPreview();
      onOpenSession(id);
    },
    [onOpenSession, stopPreview],
  );

  const closeSongMenu = () => {
    setSongMenuId(null);
    setConfirmDelete(false);
  };

  const handleBeatFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = event.target.files;
    if (files && files.length > 0) {
      const uploaded = await onUploadBeatToListen(files);
      if (uploaded) {
        stopPreview();
        setListenOpen(true);
      }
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
      const uploaded = await onUploadBeatToListen(e.dataTransfer.files);
      if (uploaded) {
        stopPreview();
        setListenOpen(true);
      }
    }
  };

  return (
    <div
      className="relative h-svh w-full overflow-hidden bg-[#03050a] text-[#f5f7fc]"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={beatInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
        onChange={handleBeatFileChange}
        className="hidden"
      />

      {/* Full-bleed 3D unorganized orbiting card gallery */}
      <OrbitGallery
        songs={shown}
        onOpenSession={handleOpenCard}
        onOpenSongMenu={setSongMenuId}
        previewingId={previewingId}
        onTogglePreview={handleTogglePreview}
      />

      {/* Minimal floating top chrome */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-2 px-3 pt-[calc(0.6rem+env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Menu"
          className="pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[#0c1220]/70 text-[#eef3ff] backdrop-blur-lg transition-colors hover:bg-[#162038]/80 cursor-pointer"
        >
          <Menu className="h-5 w-5" />
        </button>

        {allSongs.length >= SEARCH_MIN_SONGS ? (
          searchOpen ? (
            <div className="pointer-events-auto relative flex max-w-xs flex-1 items-center">
              <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#93a4c4]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter songs…"
                aria-label="Filter songs"
                autoFocus
                className="min-h-[44px] w-full rounded-full border border-white/15 bg-[#0c1220]/80 pr-10 pl-9 text-base text-[#f5f7fc] placeholder-[#7f90b0] backdrop-blur-lg outline-none focus:border-[#a8c5ff]/55"
              />
              <button
                type="button"
                aria-label="Close search"
                onClick={() => {
                  setQuery('');
                  setSearchOpen(false);
                }}
                className="absolute right-1 flex h-9 w-9 items-center justify-center rounded-full text-[#93a4c4] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search songs"
              className="pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[#0c1220]/70 text-[#eef3ff] backdrop-blur-lg transition-colors hover:bg-[#162038]/80 cursor-pointer"
            >
              <Search className="h-5 w-5" />
            </button>
          )
        ) : (
          <div className="h-11 w-11 shrink-0" aria-hidden="true" />
        )}
      </header>

      {/* Inline audio preview pill when listening to a floating card */}
      {previewSong ? (
        <div className="fixed inset-x-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-sm items-center gap-2.5 rounded-full border border-white/15 bg-[#0c1220]/88 py-1.5 pr-2 pl-2 backdrop-blur-lg shadow-2xl">
          <button
            type="button"
            onClick={stopPreview}
            aria-label="Pause preview"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#e6eeff] text-[#090e1a] cursor-pointer"
          >
            <Pause className="h-4 w-4 fill-current" />
          </button>
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-[#eef3ff]">
            {previewSong.title?.trim() || 'Untitled Track'}
          </span>
          <button
            type="button"
            onClick={() => handleOpenCard(previewSong.id)}
            className="min-h-[36px] shrink-0 rounded-full border border-white/15 bg-white/[0.08] px-3 text-xs font-semibold text-[#e6eeff] hover:bg-white/[0.16] cursor-pointer"
          >
            Open
          </button>
        </div>
      ) : null}

      {/* No-match feedback when filtering */}
      {query.trim() && shown.length === 0 ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4">
          <span className="rounded-full border border-white/12 bg-[#0c1220]/80 px-4 py-1.5 text-xs text-[#a8b6d1] backdrop-blur-lg">
            No matching songs
          </span>
        </div>
      ) : null}

      {/* Single bottom CTA expanding into Write, Listen, Record */}
      <AddFab
        onWrite={() => {
          stopPreview();
          onCreateSong();
        }}
        onListen={() => {
          stopPreview();
          setListenOpen(true);
        }}
        onRecord={() => {
          stopPreview();
          setRecordOpen(true);
        }}
      />

      {/* Clean Music Player (Listen option) */}
      <ListenScreen
        open={listenOpen}
        beats={realBeats}
        isImporting={isImportingBeat}
        onClose={() => setListenOpen(false)}
        onUploadFiles={onUploadBeatToListen}
        onSaveAsCard={onSaveBeatCard}
        onWriteWithBeat={onStartSongWithBeat}
      />

      {/* Clean Distraction-Free Recorder (Record option -> saves as floating Melody card) */}
      <QuickRecordScreen
        open={recordOpen}
        onClose={() => setRecordOpen(false)}
        onSaveTake={onSaveRecordingCard}
      />

      {/* Menu: library-wide actions */}
      <BottomSheet
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        title="Menu"
      >
        <div className="py-1">
          <button
            type="button"
            className={sheetRow}
            disabled={isImportingBeat}
            onClick={() => {
              setMenuOpen(false);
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
              setMenuOpen(false);
              setLookOpen(true);
            }}
          >
            <Settings2 className="h-4 w-4 text-[var(--lq-muted)]" />
            Settings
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
      </BottomSheet>

      {/* Song menu */}
      <BottomSheet
        open={menuSong !== null}
        onClose={closeSongMenu}
        title={menuSong?.title?.trim() || 'Untitled Track'}
      >
        {menuSong ? (
          <div className="py-1">
            <button
              type="button"
              className={sheetRow}
              onClick={() => {
                onTogglePin(menuSong.id);
                closeSongMenu();
              }}
            >
              {menuSong.isFavorite ? (
                <PinOff className="h-4 w-4 text-[var(--lq-muted)]" />
              ) : (
                <Pin className="h-4 w-4 text-[var(--lq-muted)]" />
              )}
              {menuSong.isFavorite ? 'Unpin' : 'Pin to front'}
            </button>
            <button
              type="button"
              className={sheetRow}
              onClick={() => {
                setInfoId(menuSong.id);
                closeSongMenu();
              }}
            >
              <Info className="h-4 w-4 text-[var(--lq-muted)]" />
              Song info
            </button>
            <button
              type="button"
              className={`${sheetRow} text-[#ff453a]`}
              onClick={() => {
                if (!confirmDelete) return setConfirmDelete(true);
                if (previewingId === menuSong.id) stopPreview();
                onDeleteSession(menuSong.id);
                closeSongMenu();
              }}
            >
              <Trash2 className="h-4 w-4" />
              {confirmDelete ? 'Tap again to delete song' : 'Delete song'}
            </button>
          </div>
        ) : null}
      </BottomSheet>

      <SongInfoSheet
        song={infoSong}
        onClose={() => setInfoId(null)}
        onSave={onUpdateSongInfo}
      />

      <LookSettingsSheet open={lookOpen} onClose={() => setLookOpen(false)} />

      {isDraggingFile && (
        <div className="pointer-events-none fixed inset-4 z-50 flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#a8c5ff] bg-[#03050a]/85 backdrop-blur-md">
          <Upload className="mb-3 h-7 w-7 text-[#c5d9ff]" />
          <p className="text-sm font-medium text-[#f5f5f7]">
            Drop a beat to listen
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#a1a1a6]">
            MP3 · WAV · M4A · FLAC
          </p>
        </div>
      )}
    </div>
  );
}
