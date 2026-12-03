import { useMemo, useRef, useState } from "react";
import {
  Lightbulb,
  Loader2,
  Menu,
  Mic,
  MoreHorizontal,
  Music2,
  Pin,
  PinOff,
  Play,
  Plus,
  Search,
  Settings2,
  Trash2,
  Upload,
  Info,
} from "lucide-react";
import type { ImportedBeat, SongSession } from "../../types";
import {
  SEARCH_MIN_SONGS,
  SONG_VIEWS,
  agoLine,
  filterSongs,
  ideasOf,
  recentSong,
  songMeta,
  songsOf,
  stageLabel,
  type SongView,
} from "../../utils/library";
import LookSettingsSheet from "../LookSettingsSheet";
import BeatsSheet from "./BeatsSheet";
import BottomSheet, { primaryBtn, sheetRow } from "./BottomSheet";
import HomeCarousel, { type HomeCard } from "./HomeCarousel";
import IdeasScreen from "./IdeasScreen";
import SongInfoSheet, { type SongInfoPatch } from "./SongInfoSheet";
import { accentFor, coverGradient, initialOf } from "./cover";

/** Optional public feedback link (form, email, Discord). Hidden when unset. */
const FEEDBACK_URL = process.env.NEXT_PUBLIC_FEEDBACK_URL || "";
const DEVICE_NOTE = "Songs are saved on this device only.";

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

const chipBase =
  "inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors cursor-pointer";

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
  onTurnIntoSong,
  onDeleteSession,
}: ProjectsHomeProps) {
  const [screen, setScreen] = useState<"home" | "ideas">("home");
  const [view, setView] = useState<SongView>("all");
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const [beatsOpen, setBeatsOpen] = useState(false);
  const [songMenuId, setSongMenuId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [infoId, setInfoId] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const beatInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);

  const songs = useMemo(() => songsOf(sessions), [sessions]);
  const ideas = useMemo(() => ideasOf(sessions), [sessions]);
  const recent = useMemo(() => recentSong(sessions), [sessions]);
  const shown = useMemo(
    () => filterSongs(songs, view, query),
    [songs, view, query],
  );

  const menuSong = songs.find((s) => s.id === songMenuId) ?? null;
  const infoSong = sessions.find((s) => s.id === infoId) ?? null;

  const closeSongMenu = () => {
    setSongMenuId(null);
    setConfirmDelete(false);
  };

  const cards = useMemo<HomeCard[]>(() => {
    const ideaCard: HomeCard = {
      id: "ideas",
      accent: "#ff9f1c",
      icon: <Lightbulb className="h-6 w-6" />,
      title: "Ideas",
      subtitle:
        ideas.length > 0 ? `${ideas.length} to sort` : "Catch a line or a hum",
      cta: "Open ideas",
      onOpen: () => setScreen("ideas"),
    };
    const recentCard: HomeCard = recent
      ? {
          id: "recent",
          accent: accentFor(recent.id, recent.coverAccent),
          icon: <Play className="h-6 w-6" />,
          title: recent.title?.trim() || "Untitled Track",
          subtitle: `Recent · ${agoLine(recent)}`,
          cta: "Keep writing",
          onOpen: () => onOpenSession(recent.id),
        }
      : {
          id: "recent",
          accent: "#7b61ff",
          icon: <Play className="h-6 w-6" />,
          title: "Start a song",
          subtitle: "Write, or drop a beat",
          cta: "New song",
          onOpen: onCreateSong,
        };
    const beatsCard: HomeCard = {
      id: "beats",
      accent: "#2f7bff",
      icon: <Music2 className="h-6 w-6" />,
      title: "Beats",
      subtitle: beats.length === 1 ? "1 beat" : `${beats.length} beats`,
      cta: "Open beats",
      onOpen: () => setBeatsOpen(true),
    };
    return [ideaCard, recentCard, beatsCard];
  }, [ideas.length, recent, beats.length, onOpenSession, onCreateSong]);

  // Land on Recent when there is nothing in the inbox but there is a song to continue.
  const initialIndex = ideas.length === 0 && recent ? 1 : 0;

  const handleBeatFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = event.target.files;
    if (files && files.length > 0) await onImportBeatFiles(files);
    event.target.value = "";
  };

  const handleDragEnter = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFile(true);
  };
  const handleDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
  };
  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes("Files")) return;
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

  if (screen === "ideas") {
    return (
      <IdeasScreen
        ideas={ideas}
        onBack={() => setScreen("home")}
        onOpenIdea={onOpenSession}
        onTurnIntoSong={onTurnIntoSong}
        onDelete={onDeleteSession}
        onQuickIdea={onQuickIdea}
      />
    );
  }

  const hasNothing = songs.length === 0;
  // Nothing saved yet: show one focused first-run screen instead of empty chips and cards.
  const isBrandNew = songs.length === 0 && ideas.length === 0;

  return (
    <div
      className="relative h-svh w-full overflow-y-auto overflow-x-hidden bg-[var(--lq-bg)] text-[var(--lq-ink)]"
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

      <header className="flex items-center px-2 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-1">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Menu"
          className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--lq-ink)] cursor-pointer"
        >
          <Menu className="h-6 w-6" />
        </button>
        <h1
          className="flex-1 pr-11 text-center text-lg font-semibold tracking-wide"
          style={{ fontFamily: "var(--font-display)" }}
        >
          LYRIQ
        </h1>
      </header>

      {isBrandNew ? (
        <FirstRun
          onCreateSong={onCreateSong}
          onQuickIdea={onQuickIdea}
          onFromBeat={() => setBeatsOpen(true)}
        />
      ) : (
        <>
          {/* Create chips */}
          <div className="flex gap-2 overflow-x-auto px-4 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={onCreateSong}
              className={`${chipBase} bg-[var(--lq-cta)] text-[var(--lq-on-cta)] hover:bg-[var(--lq-cta-hover)]`}
            >
              <Plus className="h-4 w-4" />
              New song
            </button>
            <button
              type="button"
              onClick={onQuickIdea}
              className={`${chipBase} bg-[var(--lq-surface)] text-[var(--lq-ink)] border border-[var(--lq-keyline)]`}
            >
              <Mic className="h-4 w-4" />
              Idea
            </button>
            <button
              type="button"
              onClick={() => setBeatsOpen(true)}
              className={`${chipBase} bg-[var(--lq-surface)] text-[var(--lq-ink)] border border-[var(--lq-keyline)]`}
            >
              <Music2 className="h-4 w-4" />
              From a beat
            </button>
          </div>

          <p className="mt-3 text-center text-xs font-semibold tracking-[0.14em] text-[var(--lq-muted)]">
            YOUR STUFF
          </p>
          <HomeCarousel cards={cards} initialIndex={initialIndex} />
        </>
      )}

      {/* Songs */}
      {isBrandNew ? null : (
        <section
          className="px-4 pt-6 pb-[calc(2rem+env(safe-area-inset-bottom))]"
          aria-label="Songs"
        >
          <div className="flex items-baseline justify-between">
            <h2
              className="text-xl font-semibold"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Songs
            </h2>
            {songs.length > 0 ? (
              <span className="text-sm text-[var(--lq-muted)]">
                {songs.length}
              </span>
            ) : null}
          </div>

          {hasNothing ? (
            <button
              type="button"
              onClick={onCreateSong}
              className="mx-auto mt-6 flex w-full max-w-xs flex-col items-center rounded-3xl px-6 py-8 text-center cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="flex h-24 w-24 items-center justify-center rounded-[28px] text-4xl text-[rgb(245_245_247/0.9)]"
                style={{ background: coverGradient("#7b61ff") }}
              >
                ♪
              </span>
              <span
                className="mt-4 text-lg font-semibold"
                style={{ fontFamily: "var(--font-display)" }}
              >
                Write your first song
              </span>
              <span className="mt-1 text-sm text-[var(--lq-muted)]">
                Start with a line, or pick a beat.
              </span>
              <span className={`${primaryBtn} mt-5`}>New song</span>
            </button>
          ) : (
            <>
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {SONG_VIEWS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={view === v.id}
                    onClick={() => setView(v.id)}
                    className={`inline-flex min-h-[40px] shrink-0 items-center rounded-full px-4 text-sm font-medium transition-colors cursor-pointer ${
                      view === v.id
                        ? "bg-[var(--lq-ink)] text-[var(--lq-bg)]"
                        : "bg-[rgb(var(--lq-ink-rgb)/0.08)] text-[var(--lq-ink)]"
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>

              {songs.length >= SEARCH_MIN_SONGS ? (
                <div className="relative mt-3">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--lq-muted)]" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search titles and lyrics"
                    aria-label="Search songs"
                    className="min-h-[44px] w-full rounded-xl border border-[var(--lq-keyline)] bg-[var(--lq-surface)] pr-3 pl-9 text-base text-[var(--lq-ink)] outline-none focus:border-[var(--lq-accent)]"
                  />
                </div>
              ) : null}

              {shown.length === 0 ? (
                <p className="mt-8 text-center text-sm text-[var(--lq-muted)]">
                  No songs match.
                </p>
              ) : (
                <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-5">
                  {shown.map((song) => {
                    const stage = stageLabel(song.stage);
                    return (
                      <li key={song.id} className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenSession(song.id)}
                          className="block w-full text-left cursor-pointer"
                        >
                          <span
                            aria-hidden="true"
                            className="relative flex aspect-square w-full items-center justify-center rounded-2xl text-5xl font-semibold text-[rgb(245_245_247/0.8)]"
                            style={{
                              background: coverGradient(
                                accentFor(song.id, song.coverAccent),
                              ),
                            }}
                          >
                            {initialOf(song.title)}
                            {song.isFavorite ? (
                              <Pin className="absolute top-2.5 left-2.5 h-4 w-4 fill-current text-[#f5f5f7]" />
                            ) : null}
                          </span>
                        </button>
                        <div className="mt-2 flex items-start gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenSession(song.id)}
                            className="min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <span className="block truncate text-[15px] font-semibold">
                              {song.title?.trim() || "Untitled Track"}
                            </span>
                            <span className="block truncate text-xs text-[var(--lq-muted)]">
                              {songMeta(song)}
                            </span>
                            {stage ? (
                              <span className="block truncate text-xs text-[var(--lq-muted)]">
                                {stage}
                              </span>
                            ) : null}
                          </button>
                          <button
                            type="button"
                            onClick={() => setSongMenuId(song.id)}
                            aria-label={`More for ${song.title?.trim() || "Untitled Track"}`}
                            className="-mt-1 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--lq-muted)] hover:text-[var(--lq-ink)] cursor-pointer"
                          >
                            <MoreHorizontal className="h-5 w-5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </section>
      )}

      {/* Menu: library-wide actions. */}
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
              {" "}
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
        title={menuSong?.title?.trim() || "Untitled Track"}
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
              {menuSong.isFavorite ? "Unpin" : "Pin to top"}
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
              {confirmDelete ? "Tap again to delete song" : "Delete song"}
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
        beats={beats}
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
        <div className="pointer-events-none fixed inset-4 z-50 flex flex-col items-center justify-center rounded-3xl border border-dashed border-[var(--lq-accent)] bg-[rgb(0_0_0/0.8)] backdrop-blur-md">
          <Upload className="mb-3 h-7 w-7 text-[var(--lq-accent)]" />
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

/** The very first screen: one idea, one big button, two quiet alternatives. */
function FirstRun({
  onCreateSong,
  onQuickIdea,
  onFromBeat,
}: {
  onCreateSong: () => void;
  onQuickIdea: () => void;
  onFromBeat: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-[calc(100svh-6rem)] w-full max-w-sm flex-col items-center justify-center px-6 pb-[calc(2rem+env(safe-area-inset-bottom))] text-center">
      <span
        aria-hidden="true"
        className="flex h-28 w-28 items-center justify-center rounded-[32px] text-5xl text-[rgb(245_245_247/0.9)]"
        style={{ background: coverGradient("#7b61ff") }}
      >
        ♪
      </span>
      <h2
        className="mt-6 text-[28px] leading-tight font-semibold"
        style={{ fontFamily: "var(--font-display)" }}
      >
        Drop a beat.
        <br />
        Write the song.
      </h2>
      <p className="mt-2 text-[15px] text-[var(--lq-muted)]">
        Start with a line, or pick a beat and write over it.
      </p>

      <button
        type="button"
        onClick={onCreateSong}
        className={`${primaryBtn} mt-8 min-h-[52px] w-full text-base`}
      >
        <Plus className="h-5 w-5" />
        Write a song
      </button>
      <button
        type="button"
        onClick={onFromBeat}
        className="mt-3 inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full border border-[var(--lq-keyline)] bg-[var(--lq-surface)] text-base font-medium text-[var(--lq-ink)] cursor-pointer"
      >
        <Music2 className="h-5 w-5" />
        Start from a beat
      </button>
      <button
        type="button"
        onClick={onQuickIdea}
        className="mt-1 inline-flex min-h-[48px] items-center gap-2 px-4 text-[15px] font-medium text-[var(--lq-muted)] hover:text-[var(--lq-ink)] cursor-pointer"
      >
        <Mic className="h-4 w-4" />
        Just catch an idea
      </button>
    </div>
  );
}
