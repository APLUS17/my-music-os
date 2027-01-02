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
import {
  Play,
  Pause,
  Square,
  SlidersHorizontal,
  ChevronRight,
  FileText,
  Check,
  Mic,
} from 'lucide-react';
import type { ImportedBeat, SongSection, Take } from '../../types';
import { getSectionTakeCode } from '../../types';
import { distributeLines, pickActiveLine, takeAnchorSec, type SectionTiming } from '../../utils/timeline';
import { missingLines } from '../../utils/insertLines';
import type { SyncSettings } from '../../utils/settings';
import { Bars } from '../Bars';

export interface LyricStageViewProps {
  sections: SongSection[];
  sectionTimings: SectionTiming[];
  activeSection: SongSection | null;
  activeTake: Take | null;
  currentTakeIndex: number;
  isTranscribingTake: boolean;
  currentTime: number;
  totalDuration: number;
  isPlaying: boolean;
  isRecording: boolean;
  isCountingDown: boolean;
  countdownVal: number | null;
  importedBeat: ImportedBeat | null;
  syncSettings: SyncSettings;
  liveWaveformRef: RefObject<number[]>;
  /** True when Lyric View is the currently visible sibling screen. */
  isVisible: boolean;
  onSeekToTime: (timeSec: number) => void;
  onSeekToLine: (sectionId: string | undefined, timeSec: number) => void;
  onJumpToSection: (sectionId: string) => void;
  onToggleSectionLoop: (sectionId: string) => void;
  onTogglePlay: () => void;
  onToggleRecord: () => void;
  onToggleMixerSheet: () => void;
  onBackToWriter: () => void;
  onInsertLine: (sectionId: string, lineText: string) => void;
  onInsertAll: (sectionId: string, lines: string[]) => void;
}

interface StageLine {
  id: string;
  sectionId: string;
  text: string;
  startSec: number;
  endSec: number;
  isFirstInSection: boolean;
  fromTakeTranscript: boolean;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function formatSectionPillLabels(sections: SongSection[]): string[] {
  const counts = new Map<string, number>();
  sections.forEach(s => {
    const key = s.type === 'none' ? 'section' : s.type;
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  const seen = new Map<string, number>();
  return sections.map((s, idx) => {
    const key = s.type === 'none' ? 'section' : s.type;
    const base =
      s.type === 'pre-chorus'
        ? 'Pre-Chorus'
        : s.type === 'none'
          ? `Section ${idx + 1}`
          : s.type.charAt(0).toUpperCase() + s.type.slice(1);
    if (s.type === 'none') return base;
    const total = counts.get(key) || 1;
    if (total <= 1) return base;
    const n = (seen.get(key) || 0) + 1;
    seen.set(key, n);
    return `${base} ${n}`;
  });
}

function LyricStageView({
  sections,
  sectionTimings,
  activeSection,
  activeTake,
  isTranscribingTake,
  currentTime,
  totalDuration,
  isPlaying,
  isRecording,
  isCountingDown,
  countdownVal,
  syncSettings,
  liveWaveformRef,
  isVisible,
  onSeekToTime,
  onSeekToLine,
  onJumpToSection,
  onToggleSectionLoop,
  onTogglePlay,
  onToggleRecord,
  onToggleMixerSheet,
  onBackToWriter,
  onInsertLine,
  onInsertAll,
}: LyricStageViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const pillStripRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLDivElement | null)[]>([]);
  const pillRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const scrubberRef = useRef<HTMLDivElement>(null);
  const miniWaveRef = useRef<HTMLCanvasElement>(null);
  const scrubbingRef = useRef(false);
  const [insertedMap, setInsertedMap] = useState<Record<string, boolean>>({});

  const effectiveDuration = Math.max(1, totalDuration);

  // Build song-wide timed lines (combining transcribed take phrases when present with written sections)
  const stageLines = useMemo<StageLine[]>(() => {
    // If active take has real Groq Whisper sttData phrases, surface them for that take's section
    const takeSectionId = activeSection?.id;
    const hasStt = Boolean(activeTake?.sttData && activeTake.sttData.length > 0);
    const out: StageLine[] = [];

    sections.forEach((sec, secIdx) => {
      const timing = sectionTimings[secIdx] ?? sectionTimings.find(st => st.id === sec.id);
      const start = timing?.start ?? 0;
      const end = timing?.end ?? effectiveDuration;

      if (hasStt && sec.id === takeSectionId && activeTake?.sttData) {
        const missingSet = new Set(
          missingLines(
            sec.text,
            activeTake.sttData.map(p => p.text)
          ).map(l => l.trim().toLowerCase())
        );
        activeTake.sttData.forEach((phrase, idx) => {
          out.push({
            id: `${activeTake.id}-stt-${idx}`,
            sectionId: sec.id,
            text: phrase.text,
            startSec: phrase.startSec,
            endSec: phrase.endSec,
            isFirstInSection: idx === 0,
            fromTakeTranscript: missingSet.has(phrase.text.trim().toLowerCase()),
          });
        });
        return;
      }

      const rawText = sec.text?.trim() ? sec.text : sec.id === takeSectionId ? activeTake?.transcript || '' : '';
      const rawLines = rawText
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean);
      if (rawLines.length === 0) return;

      const secTake = sec.id === takeSectionId ? activeTake : sec.voiceNotes?.[0];
      const lineStart = secTake?.audioUrl && secTake ? takeAnchorSec(secTake, start) : start;
      const lineEnd = secTake?.audioUrl && secTake ? Math.min(end, lineStart + Math.max(1, secTake.duration)) : end;
      const distributed = distributeLines(rawLines, lineStart, Math.max(lineStart + 1, lineEnd), sec.id);
      distributed.forEach((line, idx) => {
        out.push({
          id: line.id,
          sectionId: sec.id,
          text: line.text,
          startSec: line.startSec,
          endSec: line.endSec,
          isFirstInSection: idx === 0,
          fromTakeTranscript: false,
        });
      });
    });

    return out;
  }, [sections, sectionTimings, activeSection?.id, activeTake, effectiveDuration]);

  // Transcribed lines missing from the active section's written lyrics ("Add all" pill only when helpful)
  const missingTranscribedLines = useMemo(() => {
    if (!activeSection || !activeTake?.sttData?.length) return [];
    return missingLines(
      activeSection.text,
      activeTake.sttData.map(p => p.text)
    );
  }, [activeSection, activeTake]);

  const activeLineIndex = useMemo(() => {
    if (stageLines.length === 0) return -1;
    return pickActiveLine(stageLines, currentTime, syncSettings.lyricOffsetMs);
  }, [stageLines, currentTime, syncSettings.lyricOffsetMs]);

  // Auto-scroll active lyric line smoothly inside ONLY scrollRef (never touches outer horizontal pager)
  const lastScrolledIdxRef = useRef(-1);
  useEffect(() => {
    if (!isVisible) return;
    if ((!isPlaying && !isRecording) || activeLineIndex < 0) return;
    if (activeLineIndex === lastScrolledIdxRef.current) return;
    lastScrolledIdxRef.current = activeLineIndex;
    const container = scrollRef.current;
    const el = lineRefs.current[activeLineIndex];
    if (container && el) {
      const containerRect = container.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const delta = (elRect.top - containerRect.top) + elRect.height / 2 - containerRect.height / 2;
      const maxTop = Math.max(0, container.scrollHeight - container.clientHeight);
      const nextTop = Math.max(0, Math.min(maxTop, container.scrollTop + delta));
      container.scrollTo({ top: nextTop, behavior: 'smooth' });
    }
  }, [activeLineIndex, isPlaying, isRecording, isVisible]);

  // Live mini mic waveform strip when recording on Lyric View
  useEffect(() => {
    if (!isRecording || !isVisible) return;
    let raf = 0;
    const draw = () => {
      const canvas = miniWaveRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = window.devicePixelRatio || 1;
          const w = 104;
          const h = 22;
          if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
            canvas.width = w * dpr;
            canvas.height = h * dpr;
          }
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, w, h);
          const samples = liveWaveformRef.current || [];
          const barCount = 20;
          const recent = samples.slice(-barCount);
          ctx.fillStyle = '#E25845';
          for (let i = 0; i < recent.length; i++) {
            const v = recent[i] ?? 0.1;
            const bh = Math.max(3, v * 18);
            ctx.beginPath();
            ctx.roundRect(i * 5 + 2, (h - bh) / 2, 3, bh, 1.5);
            ctx.fill();
          }
          ctx.restore();
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [isRecording, isVisible, liveWaveformRef]);

  const pillLabels = useMemo(() => formatSectionPillLabels(sections), [sections]);

  // Identify current section at playhead & any looped section for Moises pill styling + scrubber range
  const currentTimingSectionId = useMemo(() => {
    const hit = sectionTimings.find(st => currentTime >= st.start && currentTime < st.end);
    return hit?.id ?? sectionTimings[sectionTimings.length - 1]?.id ?? sections[0]?.id ?? null;
  }, [sectionTimings, currentTime, sections]);

  // Keep the active Moises section pill centered inside ONLY pillStripRef (never scrolls outer pager!)
  useEffect(() => {
    if (!isVisible || !currentTimingSectionId) return;
    const strip = pillStripRef.current;
    const pill = pillRefs.current[currentTimingSectionId];
    if (strip && pill) {
      const targetLeft = pill.offsetLeft - (strip.clientWidth - pill.offsetWidth) / 2;
      const maxLeft = Math.max(0, strip.scrollWidth - strip.clientWidth);
      strip.scrollTo({ left: Math.max(0, Math.min(maxLeft, targetLeft)), behavior: 'smooth' });
    }
  }, [isVisible, currentTimingSectionId]);

  const loopedSectionTiming = useMemo(() => {
    const looped = sections.find(s => s.isLooping);
    if (!looped) return null;
    return sectionTimings.find(st => st.id === looped.id) ?? null;
  }, [sections, sectionTimings]);

  const progressPct = Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100));

  const seekFromClientX = (clientX: number) => {
    const el = scrubberRef.current;
    if (!el || isRecording || isCountingDown) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeekToTime(ratio * effectiveDuration);
  };

  const handleScrubDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isRecording || isCountingDown) return;
    scrubbingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    seekFromClientX(e.clientX);
  };

  const handleScrubMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    seekFromClientX(e.clientX);
  };

  const handleScrubUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const handleSectionPillClick = (sec: SongSection) => {
    if (isRecording || isCountingDown) return;
    const isCurrent = currentTimingSectionId === sec.id;
    if (sec.isLooping) {
      // Tapping an already-looped section turns loop off
      onToggleSectionLoop(sec.id);
      return;
    }
    if (isCurrent) {
      // Tapping the currently active section toggles Moises loop ON
      onToggleSectionLoop(sec.id);
      return;
    }
    // Otherwise jump directly to this section
    onJumpToSection(sec.id);
  };

  const recordingTakeCode = activeSection
    ? getSectionTakeCode(activeSection.type, activeSection.voiceNotes?.length ?? 0)
    : 'V1';

  return (
    <div className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
      {/* Subtle quiet banner ONLY when transcribing or transcribed lines can be added */}
      {(isTranscribingTake || missingTranscribedLines.length > 0) && !isRecording && !isCountingDown && (
        <div className="px-6 pb-1 flex items-center justify-between gap-2 shrink-0">
          {isTranscribingTake ? (
            <div className="inline-flex items-center gap-2 text-xs text-[var(--lq-muted)]" aria-busy="true">
              <Bars className="h-3 w-4 text-[#22D3EE]" />
              <span>Transcribing vocal take…</span>
            </div>
          ) : (
            <span className="text-xs text-[var(--lq-muted)]">Sung take ready to add</span>
          )}

          {missingTranscribedLines.length > 0 && activeSection && (
            <button
              type="button"
              onClick={() => onInsertAll(activeSection.id, missingTranscribedLines)}
              className="h-8 px-3 rounded-full bg-[#22D3EE]/15 border border-[#22D3EE]/40 text-[#22D3EE] text-xs font-medium cursor-pointer transition-[background-color,border-color] duration-150"
            >
              Add all ({missingTranscribedLines.length})
            </button>
          )}
        </div>
      )}

      {/* Synced Moises-style Large Lyrics Stage */}
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar px-6 sm:px-10 pt-8 pb-16 space-y-5 scroll-smooth [mask-image:linear-gradient(to_bottom,transparent_0%,black_7%,black_87%,transparent_100%)]"
      >
        {stageLines.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-12">
            <div className="w-12 h-12 rounded-full bg-[var(--lq-surface)] border border-[var(--lq-keyline)] flex items-center justify-center mb-3 text-[var(--lq-muted)]">
              <Mic className="w-5 h-5" />
            </div>
            <p className="text-base font-medium text-[var(--lq-ink)]">No lyrics yet</p>
            <p className="text-xs text-[var(--lq-muted)] mt-1 max-w-xs leading-relaxed">
              Synced lines appear after recording or transcription
            </p>
            <button
              type="button"
              onClick={onBackToWriter}
              className="mt-5 h-10 px-4 rounded-full bg-[var(--lq-surface)] border border-[var(--lq-keyline)] text-xs font-medium text-[var(--lq-ink)] hover:bg-[var(--lq-elevated)] transition-[background-color,color] duration-150 cursor-pointer inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Write lyrics</span>
            </button>
          </div>
        ) : (
          <div className="max-w-2xl mx-auto flex flex-col gap-5 pb-10">
            {stageLines.map((line, idx) => {
              const isCurrent = idx === activeLineIndex;
              const isPast = activeLineIndex >= 0 && idx < activeLineIndex;
              const isInserted = insertedMap[line.id];

              return (
                <div
                  key={line.id}
                  ref={el => {
                    lineRefs.current[idx] = el;
                  }}
                  onClick={() => {
                    if (isRecording || isCountingDown) return;
                    onSeekToLine(line.sectionId, Math.max(0, line.startSec + syncSettings.lyricOffsetMs / 1000));
                  }}
                  className={`group flex items-start justify-between gap-3 transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                    line.isFirstInSection && idx > 0 ? 'pt-3' : ''
                  } ${isRecording || isCountingDown ? 'cursor-default' : 'cursor-pointer active:scale-[0.985]'}`}
                >
                  <p
                    className={`flex-1 origin-left text-[22px] sm:text-[25px] leading-snug tracking-[-0.02em] transition-[opacity,transform,color] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                      isCurrent
                        ? 'scale-[1.05] font-bold text-[var(--lq-ink)] opacity-100'
                        : isPast
                          ? 'scale-100 font-semibold text-[var(--lq-ink)] opacity-35'
                          : 'scale-100 font-semibold text-[var(--lq-ink)] opacity-55 hover:opacity-85'
                    }`}
                  >
                    {line.text}
                  </p>

                  {line.fromTakeTranscript && (
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        onInsertLine(line.sectionId, line.text);
                        setInsertedMap(prev => ({ ...prev, [line.id]: true }));
                      }}
                      className={`shrink-0 h-8 px-3 rounded-full text-xs font-medium flex items-center gap-1 cursor-pointer transition-[background-color,color,border-color,opacity] duration-150 ${
                        isInserted
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          : 'bg-[var(--lq-surface)] text-[#22D3EE] border border-[var(--lq-keyline)] opacity-85 hover:opacity-100'
                      }`}
                    >
                      {isInserted ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>Added</span>
                        </>
                      ) : (
                        <span>+ Insert</span>
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Compact Live Recording Strip (only while actively recording or counting in) */}
      {(isRecording || isCountingDown) && (
        <div className="mx-5 mb-2 max-w-xl sm:mx-auto w-[calc(100%-2.5rem)] px-3.5 py-2 rounded-2xl bg-[var(--lq-surface)] border border-[var(--lq-keyline)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full animate-pulse shrink-0 ${
                isCountingDown ? 'bg-amber-400' : 'bg-[#E25845]'
              }`}
            />
            <span className="text-xs font-medium text-[var(--lq-ink)] truncate">
              {isCountingDown ? `Count-in ${countdownVal ?? 4}` : `Recording ${recordingTakeCode}`}
            </span>
          </div>
          {isRecording && <canvas ref={miniWaveRef} className="w-[104px] h-[22px] shrink-0" />}
          <span className="text-xs tabular-nums text-[var(--lq-muted)] shrink-0">
            {formatTime(currentTime)}
          </span>
        </div>
      )}

      {/* MOISES-STYLE LOOP SECTION PILLS (synthesized into Demo's lower chord-blocks slot) */}
      {sections.length > 0 && (
        <div className="w-full max-w-xl mx-auto shrink-0 pb-1.5">
          <div
            ref={pillStripRef}
            className="flex items-center gap-2 overflow-x-auto no-scrollbar px-5 pt-2.5 pb-1 relative"
            role="tablist"
            aria-label="Song sections"
          >
            {sections.map((sec, idx) => {
              const isCurrent = currentTimingSectionId === sec.id;
              const isLooped = sec.isLooping;
              const label = pillLabels[idx] || 'Section';

              return (
                <button
                  key={sec.id}
                  ref={el => {
                    pillRefs.current[sec.id] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  onClick={() => handleSectionPillClick(sec)}
                  title={
                    isLooped
                      ? `Stop looping ${label}`
                      : isCurrent
                        ? `Tap to loop ${label}`
                        : `Jump to ${label}`
                  }
                  className={`relative shrink-0 min-h-[40px] px-4 py-2 rounded-xl text-[13px] font-medium border-[1.5px] transition-[background-color,color,border-color] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]/60 ${
                    isLooped
                      ? 'border-[#22D3EE] bg-[#22D3EE]/12 text-[#22D3EE]'
                      : isCurrent
                        ? 'border-[var(--lq-ink)]/70 bg-[var(--lq-surface)] text-[var(--lq-ink)]'
                        : 'border-[var(--lq-keyline)] bg-transparent text-[var(--lq-ink)]/80 hover:border-white/30'
                  }`}
                >
                  {isLooped && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-[8px] left-1/2 -translate-x-1/2 px-1 bg-[var(--lq-bg)] text-[#22D3EE] inline-flex items-center justify-center leading-none"
                    >
                      <svg
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2.6}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="15 4 20 9 15 14" />
                        <path d="M4 9h16" />
                      </svg>
                    </span>
                  )}
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* BOTTOM PLAYBACK SCRUBBER + BARE ROW (aligned pixel-for-pixel in height with WriterBottomBar) */}
      <div className="w-full shrink-0 select-none bg-[var(--lq-bg)]">
        <div
          ref={scrubberRef}
          role="slider"
          aria-label="Timeline scrubber"
          aria-valuemin={0}
          aria-valuemax={Math.round(effectiveDuration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onPointerDown={handleScrubDown}
          onPointerMove={handleScrubMove}
          onPointerUp={handleScrubUp}
          onPointerCancel={handleScrubUp}
          onKeyDown={e => {
            if (isRecording || isCountingDown) return;
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              onSeekToTime(Math.min(effectiveDuration, currentTime + 5));
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault();
              onSeekToTime(Math.max(0, currentTime - 5));
            }
          }}
          className={`w-full h-7 flex items-center relative touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#22D3EE]/60 ${
            isRecording || isCountingDown ? 'cursor-default' : 'cursor-pointer'
          }`}
        >
          <div className="w-full h-[3px] relative overflow-visible bg-[var(--lq-keyline)]/75">
            {loopedSectionTiming && (
              <div
                className="absolute top-0 bottom-0 rounded-full bg-[#22D3EE]/40"
                style={{
                  left: `${(loopedSectionTiming.start / effectiveDuration) * 100}%`,
                  width: `${Math.max(2, ((loopedSectionTiming.end - loopedSectionTiming.start) / effectiveDuration) * 100)}%`,
                }}
              />
            )}
            <div
              className="h-full rounded-r-full bg-[var(--lq-ink)]"
              style={{ width: `${progressPct}%` }}
            />
            <span
              className="w-2.5 h-2.5 rounded-full absolute top-1/2 -translate-y-1/2 -translate-x-1/2 bg-[var(--lq-ink)] shadow-sm pointer-events-none"
              style={{ left: `clamp(5px, ${progressPct}%, calc(100% - 5px))` }}
            />
          </div>
        </div>

        {/* Bare Bottom Row — NO DOCK, NO LOOP ICON, identical height to WriterBottomBar */}
        <footer className="max-w-xl mx-auto w-full px-6 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex items-center justify-between text-[var(--lq-ink)] shrink-0 select-none">
          {/* Left: back to Writer. Same slot as Writer's Lyric View button, so Tracks, Play and Record never move */}
          <button
            type="button"
            onClick={onBackToWriter}
            aria-label="Back to Writer screen"
            title="Back to Writer"
            className="h-11 px-2 -ml-1 rounded-full flex items-center gap-1 opacity-90 hover:opacity-100 transition-[opacity,color] duration-150 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
          >
            <FileText className="w-5 h-5" strokeWidth={1.85} />
            <ChevronRight className="w-4 h-4" strokeWidth={2} />
          </button>

          {/* Center-left: Open Lyric Studio minimal mixer/tracks sheet */}
          <button
            type="button"
            onClick={onToggleMixerSheet}
            aria-label="Open tracks and recording sheet"
            title="Tracks & takes"
            className="w-11 h-11 rounded-full flex items-center justify-center opacity-85 hover:opacity-100 transition-[opacity,color] duration-150 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
          >
            <SlidersHorizontal className="w-5 h-5" strokeWidth={1.9} />
          </button>

          {/* Center-right: Play / Pause (or Stop if recording/counting in) */}
          <button
            type="button"
            onClick={isRecording || isCountingDown ? onToggleRecord : onTogglePlay}
            data-guide="play"
            aria-label={
              isRecording || isCountingDown ? 'Stop recording' : isPlaying ? 'Pause' : 'Play'
            }
            title={isRecording || isCountingDown ? 'Stop recording' : isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="w-11 h-11 rounded-full flex items-center justify-center transition-[opacity,color] duration-150 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
          >
            {isRecording || isCountingDown ? (
              <Square className="w-5 h-5 fill-current" />
            ) : isPlaying ? (
              <Pause className="w-5 h-5 fill-current" />
            ) : (
              <Play className="w-5 h-5 fill-current ml-0.5" />
            )}
          </button>

          {/* Right: Record punch-in */}
          <button
            type="button"
            onClick={onToggleRecord}
            data-guide="record"
            aria-label={isCountingDown ? 'Cancel count-in' : isRecording ? 'Stop recording' : 'Record take'}
            title={isRecording ? 'Stop recording' : 'Record'}
            className="w-11 h-11 rounded-full flex items-center justify-center transition-opacity duration-150 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
          >
            <span
              className={`w-8 h-8 rounded-full border-[1.5px] flex items-center justify-center ${
                isCountingDown ? 'border-amber-400' : 'border-[var(--lq-ink)]'
              }`}
            >
              {isCountingDown ? (
                <span className="text-[11px] font-bold tabular-nums text-amber-400 animate-pulse">
                  {countdownVal ?? 4}
                </span>
              ) : (
                <span
                  className={`bg-[#E25845] transition-[width,height,border-radius] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                    isRecording ? 'w-3 h-3 rounded-[3px] animate-pulse' : 'w-6 h-6 rounded-full'
                  }`}
                />
              )}
            </span>
          </button>
        </footer>
      </div>
    </div>
  );
}

export default memo(LyricStageView);
