'use client';

import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Share,
  X,
  Mic,
  Music,
  Plus,
  MoreHorizontal,
  Play,
  Pause,
  Volume2,
  VolumeX,
  RotateCw,
  Trash2,
  Timer,
} from 'lucide-react';
import { motion, AnimatePresence, useDragControls } from 'framer-motion';
import type { ImportedBeat, SongSection } from '../../types';
import type { SectionTiming } from '../../utils/timeline';
import { findVocalAtTime, takeAnchorSec } from '../../utils/timeline';
import type { SyncSettings } from '../../utils/settings';
import { shareAudioFile } from '../../hooks/usePwaCapabilities';
import { Bars } from '../Bars';
import { shortBeatTitle } from '../home/BeatsSheet';

export type MixerSheetState = 'closed' | 'half' | 'full';

export interface MinimalMixerSheetProps {
  sheetState: MixerSheetState;
  onChangeSheetState: (next: MixerSheetState) => void;
  songTitle: string;
  sections: SongSection[];
  sectionTimings: SectionTiming[];
  activeSectionId: string | null;
  currentlyPlayingSectionId: string | null;
  currentTime: number;
  totalDuration: number;
  isPlaying: boolean;
  isRecording: boolean;
  isCountingDown: boolean;
  countdownVal: number | null;
  importedBeat: ImportedBeat | null;
  activeTakeIndices: Record<string, number>;
  transcribingTakeIds: Readonly<Record<string, true>>;
  isVocalMuted: boolean;
  syncSettings: SyncSettings;
  liveWaveformRef: RefObject<number[]>;
  recordingStartSecRef: RefObject<number>;
  onChangeSyncSettings: (patch: Partial<SyncSettings>) => void;
  onSeekToTime: (timeSec: number) => void;
  onTogglePlay: () => void;
  onToggleRecord: () => void;
  onSelectTakeIndex: (sectionId: string, takeIndex: number) => void;
  onToggleMuteVocal: () => void;
  onDeleteTake: (sectionId: string, takeId: string) => void;
  onRetryTranscription: (sectionId: string, takeId: string) => void;
  onOpenBeatPicker: () => void;
  onShareSong: () => void;
}

const PX_PER_SEC = 28;
const LABEL_GUTTER_PX = 104;

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/**
 * Lyric Studio-inspired minimal multi-lane recording & audio sheet:
 * - Closed by default; rises to half-height on Record/Sliders, expands to full-height via top handle.
 * - Symmetric 3-column header: [Share] left | [T1 T2 ...] dead-center | [×] right.
 * - Ultra-clean center-playhead scrolling waveform (Vocal lavender + Beat stone, zero vertical boundary lines).
 * - Minimal 3-control bottom bar: [...] (Count-in, Mute vocals, Retry, Delete — no metronome) | [Record/Stop pill] | [Play/Pause].
 */
function MinimalMixerSheet({
  sheetState,
  onChangeSheetState,
  songTitle,
  sections,
  sectionTimings,
  activeSectionId,
  currentlyPlayingSectionId,
  currentTime,
  totalDuration,
  isPlaying,
  isRecording,
  isCountingDown,
  countdownVal,
  importedBeat,
  activeTakeIndices,
  transcribingTakeIds,
  isVocalMuted,
  syncSettings,
  liveWaveformRef,
  recordingStartSecRef,
  onChangeSyncSettings,
  onSeekToTime,
  onTogglePlay,
  onToggleRecord,
  onSelectTakeIndex,
  onToggleMuteVocal,
  onDeleteTake,
  onRetryTranscription,
  onOpenBeatPicker,
  onShareSong,
}: MinimalMixerSheetProps) {
  const dragControls = useDragControls();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrubRef = useRef<{ startX: number; startTime: number } | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Resolve the active section + takes shown in the centered T1 / T2 pill
  const effectiveSectionId = currentlyPlayingSectionId || activeSectionId || sections[0]?.id;
  const activeSection = sections.find(s => s.id === effectiveSectionId) || sections[0];

  const takeSection = useMemo(() => {
    if ((activeSection?.voiceNotes?.length ?? 0) > 0) return activeSection;
    const hit =
      findVocalAtTime(sections, sectionTimings, activeTakeIndices, currentTime) ??
      (totalDuration > 0 && currentTime >= totalDuration
        ? findVocalAtTime(sections, sectionTimings, activeTakeIndices, Math.max(0, totalDuration - 0.05))
        : null);
    if (hit) return sections.find(s => s.id === hit.sectionId) || activeSection;
    return activeSection;
  }, [activeSection, sections, sectionTimings, activeTakeIndices, currentTime, totalDuration]);

  const activeTakes = takeSection?.voiceNotes || [];
  const currentTakeIdx = takeSection ? Math.min(activeTakeIndices[takeSection.id] ?? 0, Math.max(0, activeTakes.length - 1)) : 0;
  const currentTake = activeTakes[currentTakeIdx] ?? null;

  const isTranscribing = Boolean(
    currentTake && (transcribingTakeIds[currentTake.id] || currentTake.transcriptionStatus === 'pending')
  );
  const isTranscriptionFailed = Boolean(
    currentTake && !isTranscribing && currentTake.transcriptionStatus === 'failed'
  );

  // Close options when sheet closes or recording starts
  useEffect(() => {
    if (sheetState === 'closed' || isRecording || isCountingDown) {
      setOptionsOpen(false);
      setConfirmDeleteId(null);
    }
  }, [sheetState, isRecording, isCountingDown]);

  // Escape key closes sheet
  useEffect(() => {
    if (sheetState === 'closed') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isRecording && !isCountingDown) {
        if (optionsOpen) setOptionsOpen(false);
        else onChangeSheetState('closed');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheetState, isRecording, isCountingDown, optionsOpen, onChangeSheetState]);

  // Mirror latest values into refs for 60fps canvas animation without restarting RAF
  const drawStateRef = useRef({
    currentTime,
    totalDuration,
    isRecording,
    isVocalMuted,
    importedBeat,
    currentTake,
    takeSectionTiming: sectionTimings.find(st => st.id === takeSection?.id) ?? null,
    loopedTiming: (() => {
      const looped = sections.find(s => s.isLooping);
      return looped ? sectionTimings.find(st => st.id === looped.id) ?? null : null;
    })(),
  });

  drawStateRef.current = {
    currentTime,
    totalDuration,
    isRecording,
    isVocalMuted,
    importedBeat,
    currentTake,
    takeSectionTiming: sectionTimings.find(st => st.id === takeSection?.id) ?? null,
    loopedTiming: (() => {
      const looped = sections.find(s => s.isLooping);
      return looped ? sectionTimings.find(st => st.id === looped.id) ?? null : null;
    })(),
  };

  // 60fps Lyric Studio Center-Playhead Scrolling Waveform Canvas (zero vertical section lines!)
  useEffect(() => {
    if (sheetState === 'closed') return;
    let raf = 0;

    const draw = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 10 && rect.height > 10) {
          const dpr = window.devicePixelRatio || 1;
          const cw = Math.round(rect.width * dpr);
          const ch = Math.round(rect.height * dpr);
          if (canvas.width !== cw || canvas.height !== ch) {
            canvas.width = cw;
            canvas.height = ch;
          }

          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.scale(dpr, dpr);
            ctx.clearRect(0, 0, rect.width, rect.height);

            const s = drawStateRef.current;
            const width = rect.width;
            const height = rect.height;
            // Geometric horizontal center — aligns dead-straight with centered T1/T2 pill and Record pill!
            const centerX = Math.round(width * 0.5);
            const hasBeat = Boolean(s.importedBeat?.audioUrl);
            const laneH = 34;
            const midY = height / 2;
            const vocalY = hasBeat ? midY - 40 : midY - 17;
            const beatY = midY + 6;

            const drawRibbon = (
              samples: number[],
              durationSec: number,
              startSec: number,
              y: number,
              color: string,
              alpha: number,
              clipAtCenter: boolean
            ) => {
              if (!samples.length || durationSec <= 0) return;
              const xStart = centerX + (startSec - s.currentTime) * PX_PER_SEC;
              const xEnd = Math.min(
                clipAtCenter ? centerX : width + 24,
                xStart + durationSec * PX_PER_SEC
              );
              if (xEnd < LABEL_GUTTER_PX || xStart > width) return;

              // Subtle lane clip backing
              const boxLeft = Math.max(LABEL_GUTTER_PX, xStart);
              const boxRight = Math.min(width, xEnd);
              if (boxRight > boxLeft) {
                ctx.save();
                ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
                ctx.beginPath();
                ctx.roundRect(boxLeft, y, boxRight - boxLeft, laneH, 6);
                ctx.fill();
                ctx.restore();
              }

              // Smooth mirrored waveform ribbon
              ctx.save();
              ctx.beginPath();
              ctx.rect(LABEL_GUTTER_PX, y, width - LABEL_GUTTER_PX, laneH);
              ctx.clip();

              ctx.fillStyle = color;
              ctx.globalAlpha = alpha;
              const cy = y + laneH / 2;
              const stepSec = durationSec / samples.length;
              const maxX = clipAtCenter ? centerX : width + 8;

              ctx.beginPath();
              let started = false;
              for (let i = 0; i < samples.length; i++) {
                const sx = xStart + i * stepSec * PX_PER_SEC;
                if (sx < LABEL_GUTTER_PX - 6) continue;
                if (sx > maxX) break;
                const amp = Math.max(0.06, Math.min(1, samples[i])) * (laneH * 0.44);
                if (!started) {
                  ctx.moveTo(sx, cy - amp);
                  started = true;
                } else {
                  ctx.lineTo(sx, cy - amp);
                }
              }
              for (let i = samples.length - 1; i >= 0; i--) {
                const sx = xStart + i * stepSec * PX_PER_SEC;
                if (sx < LABEL_GUTTER_PX - 6 || sx > maxX) continue;
                const amp = Math.max(0.06, Math.min(1, samples[i])) * (laneH * 0.44);
                ctx.lineTo(sx, cy + amp);
              }
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            };

            // 1. Beat lane (muted warm stone)
            if (hasBeat && s.importedBeat) {
              const beatWave = s.importedBeat.waveform?.length ? s.importedBeat.waveform : [0.35, 0.5, 0.4, 0.6];
              const beatDur = s.importedBeat.duration || s.totalDuration || 30;
              drawRibbon(beatWave, beatDur, 0, beatY, '#8A8A84', 0.68, false);
            }

            // 2. Vocal lane (lavender live recording OR saved active take)
            if (s.isRecording) {
              const liveSamples = liveWaveformRef.current || [];
              const recStart = recordingStartSecRef.current ?? 0;
              const elapsed = Math.max(0.2, s.currentTime - recStart);
              drawRibbon(liveSamples, elapsed, recStart, vocalY, '#C496FF', 0.95, true);
            } else if (s.currentTake && s.currentTake.waveform?.length) {
              const anchor = takeAnchorSec(s.currentTake, s.takeSectionTiming?.start ?? 0);
              drawRibbon(
                s.currentTake.waveform,
                Math.max(0.5, s.currentTake.duration),
                anchor,
                vocalY,
                '#C496FF',
                s.isVocalMuted ? 0.2 : 0.86,
                false
              );
            }

            // 3. Soft loop tint if a section is looped (no vertical divider lines!)
            if (s.loopedTiming) {
              const lx = centerX + (s.loopedTiming.start - s.currentTime) * PX_PER_SEC;
              const lw = (s.loopedTiming.end - s.loopedTiming.start) * PX_PER_SEC;
              const clipL = Math.max(LABEL_GUTTER_PX, lx);
              const clipR = Math.min(width, lx + lw);
              if (clipR > clipL) {
                ctx.save();
                ctx.fillStyle = '#22D3EE';
                ctx.globalAlpha = 0.08;
                ctx.fillRect(clipL, 10, clipR - clipL, height - 20);
                ctx.restore();
              }
            }

            // 4. Crisp fixed center vertical playhead line
            ctx.save();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 2;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(centerX, 10);
            ctx.lineTo(centerX, height - 10);
            ctx.stroke();
            ctx.restore();

            ctx.restore();
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [sheetState, liveWaveformRef, recordingStartSecRef]);

  const effectiveDuration = Math.max(1, totalDuration);

  const handleTimelineDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isRecording || isCountingDown) return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubRef.current = { startX: e.clientX, startTime: currentTime };
  };

  const handleTimelineMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubRef.current) return;
    const dx = e.clientX - scrubRef.current.startX;
    const nextTime = Math.max(0, Math.min(effectiveDuration, scrubRef.current.startTime - dx / PX_PER_SEC));
    onSeekToTime(nextTime);
  };

  const handleTimelineUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubRef.current) return;
    scrubRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const handleShareClick = async () => {
    if (currentTake?.audioBlob && !isRecording && !isCountingDown) {
      const shared = await shareAudioFile(currentTake.audioBlob, `LYRIQ ${songTitle || 'take'}`);
      if (!shared) onShareSong(); // No file sharing here: fall back to the lyrics, which always says what happened.
    } else {
      onShareSong();
    }
  };

  const isOpen = sheetState !== 'closed';
  const isFull = sheetState === 'full';
  const draggedSheetRef = useRef(false);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="minimal-mixer-sheet"
          id="minimal-mixer-sheet"
          role="dialog"
          aria-label="Tracks and recording mixer"
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', stiffness: 400, damping: 36 }}
          drag="y"
          dragControls={dragControls}
          dragListener={false}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={0.18}
          onDragStart={() => {
            draggedSheetRef.current = true;
          }}
          onDragEnd={(_, info) => {
            window.setTimeout(() => {
              draggedSheetRef.current = false;
            }, 60);
            if (isRecording || isCountingDown) return;
            if (info.offset.y > 48 || info.velocity.y > 320) {
              if (isFull) onChangeSheetState('half');
              else onChangeSheetState('closed');
            } else if (info.offset.y < -48 || info.velocity.y < -320) {
              onChangeSheetState('full');
            }
          }}
          className={`fixed inset-x-0 bottom-0 z-40 max-w-xl mx-auto rounded-t-[28px] bg-[#121211] border-t border-x border-white/[0.08] text-[#F5F5F0] shadow-[0_-16px_48px_rgba(0,0,0,0.55)] flex flex-col select-none transition-[height] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
            isFull ? 'h-[calc(100dvh-2.75rem)]' : 'h-[348px]'
          }`}
        >
          {/* Top Grab Handle (tap to expand half ↔ full, drag up/down to resize/close) */}
          <button
            type="button"
            aria-label={isFull ? 'Collapse tracks sheet' : 'Expand tracks sheet'}
            onPointerDown={e => {
              if (!isRecording && !isCountingDown) dragControls.start(e);
            }}
            onClick={() => {
              if (draggedSheetRef.current) return;
              onChangeSheetState(isFull ? 'half' : 'full');
            }}
            className="lq-no-press w-full min-h-[44px] -mb-2 flex items-center justify-center cursor-pointer touch-none shrink-0 group focus-visible:outline-none"
          >
            <span className="w-10 h-1 rounded-full bg-white/25 group-hover:bg-white/50 transition-colors" />
          </button>

          {/* Symmetric 3-Column Header: Share (left) | T1 T2 (dead-center!) | Close (right) */}
          <div className="px-5 pt-0.5 pb-2 grid grid-cols-3 items-center shrink-0">
            <div className="flex justify-start">
              <button
                type="button"
                onClick={() => void handleShareClick()}
                disabled={isRecording || isCountingDown}
                aria-label="Share take or song"
                title="Share"
                className="w-11 h-11 rounded-full bg-[#1E1E1C] hover:bg-white/[0.12] flex items-center justify-center cursor-pointer transition-[background-color,opacity] duration-150 disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                <Share className="w-4 h-4" strokeWidth={2} />
              </button>
            </div>

            {/* Dead-Center T1 / T2 Take Switcher Pill */}
            <div className="flex justify-center">
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-[#1E1E1C] max-w-full overflow-x-auto no-scrollbar">
                {activeTakes.length > 0 ? (
                  activeTakes.map((take, idx) => {
                    const isSelected = idx === currentTakeIdx;
                    const takePending = Boolean(
                      transcribingTakeIds[take.id] || take.transcriptionStatus === 'pending'
                    );
                    return (
                      <button
                        key={take.id}
                        type="button"
                        disabled={isRecording || isCountingDown}
                        onClick={() => takeSection && onSelectTakeIndex(takeSection.id, idx)}
                        className={`min-h-[32px] px-3 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap disabled:opacity-50 ${
                          isSelected
                            ? 'bg-[#F5F5F0] text-[#121211]'
                            : 'text-[#8A8A84] hover:text-[#F5F5F0]'
                        }`}
                      >
                        <span>{`T${idx + 1}`}</span>
                        {takePending && <Bars className="h-2.5 w-3" />}
                      </button>
                    );
                  })
                ) : (
                  <span className="px-3 py-1 text-xs text-[#8A8A84]">
                    {isRecording ? 'T1' : 'No takes'}
                  </span>
                )}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={isRecording || isCountingDown}
                onClick={() => onChangeSheetState('closed')}
                aria-label="Close mixer sheet"
                title="Close"
                className="w-11 h-11 rounded-full bg-[#1E1E1C] hover:bg-white/[0.12] flex items-center justify-center cursor-pointer transition-[background-color,opacity] duration-150 disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                <X className="w-4 h-4" strokeWidth={2} />
              </button>
            </div>
          </div>

          {/* Multi-Lane Center-Playhead Scrolling Timeline */}
          <div className="flex-1 min-h-0 relative px-4 flex flex-col justify-center">
            <div
              onPointerDown={handleTimelineDown}
              onPointerMove={handleTimelineMove}
              onPointerUp={handleTimelineUp}
              onPointerCancel={handleTimelineUp}
              className={`relative w-full h-full min-h-[146px] flex flex-col justify-center touch-none ${
                isRecording || isCountingDown ? 'cursor-default' : 'cursor-ew-resize'
              }`}
            >
              <canvas ref={canvasRef} className="w-full h-full block" />

              {/* Left Track Labels */}
              <div className="absolute left-1 top-1/2 -translate-y-1/2 flex flex-col gap-4 pointer-events-none">
                <button
                  type="button"
                  onClick={onToggleMuteVocal}
                  title={isVocalMuted ? 'Unmute vocal' : 'Mute vocal'}
                  className="pointer-events-auto min-h-[34px] flex items-center gap-2 text-left cursor-pointer transition-opacity duration-150"
                >
                  <Mic className="w-4 h-4 text-[#C496FF] shrink-0" strokeWidth={2} />
                  <span
                    className={`text-xs font-medium text-[#C496FF] ${
                      isVocalMuted ? 'opacity-40 line-through' : ''
                    }`}
                  >
                    Vocal
                  </span>
                </button>

                {importedBeat && (
                  <button
                    type="button"
                    onClick={onOpenBeatPicker}
                    title="Change backing beat"
                    className="pointer-events-auto min-h-[34px] flex items-center gap-2 text-left cursor-pointer transition-opacity duration-150"
                  >
                    <Music className="w-4 h-4 text-[#8A8A84] shrink-0" strokeWidth={2} />
                    <span className="text-xs font-medium text-[#8A8A84] truncate max-w-[82px]">
                      {shortBeatTitle(importedBeat.name)}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isRecording || isCountingDown}
                  onClick={() => {
                    if (!importedBeat) onOpenBeatPicker();
                    else onToggleRecord();
                  }}
                  aria-label={importedBeat ? 'Record new take' : 'Add backing beat'}
                  title={importedBeat ? 'Record new take' : 'Add backing beat'}
                  className="pointer-events-auto w-11 h-11 -ml-2 rounded-full bg-white/[0.04] flex items-center justify-center text-[#F5F5F0]/80 hover:text-[#F5F5F0] hover:bg-white/[0.1] transition-[background-color,color,opacity] duration-150 cursor-pointer disabled:opacity-30"
                >
                  <Plus className="w-4 h-4" strokeWidth={2} />
                </button>
              </div>
            </div>
          </div>

          {/* Centered Timestamp */}
          <div className="text-center pb-2 shrink-0">
            <span className="text-xs font-medium tabular-nums text-[#8A8A84]">
              {isCountingDown
                ? `Count-in ${countdownVal ?? 4}`
                : isRecording
                  ? formatTime(currentTime)
                  : `${formatTime(currentTime)} / ${formatTime(effectiveDuration)}`}
            </span>
          </div>

          {/* Minimal 3-Control Bottom Transport (aligned vertically with T1/T2 & playhead) */}
          <div className="px-8 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))] grid grid-cols-3 items-center shrink-0 relative">
            {/* Inline `...` Options Popover (Count-in, Mute vocals, Retry, Delete — NO metronome!) */}
            {optionsOpen && !isRecording && !isCountingDown && (
              <div
                role="menu"
                aria-label="Mixer options"
                className="absolute bottom-full left-5 right-5 mb-2 max-h-[45dvh] overflow-y-auto overscroll-contain rounded-2xl bg-[#1E1E1C] border border-white/[0.1] p-1.5 shadow-2xl z-50 flex flex-col gap-0.5 origin-bottom-left animate-fadeIn"
              >
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={syncSettings.countIn}
                  onClick={() => onChangeSyncSettings({ countIn: !syncSettings.countIn })}
                  className="w-full min-h-[44px] px-3 rounded-xl flex items-center justify-between text-xs font-medium hover:bg-white/[0.06] cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Timer className="w-4 h-4 text-[#8A8A84]" />
                    <span>Count-in</span>
                  </span>
                  <span className={syncSettings.countIn ? 'text-[#22D3EE]' : 'text-[#8A8A84]'}>
                    {syncSettings.countIn ? 'On' : 'Off'}
                  </span>
                </button>

                {activeTakes.length > 0 && (
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={isVocalMuted}
                    onClick={onToggleMuteVocal}
                    className="w-full min-h-[44px] px-3 rounded-xl flex items-center justify-between text-xs font-medium hover:bg-white/[0.06] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      {isVocalMuted ? (
                        <VolumeX className="w-4 h-4 text-[#8A8A84]" />
                      ) : (
                        <Volume2 className="w-4 h-4 text-[#8A8A84]" />
                      )}
                      <span>Mute vocals</span>
                    </span>
                    <span className={isVocalMuted ? 'text-[#22D3EE]' : 'text-[#8A8A84]'}>
                      {isVocalMuted ? 'On' : 'Off'}
                    </span>
                  </button>
                )}

                {isTranscriptionFailed && takeSection && currentTake && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOptionsOpen(false);
                      onRetryTranscription(takeSection.id, currentTake.id);
                    }}
                    className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium hover:bg-white/[0.06] cursor-pointer"
                  >
                    <RotateCw className="w-4 h-4 text-[#8A8A84]" />
                    <span>Retry transcription</span>
                  </button>
                )}

                {currentTake && takeSection && (
                  confirmDeleteId === currentTake.id ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onDeleteTake(takeSection.id, currentTake.id);
                        setConfirmDeleteId(null);
                        setOptionsOpen(false);
                      }}
                      className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-semibold text-red-300 bg-red-500/15 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Tap again to delete T{currentTakeIdx + 1}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => setConfirmDeleteId(currentTake.id)}
                      className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-medium text-red-400 hover:bg-red-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete T{currentTakeIdx + 1}</span>
                    </button>
                  )
                )}
              </div>
            )}

            {/* Left: `...` Options */}
            <div className="flex justify-start">
              <button
                type="button"
                onClick={() => {
                  setOptionsOpen(v => !v);
                  setConfirmDeleteId(null);
                }}
                aria-label="Recording options"
                aria-expanded={optionsOpen}
                className={`w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-[color,opacity] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                  isRecording || isCountingDown
                    ? 'opacity-0 pointer-events-none'
                    : optionsOpen
                      ? 'text-[#22D3EE]'
                      : 'text-[#F5F5F0]/80 hover:text-[#F5F5F0]'
                }`}
              >
                <MoreHorizontal className="w-5 h-5" />
              </button>
            </div>

            {/* Center: Lyric Studio Pill Record / Stop Button */}
            <div className="flex justify-center">
              <button
                type="button"
                onClick={onToggleRecord}
                data-guide="record"
                aria-label={
                  isCountingDown
                    ? 'Cancel count-in'
                    : isRecording
                      ? 'Stop recording'
                      : 'Start recording'
                }
                className="w-20 h-11 rounded-full bg-[#1E1E1C] hover:bg-[#2A2A27] border border-white/[0.09] flex items-center justify-center cursor-pointer transition-[background-color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
              >
                {isCountingDown ? (
                  <span className="text-sm font-bold tabular-nums text-amber-400 animate-pulse">
                    {countdownVal ?? 4}
                  </span>
                ) : (
                  <span
                    className={`bg-[#F5F5F0] transition-[width,height,border-radius] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                      isRecording ? 'w-3.5 h-3.5 rounded-[3px] animate-pulse' : 'w-3.5 h-3.5 rounded-full'
                    }`}
                  />
                )}
              </button>
            </div>

            {/* Right: Play / Pause */}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onTogglePlay}
                data-guide="play"
                disabled={isRecording || isCountingDown}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className={`w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-[color,opacity] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                  isRecording || isCountingDown
                    ? 'opacity-0 pointer-events-none'
                    : 'text-[#F5F5F0]/85 hover:text-[#F5F5F0]'
                }`}
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

export default memo(MinimalMixerSheet);
