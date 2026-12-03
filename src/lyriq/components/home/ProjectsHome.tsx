import { useMemo, useRef, useState } from 'react';
import {
  Info,
  Loader2,
  Menu,
  Pin,
  PinOff,
  Search,
  Settings2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ImportedBeat, SongSession } from '../../types';
import {
  SEARCH_MIN_SONGS,
  allLibrarySessions,
  filterSongs,
} from '../../utils/library';
import LookSettingsSheet from '../LookSettingsSheet';
import AddFab from './AddFab';
import BeatsSheet from './BeatsSheet';
import BottomSheet, { sheetRow } from './BottomSheet';
import OrbitGallery from './OrbitGallery';
import SongInfoSheet, { type SongInfoPatch } from './SongInfoSheet';

/** Optional public feedback link (form, email, Discord). Hidden when unset. */
const FEEDBACK_URL = process.env.NEXT_PUBLIC_FEEDBACK_URL || '';
const DEVICE_NOTE = 'Songs are saved on this device only.';

export interface ProjectsHomeProps {
  sessions: SongSession[];
  beats: ImportedBeat[];
  onOpenSession: (id: string) => void;
  onCreateSong: () => void;
  onQuickIdea: () => void;
  onStartSongWithBeat: (beat: ImportedBeat) => void;
  onImportBeatFiles: (files: FileList | File[]) => Promise<void>;
  isImportingBeat?: boolean;
  onTogglePin: (id: string) => void;
  onUpdateSongInfo: (id: string, patch: SongInfoPatch) => void;
  onTurnIntoSong: (id: string) => void;
  onDeleteSession: (id: string) => void;
}

export default function ProjectsHome({
  sessions,
  beats,
  onOpenSession,
  onCreateSong,
  onQuickIdea,
  onStartSongWithBeat,
  onImportBeatFiles,
  isImportingBeat = false,
  onTogglePin,
  onUpdateSongInfo,
  onDeleteSession,
}: ProjectsHomeProps) {
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const [beatsOpen, setBeatsOpen] = useState(false);
  const [songMenuId, setSongMenuId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [infoId, setInfoId] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const beatInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);

  // Every real started song/idea/beat-project lives together in one unorganized 3D orbit.
  const allSongs = useMemo(() => allLibrarySessions(sessions), [sessions]);
  const realBeats = useMemo(() => beats.filter((b) => !b.isStarter), [beats]);
  const shown = useMemo(
    () => (query.trim() ? filterSongs(allSongs, 'all', query) : allSongs),
    [allSongs, query],
  );

  const menuSong = allSongs.find((s) => s.id === songMenuId) ?? null;
  const infoSong = sessions.find((s) => s.id === infoId) ?? null;

  const closeSongMenu = () => {
    setSongMenuId(null);
    setConfirmDelete(false);
  };

  const handleBeatFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = event.target.files;
    if (files && files.length > 0) await onImportBeatFiles(files);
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
        onOpenSession={onOpenSession}
        onOpenSongMenu={setSongMenuId}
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

      {/* No-match feedback when filtering */}
      {query.trim() && shown.length === 0 ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4">
          <span className="rounded-full border border-white/12 bg-[#0c1220]/80 px-4 py-1.5 text-xs text-[#a8b6d1] backdrop-blur-lg">
            No matching songs
          </span>
        </div>
      ) : null}

      {/* Floating Add pill: Lyrics / Beats / Record */}
      <AddFab
        onLyrics={onCreateSong}
        onBeats={() => setBeatsOpen(true)}
        onRecord={onQuickIdea}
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

      <BeatsSheet
        open={beatsOpen}
        beats={realBeats}
        isImporting={isImportingBeat}
        onClose={() => setBeatsOpen(false)}
        onPick={(beat) => {
          setBeatsOpen(false);
          onStartSongWithBeat(beat);
        }}
        onImport={() => {
          setBeatsOpen(false);
          beatInputRef.current?.click();
        }}
      />

      <LookSettingsSheet open={lookOpen} onClose={() => setLookOpen(false)} />

      {isDraggingFile && (
        <div className="pointer-events-none fixed inset-4 z-50 flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#a8c5ff] bg-[#03050a]/85 backdrop-blur-md">
          <Upload className="mb-3 h-7 w-7 text-[#c5d9ff]" />
          <p className="text-sm font-medium text-[#f5f5f7]">
            Drop a beat to start a new song
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#a1a1a6]">
            MP3 · WAV · M4A · FLAC
          </p>
        </div>
      )}
    </div>
  );
}
