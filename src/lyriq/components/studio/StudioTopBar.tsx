'use client';

import { memo, lazy, Suspense, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Home,
  Music,
  Settings,
  Play,
  Square,
  Trash2,
  UploadCloud,
  RefreshCw,
  X,
  Palette,
} from 'lucide-react';
import type { BeatAnalysis, ImportedBeat } from '../../types';
import type { BeatImportOptions } from '../Header';
import { BEAT_FILE_INPUT_ID } from '../Header';
import type { SyncSettings } from '../../utils/settings';
import { beatBlobKey, blobUrlRegistry } from '../../utils/storage';
import {
  createImmediateBeat,
  decodeBeatFile,
  isAudioFile,
  resolveLocalBeatArrangement,
  validateBeatFile,
} from '../../services/beatImport';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { shortBeatTitle } from '../home/BeatsSheet';

const SyncSettingsPanel = lazy(() => import('../SyncSettingsPanel'));
const LookSettingsSheet = lazy(() => import('../LookSettingsSheet'));

export interface StudioTopBarProps {
  mode: 'writer' | 'lyric';
  songTitle: string;
  bpm: number;
  onChangeBpm?: (newBpm: number) => void;
  importedBeat: ImportedBeat | null;
  onImportBeat?: (
    beat: ImportedBeat,
    analysis?: BeatAnalysis | null,
    options?: BeatImportOptions
  ) => void;
  onRemoveBeat?: () => void;
  onWipeAudioAndBeat?: () => void;
  onReanalyzeBeat?: () => void;
  onSetBeatTempo?: (bpm: number) => void;
  isAnalyzingBeatExternal?: boolean;
  isTakeInProgress?: boolean;
  isRecording?: boolean;
  isCountingDown?: boolean;
  countdownVal?: number | null;
  isReorderMode?: boolean;
  onExitReorderMode?: () => void;
  onOpenLibrary?: () => void;
  onNotify?: (text: string, tone?: 'info' | 'error') => void;
  syncSettings: SyncSettings;
  onChangeSyncSettings: (patch: Partial<SyncSettings>) => void;
  onResetSyncSettings: () => void;
  /** External trigger to open the beat sheet (e.g. tapping the Beat lane or + in the mixer sheet). */
  beatSheetTrigger?: number;
  /** Render the hidden file input only once across the two sibling panes. */
  mountFileInput?: boolean;
}

function StudioTopBar({
  mode,
  songTitle,
  bpm,
  onChangeBpm,
  importedBeat,
  onImportBeat,
  onRemoveBeat,
  onWipeAudioAndBeat,
  onReanalyzeBeat,
  onSetBeatTempo,
  isAnalyzingBeatExternal = false,
  isTakeInProgress = false,
  isRecording = false,
  isCountingDown = false,
  countdownVal = null,
  isReorderMode = false,
  onExitReorderMode,
  onOpenLibrary,
  onNotify,
  syncSettings,
  onChangeSyncSettings,
  onResetSyncSettings,
  beatSheetTrigger = 0,
  mountFileInput = false,
}: StudioTopBarProps) {
  const [isBeatSheetOpen, setIsBeatSheetOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isLookOpen, setIsLookOpen] = useState(false);
  const [isReadingBeat, setIsReadingBeat] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isBpmEditing, setIsBpmEditing] = useState(false);
  const [tempBpm, setTempBpm] = useState(String(Math.round(bpm)));
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const importTokenRef = useRef(0);
  const beatDialogRef = useRef<HTMLDivElement>(null);
  const settingsDialogRef = useRef<HTMLDivElement>(null);

  useDialogFocus(isBeatSheetOpen, beatDialogRef, () => {
    stopPreview();
    setIsBeatSheetOpen(false);
  });
  useDialogFocus(isSettingsOpen, settingsDialogRef, () => setIsSettingsOpen(false));

  useEffect(() => {
    setTempBpm(String(Math.round(bpm)));
  }, [bpm]);

  useEffect(() => {
    if (beatSheetTrigger > 0 && mountFileInput) {
      setIsBeatSheetOpen(true);
    }
  }, [beatSheetTrigger, mountFileInput]);

  useEffect(() => {
    if (isTakeInProgress) {
      setIsBpmEditing(false);
      setTempBpm(String(Math.round(bpm)));
    }
  }, [isTakeInProgress, bpm]);

  const stopPreview = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.onended = null;
      previewAudioRef.current.removeAttribute('src');
      previewAudioRef.current = null;
    }
    setIsPreviewPlaying(false);
  };

  useEffect(() => () => stopPreview(), []);

  const togglePreview = () => {
    if (!importedBeat?.audioUrl) return;
    if (isPreviewPlaying) {
      stopPreview();
      return;
    }
    stopPreview();
    const audio = new Audio(importedBeat.audioUrl);
    previewAudioRef.current = audio;
    audio.onended = () => setIsPreviewPlaying(false);
    audio.play().then(() => setIsPreviewPlaying(true)).catch(() => setIsPreviewPlaying(false));
  };

  const handleAudioFileUpload = async (file: File) => {
    if (!file || !onImportBeat) return;
    if (isTakeInProgress) {
      onNotify?.('Stop recording before changing the beat.');
      return;
    }
    const validationError = validateBeatFile(file);
    if (validationError) {
      onNotify?.(validationError, 'error');
      return;
    }

    stopPreview();
    const token = ++importTokenRef.current;
    const { beat: immediate, nameBpm } = createImmediateBeat(file, bpm);
    setIsBeatSheetOpen(false);
    setIsReadingBeat(true);

    let decoded: Awaited<ReturnType<typeof decodeBeatFile>> = null;
    try {
      decoded = await decodeBeatFile(file, immediate, nameBpm, bpm);
    } finally {
      if (token === importTokenRef.current) setIsReadingBeat(false);
    }
    if (token !== importTokenRef.current) {
      blobUrlRegistry.release(beatBlobKey(immediate.id));
      return;
    }
    if (!decoded) {
      blobUrlRegistry.release(beatBlobKey(immediate.id));
      onNotify?.('This audio file could not be read. Try exporting as WAV or MP3.', 'error');
      return;
    }

    const localArrangement =
      decoded.fallbackArrangement?.sections?.length
        ? decoded.fallbackArrangement
        : resolveLocalBeatArrangement(decoded.beat, bpm);
    const readyBeat: ImportedBeat = localArrangement
      ? { ...decoded.beat, arrangement: localArrangement }
      : decoded.beat;

    onImportBeat(readyBeat, localArrangement, {
      analysisWav: decoded.analysisWav,
      bpmPreference: decoded.bpmPreference,
      fileName: file.name,
      triggerBackgroundAnalysis: true,
    });
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleAudioFileUpload(file);
    if (e.target) e.target.value = '';
  };

  const handleBpmSubmit = () => {
    setIsBpmEditing(false);
    if (isTakeInProgress) {
      setTempBpm(String(Math.round(bpm)));
      onNotify?.('Stop recording before changing tempo.');
      return;
    }
    const parsed = parseInt(tempBpm, 10);
    if (!isNaN(parsed) && parsed >= 40 && parsed <= 240) {
      if (importedBeat && onSetBeatTempo) onSetBeatTempo(parsed);
      else onChangeBpm?.(parsed);
    } else {
      setTempBpm(String(Math.round(bpm)));
    }
  };

  const displayBpm = Math.round(importedBeat?.bpm ?? bpm);
  const displayBeatName = importedBeat ? shortBeatTitle(importedBeat.name) : '';
  const halfBpm = Math.round(displayBpm / 2);
  const doubleBpm = Math.round(displayBpm * 2);
  const isBusyBeat = isReadingBeat || isAnalyzingBeatExternal;

  return (
    <>
      {mountFileInput && (
        <input
          id={BEAT_FILE_INPUT_ID}
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
          onChange={handleFileInputChange}
          className="sr-only"
          aria-hidden="true"
          tabIndex={-1}
        />
      )}

      <header className="w-full shrink-0 px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 flex items-center justify-between gap-2 select-none">
        {/* Left: Home button (or Done during stanza reorder) */}
        {isReorderMode && onExitReorderMode ? (
          <button
            type="button"
            onClick={onExitReorderMode}
            className="h-10 px-4 rounded-full bg-[var(--lq-accent)] text-[var(--lq-on-accent)] text-xs font-semibold cursor-pointer transition-[background-color,opacity] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
          >
            Done
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenLibrary}
            aria-label="Back to songs"
            title="Home"
            className="w-10 h-10 rounded-full bg-[var(--lq-surface)] border border-[var(--lq-keyline)] text-[var(--lq-ink)] flex items-center justify-center cursor-pointer transition-[background-color,color,border-color] duration-150 hover:bg-[var(--lq-elevated)] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
          >
            <Home className="w-[18px] h-[18px]" strokeWidth={2} />
          </button>
        )}

        {/* Center: Quiet Beat + BPM pill (Writer) OR Song Title + Beat/REC subtitle (Lyric View) */}
        {mode === 'writer' ? (
          <button
            type="button"
            onClick={() => setIsBeatSheetOpen(true)}
            aria-label={importedBeat ? `Beat ${displayBeatName}, ${displayBpm} BPM` : 'Add beat'}
            className="min-h-[40px] max-w-[min(58vw,240px)] px-3.5 py-1.5 rounded-full bg-[var(--lq-surface)] border border-[var(--lq-keyline)] text-xs font-medium text-[var(--lq-muted)] hover:text-[var(--lq-ink)] hover:bg-[var(--lq-elevated)] flex items-center gap-1.5 cursor-pointer transition-[background-color,color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
          >
            {isBusyBeat ? (
              <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin text-[var(--lq-ink)]" />
            ) : (
              <Music className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
            )}
            <span className="truncate tabular-nums">
              {importedBeat ? `${displayBeatName} · ${displayBpm} BPM` : 'Add beat'}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIsBeatSheetOpen(true)}
            className="min-w-0 max-w-[min(58vw,260px)] flex flex-col items-center px-2.5 py-1 rounded-2xl cursor-pointer hover:bg-[var(--lq-surface)]/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
            title="Beat options"
          >
            <div className="flex items-center gap-1.5 max-w-full">
              {(isRecording || isCountingDown) && (
                <span className="w-2 h-2 rounded-full bg-[#E25845] animate-pulse shrink-0" />
              )}
              <span className="text-sm font-semibold text-[var(--lq-ink)] truncate">
                {songTitle || 'Untitled Track'}
              </span>
            </div>
            <span className="text-xs text-[var(--lq-muted)] tabular-nums truncate max-w-full">
              {isCountingDown
                ? `Count-in ${countdownVal ?? 4}`
                : isRecording
                  ? `Recording · ${importedBeat ? `${displayBeatName} ${displayBpm} BPM` : 'Acapella'}`
                  : importedBeat
                    ? `${displayBeatName} · ${displayBpm} BPM`
                    : 'Acapella'}
            </span>
          </button>
        )}

        {/* Right: Circular Settings button */}
        <button
          type="button"
          onClick={() => setIsSettingsOpen(true)}
          aria-label="Studio settings"
          title="Audio, sync & theme settings"
          className="w-10 h-10 rounded-full bg-[var(--lq-surface)] border border-[var(--lq-keyline)] text-[var(--lq-ink)] flex items-center justify-center cursor-pointer transition-[background-color,color,border-color] duration-150 hover:bg-[var(--lq-elevated)] shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
        >
          <Settings className="w-[18px] h-[18px]" strokeWidth={2} />
        </button>
      </header>

      {/* Beat Management Sheet (portaled to body so the 200% horizontal pager transform never shifts fixed sheets on mobile) */}
      {isBeatSheetOpen && typeof document !== 'undefined' && createPortal(
        <div
          ref={beatDialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Backing beat"
          className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4 lq-backdrop-in"
        >
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            onClick={() => {
              stopPreview();
              setIsBeatSheetOpen(false);
            }}
            className="lq-no-press absolute inset-0 cursor-default"
          />
          <div className="lq-sheet-in relative z-10 w-full sm:max-w-md max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-3xl bg-[var(--lq-surface)] border border-[var(--lq-keyline)] px-5 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-[var(--lq-ink)] shadow-2xl">
            <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-white/20 sm:hidden" aria-hidden="true" />
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Backing Beat</h2>
              <button
                type="button"
                onClick={() => {
                  stopPreview();
                  setIsBeatSheetOpen(false);
                }}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {importedBeat ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-black/25 border border-[var(--lq-keyline)] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{importedBeat.name}</p>
                    <p className="text-xs text-[var(--lq-muted)] tabular-nums mt-0.5">
                      {displayBpm} BPM · {Math.floor(importedBeat.duration / 60)}:{String(Math.floor(importedBeat.duration % 60)).padStart(2, '0')}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={togglePreview}
                      aria-label={isPreviewPlaying ? 'Stop beat preview' : 'Preview beat'}
                      className="w-10 h-10 rounded-full bg-white/[0.08] hover:bg-white/[0.14] flex items-center justify-center cursor-pointer"
                    >
                      {isPreviewPlaying ? (
                        <Square className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isTakeInProgress}
                      onClick={() => {
                        stopPreview();
                        onRemoveBeat?.();
                        setIsBeatSheetOpen(false);
                      }}
                      aria-label="Remove beat"
                      className="w-10 h-10 rounded-full bg-red-500/10 hover:bg-red-500/20 text-red-400 flex items-center justify-center cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Tempo row + half/double quick chips */}
                <div className="p-3 rounded-2xl bg-black/20 border border-[var(--lq-keyline)] flex items-center justify-between gap-2">
                  <span className="text-xs text-[var(--lq-muted)]">Tempo</span>
                  <div className="flex items-center gap-1.5">
                    {onSetBeatTempo && halfBpm >= 40 && (
                      <button
                        type="button"
                        disabled={isTakeInProgress || isBusyBeat}
                        onClick={() => onSetBeatTempo(halfBpm)}
                        className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium tabular-nums cursor-pointer disabled:opacity-40"
                        title="Half tempo"
                      >
                        ½×
                      </button>
                    )}
                    {isBpmEditing && !isTakeInProgress ? (
                      <input
                        type="number"
                        min={40}
                        max={240}
                        value={tempBpm}
                        onChange={(e) => setTempBpm(e.target.value)}
                        onBlur={handleBpmSubmit}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleBpmSubmit();
                          if (e.key === 'Escape') {
                            setIsBpmEditing(false);
                            setTempBpm(String(displayBpm));
                          }
                        }}
                        autoFocus
                        className="w-16 h-8 px-2 rounded-lg bg-black/60 border border-[var(--lq-accent)] text-center text-xs font-semibold tabular-nums outline-none"
                      />
                    ) : (
                      <button
                        type="button"
                        disabled={isTakeInProgress}
                        onClick={() => {
                          setTempBpm(String(displayBpm));
                          setIsBpmEditing(true);
                        }}
                        className="h-8 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold tabular-nums cursor-pointer disabled:opacity-40"
                      >
                        {displayBpm} BPM
                      </button>
                    )}
                    {onSetBeatTempo && doubleBpm <= 240 && (
                      <button
                        type="button"
                        disabled={isTakeInProgress || isBusyBeat}
                        onClick={() => onSetBeatTempo(doubleBpm)}
                        className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium tabular-nums cursor-pointer disabled:opacity-40"
                        title="Double tempo"
                      >
                        2×
                      </button>
                    )}
                  </div>
                </div>

                {onReanalyzeBeat && !importedBeat.isStarter && (
                  <button
                    type="button"
                    disabled={isBusyBeat || isTakeInProgress}
                    onClick={() => {
                      stopPreview();
                      setIsBeatSheetOpen(false);
                      onReanalyzeBeat();
                    }}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-[var(--lq-keyline)] text-xs font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isBusyBeat ? 'animate-spin' : ''}`} />
                    <span>{isBusyBeat ? 'Analyzing sections…' : 'Re-analyze beat sections'}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isTakeInProgress}
                  onClick={() => {
                    stopPreview();
                    document.getElementById(BEAT_FILE_INPUT_ID)?.click();
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-[var(--lq-keyline)] text-xs font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>Replace audio file</span>
                </button>

                {onWipeAudioAndBeat && (
                  <button
                    type="button"
                    disabled={isTakeInProgress}
                    onClick={() => {
                      stopPreview();
                      setIsBeatSheetOpen(false);
                      onWipeAudioAndBeat();
                    }}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-red-500/10 hover:bg-red-500/15 border border-red-500/20 text-xs font-medium text-red-400 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Wipe recordings &amp; beat</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingOver(true);
                  }}
                  onDragLeave={() => setIsDraggingOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingOver(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file && isAudioFile(file)) void handleAudioFileUpload(file);
                    else if (file) onNotify?.('That file does not look like audio. Try MP3, WAV or M4A.', 'error');
                  }}
                  onClick={() => document.getElementById(BEAT_FILE_INPUT_ID)?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      document.getElementById(BEAT_FILE_INPUT_ID)?.click();
                    }
                  }}
                  className={`border border-dashed rounded-2xl p-6 text-center cursor-pointer transition-colors flex flex-col items-center gap-2 ${
                    isDraggingOver
                      ? 'border-[var(--lq-accent)] bg-white/[0.06]'
                      : 'border-[var(--lq-keyline)] hover:border-white/30 bg-black/20'
                  }`}
                >
                  <div className="w-11 h-11 rounded-full bg-white/[0.08] flex items-center justify-center">
                    <UploadCloud className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-medium">Choose a beat file</p>
                  <p className="text-xs text-[var(--lq-muted)]">MP3, WAV, M4A, AAC, FLAC</p>
                </div>

                {onChangeBpm && (
                  <div className="p-3 rounded-2xl bg-black/20 border border-[var(--lq-keyline)] flex items-center justify-between text-xs">
                    <span className="text-[var(--lq-muted)]">Count-in tempo</span>
                    {isBpmEditing && !isTakeInProgress ? (
                      <input
                        type="number"
                        min={40}
                        max={240}
                        value={tempBpm}
                        onChange={(e) => setTempBpm(e.target.value)}
                        onBlur={handleBpmSubmit}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleBpmSubmit();
                          if (e.key === 'Escape') {
                            setIsBpmEditing(false);
                            setTempBpm(String(displayBpm));
                          }
                        }}
                        autoFocus
                        className="w-16 h-8 px-2 rounded-lg bg-black/60 border border-[var(--lq-accent)] text-center text-xs font-semibold tabular-nums outline-none"
                      />
                    ) : (
                      <button
                        type="button"
                        disabled={isTakeInProgress}
                        onClick={() => {
                          setTempBpm(String(displayBpm));
                          setIsBpmEditing(true);
                        }}
                        className="h-8 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold tabular-nums cursor-pointer"
                      >
                        {displayBpm} BPM
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* Studio Settings Sheet (portaled to body for clean mobile positioning outside transformed pager) */}
      {isSettingsOpen && typeof document !== 'undefined' && createPortal(
        <div
          ref={settingsDialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Studio settings"
          className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4 lq-backdrop-in"
        >
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            onClick={() => setIsSettingsOpen(false)}
            className="lq-no-press absolute inset-0 cursor-default"
          />
          <div className="lq-sheet-in relative z-10 w-full sm:max-w-md max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-3xl bg-[var(--lq-surface)] border border-[var(--lq-keyline)] px-5 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-[var(--lq-ink)] shadow-2xl space-y-4">
            <div className="mx-auto mb-1 h-1 w-9 rounded-full bg-white/20 sm:hidden" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Studio Settings</h2>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <Suspense fallback={null}>
              <SyncSettingsPanel
                settings={syncSettings}
                onChange={onChangeSyncSettings}
                onReset={onResetSyncSettings}
                className="!w-full !max-h-none !shadow-none !border-[var(--lq-keyline)] !bg-black/20"
              />
            </Suspense>

            <button
              type="button"
              onClick={() => {
                setIsSettingsOpen(false);
                setIsLookOpen(true);
              }}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-black/20 hover:bg-white/[0.06] border border-[var(--lq-keyline)] flex items-center justify-between text-xs font-medium cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-[var(--lq-muted)]" />
                <span>Theme &amp; Font</span>
              </span>
              <span className="text-[var(--lq-muted)]">Change</span>
            </button>
          </div>
        </div>,
        document.body
      )}

      {isLookOpen && (
        <Suspense fallback={null}>
          <LookSettingsSheet open={isLookOpen} onClose={() => setIsLookOpen(false)} />
        </Suspense>
      )}
    </>
  );
}

export default memo(StudioTopBar);
