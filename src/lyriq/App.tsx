import { useScreenWakeLock, useMediaSessionControls, checkLowStorage } from './hooks/usePwaCapabilities';
import { lazy, Suspense, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import Header, { type BeatImportOptions } from './components/Header';
import LyricToolbar from './components/LyricToolbar';
import SectionBlock, { type FocusRequest } from './components/SectionBlock';
import MasterPlaybackDock from './components/MasterPlaybackDock';
import SectionRail from './components/SectionRail';
import { usePinchZoom } from './hooks/usePinchZoom';
import { PHASE_ONE } from './phaseOne';
import MindHome from './components/home/mind/MindHome';
import type { SongInfoPatch } from './components/home/SongInfoSheet';
import OnboardingFlow, { type SaveIdeaResult } from './components/onboarding/OnboardingFlow';
import { readHomePrefs } from './utils/homePrefs';
import {
  hasRealSongs,
  isOnboardingDone,
  isReplayRequested,
  isUntouchedBlankSong,
  ONBOARDING_REPLAY_PARAM,
  shouldShowOnboarding,
  writeOnboardingState,
  type FirstIdea,
  type OnboardingGoal,
} from './utils/onboarding';
import {
  SongSection, SectionType, Take, ImportedBeat, SongSession, BeatAnalysis, ArrangementSource,
} from './types';
import { cleanAbout, isSessionStarted } from './utils/library';
import { fetchSongSuggestions, formatAiError, getAiFeatures, type AiFeatures } from './services/ai';
import { analyzeBeatStructure, isFinalArrangement, toBeatAnalysis } from './services/structureAnalysis';
import { markRepeatedLyricsAsHook } from './utils/structure';
import {
  createImmediateBeat,
  createStarterBeats,
  createStarterBeatsWhenIdle,
  decodeBeatFile,
  pickNameTempo,
  resolveLocalBeatArrangement,
  validateBeatFile,
} from './services/beatImport';
import { evictVocalBuffer, unlockMixer } from './utils/mixer';
import { shareSong } from './utils/shareSong';
import { UniversalVoiceRecorder, encodeWAV, calcWaveformSync } from './utils/audio';
import { clearRescue, readRescue } from './utils/recordingRescue';
import { buildRhymeWordMap, RhymeWordInfo } from './utils/rhyme';
import { useSyncSettings } from './utils/settings';
import { backupFileName, buildBackup, mergeBackup, parseBackup } from './utils/backup';
import { markBackedUp } from './utils/nudges';
import {
  beatBlobKey,
  blobUrlRegistry,
  hasAudioWipeMarker,
  loadWorkspace,
  markAudioWiped,
  rehydrateSessions,
  saveWorkspace,
  takeBlobKey,
} from './utils/storage';
import {
  applyGridSnapToArrangement,
  type BeatGrid,
} from './utils/arrangement';
import { buildAutoSections, fitAutoSections } from './utils/autoSections';
import { missingLines } from './utils/insertLines';
import {
  resolveSectionTimings,
  findTimingAt,
  findVocalAtTime,
  sectionIdForTakeTime,
  resolveActiveWorkspaceLine,
  hasExplicitTimings,
  insertSectionNonDestructive,
  deleteSectionNonDestructive,
  reorderSectionsNonDestructive,
  moveSectionBoundary,
  applyReanalyzedArrangement,
} from './utils/timeline';
import { useAudioEngine, NO_AUDIO_PLACEHOLDER_SEC } from './hooks/useAudioEngine';
import { useVoiceRecorder } from './hooks/useVoiceRecorder';
import { LocateFixed } from 'lucide-react';
import { MotionConfig, Reorder, motion } from 'framer-motion';

const KaraokeLyricsModal = lazy(() => import('./components/KaraokeLyricsModal'));


/** How long a notice with an action button (Undo) stays up. */
const NOTICE_ACTION_MS = 7000;

interface NoticeAction {
  label: string;
  onClick: () => void;
}

interface Notice {
  id: number;
  text: string;
  tone: 'info' | 'error';
  action?: NoticeAction;
}

interface NewSongOptions {
  /** Fills line 1 of the first section. */
  firstLine?: string;
  /** A custom song name; otherwise the usual auto title. */
  title?: string;
  /** No focus request and no "Created" notice (used behind the onboarding overlay). */
  quiet?: boolean;
  /** Remove songs nobody touched, like the fresh-browser "Untitled Track". */
  replaceUntouchedBlanks?: boolean;
  /** Make it the active session but stay on the Home grid (record-from-Home). */
  stayOnHome?: boolean;
}

function newBlankSection(placeholder = 'Start writing your lyrics...'): SongSection {
  return {
    id: `s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'verse',
    repetitions: 1,
    isLooping: false,
    text: '',
    placeholder,
    voiceNotes: [],
  };
}

/** A fresh untouched song (or, with `idea`, an untouched idea for the Ideas inbox). */
function makeBlankSession(): SongSession {
  const now = Date.now();
  return {
    id: `session-${now}`,
    title: 'Untitled Track',
    isCustomTitle: false,
    updatedAt: 'Just now',
    updatedAtTimestamp: now,
    createdAt: now,
    bpm: 120,
    sections: [newBlankSection()],
    importedBeat: null,
  };
}

/**
 * Applies an undo/redo snapshot to the current sections without discarding
 * recordings: takes are not part of the undoable text history, so for any
 * section that still exists the current takes win.
 */
function applySnapshot(snapshot: SongSection[], current: SongSection[]): SongSection[] {
  return snapshot.map(s => {
    const live = current.find(c => c.id === s.id);
    return live ? { ...s, voiceNotes: live.voiceNotes } : s;
  });
}

/**
 * Returns a function whose identity never changes but always runs the latest
 * `fn`. Lets memoized children (the section list) skip re-rendering on every
 * clock tick while still calling handlers that see current state.
 */
function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  useLayoutEffect(() => { ref.current = fn; });
  return useCallback((...args: A) => ref.current(...args), []);
}

export default function App() {
  // --- Sessions & Library State ---
  // The app opens on the home screen (songs, ideas, beats); tapping a song opens the editor.
  const [viewMode, setViewMode] = useState<'studio' | 'library'>('library');
  const viewModeRef = useRef<'studio' | 'library'>('library');
  useEffect(() => { viewModeRef.current = viewMode; }, [viewMode]);

  // The first blank song gets its own id, so a backup restored on a fresh browser can never collide with it.
  const [firstSessionId] = useState(() => `session-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`);
  const [sessions, setSessions] = useState<SongSession[]>(() => {
    const now = Date.now();
    return [
      {
        id: firstSessionId,
        title: 'Untitled Track',
        isCustomTitle: false,
        updatedAt: 'Just now',
        updatedAtTimestamp: now,
        createdAt: now,
        bpm: 120,
        sections: [newBlankSection()],
        importedBeat: null,
      },
    ];
  });
  const [beats, setBeats] = useState<ImportedBeat[]>([]);
  const [isImportingLibraryBeat, setIsImportingLibraryBeat] = useState(false);

  const [activeSessionId, setActiveSessionId] = useState<string>(firstSessionId);
  const [sections, setSections] = useState<SongSection[]>(() => sessions[0].sections);
  const [importedBeat, setImportedBeat] = useState<ImportedBeat | null>(null);
  const [bpm, setBpm] = useState<number>(120);
  const [arrangementSource, setArrangementSource] = useState<ArrangementSource>('even');
  const [snapToGrid, setSnapToGrid] = useState<boolean>(true);
  const [isAnalyzingBeatBg, setIsAnalyzingBeatBg] = useState<boolean>(false);
  const [pendingReanalysis, setPendingReanalysis] = useState<{
    beat: ImportedBeat;
    analysis: BeatAnalysis;
  } | null>(null);
  const beatAnalysisTokenRef = useRef<number>(0);
  // A blank song waits for its real sections instead of showing a draft that changes a second
  // later. The draft is kept here, for when the analysis fails or the song is left early.
  const heldDraftRef = useRef<{ beatId: string; sections: SongSection[]; source: ArrangementSource } | null>(null);
  const beatAnalysisAbortRef = useRef<AbortController | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(() => sessions[0].sections[0].id);

  const [syncSettings, updateSyncSettings, resetSyncSettings] = useSyncSettings();

  // --- Transient notices (errors and status the user must see) ---
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showNotice = useCallback((text: string, tone: Notice['tone'] = 'info', action?: NoticeAction) => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setNotice({ id: Date.now(), text, tone, action });
    // Notices with a button stay a little longer so there is time to use it.
    noticeTimerRef.current = setTimeout(() => setNotice(null), action ? NOTICE_ACTION_MS : tone === 'error' ? 6000 : 3000);
  }, []);
  const dismissNotice = useCallback(() => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setNotice(null);
  }, []);
  useEffect(() => () => { if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current); }, []);

  // Global vocal mute (hear the beat solo). Recorded takes are untouched.
  const [isVocalMuted, setIsVocalMuted] = useState<boolean>(false);

  // --- Persistence ---
  // Songs and audio are restored from IndexedDB on load and saved shortly after each change.
  const [hydrated, setHydrated] = useState(false);
  const saveFailureShownRef = useRef(false);

  // --- First-run onboarding ---
  // null = not decided yet (waiting for IndexedDB), so nothing flashes before the intro.
  const [onboardingReplay] = useState<boolean>(() => typeof window !== 'undefined' && isReplayRequested(window.location.search));
  const [onboardingOpen, setOnboardingOpen] = useState<boolean | null>(() =>
    isOnboardingDone() && !onboardingReplay ? false : null
  );
  const onboardingOpenRef = useRef<boolean | null>(onboardingOpen);
  useEffect(() => { onboardingOpenRef.current = onboardingOpen; }, [onboardingOpen]);
  const hasSavedSongsRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let cancelStarters: (() => void) | undefined;
    loadWorkspace()
      .then(loaded => {
        if (cancelled) return;
        hasSavedSongsRef.current = hasRealSongs(loaded?.workspace.sessions);
        if (loaded) {
          const rehydrated = rehydrateSessions(loaded);
          const { activeSessionId: restoredActive, beats: restoredBeats } = rehydrated;
          let restored = rehydrated.sessions;
          if (!hasAudioWipeMarker()) {
            markAudioWiped();
            restored = restored.map(s => ({
              ...s,
              importedBeat: null,
              sections: s.sections.map(sec => ({ ...sec, voiceNotes: [] })),
            }));
            const active = restored.find(s => s.id === restoredActive) ?? restored[0];
            setSessions(restored);
            setBeats([]);
            setActiveSessionId(active.id);
            setSections(active.sections);
            setImportedBeat(null);
            setBpm(active.bpm);
            setActiveSectionId(active.sections[0]?.id ?? null);
            showNotice('Wiped all audio recordings and uploaded beat. Lyrics kept.');
            saveWorkspace(restored, active.id, []).catch(() => {});
            setHydrated(true);
            return;
          }

          const active = restored.find(s => s.id === restoredActive) ?? restored[0];
          // Starter beats are synthesized a little after the first screen, not during boot.
          if (restoredBeats.length === 0) cancelStarters = createStarterBeatsWhenIdle(starters => setBeats(prev => (prev.length ? prev : starters)));
          setSessions(restored);
          setBeats(restoredBeats);
          setActiveSessionId(active.id);
          setSections(active.sections);
          setImportedBeat(active.importedBeat);
          setBpm(active.bpm);
          setArrangementSource(
            active.arrangementSource ?? (hasExplicitTimings(active.sections) ? 'ai' : 'even')
          );
          setActiveSectionId(active.sections[0]?.id ?? null);
          // Piles Home (opt-in): open straight into the last song, Back lands on Home.
          if (readHomePrefs().layout === 'piles' && !isUntouchedBlankSong(active)) setViewMode('studio');
        } else {
          markAudioWiped();
          cancelStarters = createStarterBeatsWhenIdle(starters => setBeats(prev => (prev.length ? prev : starters)));
        }
        setHydrated(true);
      })
      .catch(err => {
        console.warn('Could not load saved workspace:', err);
        if (!cancelled) {
          setHydrated(true);
          showNotice('Could not read saved songs in this browser.', 'error');
        }
      });
    return () => { cancelled = true; cancelStarters?.(); };
  }, [showNotice]);

  useEffect(() => {
    if (!hydrated || onboardingOpen !== null) return;
    setOnboardingOpen(
      shouldShowOnboarding({ done: isOnboardingDone(), hasSongs: hasSavedSongsRef.current, replay: onboardingReplay })
    );
  }, [hydrated, onboardingOpen, onboardingReplay]);


  // --- Writing assistance, focus & reorder mode ---
  const [undoStack, setUndoStack] = useState<SongSection[][]>([]);
  const [redoStack, setRedoStack] = useState<SongSection[][]>([]);
  const undoStackRef = useRef<SongSection[][]>(undoStack);
  const redoStackRef = useRef<SongSection[][]>(redoStack);
  useEffect(() => { undoStackRef.current = undoStack; }, [undoStack]);
  useEffect(() => { redoStackRef.current = redoStack; }, [redoStack]);
  /** Takes from deleted sections kept alive until no longer reachable via Undo/Redo. */
  const deferredTakesRef = useRef<Map<string, Take>>(new Map());
  const lastSnapshotTimeRef = useRef<number>(0);
  const [showRhymes, setShowRhymes] = useState<boolean>(false);
  const [isGeneratingLyrics, setIsGeneratingLyrics] = useState<boolean>(false);
  const continuationAbortRef = useRef<AbortController | null>(null);
  const [isReorderMode, setIsReorderMode] = useState<boolean>(false);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const [isTextareaFocused, setIsTextareaFocused] = useState<boolean>(false);
  const [hasUserInteractedWithCanvas, setHasUserInteractedWithCanvas] = useState<boolean>(false);
  const [keyboardInsetPx, setKeyboardInsetPx] = useState<number>(0);
  const blurClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialBlankFocusDoneRef = useRef<boolean>(false);

  const requestFocusSection = useCallback((sectionId: string, caret: 'start' | 'end' = 'end') => {
    setFocusRequest({ sectionId, nonce: Date.now() + Math.random(), caret });
  }, []);

  const allLyricsText = useMemo(() => sections.map(s => s.text).join('\n'), [sections]);

  const rhymeWordMap = useMemo(() => {
    if (!showRhymes) return new Map<string, RhymeWordInfo>();
    return buildRhymeWordMap(allLyricsText);
  }, [showRhymes, allLyricsText]);

  const [activeTakeIndices, setActiveTakeIndices] = useState<Record<string, number>>({});
  const [isLiveLyricsOpen, setIsLiveLyricsOpen] = useState<boolean>(false);
  const isLiveLyricsOpenRef = useRef<boolean>(false);
  useEffect(() => { isLiveLyricsOpenRef.current = isLiveLyricsOpen; }, [isLiveLyricsOpen]);
  useEffect(() => {
    if (!PHASE_ONE) return;
    document.documentElement.classList.add('lq-phase-one');
    return () => document.documentElement.classList.remove('lq-phase-one');
  }, []);
  const [isDockMinimized, setIsDockMinimized] = useState<boolean>(true);
  const workspaceScrollRef = useRef<HTMLElement | null>(null);
  // Zoom: 'in' = one section per screen (default), 'out' = the whole song at once.
  const [zoom, setZoom] = useState<'in' | 'out'>('in');
  // Phase 1: the section at the top of the editor. The header, the dots and the dock handles all name this one.
  const [viewSectionId, setViewSectionId] = useState<string | null>(null);
  const p1EmptyOut = PHASE_ONE && zoom === 'out' && sections.every(s => !s.text.trim());
  const onZoomIn = useCallback(() => setZoom('in'), []);
  const onZoomOut = useCallback(() => setZoom('out'), []);
  const onToggleZoom = useCallback(() => setZoom(z => (z === 'in' ? 'out' : 'in')), []);
  usePinchZoom(workspaceScrollRef, PHASE_ONE ? () => {} : onZoomOut, PHASE_ONE ? () => {} : onZoomIn, viewMode);
  // Each section is as tall as the visible writing area (above the dock).
  useEffect(() => {
    const el = workspaceScrollRef.current;
    if (!el) return;
    const apply = () => el.style.setProperty('--lq-zoom-h', `${Math.max(240, el.clientHeight - 24 - 64)}px`);
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, [viewMode]);
  const [isAutoScrollPausedByUser, setIsAutoScrollPausedByUser] = useState<boolean>(false);
  const userScrollResumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingAtRef = useRef<number>(0);

  // Auto-exit reorder mode when fewer than 2 stanzas remain or leaving studio
  useEffect(() => {
    if (isReorderMode && (sections.length <= 1 || viewMode !== 'studio')) {
      setIsReorderMode(false);
    }
  }, [isReorderMode, sections.length, viewMode]);

  // Auto-focus blank canvas on initial load so the user can start typing immediately
  useEffect(() => {
    if (!hydrated || initialBlankFocusDoneRef.current || onboardingOpen !== false) return;
    initialBlankFocusDoneRef.current = true;
    if (viewMode !== 'studio') return;
    const isBlank = sections.every(s => !s.text.trim());
    if (isBlank && sections[0]) {
      requestFocusSection(sections[0].id, 'end');
    }
  }, [hydrated, viewMode, sections, requestFocusSection, onboardingOpen]);

  // --- Shared recording state refs (read by useAudioEngine, driven by useVoiceRecorder) ---
  const isCountingDownRef = useRef<boolean>(false);
  const isRecordingRef = useRef<boolean>(false);
  /**
   * True from the Record tap until the take is saved or cancelled, including
   * the moments between the count-in and the mic starting, and while a stopped
   * take is being saved. Earlier takes stay silent and only the Record button
   * drives the transport (Play, seeking and beat changes are ignored), so the
   * take can't be knocked out of step with the beat.
   */
  const takeInProgressRef = useRef<boolean>(false);

  // Mirrors of state for callbacks that outlive a render (timers, audio events).
  const sectionsRef = useRef(sections);
  const activeSectionIdRef = useRef(activeSectionId);
  const takeIndicesRef = useRef(activeTakeIndices);
  const importedBeatRef = useRef(importedBeat);
  const settingsRef = useRef(syncSettings);
  const bpmRef = useRef(bpm);
  useEffect(() => { sectionsRef.current = sections; }, [sections]);
  useEffect(() => { activeSectionIdRef.current = activeSectionId; }, [activeSectionId]);
  useEffect(() => { takeIndicesRef.current = activeTakeIndices; }, [activeTakeIndices]);
  useEffect(() => { importedBeatRef.current = importedBeat; }, [importedBeat]);
  useEffect(() => { settingsRef.current = syncSettings; }, [syncSettings]);
  useEffect(() => { bpmRef.current = bpm; }, [bpm]);

  // The active section must always exist (undo, delete and import can all remove it).
  useEffect(() => {
    if (sections.length > 0 && !sections.some(s => s.id === activeSectionId)) {
      setActiveSectionId(sections[0].id);
    }
  }, [sections, activeSectionId]);

  // The song list with the open song's live edits folded in. Derived rather
  // than copied into `sessions` by an effect: the copy cost a second full
  // render on every keystroke, and on slow phones those back-to-back renders
  // could pile up into React's "maximum update depth" crash.
  // `sessions` keeps the open song's id and title; its lyrics, beat and tempo
  // come from the live state until the song is switched away from.
  // Auto-title from the first non-empty lyric line (Apple Notes style) unless custom-named.
  const autoTitleFromLyrics = useMemo(() => {
    for (const sec of sections) {
      const firstLine = sec.text
        .split('\n')
        .map(line => line.trim())
        .find(Boolean);
      if (firstLine) return firstLine.slice(0, 60);
    }
    return null;
  }, [sections]);

  const liveSessions = useMemo(
    () =>
      sessions.map(s => {
        if (s.id !== activeSessionId) return s;
        const shouldAutoTitle =
          s.isCustomTitle === false ||
          (s.isCustomTitle === undefined &&
            (!s.title || s.title === 'Untitled Track' || s.title === 'Untitled Song' || /^Song #\d+$/.test(s.title)));
        const resolvedTitle = shouldAutoTitle ? autoTitleFromLyrics || 'Untitled Track' : s.title;
        return {
          ...s,
          title: resolvedTitle,
          sections,
          importedBeat,
          bpm,
          arrangementSource,
          updatedAt: 'Just now',
        };
      }),
    [sessions, activeSessionId, sections, importedBeat, bpm, arrangementSource, autoTitleFromLyrics]
  );

  const currentSession = liveSessions.find(s => s.id === activeSessionId) || liveSessions[0];
  const isUntitledTrack = !currentSession?.title || currentSession.title === 'Untitled Track';

  // Autosave, debounced so typing doesn't hit storage on every key.
  useEffect(() => {
    if (!hydrated) return;
    const timer = setTimeout(() => {
      saveWorkspace(liveSessions, activeSessionId, beats).catch(err => {
        console.warn('Autosave failed:', err);
        if (!saveFailureShownRef.current) {
          saveFailureShownRef.current = true;
          showNotice('Could not save to this device (storage may be full or blocked). Free up space on this device. Changes since the last save may be lost.', 'error');
        }
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [liveSessions, activeSessionId, beats, hydrated, showNotice]);

  // Keep blobUrlRegistry synchronized with all beats and vocal takes still reachable
  // from live sessions, the Beat Vault, or undo/redo history.
  useEffect(() => {
    if (!hydrated) return;
    const activeKeys = new Set<string>();
    for (const beat of beats) {
      activeKeys.add(beatBlobKey(beat.id));
    }
    for (const session of liveSessions) {
      if (session.importedBeat) {
        activeKeys.add(beatBlobKey(session.importedBeat.id));
      }
      for (const sec of session.sections) {
        for (const take of sec.voiceNotes || []) {
          activeKeys.add(takeBlobKey(take.id));
        }
      }
    }
    for (const snap of undoStack) {
      for (const sec of snap) {
        for (const take of sec.voiceNotes || []) {
          activeKeys.add(takeBlobKey(take.id));
        }
      }
    }
    for (const snap of redoStack) {
      for (const sec of snap) {
        for (const take of sec.voiceNotes || []) {
          activeKeys.add(takeBlobKey(take.id));
        }
      }
    }
    blobUrlRegistry.syncActiveIds(activeKeys);
  }, [hydrated, liveSessions, beats, undoStack, redoStack]);

  const realTimelineDuration = useMemo(() => {
    if (importedBeat?.duration && importedBeat.duration > 0) return importedBeat.duration;
    const maxSectionEnd = Math.max(0, ...sections.map(s => s.endTimeSec || 0));
    if (maxSectionEnd > 0) return maxSectionEnd;
    const maxTake = Math.max(
      0,
      ...sections.flatMap(s => (s.voiceNotes || []).map(vn => (vn.startBeatOffsetSec || 0) + (vn.duration || 0)))
    );
    return maxTake > 0 ? maxTake : 0;
  }, [importedBeat, sections]);

  const totalDuration = useMemo(() => {
    if (realTimelineDuration > 0) return realTimelineDuration;
    return importedBeat?.audioUrl || sections.length > 0 ? NO_AUDIO_PLACEHOLDER_SEC : 0;
  }, [realTimelineDuration, importedBeat, sections.length]);

  const activeBeatGrid = useMemo<BeatGrid | null>(() => {
    const gridBpm =
      importedBeat?.bpm && importedBeat.bpm >= 40 && importedBeat.bpm <= 240
        ? importedBeat.bpm
        : bpm >= 40 && bpm <= 240
          ? bpm
          : 0;
    if (!gridBpm) return null;
    return {
      bpm: gridBpm,
      gridOriginSec: importedBeat?.gridOriginSec ?? 0,
      confidence: importedBeat?.bpmConfidence,
    };
  }, [importedBeat?.bpm, importedBeat?.gridOriginSec, importedBeat?.bpmConfidence, bpm]);

  const resolvedSectionTimings = useMemo(
    () => resolveSectionTimings(sections, totalDuration),
    [sections, totalDuration]
  );
  const timingsRef = useRef(resolvedSectionTimings);
  useEffect(() => { timingsRef.current = resolvedSectionTimings; }, [resolvedSectionTimings]);
  const totalDurationRef = useRef(totalDuration);
  useEffect(() => { totalDurationRef.current = totalDuration; }, [totalDuration]);

  const resumeAutoScrollNow = useCallback(() => {
    if (userScrollResumeTimerRef.current) {
      clearTimeout(userScrollResumeTimerRef.current);
      userScrollResumeTimerRef.current = null;
    }
    setIsAutoScrollPausedByUser(false);
  }, []);

  const {
    currentTime,
    setCurrentTime,
    currentTimeRef,
    isGlobalPlaying,
    setIsGlobalPlaying,
    isPlayingRef,
    globalBeatAudioRef,
    globalVocalAudioRef,
    playElement,
    seekAudioToTime,
    handleSeekToTime,
    handleUserSeek,
    handleJumpToSection,
    handleTogglePlay,
    pauseVocal,
    stopPlayback,
    resetPlayback,
    jumpWithLoopFade,
  } = useAudioEngine({
    sections,
    importedBeat,
    setImportedBeat,
    activeTakeIndices,
    resolvedSectionTimings,
    totalDuration,
    syncSettings,
    isVocalMuted,
    isRecordingRef,
    isCountingDownRef,
    takeInProgressRef,
    isLiveLyricsOpenRef,
    setActiveSectionId,
    onResumeAutoScroll: resumeAutoScrollNow,
    showNotice,
  });

  const addTakeToSection = useCallback((sectionId: string, take: Take) => {
    const existingCount = sectionsRef.current.find(s => s.id === sectionId)?.voiceNotes?.length ?? 0;
    setSections(prev => prev.map(sec => (sec.id === sectionId ? { ...sec, voiceNotes: [...(sec.voiceNotes || []), take] } : sec)));
    setActiveTakeIndices(prev => {
      const next = { ...prev, [sectionId]: existingCount };
      takeIndicesRef.current = next;
      return next;
    });
  }, []);

  const patchTake = useCallback((sectionId: string, takeId: string, patch: Partial<Take>) => {
    setSections(prev =>
      prev.map(sec =>
        sec.id === sectionId
          ? { ...sec, voiceNotes: (sec.voiceNotes || []).map(t => (t.id === takeId ? { ...t, ...patch } : t)) }
          : sec
      )
    );
  }, []);

  // A take that was still being recorded when the page died (crash, reload, phone locked up)
  // leaves its audio in a small rescue store. Offer it back once, as an ordinary take.
  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    readRescue().then(found => {
      if (cancelled) return;
      if (!found) { clearRescue(); return; }
      const { meta, pcm } = found;
      const takeId = `take-${Date.now()}`;
      const blob = encodeWAV(pcm, meta.sampleRate);
      const take: Take = {
        id: takeId,
        name: 'Recovered',
        duration: pcm.length / meta.sampleRate,
        audioUrl: blobUrlRegistry.acquire(takeBlobKey(takeId), blob),
        audioBlob: blob,
        waveform: calcWaveformSync(pcm, 48),
        hasRecorded: true,
        transcript: '',
        transcriptionStatus: 'idle',
        timestamp: new Date(meta.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        createdAt: meta.startedAt,
        startBeatOffsetSec: meta.startSec,
      };
      if (sectionsRef.current.some(s => s.id === meta.sectionId)) {
        addTakeToSection(meta.sectionId, take);
      } else {
        if (!sessions.some(sess => sess.sections.some(sec => sec.id === meta.sectionId))) {
          // The song it belonged to is gone; nothing to attach it to.
          blobUrlRegistry.release(takeBlobKey(takeId));
          clearRescue();
          return;
        }
        setSessions(prev => prev.map(sess => sess.sections.some(sec => sec.id === meta.sectionId)
          ? { ...sess, sections: sess.sections.map(sec => sec.id === meta.sectionId ? { ...sec, voiceNotes: [...(sec.voiceNotes || []), take] } : sec) }
          : sess));
      }
      clearRescue();
      showNotice('Your last take was interrupted. We saved what was recorded.');
    });
    return () => { cancelled = true; };
    // Runs once, right after saved songs have loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  const {
    isCountingDown,
    countdownVal,
    isRecording,
    recordingSectionId,
    transcribingTakeIds,
    isBusyRecording,
    handleToggleRecord,
    abortTakeTranscription,
    abortAllTakeTranscriptions,
    handleRetryTakeTranscription,
  } = useVoiceRecorder({
    sectionsRef,
    activeSectionIdRef,
    importedBeatRef,
    bpmRef,
    timingsRef,
    settingsRef,
    currentTimeRef,
    setCurrentTime,
    globalBeatAudioRef,
    isPlayingRef,
    setIsGlobalPlaying,
    playElement,
    seekAudioToTime,
    handleSeekToTime,
    pauseVocal,
    isCountingDownRef,
    isRecordingRef,
    takeInProgressRef,
    setActiveSectionId,
    setIsReorderMode,
    addTakeToSection,
    patchTake,
    showNotice,
  });

  // Phone-friendly extras: keep the screen on while recording or playing, lock-screen controls, low-space heads-up.
  useScreenWakeLock(isRecording || isCountingDown || isGlobalPlaying);
  useMediaSessionControls({ title: currentSession?.title ?? '', playing: isGlobalPlaying, onTogglePlay: handleTogglePlay });
  useEffect(() => {
    void checkLowStorage().then(res => {
      if (res?.low) showNotice('This device is almost out of space. Free some up so new takes can save.', 'error');
    });
  }, [showNotice]);

  const currentlyPlayingSection = useMemo(() => {
    const hit = findTimingAt(resolvedSectionTimings, currentTime);
    return sections.find(s => s.id === hit?.id) || sections[0];
  }, [sections, resolvedSectionTimings, currentTime]);

  // Abort pending AI calls, clear UI timers, and release all blob URLs when the app unmounts.
  useEffect(() => {
    return () => {
      continuationAbortRef.current?.abort();
      beatAnalysisAbortRef.current?.abort();
      if (userScrollResumeTimerRef.current) clearTimeout(userScrollResumeTimerRef.current);
      if (blurClearTimerRef.current) clearTimeout(blurClearTimerRef.current);
      blobUrlRegistry.clear();
    };
  }, []);

  const handleCycleTake = (sectionId: string, direction: 1 | -1) => {
    if (isBusyRecording()) return showNotice('Stop recording before switching takes.');
    const sec = sectionsRef.current.find(s => s.id === sectionId);
    const total = sec?.voiceNotes?.length ?? 0;
    if (!sec || total === 0) return;
    setActiveTakeIndices(prev => ({ ...prev, [sectionId]: ((prev[sectionId] ?? 0) + direction + total) % total }));
    // The clock loop picks up the new take on its next tick while playing.
  };

  const reclaimOrphanedDeferredTakes = useCallback(
    (liveSections: SongSection[], nextUndo: SongSection[][], nextRedo: SongSection[][]) => {
      if (deferredTakesRef.current.size === 0) return;
      const retainedIds = new Set<string>();
      const collect = (list: SongSection[]) => {
        for (const sec of list) {
          if (!sec.voiceNotes) continue;
          for (const t of sec.voiceNotes) retainedIds.add(t.id);
        }
      };
      collect(liveSections);
      for (const snap of nextUndo) collect(snap);
      for (const snap of nextRedo) collect(snap);

      for (const takeId of deferredTakesRef.current.keys()) {
        if (!retainedIds.has(takeId)) {
          abortTakeTranscription(takeId);
          evictVocalBuffer(takeId);
          deferredTakesRef.current.delete(takeId);
        }
      }
    },
    [abortTakeTranscription]
  );

  const handleDeleteTake = (sectionId: string, takeId: string) => {
    if (isBusyRecording()) return showNotice('Stop recording before deleting takes.');
    const sec = sectionsRef.current.find(s => s.id === sectionId);
    const take = sec?.voiceNotes?.find(t => t.id === takeId);
    if (!sec || !take) return;
    const remaining = sec.voiceNotes.length - 1;
    const takeIndex = sec.voiceNotes.findIndex(t => t.id === takeId);

    abortTakeTranscription(takeId);
    deferredTakesRef.current.delete(takeId);
    const stripTake = (list: SongSection[]) =>
      list.map(s =>
        s.voiceNotes?.some(t => t.id === takeId)
          ? { ...s, voiceNotes: s.voiceNotes.filter(t => t.id !== takeId) }
          : s
      );
    setSections(prev =>
      prev.map(s => (s.id === sectionId ? { ...s, voiceNotes: s.voiceNotes.filter(t => t.id !== takeId) } : s))
    );
    const nextUndo = undoStackRef.current.map(stripTake);
    const nextRedo = redoStackRef.current.map(stripTake);
    undoStackRef.current = nextUndo;
    redoStackRef.current = nextRedo;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    setActiveTakeIndices(prev => ({ ...prev, [sectionId]: Math.max(0, Math.min(prev[sectionId] ?? 0, remaining - 1)) }));
    evictVocalBuffer(takeId);
    globalVocalAudioRef.current?.pause();

    showNotice(`Deleted ${take.name || 'take'}.`, 'info', {
      label: 'Undo',
      onClick: () => {
        const target = sectionsRef.current.find(s => s.id === sectionId);
        if (!target || target.voiceNotes?.some(t => t.id === takeId)) return;
        const revived: Take = take.audioBlob
          ? { ...take, audioUrl: blobUrlRegistry.acquire(takeBlobKey(takeId), take.audioBlob) }
          : take;
        const at = Math.max(0, Math.min(takeIndex, target.voiceNotes.length));
        setSections(prev =>
          prev.map(s => {
            if (s.id !== sectionId) return s;
            const next = [...(s.voiceNotes || [])];
            next.splice(at, 0, revived);
            return { ...s, voiceNotes: next };
          })
        );
        setActiveTakeIndices(prev => ({ ...prev, [sectionId]: at }));
      },
    });
  };

  // --- History ---
  const pushUndoSnapshot = useCallback((snapshot: SongSection[], nextLiveSections?: SongSection[]) => {
    const nextUndo = [...undoStackRef.current.slice(-30), snapshot];
    const nextRedo: SongSection[][] = [];
    undoStackRef.current = nextUndo;
    redoStackRef.current = nextRedo;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    reclaimOrphanedDeferredTakes(nextLiveSections ?? sectionsRef.current, nextUndo, nextRedo);
  }, [reclaimOrphanedDeferredTakes]);

  const handleUndo = useCallback(() => {
    if (isBusyRecording()) {
      showNotice('Stop recording before undoing changes.');
      return;
    }
    if (undoStack.length === 0) return;
    dismissNotice();
    const previous = undoStack[undoStack.length - 1];
    const nextUndo = undoStack.slice(0, -1);
    const nextRedo = [sections, ...redoStack];
    undoStackRef.current = nextUndo;
    redoStackRef.current = nextRedo;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    setSections(applySnapshot(previous, sections));
  }, [isBusyRecording, showNotice, dismissNotice, undoStack, redoStack, sections]);

  const handleRedo = useCallback(() => {
    if (isBusyRecording()) {
      showNotice('Stop recording before redoing changes.');
      return;
    }
    if (redoStack.length === 0) return;
    dismissNotice();
    const next = redoStack[0];
    const nextRedo = redoStack.slice(1);
    const nextUndo = [...undoStack, sections];
    undoStackRef.current = nextUndo;
    redoStackRef.current = nextRedo;
    setRedoStack(nextRedo);
    setUndoStack(nextUndo);
    setSections(applySnapshot(next, sections));
  }, [isBusyRecording, showNotice, dismissNotice, redoStack, undoStack, sections]);

  // Shortcuts: Cmd/Ctrl+Z undo, Cmd+Shift+Z / Ctrl+Y redo, Space play/pause.
  useEffect(() => {
    const isTypingTarget = () => {
      const el = document.activeElement as HTMLElement | null;
      const tag = (el?.tagName || '').toLowerCase();
      return tag === 'textarea' || tag === 'input' || Boolean(el?.isContentEditable);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (viewModeRef.current !== 'studio' || onboardingOpenRef.current !== false) return;
      if (e.key === 'Escape' && isReorderMode) {
        e.preventDefault();
        setIsReorderMode(false);
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo(); else handleUndo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.code === 'Space' && !isTypingTarget() && !e.repeat) {
        e.preventDefault();
        handleTogglePlay();
      }
    };
    // Space activates a focused button on keyup; suppress that so it can't re-trigger Record.
    const onKeyUp = (e: KeyboardEvent) => {
      if (viewModeRef.current !== 'studio' || onboardingOpenRef.current !== false) return;
      if (e.code === 'Space' && !isTypingTarget()) e.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleUndo, handleRedo, handleTogglePlay, isReorderMode]);

  // --- Section CRUD ---
  const handleUpdateText = (id: string, text: string) => {
    const now = Date.now();
    lastTypingAtRef.current = now;
    if (now - lastSnapshotTimeRef.current > 1200) {
      pushUndoSnapshot(sections);
      lastSnapshotTimeRef.current = now;
    }
    setSections(prev => prev.map(s => (s.id === id ? { ...s, text } : s)));
  };

  const handleUpdateType = (id: string, type: SectionType) => {
    pushUndoSnapshot(sections);
    setSections(prev => prev.map(s => (s.id === id ? { ...s, type } : s)));
  };

  const handleCycleLoopState = (id: string) => {
    setSections(prev =>
      prev.map(s => (s.id === id ? { ...s, isLooping: !s.isLooping, repetitions: 1 } : s))
    );
  };

  const handleDeleteSection = (id: string) => {
    if (isBusyRecording()) return showNotice('Stop recording before deleting sections.');
    const deleteIdx = sections.findIndex(s => s.id === id);
    if (deleteIdx === -1) return;
    const doomed = sections[deleteIdx];
    // Defer revoking blob URLs & evicting buffers so Undo can restore playable takes.
    if (doomed?.voiceNotes?.length) {
      doomed.voiceNotes.forEach(t => {
        deferredTakesRef.current.set(t.id, t);
      });
      pauseVocal();
    }
    const updated = deleteSectionNonDestructive(
      sections,
      deleteIdx,
      realTimelineDuration,
      newBlankSection()
    );
    pushUndoSnapshot(sections, updated);
    setSections(updated);
    if (hasExplicitTimings(updated)) setArrangementSource('manual');
    if (activeSectionId === id) {
      const nextFocus = updated[Math.max(0, deleteIdx - 1)] || updated[0];
      setActiveSectionId(nextFocus?.id || null);
    }
  };

  const handleDeleteEmptyAndFocusPrev = (id: string) => {
    if (isBusyRecording()) return;
    const idx = sections.findIndex(s => s.id === id);
    if (idx === -1 || sections.length <= 1) return;
    const prevSec = sections[idx > 0 ? idx - 1 : 1];
    handleDeleteSection(id);
    if (prevSec) {
      setActiveSectionId(prevSec.id);
      requestFocusSection(prevSec.id, 'end');
    }
  };

  const handleDuplicateSection = (id: string) => {
    if (isBusyRecording()) return showNotice('Stop recording before editing sections.');
    const idx = sections.findIndex(s => s.id === id);
    if (idx === -1) return;
    const target = sections[idx];
    pushUndoSnapshot(sections);
    const copyOf: SongSection = { ...target, id: `s-${Date.now()}`, voiceNotes: [] };
    const updated = insertSectionNonDestructive(
      sections,
      idx,
      copyOf,
      realTimelineDuration,
      activeBeatGrid,
      snapToGrid
    );
    setSections(updated);
    if (hasExplicitTimings(updated)) setArrangementSource('manual');
    setActiveSectionId(copyOf.id);
    requestFocusSection(copyOf.id, 'end');
  };

  const handleAddSectionBelow = (afterSectionId?: string) => {
    if (isBusyRecording()) return showNotice('Stop recording before adding sections.');
    pushUndoSnapshot(sections);
    const defaultTypes: SectionType[] = ['verse', 'chorus', 'bridge', 'hook'];
    const added: SongSection = {
      ...newBlankSection('Start writing your lyrics...'),
      type: defaultTypes[(sections.length + 1) % defaultTypes.length],
    };
    const idx = afterSectionId ? sections.findIndex(s => s.id === afterSectionId) : sections.length - 1;
    const updated = insertSectionNonDestructive(
      sections,
      idx,
      added,
      realTimelineDuration,
      activeBeatGrid,
      snapToGrid
    );
    setSections(updated);
    if (hasExplicitTimings(updated)) setArrangementSource('manual');
    setActiveSectionId(added.id);
    requestFocusSection(added.id, 'start');
  };

  const handleReorderSections = useCallback((reordered: SongSection[]) => {
    if (isBusyRecording()) return;
    setSections(prev => reorderSectionsNonDestructive(reordered, prev, realTimelineDuration));
    if (realTimelineDuration > 0 && hasExplicitTimings(sectionsRef.current)) {
      setArrangementSource('manual');
    }
  }, [realTimelineDuration]);

  const handleCommitSectionBoundary = useCallback(
    (boundaryIndex: number, newTimeSec: number) => {
      if (isBusyRecording()) return;
      const current = sectionsRef.current;
      const effectiveDur = realTimelineDuration > 0 ? realTimelineDuration : totalDurationRef.current;
      if (!(effectiveDur > 0) || boundaryIndex <= 0 || boundaryIndex >= current.length) return;

      pushUndoSnapshot(current);
      const updated = moveSectionBoundary(
        current,
        boundaryIndex,
        newTimeSec,
        effectiveDur,
        activeBeatGrid,
        snapToGrid
      );
      setSections(updated);
      setArrangementSource('manual');

      // Seamless mid-playback adaptation if a looping section's bounds shifted past/before the playhead
      if (isPlayingRef.current) {
        const nextTimings = resolveSectionTimings(updated, effectiveDur);
        const nowTime = currentTimeRef.current;
        const leftSec = updated[boundaryIndex - 1];
        const rightSec = updated[boundaryIndex];
        const leftTiming = nextTimings[boundaryIndex - 1];
        const rightTiming = nextTimings[boundaryIndex];

        let targetJump: number | null = null;
        if (leftSec?.isLooping && leftTiming && nowTime >= leftTiming.end && nowTime <= rightTiming.end) {
          targetJump = leftTiming.start;
        } else if (rightSec?.isLooping && rightTiming && nowTime < rightTiming.start && nowTime >= leftTiming.start) {
          targetJump = rightTiming.start;
        }

        if (targetJump !== null) {
          jumpWithLoopFade(targetJump);
        }
      }
    },
    [realTimelineDuration, activeBeatGrid, snapToGrid, pushUndoSnapshot, jumpWithLoopFade]
  );

  // --- Beat import & Library beat catalog ---
  const upsertBeatInLibrary = useCallback((beat: ImportedBeat) => {
    const stamped: ImportedBeat = { ...beat, createdAt: beat.createdAt ?? Date.now() };
    setBeats(prev => {
      const idx = prev.findIndex(b => b.id === stamped.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...prev[idx], ...stamped };
        return next;
      }
      return [stamped, ...prev];
    });
  }, []);

  const cacheBeatMetadata = useCallback((beatId: string, patch: Partial<ImportedBeat>) => {
    setBeats(prev => prev.map(b => (b.id === beatId ? { ...b, ...patch } : b)));
    setSessions(prev =>
      prev.map(s => (s.importedBeat?.id === beatId ? { ...s, importedBeat: { ...s.importedBeat, ...patch } } : s))
    );
    if (importedBeatRef.current?.id === beatId) {
      setImportedBeat(prev => {
        if (!prev || prev.id !== beatId) return prev;
        const merged = { ...prev, ...patch };
        importedBeatRef.current = merged;
        return merged;
      });
    }
  }, []);

  /**
   * Sections a beat in the browser (utils/structure: beats, downbeats, repetition,
   * names) for a newly imported beat, a library beat analysed by an older version,
   * or an explicit "Re-analyze Beat Arrangement". Caches the result on the beat and
   * silently upgrades untouched projects in place. Automatic failures stay silent so
   * the local-first flow is never interrupted.
   */
  const runBackgroundBeatAnalysis = useCallback(
    async (
      beat: ImportedBeat,
      options: {
        explicit?: boolean;
        analysisWav?: Blob;
        bpmPreference?: number;
        fileName?: string;
      } = {}
    ) => {
      if (beat.isStarter) return;
      if (!options.explicit && isFinalArrangement(beat.arrangement)) return;
      const audio = beat.audioBlob ?? options.analysisWav;
      if (!audio) {
        if (options.explicit) showNotice('Audio data for this beat is unavailable to analyze.', 'error');
        return;
      }

      beatAnalysisAbortRef.current?.abort();
      const controller = new AbortController();
      beatAnalysisAbortRef.current = controller;
      const token = ++beatAnalysisTokenRef.current;

      setIsAnalyzingBeatBg(true);
      try {
        // A tempo the user gave (file name or typed in) is kept; a detected one is re-measured.
        const userBpm =
          (beat.bpmSource === 'filename' || beat.bpmSource === 'manual') && beat.bpm && beat.bpm >= 40 && beat.bpm <= 240
            ? beat.bpm
            : undefined;
        let result = await analyzeBeatStructure(audio, userBpm);
        if (token !== beatAnalysisTokenRef.current || controller.signal.aborted) return;
        if (!result || result.sections.length === 0) {
          throw new Error('Could not decode this beat for arrangement analysis.');
        }
        // A bare tempo in the file name ("x 130 Bm") that fits the measured tempo (1/2, 2/3, 3/4, 4/3, 3/2, 2x)
        // is the real one: re-cut at that tempo instead of asking the user.
        let nameTempo: number | undefined;
        if (!userBpm) {
          nameTempo = pickNameTempo(options.fileName ?? beat.name, result.bpm);
          if (nameTempo && Math.abs(nameTempo - result.bpm) > 0.5) {
            const redo = await analyzeBeatStructure(audio, nameTempo);
            if (token !== beatAnalysisTokenRef.current || controller.signal.aborted) return;
            if (redo && redo.sections.length > 0) result = redo;
            else nameTempo = undefined;
          } else {
            nameTempo = undefined;
          }
        }

        const duration = result.durationSec || beat.duration;
        const knownBpm = userBpm ?? nameTempo;
        const finalBpm = knownBpm ?? result.bpm;
        const effectiveConfidence = knownBpm ? 1 : result.gridConfidence;
        const effectiveOrigin = result.gridOriginSec;
        const grid: BeatGrid = { bpm: finalBpm, gridOriginSec: effectiveOrigin, confidence: effectiveConfidence };
        const snappedSections =
          duration > 0 ? applyGridSnapToArrangement(result.sections, duration, grid, true) : result.sections;
        const finalAnalysis: BeatAnalysis = {
          ...toBeatAnalysis(result),
          estimatedBpm: finalBpm,
          sections: snappedSections,
        };

        // Always persist cached AI arrangement + grid metadata onto the beat in state & IndexedDB.
        cacheBeatMetadata(beat.id, {
          bpm: finalBpm,
          bpmConfidence: effectiveConfidence,
          bpmSource: userBpm ? beat.bpmSource : nameTempo ? 'filename' : 'detected',
          gridOriginSec: effectiveOrigin,
          arrangement: finalAnalysis,
        });
        if (importedBeatRef.current?.id === beat.id) setBpm(finalBpm);

        // Only mutate active song if this beat is still the active beat.
        if (importedBeatRef.current?.id !== beat.id) return;

        const waiting = heldDraftRef.current?.beatId === beat.id;
        heldDraftRef.current = null;
        const auto = buildAutoSections(finalAnalysis.sections, Date.now());

        if (fitAutoSections(sectionsRef.current, auto, waiting)) {
          setSections(prev => fitAutoSections(prev, auto, waiting) ?? prev);
          setArrangementSource('structure');
          // The sections appearing say it all; only a re-analysis someone asked for reports back.
          if (options.explicit) {
            showNotice(`Sections ready: ${finalAnalysis.sections.length} sections • ${Math.round(finalBpm * 10) / 10} BPM`);
          }
        } else if (options.explicit) {
          const updatedBeat = {
            ...beat,
            bpm: finalBpm,
            gridOriginSec: effectiveOrigin,
            arrangement: finalAnalysis,
          };
          setPendingReanalysis({ beat: updatedBeat, analysis: finalAnalysis });
        }
      } catch (err) {
        if (token !== beatAnalysisTokenRef.current || controller.signal.aborted) return;
        console.warn('Beat structure analysis failed:', err);
        const held = heldDraftRef.current;
        if (held?.beatId === beat.id) {
          heldDraftRef.current = null;
          if (fitAutoSections(sectionsRef.current, held.sections, true)) {
            setSections(prev => fitAutoSections(prev, held.sections, true) ?? prev);
            setArrangementSource(held.source);
          }
        }
        if (options.explicit) {
          showNotice(`Could not analyze this beat: ${err instanceof Error ? err.message : 'unknown error'}`, 'error');
        }
      } finally {
        if (beatAnalysisAbortRef.current === controller) beatAnalysisAbortRef.current = null;
        if (token === beatAnalysisTokenRef.current) setIsAnalyzingBeatBg(false);
      }
    },
    [cacheBeatMetadata, showNotice]
  );

  const handleImportBeat = useCallback(
    (beat: ImportedBeat, analysis?: BeatAnalysis | null, options?: BeatImportOptions): void => {
      const previous = importedBeatRef.current;
      const isNewBeat = previous?.id !== beat.id;
      const resolvedAnalysis = analysis ?? resolveLocalBeatArrangement(beat, bpmRef.current);

      if (isNewBeat) {
        // Cancel any in-flight background analysis for the old beat so it cannot overwrite the new one.
        beatAnalysisTokenRef.current += 1;
        beatAnalysisAbortRef.current?.abort();
        beatAnalysisAbortRef.current = null;
        heldDraftRef.current = null;
        setIsAnalyzingBeatBg(false);
      }

      const enrichedBeat: ImportedBeat = resolvedAnalysis
        ? { ...beat, arrangement: resolvedAnalysis }
        : beat;

      setImportedBeat(enrichedBeat);
      importedBeatRef.current = enrichedBeat;
      if (enrichedBeat.bpm && enrichedBeat.bpm >= 40 && enrichedBeat.bpm <= 240) setBpm(enrichedBeat.bpm);
      upsertBeatInLibrary(enrichedBeat);

      const willAnalyze = Boolean(
        options?.triggerBackgroundAnalysis &&
        !enrichedBeat.isStarter &&
        !isFinalArrangement(enrichedBeat.arrangement) &&
        (options.analysisWav || enrichedBeat.audioBlob)
      );
      const source: ArrangementSource =
        resolvedAnalysis?.source === 'local-energy' ? 'energy' : resolvedAnalysis?.source === 'local-structure' ? 'structure' : 'ai';
      let auto: SongSection[] = [];
      if (resolvedAnalysis?.sections?.length) {
        const grid: BeatGrid | null =
          enrichedBeat.bpm && enrichedBeat.bpm >= 40 && enrichedBeat.bpm <= 240
            ? {
                bpm: enrichedBeat.bpm,
                gridOriginSec: resolvedAnalysis.gridOriginSec ?? enrichedBeat.gridOriginSec ?? 0,
                confidence: enrichedBeat.bpmConfidence,
              }
            : null;
        auto = buildAutoSections(
          enrichedBeat.duration > 0
            ? applyGridSnapToArrangement(resolvedAnalysis.sections, enrichedBeat.duration, grid, true)
            : resolvedAnalysis.sections,
          Date.now()
        );
      }
      const canFill = fitAutoSections(sectionsRef.current, auto, false) !== null;
      const hold = canFill && willAnalyze;

      if (canFill && !hold) {
        setSections(prev => fitAutoSections(prev, auto, false) ?? prev);
        setArrangementSource(source);
      } else if (isNewBeat) {
        // Sections of a replaced beat don't fit the new one: a blank song goes back to one empty section.
        // Otherwise the timings are dropped and the sections split the new duration evenly.
        if (hold) heldDraftRef.current = { beatId: enrichedBeat.id, sections: auto, source };
        setArrangementSource('even');
        setSections(prev => {
          const kept = hold && fitAutoSections(prev, auto, false) ? [{ ...newBlankSection(), id: prev[0]?.id ?? newBlankSection().id }] : prev;
          return kept.map(s => ({ ...s, startTimeSec: undefined, endTimeSec: undefined, isUserModified: false }));
        });
      }

      if (willAnalyze) {
        void runBackgroundBeatAnalysis(enrichedBeat, {
          analysisWav: options?.analysisWav,
          bpmPreference: options?.bpmPreference,
          fileName: options?.fileName,
        });
      }
    },
    [runBackgroundBeatAnalysis, upsertBeatInLibrary]
  );

  const handleExplicitReanalyzeBeat = useCallback(() => {
    const activeBeat = importedBeatRef.current;
    if (!activeBeat || isBusyRecording()) return;
    void runBackgroundBeatAnalysis(activeBeat, { explicit: true });
  }, [runBackgroundBeatAnalysis]);

  /** Half / double / typed tempo for the loaded beat: keep it as the user's tempo and re-cut the sections. */
  const handleSetBeatTempo = useCallback(
    (nextBpm: number) => {
      const activeBeat = importedBeatRef.current;
      if (!activeBeat || isBusyRecording()) return;
      if (!(nextBpm >= 40 && nextBpm <= 240)) return;
      const next: ImportedBeat = { ...activeBeat, bpm: nextBpm, bpmSource: 'manual', bpmConfidence: 1 };
      cacheBeatMetadata(activeBeat.id, { bpm: nextBpm, bpmSource: 'manual', bpmConfidence: 1 });
      setBpm(nextBpm);
      void runBackgroundBeatAnalysis(next, { explicit: true });
    },
    [cacheBeatMetadata, runBackgroundBeatAnalysis]
  );

  const handleConfirmReanalysis = useCallback(
    (mode: 'markers-only' | 'replace-layout') => {
      if (!pendingReanalysis) return;
      const { analysis } = pendingReanalysis;
      const { sections: reTimed, activeTakeIndices: remappedIndices } = applyReanalyzedArrangement(
        sectionsRef.current,
        timingsRef.current,
        analysis.sections,
        mode,
        takeIndicesRef.current
      );
      // Lyrics that repeat mark the hook better than the audio alone can.
      const { sections: updated, changed: lyricHooks } = markRepeatedLyricsAsHook(reTimed);
      pushUndoSnapshot(sectionsRef.current, updated);
      setSections(updated);
      takeIndicesRef.current = remappedIndices;
      setActiveTakeIndices(remappedIndices);
      setArrangementSource(analysis.source === 'local-structure' ? 'structure' : 'ai');
      if (updated[0] && !updated.some(s => s.id === activeSectionIdRef.current)) {
        setActiveSectionId(updated[0].id);
      }
      setPendingReanalysis(null);
      showNotice(
        (mode === 'markers-only'
          ? `Updated section markers (${updated.length} sections). Lyrics and vocal sync preserved.`
          : `Replaced section layout (${updated.length} sections). Vocal recordings preserved.`) +
          (lyricHooks > 0 ? ` Repeated lyrics marked ${lyricHooks === 1 ? 'a section' : `${lyricHooks} sections`} as hook.` : '')
      );
    },
    [pendingReanalysis, pushUndoSnapshot, showNotice]
  );

  const handleRemoveBeat = useCallback(() => {
    if (takeInProgressRef.current) return showNotice('Stop recording before removing the beat.');
    setImportedBeat(null);
    setIsGlobalPlaying(false);
  }, [showNotice]);

  const handleWipeAudioAndBeat = useCallback(() => {
    if (takeInProgressRef.current) return showNotice('Stop recording before wiping audio.');
    abortAllTakeTranscriptions();
    // 1. Clear beat audio
    setBeats([]);
    setImportedBeat(null);
    importedBeatRef.current = null;
    resetPlayback();

    // 2. Wipe voice notes in live sections and deferred undo history
    deferredTakesRef.current.forEach(t => {
      evictVocalBuffer(t.id);
    });
    deferredTakesRef.current.clear();
    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoStack([]);
    setRedoStack([]);
    setSections(prev =>
      prev.map(sec => {
        (sec.voiceNotes || []).forEach(vn => {
          evictVocalBuffer(vn.id);
        });
        return { ...sec, voiceNotes: [] };
      })
    );
    setActiveTakeIndices({});

    // 3. Clear all stored audio in sessions and save to IndexedDB
    {
      const updated = liveSessions.map(s => ({
        ...s,
        importedBeat: null,
        sections: s.sections.map(sec => {
          (sec.voiceNotes || []).forEach(vn => {
            evictVocalBuffer(vn.id);
          });
          return { ...sec, voiceNotes: [] };
        }),
      }));
      saveWorkspace(updated, activeSessionId, []).catch(() => {});
      setSessions(updated);
    }

    showNotice('Audio recordings and uploaded beat wiped. Lyrics kept.');
  }, [activeSessionId, liveSessions, showNotice, abortAllTakeTranscriptions, resetPlayback]);

  // Tapping a lyric line keeps the take's own section open, even if the take starts just before it.
  const handleSeekToLine = useCallback((takeSectionId: string | undefined, timeSec: number) => {
    const id = sectionIdForTakeTime(resolvedSectionTimings, takeSectionId, timeSec);
    if (isBusyRecording()) return;
    handleUserSeek(timeSec);
    // After the seek: seeking focuses whichever section covers the time.
    if (id) setActiveSectionId(id);
  }, [resolvedSectionTimings, handleUserSeek, isBusyRecording]);

  // Insert a transcribed line from Live Lyrics into a section.
  const handleInsertLyricLine = useCallback((sectionId: string, lineText: string) => {
    setSections(prev =>
      prev.map(s => {
        if (s.id !== sectionId) return s;
        const existing = s.text.trim();
        return { ...s, text: existing ? `${existing}\n${lineText.trim()}` : lineText.trim() };
      })
    );
  }, []);

  // "Add all" in Live Lyrics: every sung line the section does not have yet, as one undo step.
  const handleInsertAllLyricLines = useCallback((sectionId: string, lines: string[]) => {
    const live = sectionsRef.current;
    const target = live.find(s => s.id === sectionId);
    if (!target) return;
    const add = missingLines(target.text, lines);
    if (add.length === 0) return;
    pushUndoSnapshot(live);
    setSections(prev =>
      prev.map(s => (s.id === sectionId ? { ...s, text: [s.text.trim(), ...add].filter(Boolean).join('\n') } : s))
    );
  }, [pushUndoSnapshot]);

  // --- Sessions & Library Actions ---
  const switchToSession = (target: SongSession) => {
    // Leaving a song that is still waiting for its sections: file it with the draft ones.
    const held = heldDraftRef.current;
    heldDraftRef.current = null;
    const heldSections = held && held.beatId === importedBeat?.id ? fitAutoSections(sections, held.sections, true) : null;
    const leavingSections = heldSections ?? sections;
    // Fold the song being left into the list before its live state is replaced.
    const leavingId = activeSessionId;
    const leavingTitle = currentSession?.title;
    const now = Date.now();
    setSessions(prev =>
      prev.map(s =>
        s.id === leavingId
          ? {
              ...s,
              title: leavingTitle || s.title,
              sections: leavingSections,
              importedBeat,
              bpm,
              arrangementSource: heldSections && held ? held.source : arrangementSource,
              updatedAt: 'Just now',
              updatedAtTimestamp: now,
            }
          : s
      )
    );
    beatAnalysisTokenRef.current += 1;
    beatAnalysisAbortRef.current?.abort();
    beatAnalysisAbortRef.current = null;
    setIsAnalyzingBeatBg(false);
    setPendingReanalysis(null);
    resetPlayback();
    setIsReorderMode(false);
    setIsTextareaFocused(false);
    setHasUserInteractedWithCanvas(false);
    setActiveSessionId(target.id);
    setSections(target.sections);
    setImportedBeat(target.importedBeat);
    setBpm(target.bpm);
    setArrangementSource(
      target.arrangementSource ?? (hasExplicitTimings(target.sections) ? 'ai' : 'even')
    );
    setActiveSectionId(target.sections[0]?.id || null);
    reclaimOrphanedDeferredTakes(sections, [], []);
    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoStack([]);
    setRedoStack([]);
  };

  const handleSelectSession = (id: string) => {
    const target = sessions.find(s => s.id === id);
    if (!target) return;
    if (id === activeSessionId) {
      setViewMode('studio');
      return;
    }
    if (isBusyRecording()) return showNotice('Stop recording before switching songs.');
    switchToSession(target);
    setViewMode('studio');
    const isBlank = target.sections.every(s => !s.text.trim());
    if (isBlank && target.sections[0]) {
      requestFocusSection(target.sections[0].id, 'start');
    }
  };

  const handleCreateNewSession = () => {
    createSong();
  };

  /** A blank song (or idea), optionally with line 1 and a name (first-run onboarding). Returns its id. */
  const createSong = (opts: NewSongOptions = {}): string | null => {
    if (isBusyRecording()) {
      showNotice('Stop recording before starting a new song.');
      return null;
    }
    const newSession = makeBlankSession();
    const blank = newSession.sections[0];
    if (opts.firstLine) blank.text = opts.firstLine;
    const customTitle = opts.title?.trim();
    if (customTitle) {
      newSession.title = customTitle;
      newSession.isCustomTitle = true;
    }
    setSessions(prev => [newSession, ...prev]);
    switchToSession(newSession);
    if (opts.replaceUntouchedBlanks) dropUntouchedBlankSongs(newSession.id);
    if (!opts.stayOnHome) setViewMode('studio');
    if (!opts.quiet) requestFocusSection(blank.id, 'start');
    return newSession.id;
  };

  /** Removes songs nobody has typed in or added audio to (the fresh-browser "Untitled Track"). */
  const dropUntouchedBlankSongs = (keepId: string) => {
    setSessions(prev => prev.filter(s => s.id === keepId || !isUntouchedBlankSong(s)));
  };

  // Home screen: "New song" reuses an untouched blank draft instead of piling up duplicates.
  const handleHomeNewSong = () => {
    const blankDraft = liveSessions.find(s => !isSessionStarted(s));
    if (blankDraft) return handleSelectSession(blankDraft.id);
    handleCreateNewSession();
  };

  // Deep link: `/?new=1` (the Home Screen widget) lands straight in the editor on a blank song.
  // Waits for saved songs to load and the first-run intro to be out of the way, runs once, then
  // drops the param so a refresh does not start another song.
  const newSongLinkHandledRef = useRef(false);
  useEffect(() => {
    if (!hydrated || onboardingOpen !== false || newSongLinkHandledRef.current) return;
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('new') !== '1') return;
    newSongLinkHandledRef.current = true;
    url.searchParams.delete('new');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    handleHomeNewSong();
    // handleHomeNewSong is recreated each render; this effect is one-shot by design.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, onboardingOpen]);

  // Home "Record" (Add menu, or the mic on an empty home): open the same blank idea, but quietly
  // (no keyboard) and start the count-in as soon as it is on screen. The mixer and mic are woken
  // here, inside the tap, because iOS only allows that during a gesture.
  const [autoRecordId, setAutoRecordId] = useState<string | null>(null);
  const handleQuickRecord = () => {
    if (isBusyRecording()) return showNotice('Stop recording before starting a new one.');
    unlockMixer();
    UniversalVoiceRecorder.warmUp();
    const blankIdea = liveSessions.find(s => !isSessionStarted(s));
    let id: string | null;
    if (blankIdea) {
      id = blankIdea.id;
      if (id !== activeSessionId) switchToSession(blankIdea);
    } else {
      id = createSong({ quiet: true, stayOnHome: true });
    }
    if (id) setAutoRecordId(id);
  };
  useEffect(() => {
    if (!autoRecordId || activeSessionId !== autoRecordId) return;
    setAutoRecordId(null);
    void handleToggleRecord();
  }, [autoRecordId, activeSessionId, handleToggleRecord]);

  // Home "Quick line": the line lands on the home as an idea card, without opening the editor.
  const handleKeepText = (text: string): string | null => {
    const clean = text.trim();
    if (!clean) return null;
    const idea = makeBlankSession();
    idea.id = `session-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    idea.sections[0].text = clean;
    idea.title = (clean.split('\n').map(l => l.trim()).find(Boolean) ?? clean).slice(0, 60);
    setSessions(prev => [idea, ...prev]);
    return idea.id;
  };

  const handleTogglePin = (id: string) => {
    setSessions(prev => prev.map(s => (s.id === id ? { ...s, isFavorite: !s.isFavorite } : s)));
  };

  const handleUpdateSongInfo = (id: string, patch: SongInfoPatch) => {
    const trimmed = patch.title.trim();
    setSessions(prev =>
      prev.map(s => {
        if (s.id !== id) return s;
        const titleChanged = (trimmed || 'Untitled Track') !== s.title;
        return {
          ...s,
          ...(titleChanged
            ? {
                title: trimmed || 'Untitled Track',
                isCustomTitle: trimmed.length > 0 && trimmed !== 'Untitled Track',
                updatedAtTimestamp: Date.now(),
              }
            : {}),
          stage: patch.stage,
          about: cleanAbout(patch.about),
        };
      })
    );
  };

  // A deleted song stays restorable while its Undo notice is up; its takes are released after that.
  const UNDO_DELETE_MS = NOTICE_ACTION_MS; // matches how long a notice with a button stays up
  const pendingSongCleanupRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  useEffect(() => {
    const timers = pendingSongCleanupRef.current;
    return () => timers.forEach(clearTimeout);
  }, []);

  const restoreDeletedSession = useStableCallback((doomed: SongSession, index: number, wasActive: boolean) => {
    const timer = pendingSongCleanupRef.current.get(doomed.id);
    if (timer) clearTimeout(timer);
    pendingSongCleanupRef.current.delete(doomed.id);
    if (sessions.some(s => s.id === doomed.id)) return;
    if (wasActive && isBusyRecording()) return showNotice('Stop recording before restoring that song.');

    setSessions(prev => {
      const next = [...prev];
      next.splice(Math.min(index, next.length), 0, doomed);
      return next;
    });
    if (wasActive) switchToSession(doomed);
    showNotice(`Restored "${doomed.title || 'Untitled Track'}".`);
  });

  const handleShareSession = useStableCallback(async (id: string) => {
    const session = liveSessions.find(s => s.id === id);
    if (!session) return;
    const result = await shareSong(session);
    if (result === 'copied') showNotice('Lyrics copied.');
    else if (result === 'failed') showNotice('Could not share this song from here.', 'error');
  });

  const handleExportBackup = useStableCallback(async () => {
    try {
      const blob = buildBackup(liveSessions, activeSessionId, beats);
      const name = backupFileName();
      const file = new File([blob], name, { type: 'application/octet-stream' });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: 'LYRIQ backup' });
          markBackedUp();
          return;
        } catch (err) {
          if ((err as Error)?.name === 'AbortError') return;
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      markBackedUp();
      showNotice('Backup saved to your downloads.');
    } catch (err) {
      console.warn('Backup failed:', err);
      showNotice('Could not make a backup. Try again, or free up some space.', 'error');
    }
  });

  const handleImportBackup = useStableCallback(async (file: File) => {
    try {
      const loaded = await parseBackup(file);
      const merged = mergeBackup(loaded, liveSessions, beats);
      if (merged.addedSongs === 0 && merged.beats.length === beats.length) {
        return showNotice('Everything in that backup is already here.');
      }
      setSessions(merged.sessions);
      setBeats(merged.beats);
      showNotice(merged.addedSongs === 1 ? 'Restored 1 song.' : `Restored ${merged.addedSongs} songs.`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Could not read that backup.', 'error');
    }
  });

  const handleDeleteSession = (id: string) => {
    if (id === activeSessionId && isBusyRecording()) return showNotice('Stop recording before deleting this song.');

    const doomed = liveSessions.find(s => s.id === id);
    const doomedIndex = liveSessions.findIndex(s => s.id === id);
    const wasActive = activeSessionId === id;
    const others = liveSessions.filter(s => s.id !== id);
    // Deleting the last song leaves one untouched blank, so there is always a session to hold.
    const remaining = others.length > 0 ? others : [makeBlankSession()];
    if (wasActive) switchToSession(remaining[0]);
    setSessions(remaining);
    if (!doomed) return;

    // Release vocal takes this song was holding in memory once Undo is no longer offered
    // (beats remain in the Beat Vault unless deleted there).
    pendingSongCleanupRef.current.set(
      doomed.id,
      setTimeout(() => {
        pendingSongCleanupRef.current.delete(doomed.id);
        doomed.sections.forEach(sec =>
          sec.voiceNotes?.forEach(t => {
            abortTakeTranscription(t.id);
            evictVocalBuffer(t.id);
          })
        );
      }, UNDO_DELETE_MS + 500)
    );
    showNotice(`Deleted "${doomed.title || 'Untitled Track'}".`, 'info', {
      label: 'Undo',
      onClick: () => restoreDeletedSession(doomed, doomedIndex, wasActive),
    });
  };

  const handleRenameSession = (id: string, newTitle: string) => {
    const trimmed = newTitle.trim();
    const now = Date.now();
    setSessions(prev =>
      prev.map(s =>
        s.id === id
          ? {
              ...s,
              title: trimmed || 'Untitled Track',
              isCustomTitle: trimmed.length > 0 && trimmed !== 'Untitled Track',
              updatedAtTimestamp: now,
            }
          : s
      )
    );
  };

  /**
   * Library "Import beat" (and drop): the first valid file becomes a new song on
   * that beat. The Library no longer lists beats, so a beat only added to the
   * catalog would be unreachable.
   */
  // Home: imported beats land on the home as cards (gather first); "Write over this beat"
  // on a card starts the song in the editor. Returns the new beat ids.
  const handleImportBeatFilesToLibrary = async (files: FileList | File[]): Promise<string[]> => {
    const list = Array.from(files);
    const ids: string[] = [];
    if (list.length === 0) return ids;
    setIsImportingLibraryBeat(true);
    try {
      for (const file of list) {
        try {
          const beat = await decodeBeatFileForSong(file);
          if (!beat) continue;
          upsertBeatInLibrary({ ...beat, createdAt: beat.createdAt ?? Date.now() });
          ids.push(beat.id);
        } catch (err) {
          console.warn('Beat import failed:', err);
          showNotice(`Could not read "${file.name}".`, 'error');
        }
      }
    } finally {
      setIsImportingLibraryBeat(false);
    }
    return ids;
  };

  /** Validates and decodes one beat file. Shows the error and returns null when it can't be used. */
  const decodeBeatFileForSong = async (file: File): Promise<ImportedBeat | null> => {
    const err = validateBeatFile(file);
    if (err) {
      showNotice(err, 'error');
      return null;
    }
    const { beat: immediate, nameBpm } = createImmediateBeat(file, 120);
    let decoded: Awaited<ReturnType<typeof decodeBeatFile>> = null;
    try {
      decoded = await decodeBeatFile(file, immediate, nameBpm, 120);
    } catch (decodeErr) {
      blobUrlRegistry.release(beatBlobKey(immediate.id));
      throw decodeErr;
    }
    if (!decoded) {
      blobUrlRegistry.release(beatBlobKey(immediate.id));
      showNotice(`Could not decode "${file.name}". Try WAV or MP3.`, 'error');
      return null;
    }
    return decoded.beat;
  };

  // Plain function on purpose: it calls switchToSession, which reads this render's state.
  // Memoizing it froze an old switchToSession and could overwrite the song being left.
  const handleCreateSongWithBeat = (beat: ImportedBeat, opts: NewSongOptions = {}): string | null => {
    if (isBusyRecording()) {
      showNotice('Stop recording before starting a new song.');
      return null;
    }
    const now = Date.now();
    const resolvedBpm = beat.bpm && beat.bpm >= 40 && beat.bpm <= 240 ? beat.bpm : 120;
    const immediateArrangement = resolveLocalBeatArrangement(beat, resolvedBpm);
    const readyBeat: ImportedBeat =
      immediateArrangement && !beat.arrangement
        ? { ...beat, arrangement: immediateArrangement }
        : beat;

    let initialSections: SongSection[];
    let initialArrangementSource: ArrangementSource = 'even';
    if (immediateArrangement?.sections?.length) {
      const grid: BeatGrid = {
        bpm: resolvedBpm,
        gridOriginSec: immediateArrangement.gridOriginSec ?? readyBeat.gridOriginSec ?? 0,
        confidence: readyBeat.bpmConfidence,
      };
      const snappedSections =
        readyBeat.duration > 0
          ? applyGridSnapToArrangement(immediateArrangement.sections, readyBeat.duration, grid, true)
          : immediateArrangement.sections;
      initialSections = buildAutoSections(snappedSections, now);
      initialArrangementSource = immediateArrangement.source === 'local-energy' ? 'energy' : immediateArrangement.source === 'local-structure' ? 'structure' : 'ai';
    } else {
      initialSections = [newBlankSection()];
    }

    const willAnalyze = Boolean(!readyBeat.isStarter && !isFinalArrangement(readyBeat.arrangement) && readyBeat.audioBlob);
    const held = willAnalyze && immediateArrangement?.sections?.length
      ? { beatId: readyBeat.id, sections: initialSections, source: initialArrangementSource }
      : null;
    if (held) {
      initialSections = [newBlankSection()];
      initialArrangementSource = 'even';
    }

    if (opts.firstLine && initialSections[0]) {
      initialSections[0] = { ...initialSections[0], text: opts.firstLine };
    }
    const hasBeatName = Boolean(readyBeat.name?.trim());
    const customTitle = opts.title?.trim();
    const newSession: SongSession = {
      id: `session-${now}`,
      title: customTitle || (hasBeatName ? readyBeat.name : 'Untitled Track'),
      isCustomTitle: Boolean(customTitle) || hasBeatName,
      updatedAt: 'Just now',
      updatedAtTimestamp: now,
      createdAt: now,
      bpm: resolvedBpm,
      arrangementSource: initialArrangementSource,
      sections: initialSections,
      importedBeat: readyBeat,
      };
    if (immediateArrangement && !beat.arrangement) {
      cacheBeatMetadata(beat.id, { arrangement: immediateArrangement });
    }
    setSessions(prev => [newSession, ...prev]);
    switchToSession(newSession);
    if (opts.replaceUntouchedBlanks) dropUntouchedBlankSongs(newSession.id);
    setViewMode('studio');
    if (!opts.quiet) {
      requestFocusSection(initialSections[0].id, 'start');
    }
    if (willAnalyze) {
      // After switchToSession, which clears the hold of the song being left.
      heldDraftRef.current = held;
      void runBackgroundBeatAnalysis(readyBeat);
    }
    return newSession.id;
  };

  // --- First-run onboarding: where the first idea lands ---
  // The first idea lands in the home's Ideas inbox (with its beat, if one was picked); the flow
  // just hands over a FirstIdea and waits for { saved }. "Turn into song" promotes it later.
  const firstIdeaSessionIdRef = useRef<string | null>(null);
  const saveFirstIdea = async (idea: FirstIdea): Promise<SaveIdeaResult> => {
    const opts: NewSongOptions = {
      firstLine: idea.firstLine || undefined,
      // Let the line auto-title the song; a name typed on the Saved step becomes custom later.
      title: undefined,
      quiet: true,
      replaceUntouchedBlanks: true,
    };
    let id: string | null = null;
    if (idea.beat.kind === 'starter') {
      const starterId = idea.beat.beatId;
      const beat = onboardingStarterBeats.find(b => b.id === starterId);
      if (beat) {
        upsertBeatInLibrary(beat);
        id = handleCreateSongWithBeat(beat, opts);
      }
    } else if (idea.beat.kind === 'file') {
      try {
        const beat = await decodeBeatFileForSong(idea.beat.file);
        if (beat) {
          upsertBeatInLibrary(beat);
          id = handleCreateSongWithBeat(beat, opts);
        }
      } catch (err) {
        console.warn('Onboarding beat import failed:', err);
        showNotice('Could not read that beat. Your line is saved without it.', 'error');
      }
    }
    // No beat (or the beat failed): a plain song, but only if there is something in it.
    if (!id && idea.firstLine) id = createSong(opts);
    firstIdeaSessionIdRef.current = id;
    return { saved: Boolean(id) };
  };

  const closeOnboarding = (goals: OnboardingGoal[], skipped: boolean) => {
    writeOnboardingState({ done: true, goals, finishedAt: Date.now(), skipped: skipped || undefined });
    setOnboardingOpen(false);
    if (onboardingReplay) {
      // Drop ?onboarding=1 so a reload doesn't replay it again.
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete(ONBOARDING_REPLAY_PARAM);
        window.history.replaceState(null, '', url.toString());
      } catch { /* ignore */ }
    }
  };

  const handleOnboardingFinish = ({ goals, title, saved }: { goals: OnboardingGoal[]; title: string; saved: boolean }) => {
    const id = firstIdeaSessionIdRef.current;
    if (saved && id && title) {
      const current = liveSessions.find(s => s.id === id)?.title;
      if (title !== current) handleRenameSession(id, title);
    }
    closeOnboarding(goals, false);
    // The tour ends on the home, where the first idea is waiting as a card.
    setViewMode('library');
  };

  // Skip lands on the projects home (its empty state on a first run), not in a blank editor.
  const handleOnboardingSkip = (goals: OnboardingGoal[]) => {
    closeOnboarding(goals, true);
    setViewMode('library');
  };

  // Starter beats for the "Pick a beat" step. A replay on a device whose beat list has no
  // starters (only uploads) makes a fresh set.
  const onboardingStarterBeats = useMemo(() => {
    if (!onboardingOpen) return [];
    const starters = beats.filter(b => b.isStarter);
    return starters.length > 0 ? starters : createStarterBeats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onboardingOpen, beats.length]);

  const handleOpenLibrary = useCallback(() => {
    if (isBusyRecording()) return showNotice('Stop recording before opening the Library.');
    stopPlayback();
    setIsReorderMode(false);
    setViewMode('library');
  }, [showNotice, stopPlayback]);

  // --- Native-style navigation between Home and the editor ---
  // The editor is a "pushed" screen: the system Back (Android, desktop, Safari) returns to Home, and a
  // swipe from the left edge does the same (an installed iOS app has no system back gesture).
  useEffect(() => {
    if (viewMode === 'studio') {
      if (window.history.state?.lqView !== 'studio') window.history.pushState({ lqView: 'studio' }, '');
    } else if (window.history.state?.lqView === 'studio') {
      window.history.back();
    }
  }, [viewMode]);
  useEffect(() => {
    const onPop = () => {
      if (viewModeRef.current !== 'studio') return;
      if (isBusyRecording()) {
        window.history.pushState({ lqView: 'studio' }, '');
        return showNotice('Stop recording before leaving this song.');
      }
      handleOpenLibrary();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [handleOpenLibrary, showNotice]);
  useEffect(() => {
    if (viewMode !== 'studio') return;
    let start: { x: number; y: number } | null = null;
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      start = e.touches.length === 1 && t.clientX <= 20 ? { x: t.clientX, y: t.clientY } : null;
    };
    const onEnd = (e: TouchEvent) => {
      if (!start) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const dy = Math.abs(t.clientY - start.y);
      start = null;
      if (dx > 70 && dy < dx / 2) handleOpenLibrary();
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchend', onEnd);
    };
  }, [viewMode, handleOpenLibrary]);

  // --- AI Line Continuation ---
  const handleGenerateNextLines = useCallback(async (requestedSectionId?: string) => {
    if (isGeneratingLyrics) return;
    const targetId = typeof requestedSectionId === 'string' ? requestedSectionId : activeSectionIdRef.current;
    const sec = sectionsRef.current.find(s => s.id === targetId) || sectionsRef.current[0];
    const source = (sec?.text || '').trim() || allLyricsText.trim();
    if (!sec || !source) {
      showNotice('Write a line or two first, then ask for the next lines.');
      return;
    }

    continuationAbortRef.current?.abort();
    const controller = new AbortController();
    continuationAbortRef.current = controller;
    setIsGeneratingLyrics(true);

    try {
      const data = await fetchSongSuggestions(
        { writtenLyrics: source, targetSyllables: 8 },
        controller.signal
      );
      if (controller.signal.aborted) return;
      const ideas = data.lines.slice(0, 2);
      if (ideas.length === 0) {
        showNotice('No line ideas came back. Try again.');
        return;
      }
      pushUndoSnapshot(sectionsRef.current);
      setSections(prev =>
        prev.map(s => {
          if (s.id !== sec.id) return s;
          const existing = s.text.trim();
          const next = ideas.join('\n');
          return { ...s, text: existing ? `${existing}\n${next}` : next };
        })
      );
    } catch (err) {
      if (controller.signal.aborted) return;
      showNotice(formatAiError(err, 'suggestions'), 'error');
    } finally {
      setIsGeneratingLyrics(false);
    }
  }, [isGeneratingLyrics, allLyricsText, pushUndoSnapshot, showNotice]);

  const effectiveLiveSectionId =
    recordingSectionId ??
    (isGlobalPlaying ? currentlyPlayingSection?.id : null) ??
    activeSectionId ??
    currentlyPlayingSection?.id ??
    sections[0]?.id;
  const rawLiveSection =
    sections.find(s => s.id === effectiveLiveSectionId) || sections[0] || null;
  const soundingVocalHit = useMemo(() => {
    if (recordingSectionId) return null;
    if (rawLiveSection && (rawLiveSection.voiceNotes?.length ?? 0) > 0) return null;
    return (
      findVocalAtTime(sections, resolvedSectionTimings, activeTakeIndices, currentTime) ??
      (totalDuration > 0 && currentTime >= totalDuration
        ? findVocalAtTime(sections, resolvedSectionTimings, activeTakeIndices, Math.max(0, totalDuration - 0.05))
        : null)
    );
  }, [recordingSectionId, rawLiveSection, sections, resolvedSectionTimings, activeTakeIndices, currentTime, totalDuration]);
  const effectiveLiveSection =
    (soundingVocalHit ? sections.find(s => s.id === soundingVocalHit.sectionId) : null) ||
    rawLiveSection;
  const effectiveLiveTakeIdx = effectiveLiveSection ? (activeTakeIndices[effectiveLiveSection.id] ?? 0) : 0;
  const effectiveLiveTake = effectiveLiveSection?.voiceNotes?.[effectiveLiveTakeIdx] || effectiveLiveSection?.voiceNotes?.[0] || null;

  // --- Section list ---
  // Built once per real change (lyrics, structure, focus, playing section),
  // not on every 50ms clock tick during playback. Handlers are wrapped so
  // their identity is stable while they still run against current state.
  const onSectionUpdateText = useStableCallback(handleUpdateText);
  const onSectionUpdateType = useStableCallback(handleUpdateType);
  const onSectionCycleLoop = useStableCallback(handleCycleLoopState);
  const onSectionDelete = useStableCallback(handleDeleteSection);
  const onSectionDeleteEmptyPrev = useStableCallback(handleDeleteEmptyAndFocusPrev);
  const onSectionDuplicate = useStableCallback(handleDuplicateSection);
  const onSectionAddBelow = useStableCallback(handleAddSectionBelow);
  const onSectionSuggestNextLines = useStableCallback((secId: string) => { void handleGenerateNextLines(secId); });
  // Phase 1: follow the section at the top of the editor (what the header and dots show).
  useEffect(() => {
    if (!PHASE_ONE) return;
    const el = workspaceScrollRef.current;
    if (!el || zoom !== 'in') return;
    const update = () => {
      let best: string | null = null;
      let bestDist = Infinity;
      for (const s of sections) {
        const block = document.getElementById(`section-block-${s.id}`);
        if (!block) continue;
        const d = Math.abs(block.offsetTop - el.offsetTop - el.scrollTop);
        if (d < bestDist) { bestDist = d; best = s.id; }
      }
      setViewSectionId(best);
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    return () => el.removeEventListener('scroll', update);
  }, [sections, zoom]);

  const onSectionSelect = useStableCallback((id: string) => setActiveSectionId(id));
  const onSectionFocus = useStableCallback((id: string) => {
    if (blurClearTimerRef.current) {
      clearTimeout(blurClearTimerRef.current);
      blurClearTimerRef.current = null;
    }
    setActiveSectionId(id);
    setIsTextareaFocused(true);
  });
  const onSectionBlur = useStableCallback(() => {
    if (blurClearTimerRef.current) clearTimeout(blurClearTimerRef.current);
    blurClearTimerRef.current = setTimeout(() => {
      const el = document.activeElement as HTMLElement | null;
      if (el?.tagName?.toLowerCase() !== 'textarea') {
        setIsTextareaFocused(false);
        setHasUserInteractedWithCanvas(false);
      }
    }, 120);
  });
  const onCanvasUserInteract = useCallback(() => {
    setHasUserInteractedWithCanvas(true);
  }, []);
  const onEnterReorderMode = useCallback(() => {
    if (isBusyRecording()) {
      showNotice('Stop recording before reordering sections.');
      return;
    }
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setIsTextareaFocused(false);
    setHasUserInteractedWithCanvas(false);
    setIsReorderMode(true);
  }, [isBusyRecording, showNotice]);
  const onExitReorderMode = useCallback(() => {
    setIsReorderMode(false);
  }, []);
  const onAccessoryDone = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setIsTextareaFocused(false);
    setHasUserInteractedWithCanvas(false);
  }, []);
  const onSectionJump = useStableCallback(handleJumpToSection);
  const playingSectionId = isGlobalPlaying ? currentlyPlayingSection?.id ?? null : null;

  const activePlaybackLine = useMemo(() => {
    if (!isGlobalPlaying) return null;
    return resolveActiveWorkspaceLine(
      sections,
      resolvedSectionTimings,
      activeTakeIndices,
      currentTime,
      syncSettings.lyricOffsetMs
    );
  }, [isGlobalPlaying, sections, resolvedSectionTimings, activeTakeIndices, currentTime, syncSettings.lyricOffsetMs]);

  const activeLineSectionId = activePlaybackLine?.sectionId ?? null;
  const activeLineIdx = activePlaybackLine?.lineIndex ?? null;

  const scrollWorkspaceToActiveLine = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const container = workspaceScrollRef.current;
    if (!container) return;

    const targetEl =
      (container.querySelector('[data-active-lyric-line="true"]') as HTMLElement | null) ??
      (activeLineSectionId
        ? (container.querySelector(`#section-block-${CSS.escape(activeLineSectionId)}`) as HTMLElement | null)
        : null);
    if (!targetEl) return;

    const containerRect = container.getBoundingClientRect();
    if (containerRect.height <= 0) return;
    const targetRect = targetEl.getBoundingClientRect();

    const targetCenterInView = (targetRect.top - containerRect.top) + targetRect.height / 2;
    let visibleHeight = containerRect.height;
    if (!isDockMinimized && typeof window !== 'undefined') {
      const dockEl = document.getElementById('master-playback-dock');
      let dockTop = window.innerHeight - 196;
      if (dockEl && dockEl.offsetHeight > 0) {
        const dockBottom = parseFloat(window.getComputedStyle(dockEl).bottom) || 12;
        dockTop = window.innerHeight - dockBottom - dockEl.offsetHeight;
      }
      const unobstructed = dockTop - containerRect.top;
      if (unobstructed > 80 && unobstructed < visibleHeight) {
        visibleHeight = unobstructed;
      }
    }
    const desiredCenter = visibleHeight / 2;
    const delta = targetCenterInView - desiredCenter;

    if (Math.abs(delta) < 4) return;

    const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
    const nextTop = Math.max(0, Math.min(maxScroll, container.scrollTop + delta));

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    container.scrollTo({
      top: nextTop,
      behavior: prefersReducedMotion ? 'auto' : behavior,
    });
  }, [activeLineSectionId, isDockMinimized]);

  useEffect(() => {
    if (!isGlobalPlaying) {
      setIsAutoScrollPausedByUser(false);
      if (userScrollResumeTimerRef.current) {
        clearTimeout(userScrollResumeTimerRef.current);
        userScrollResumeTimerRef.current = null;
      }
      return;
    }
    if (isAutoScrollPausedByUser || isLiveLyricsOpen) return;
    if (Date.now() - lastTypingAtRef.current < 2500) return;

    scrollWorkspaceToActiveLine('smooth');

    // When expanding the dock, AnimatePresence mounts #master-playback-dock after ~180ms;
    // re-align once it's in the DOM so we use its exact rendered height.
    if (!isDockMinimized && !document.getElementById('master-playback-dock')) {
      const timer = setTimeout(() => scrollWorkspaceToActiveLine('smooth'), 220);
      return () => clearTimeout(timer);
    }
  }, [
    isGlobalPlaying,
    isAutoScrollPausedByUser,
    isLiveLyricsOpen,
    isDockMinimized,
    activeLineSectionId,
    activeLineIdx,
    playingSectionId,
    scrollWorkspaceToActiveLine,
  ]);

  const handleManualWorkspaceScroll = useCallback(() => {
    if (!isPlayingRef.current || isLiveLyricsOpen) return;
    setIsAutoScrollPausedByUser(true);
    if (userScrollResumeTimerRef.current) clearTimeout(userScrollResumeTimerRef.current);
    userScrollResumeTimerRef.current = setTimeout(() => {
      setIsAutoScrollPausedByUser(false);
    }, 4000);
  }, [isLiveLyricsOpen]);

  const handleRecenterWorkspace = useCallback(() => {
    resumeAutoScrollNow();
    requestAnimationFrame(() => scrollWorkspaceToActiveLine('smooth'));
  }, [resumeAutoScrollNow, scrollWorkspaceToActiveLine]);

  // Stable callback wrappers for memoized Header, Keyboard Accessory Bar, Dock, and Modal
  const onHeaderRenameSession = useStableCallback((title: string) => handleRenameSession(activeSessionId, title));
  const onHeaderSelectSession = useStableCallback(handleSelectSession);
  const onHeaderCreateSession = useStableCallback(handleCreateNewSession);
  const onHeaderDeleteSession = useStableCallback(handleDeleteSession);
  const onHeaderChangeBpm = useCallback((nextBpm: number) => {
    if (isBusyRecording()) {
      showNotice('Stop recording before changing tempo.');
      return;
    }
    if (Number.isFinite(nextBpm) && nextBpm >= 40 && nextBpm <= 240) {
      setBpm(Math.round(nextBpm));
    }
  }, [isBusyRecording, showNotice]);
  const onToolbarToggleRhyme = useCallback(() => setShowRhymes(prev => !prev), []);
  const onToolbarMagicWand = useStableCallback(() => { void handleGenerateNextLines(); });
  // The Suggest button only exists when the server can actually serve it.
  const [aiFeatures, setAiFeatures] = useState<AiFeatures | null>(null);
  useEffect(() => {
    let alive = true;
    void getAiFeatures().then(f => { if (alive) setAiFeatures(f); });
    return () => { alive = false; };
  }, []);
  const suggestionsAvailable = aiFeatures?.suggestions === true;
  const onToolbarAddSection = useStableCallback(() => handleAddSectionBelow(activeSectionId || undefined));
  const onDockToggleRecord = useCallback(() => { void handleToggleRecord(); }, [handleToggleRecord]);
  const onDockCycleTake = useStableCallback(handleCycleTake);
  const onDockDeleteTake = useStableCallback(handleDeleteTake);
  const onDockToggleMuteVocal = useCallback(() => setIsVocalMuted(m => !m), []);
  const onOpenLiveLyrics = useCallback(() => setIsLiveLyricsOpen(true), []);
  const onCloseLiveLyrics = useCallback(() => setIsLiveLyricsOpen(false), []);

  const isAccessoryBarVisible =
    isTextareaFocused &&
    hasUserInteractedWithCanvas &&
    !isReorderMode &&
    isDockMinimized &&
    !isLiveLyricsOpen;

  const sectionList = useMemo(() => (
    <Reorder.Group axis="y" values={sections} onReorder={handleReorderSections} className="lq-sections flex flex-col">
      {sections.map(section => (
        <SectionBlock
          key={section.id}
          section={section}
          totalSectionsCount={sections.length}
          onUpdateText={onSectionUpdateText}
          onUpdateType={onSectionUpdateType}
          onCycleLoopState={PHASE_ONE ? undefined : onSectionCycleLoop}
          onDelete={onSectionDelete}
          onDeleteEmptyAndFocusPrev={onSectionDeleteEmptyPrev}
          onDuplicate={onSectionDuplicate}
          onAddSectionBelow={onSectionAddBelow}
          onSuggestNextLines={suggestionsAvailable ? onSectionSuggestNextLines : undefined}
          onToggleRhymes={PHASE_ONE ? undefined : onToolbarToggleRhyme}
          isGeneratingLyrics={isGeneratingLyrics}
          onFocus={onSectionFocus}
          onBlur={onSectionBlur}
          onUserInteract={onCanvasUserInteract}
          onSelectSection={onSectionSelect}
          onJumpToSection={onSectionJump}
          isCurrentlyPlaying={playingSectionId === section.id}
          activeLineIndex={activeLineSectionId === section.id ? activeLineIdx : null}
          isFocused={activeSectionId === section.id}
          showRhymes={showRhymes}
          rhymeWordMap={rhymeWordMap}
          isReorderMode={isReorderMode}
          onEnterReorderMode={PHASE_ONE ? undefined : onEnterReorderMode}
          focusRequest={focusRequest}
        />
      ))}
    </Reorder.Group>
  ), [
    sections, handleReorderSections, playingSectionId, activeLineSectionId, activeLineIdx, activeSectionId, showRhymes, rhymeWordMap,
    isReorderMode, isGeneratingLyrics, focusRequest, suggestionsAvailable,
    onSectionUpdateText, onSectionUpdateType, onSectionCycleLoop, onSectionDelete, onSectionDeleteEmptyPrev, onSectionDuplicate,
    onSectionAddBelow, onSectionSuggestNextLines, onToolbarToggleRhyme,
    onSectionFocus, onSectionBlur, onCanvasUserInteract, onSectionSelect, onSectionJump, onEnterReorderMode,
  ]);

  // Blank song: no beat, no take, nothing recording. The dock shows "upload beat" (left) and a
  // floating mic (right) instead of the transport, and the header drops its "Add Beat" button.
  // The header stays without "Add Beat" through the first take's count-in and recording too.
  // Home slides back in only after leaving an editor, never on the first paint.
  const cameFromEditor = useRef(false);
  if (viewMode === 'studio') cameFromEditor.current = true;
  const homeSlide = cameFromEditor.current;

  const hasNoBeatOrTakes = !importedBeat && !sections.some(s => (s.voiceNotes?.length || 0) > 0);
  const isBlankSong = hasNoBeatOrTakes && !isRecording && !isCountingDown && recordingSectionId === null;

  return (
    <MotionConfig reducedMotion="user">
    <div className="bg-ios-bg text-ios-text font-sans h-dvh flex flex-col relative overflow-hidden overscroll-none w-full select-text">
      {viewMode === 'library' ? (
        hydrated ? (
          <motion.div
            key="home"
            className="flex min-h-0 w-full flex-1 flex-col"
            initial={homeSlide ? { x: '-22%', opacity: 0.6 } : false}
            animate={{ x: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 420, damping: 42 }}
          >
          <MindHome
            sessions={liveSessions}
            beats={beats}
            onOpenSession={handleSelectSession}
            onCreateSong={handleHomeNewSong}
            onQuickRecord={handleQuickRecord}
            recordState={isCountingDown ? 'countdown' : isRecording ? 'recording' : 'idle'}
            countdownVal={countdownVal}
            onStopRecord={onDockToggleRecord}
            onKeepText={handleKeepText}
            onStartSongWithBeat={handleCreateSongWithBeat}
            onImportBeatFiles={handleImportBeatFilesToLibrary}
            isImportingBeat={isImportingLibraryBeat}
            onTogglePin={handleTogglePin}
            onUpdateSongInfo={handleUpdateSongInfo}
            onDeleteSession={handleDeleteSession}
            onShareSession={handleShareSession}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
          />
          </motion.div>
        ) : (
          // Saved songs are still loading: show nothing rather than a flash of the empty state.
          <div className="h-svh w-full bg-[var(--lq-bg)]" />
        )
      ) : (
        <motion.div
          key="editor"
          className="flex min-h-0 w-full flex-1 flex-col"
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          transition={{ type: 'spring', stiffness: 420, damping: 42 }}
        >
          <Header
            activeSessionTitle={currentSession?.title || 'Untitled Track'}
            isUntitled={isUntitledTrack}
            isReorderMode={isReorderMode}
            onExitReorderMode={onExitReorderMode}
            onRenameSession={onHeaderRenameSession}
            sessions={liveSessions}
            activeSessionId={activeSessionId}
            onSelectSession={onHeaderSelectSession}
            onCreateSession={onHeaderCreateSession}
            onDeleteSession={onHeaderDeleteSession}
            bpm={bpm}
            onChangeBpm={onHeaderChangeBpm}
            importedBeat={importedBeat}
            onImportBeat={handleImportBeat}
            onRemoveBeat={handleRemoveBeat}
            onWipeAudioAndBeat={handleWipeAudioAndBeat}
            onNotify={showNotice}
            isGlobalPlaying={isGlobalPlaying}
            onToggleGlobalPlayback={handleTogglePlay}
            isTakeInProgress={isRecording || isCountingDown || recordingSectionId !== null}
            onOpenLibrary={handleOpenLibrary}
            isAnalyzingBeatExternal={isAnalyzingBeatBg}
            onReanalyzeBeat={handleExplicitReanalyzeBeat}
            onSetBeatTempo={PHASE_ONE ? undefined : handleSetBeatTempo}
            hideBeatButton={hasNoBeatOrTakes}
          />

          {isGlobalPlaying && isAutoScrollPausedByUser && !isLiveLyricsOpen && (
            <div className="fixed top-[calc(4rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-30 animate-fadeIn">
              <button
                type="button"
                onClick={handleRecenterWorkspace}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full ios-glass border border-amber-500/40 text-xs font-medium text-amber-300 hover:text-amber-200 hover:bg-amber-500/15 shadow-xl cursor-pointer transition-all active:scale-95"
              >
                <LocateFixed className="w-3.5 h-3.5" />
                <span>Recenter active line</span>
              </button>
            </div>
          )}

          <main
            ref={workspaceScrollRef}
            onWheel={handleManualWorkspaceScroll}
            onTouchMove={handleManualWorkspaceScroll}
            onClick={(e) => {
              if (isReorderMode) return;
              const target = e.target as HTMLElement;
              // Zoomed out: tapping a stanza zooms back into it.
              if (zoom === 'out') {
                const block = target.closest('[id^="section-block-"]');
                if (block) {
                  const id = block.id.replace('section-block-', '');
                  setZoom('in');
                  setActiveSectionId(id);
                  requestAnimationFrame(() => requestAnimationFrame(() => {
                    document.getElementById(`section-block-${id}`)?.scrollIntoView({ block: 'start' });
                    requestFocusSection(id, 'end');
                  }));
                  return;
                }
              }
              if (target === e.currentTarget || target.id === 'apple-notes-workspace') {
                const last = sections[sections.length - 1];
                if (last) {
                  setActiveSectionId(last.id);
                  setHasUserInteractedWithCanvas(true);
                  requestFocusSection(last.id, 'end');
                }
              }
            }}
            className={`flex-1 max-w-3xl w-full mx-auto px-5 sm:px-8 pt-6 sm:pt-10 pb-48 sm:pb-[38vh] overflow-y-auto cursor-text lq-pinch-area ${p1EmptyOut ? 'invisible' : ''} ${zoom === 'in' && !isReorderMode ? 'lq-zoom-in' : ''}`}
          >
            <div id="apple-notes-workspace" className="flex flex-col min-h-full">
              {sectionList}
            </div>
          </main>

          {p1EmptyOut && (
            <button
              type="button"
              onClick={onZoomIn}
              className="absolute left-0 right-0 top-24 z-10 mx-auto max-w-3xl px-5 text-left text-[17px] text-zinc-400 cursor-pointer"
            >
              Nothing written yet. Tap to start.
            </button>
          )}

          {!isReorderMode && (
            <SectionRail
              sections={sections}
              containerRef={workspaceScrollRef}
              zoom={zoom}
              onToggleZoom={onToggleZoom}
              onJump={(id) => {
                document.getElementById(`section-block-${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
                setActiveSectionId(id);
              }}
            />
          )}

          {/* Contextual Keyboard Accessory Bar (hidden until actively typing) */}
          <LyricToolbar
            visible={isAccessoryBarVisible}
            onMagicWand={suggestionsAvailable ? onToolbarMagicWand : undefined}
            onRhymeStructure={onToolbarToggleRhyme}
            onAddSection={onToolbarAddSection}
            onDone={onAccessoryDone}
            isRhymeActive={showRhymes}
            isGenerating={isGeneratingLyrics}
            onKeyboardInsetChange={setKeyboardInsetPx}
          />

          {/* Single Centered Bottom Audio Capture & Playback Dock */}
          <MasterPlaybackDock
            sections={sections}
            activeSectionId={activeSectionId}
            handleSectionId={PHASE_ONE ? viewSectionId : undefined}
            currentlyPlayingSectionId={recordingSectionId ?? (isGlobalPlaying ? currentlyPlayingSection?.id || null : null)}
            currentTime={currentTime}
            totalDuration={totalDuration}
            sectionTimings={resolvedSectionTimings}
            isPlaying={isGlobalPlaying}
            isRecording={isRecording}
            isCountingDown={isCountingDown}
            countdownVal={countdownVal}
            importedBeat={importedBeat}
            activeTakeIndices={activeTakeIndices}
            transcribingTakeIds={transcribingTakeIds}
            onSeekToTime={handleUserSeek}
            onTogglePlay={handleTogglePlay}
            onToggleRecord={onDockToggleRecord}
            onCycleTake={onDockCycleTake}
            onRetryTranscription={handleRetryTakeTranscription}
            isVocalMuted={isVocalMuted}
            onToggleMuteVocal={onDockToggleMuteVocal}
            onOpenLiveLyrics={onOpenLiveLyrics}
            syncSettings={syncSettings}
            onChangeSyncSettings={updateSyncSettings}
            onResetSyncSettings={resetSyncSettings}
            onMinimizedChange={setIsDockMinimized}
            hideCollapsedPill={keyboardInsetPx > 0 && !isGlobalPlaying && !isRecording && !isCountingDown}
            bpm={bpm}
            snapToGrid={snapToGrid}
            onToggleSnapToGrid={PHASE_ONE ? undefined : () => setSnapToGrid(v => !v)}
            onCommitSectionBoundary={handleCommitSectionBoundary}
            onToggleSectionLoop={onSectionCycleLoop}
            isBlankSong={isBlankSong}
            onDeleteTake={onDockDeleteTake}
            aboveLyrics={PHASE_ONE && isLiveLyricsOpen}
          />

          {/* Non-Destructive Re-analyze Beat Arrangement Confirmation Modal */}
          {pendingReanalysis && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4 lq-backdrop-in"
              role="dialog"
              aria-modal="true"
              aria-labelledby="reanalyze-modal-title"
            >
              <div className="lq-sheet-in w-full max-w-md rounded-2xl bg-ios-sheet border border-white/12 p-5 text-white">
                <h3 id="reanalyze-modal-title" className="text-sm font-semibold tracking-tight text-white">
                  Apply New Beat Arrangement ({pendingReanalysis.analysis.sections.length} sections)
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                  This song already has lyrics, manual boundaries, or vocal takes. All recorded vocal takes will stay locked to their exact beat timestamps either way.
                </p>
                <div className="mt-4 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => handleConfirmReanalysis('markers-only')}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-amber-300">
                      Update Section Markers Only (Recommended)
                    </div>
                    <div className="text-[11px] text-zinc-300 mt-0.5">
                      Keeps all written lyrics and vocal takes, updating section start/end markers to the new beat grid.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleConfirmReanalysis('replace-layout')}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-zinc-200">
                      Replace Section Layout (Keep Vocals)
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      Resets stanza labels &amp; clears text for fresh AI sections while keeping all recorded vocal takes synced.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingReanalysis(null)}
                    className="w-full py-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer mt-1"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {isLiveLyricsOpen && (
            <Suspense fallback={null}>
              <KaraokeLyricsModal
                isOpen={isLiveLyricsOpen}
                onClose={onCloseLiveLyrics}
                sections={sections}
                activeSection={effectiveLiveSection}
                displaySection={rawLiveSection}
                activeTake={effectiveLiveTake}
                currentTakeIndex={effectiveLiveTakeIdx}
                totalTakesCount={effectiveLiveSection?.voiceNotes?.length || 0}
                isTranscribingTake={Boolean(effectiveLiveTake && transcribingTakeIds[effectiveLiveTake.id])}
                currentTime={currentTime}
                totalDuration={totalDuration}
                isPlaying={isGlobalPlaying}
                isRecording={isRecording}
                isCountingDown={isCountingDown}
                countdownVal={countdownVal}
                onTogglePlay={handleTogglePlay}
                onToggleRecord={onDockToggleRecord}
                onSeekToTime={handleUserSeek}
                onSeekToLine={handleSeekToLine}
                onInsertLine={handleInsertLyricLine}
                onInsertAll={handleInsertAllLyricLines}
                onCycleTake={onDockCycleTake}
                onDeleteTake={onDockDeleteTake}
                importedBeat={importedBeat}
                syncSettings={syncSettings}
                onChangeSyncSettings={updateSyncSettings}
                onResetSyncSettings={resetSyncSettings}
              />
            </Suspense>
          )}
        </motion.div>
      )}

      {onboardingOpen === null && (
        // Waiting to learn whether this is a first run: cover the editor so it never flashes.
        <div className="fixed inset-0 z-[90] bg-ios-bg" aria-hidden />
      )}
      {onboardingOpen === true && (
        <OnboardingFlow
          starterBeats={onboardingStarterBeats}
          onSaveIdea={saveFirstIdea}
          onFinish={handleOnboardingFinish}
          onSkip={handleOnboardingSkip}
        />
      )}

      {notice && (
        <div
          key={notice.id}
          role={notice.tone === 'error' ? 'alert' : 'status'}
          onClick={dismissNotice}
          className={`cursor-pointer fixed top-[calc(4rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[60] max-w-[min(92vw,28rem)] px-4 py-2.5 rounded-xl text-xs font-medium shadow-2xl border backdrop-blur-xl lq-toast-in ${
            notice.tone === 'error'
              ? 'bg-red-950/90 border-red-500/30 text-red-100'
              : 'bg-zinc-900/90 border-white/10 text-zinc-100'
          }`}
        >
          <span>{notice.text}</span>
          {notice.action && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                const run = notice.action!.onClick;
                dismissNotice();
                run();
              }}
              className="ml-3 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold cursor-pointer"
            >
              {notice.action.label}
            </button>
          )}
        </div>
      )}
    </div>
    </MotionConfig>
  );
}
