import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Info,
  Loader2,
  Menu,
  Pause,
  Pin,
  PinOff,
  Play,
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
import SideMenuDrawer from './SideMenuDrawer';
import SongInfoSheet, { type SongInfoPatch } from './SongInfoSheet';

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

  // Persistent single <audio> preview engine for instant, zero-lag mobile playback
  const [previewSongId, setPreviewSongId] = useState<string | null>(null);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [previewProgress, setPreviewProgress] = useState(0);

  const beatInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewSrcRef = useRef<string | null>(null);
  const dragDepthRef = useRef(0);

  const allSongs = useMemo(() => allLibrarySessions(sessions), [sessions]);
  const realBeats = useMemo(() => beats.filter((b) => !b.isStarter), [beats]);
  const shown = useMemo(
    () => (query.trim() ? filterSongs(allSongs, 'all', query) : allSongs),
    [allSongs, query],
  );

  const menuSong = allSongs.find((s) => s.id === songMenuId) ?? null;
  const infoSong = sessions.find((s) => s.id === infoId) ?? null;
  const previewSong = allSongs.find((s) => s.id === previewSongId) ?? null;

  const stopPreview = useCallback(() => {
    const el = previewAudioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    previewSrcRef.current = null;
    setIsPreviewPlaying(false);
    setPreviewSongId(null);
    setPreviewProgress(0);
  }, []);

  useEffect(() => stopPreview, [stopPreview]);

  /**
   * Instant, zero-friction preview toggle:
   * Reuses one pre-mounted <audio playsInline> element and updates UI optimistically on tap.
   */
  const handleTogglePreview = useCallback(
    (id: string) => {
      const el = previewAudioRef.current;
      if (!el) return;

      // Same card: toggle play/pause immediately without reloading src
      if (previewSongId === id) {
        if (isPreviewPlaying) {
          el.pause();
          setIsPreviewPlaying(false);
        } else {
          setIsPreviewPlaying(true);
          el.play().catch(() => setIsPreviewPlaying(false));
        }
        return;
      }

      const song = allSongs.find((s) => s.id === id);
      const url = song ? previewAudioUrlOf(song) : null;
      if (!url) return;

      setPreviewSongId(id);
      setPreviewProgress(0);
      setIsPreviewPlaying(true);

      if (previewSrcRef.current !== url) {
        previewSrcRef.current = url;
        el.src = url;
      } else {
        el.currentTime = 0;
      }
      el.play().catch(() => {
        setIsPreviewPlaying(false);
      });
    },
    [allSongs, previewSongId, isPreviewPlaying],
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
      {/* Persistent audio element for instant mobile card preview */}
      <audio
        ref={previewAudioRef}
        playsInline
        preload="auto"
        onTimeUpdate={(e) => {
          const { currentTime, duration } = e.currentTarget;
          if (duration > 0 && Number.isFinite(duration)) {
            setPreviewProgress(Math.min(1, currentTime / duration));
          }
        }}
        onEnded={() => {
          setIsPreviewPlaying(false);
          setPreviewProgress(0);
        }}
      />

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
        previewingId={isPreviewPlaying ? previewSongId : null}
        onTogglePreview={handleTogglePreview}
      />

      {/* Minimal floating top chrome */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-2 px-3 pt-[calc(0.6rem+env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Menu"
          className="pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[#0c1220]/85 text-[#eef3ff] transition-colors hover:bg-[#162038] cursor-pointer"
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
                className="min-h-[44px] w-full rounded-full border border-white/15 bg-[#0c1220]/90 pr-10 pl-9 text-base text-[#f5f7fc] placeholder-[#7f90b0] outline-none focus:border-[#a8c5ff]/55"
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
              className="pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[#0c1220]/85 text-[#eef3ff] transition-colors hover:bg-[#162038] cursor-pointer"
            >
              <Search className="h-5 w-5" />
            </button>
          )
        ) : (
          <div className="h-11 w-11 shrink-0" aria-hidden="true" />
        )}
      </header>

      {/* Frictionless inline preview dock with live progress hairline */}
      {previewSong ? (
        <div className="fixed inset-x-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-sm overflow-hidden rounded-full border border-white/15 bg-[#0c1220]/94 shadow-2xl">
          <div className="flex items-center gap-2.5 py-1.5 pr-1.5 pl-1.5">
            <button
              type="button"
              onClick={() => handleTogglePreview(previewSong.id)}
              aria-label={isPreviewPlaying ? 'Pause preview' : 'Resume preview'}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#e6eeff] text-[#090e1a] active:scale-95 cursor-pointer"
            >
              {isPreviewPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="ml-0.5 h-4 w-4 fill-current" />
              )}
            </button>
            <button
              type="button"
              onClick={() => handleOpenCard(previewSong.id)}
              className="min-w-0 flex-1 text-left cursor-pointer"
            >
              <span className="block truncate text-xs font-semibold text-[#eef3ff]">
                {previewSong.title?.trim() || 'Untitled Track'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenCard(previewSong.id)}
              className="min-h-[36px] shrink-0 rounded-full border border-white/15 bg-white/[0.08] px-3 text-xs font-semibold text-[#e6eeff] hover:bg-white/[0.16] cursor-pointer"
            >
              Open
            </button>
            <button
              type="button"
              onClick={stopPreview}
              aria-label="Dismiss preview"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#8e9db8] hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="h-[2px] w-full bg-white/[0.06]" aria-hidden="true">
            <div
              className="h-full origin-left bg-[#b9d0ff]/80"
              style={{ transform: `scaleX(${previewProgress})` }}
            />
          </div>
        </div>
      ) : null}

      {/* No-match feedback when filtering */}
      {query.trim() && shown.length === 0 ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4">
          <span className="rounded-full border border-white/12 bg-[#0c1220]/90 px-4 py-1.5 text-xs text-[#a8b6d1]">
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

      {/* Left-sliding Side Menu Drawer */}
      <SideMenuDrawer
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        title="LYRIQ"
      >
        <div className="space-y-1 py-1">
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
              <Loader2 className="h-4 w-4 animate-spin text-[#8e9db8]" />
            ) : (
              <Upload className="h-4 w-4 text-[#8e9db8]" />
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
            <Settings2 className="h-4 w-4 text-[#8e9db8]" />
            Settings
          </button>
        </div>

        <p className="px-3 pt-4 text-[11px] text-[#7f90b0]">
          {DEVICE_NOTE}
          {FEEDBACK_URL ? (
            <>
              {' '}
              <a
                href={FEEDBACK_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4 hover:text-white"
              >
                Send feedback
              </a>
            </>
          ) : null}
        </p>
      </SideMenuDrawer>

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
                if (previewSongId === menuSong.id) stopPreview();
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
        <div className="pointer-events-none fixed inset-4 z-50 flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#a8c5ff] bg-[#03050a]/90">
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
