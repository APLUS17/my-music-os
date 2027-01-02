/**
 * LYRIQ's home: calm #141416 charcoal sheet with soft translucent cards, single floating (+) pill
 * that lifts Home and fans out Beats & Record, compact recording bar, playback tray, and full-screen
 * Voice Memos swipe-up transcription with morphing waveform-to-playback-line.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { isSheetDragStartTarget, shouldDismissSheet } from '../../../utils/sheetGesture';
import {
  ChevronLeft,
  Download,
  HardDrive,
  LayoutGrid,
  Search,
  Settings,
  Upload,
  User,
  X,
} from 'lucide-react';
import type { ImportedBeat, SongSession } from '../../../types';
import { itemsFromLibrary, type LibraryItem } from '../../../utils/mind';
import { useHomePrefs } from '../../../utils/homePrefs';
import LookSettingsSheet from '../../LookSettingsSheet';
import BeatsSheet from '../BeatsSheet';
import BottomSheet, { sheetRow } from '../BottomSheet';
import SongInfoSheet, { type SongInfoPatch } from '../SongInfoSheet';
import type { HomeReceiptData } from './HomeCaptureOverlay';
import HomeTray, { type HomePlaybackTarget, type HomeTrayMode } from './HomeTray';
import HomeNudge from './HomeNudge';
import PilesView from './PilesView';
import { buildPiles } from './piles';
import ItemCard, { itemTitle, SERIF } from './ItemCard';
import { groupByTime } from './timeGroups';
import ItemSheet, { playUrl } from './ItemSheet';
import SongbooksWeb from './SongbooksWeb';
import { useCardAudio } from './useCardAudio';
import { useMind } from './useMind';

/** Optional public feedback link (form, email, Discord). Hidden when unset. */
const FEEDBACK_URL = process.env.NEXT_PUBLIC_FEEDBACK_URL || '';
const DEVICE_NOTE = 'Songs are saved on this device only.';
const PAGE = 60;

const STARTING_PROMPTS = [
  'Mumble a freestyle',
  'Drop a beat',
  'Jot an idea',
  'Hum a melody',
  'Start a song',
] as const;

const PULL_SEARCH_THRESHOLD_PX = 48;

export interface MindHomeProps {
  sessions: SongSession[];
  beats: ImportedBeat[];
  onOpenSession: (id: string) => void;
  onCreateSong: () => void;
  /** Opens a blank idea and starts recording directly from Home. */
  onQuickRecord: () => void;
  recordState?: 'idle' | 'countdown' | 'recording';
  countdownVal?: number | null;
  liveWaveformRef?: RefObject<number[]>;
  onStopRecord?: () => void;
  onCancelRecord?: () => void;
  homeReceipt?: HomeReceiptData | null;
  onDismissReceipt?: () => void;
  onDiscardReceipt?: (sessionId: string) => void;
  onKeepText: (text: string) => string | null;
  onStartSongWithBeat: (beat: ImportedBeat) => void;
  onImportBeatFiles: (files: FileList | File[]) => Promise<string[] | void>;
  isImportingBeat?: boolean;
  onTogglePin: (id: string) => void;
  onUpdateSongInfo: (id: string, patch: SongInfoPatch) => void;
  onDeleteSession: (id: string) => void;
  onShareSession?: (id: string) => void;
  onExportBackup?: () => void;
  onImportBackup?: (file: File) => void;
}

function useColumnCount(): number {
  const [cols, setCols] = useState(2);
  useEffect(() => {
    const update = () => {
      const w = window.innerWidth;
      if (w >= 1024) setCols(4);
      else if (w >= 768) setCols(3);
      else setCols(2);
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return cols;
}

/** Splits items evenly left-to-right across N columns so gutters stay pixel-symmetric on every phone width. */
function distributeColumns<T>(list: T[], colCount: number): T[][] {
  const cols: T[][] = Array.from({ length: colCount }, () => []);
  list.forEach((item, idx) => {
    cols[idx % colCount].push(item);
  });
  return cols;
}

export default function MindHome(props: MindHomeProps) {
  const {
    sessions,
    beats,
    onOpenSession,
    onCreateSong,
    onQuickRecord,
    recordState = 'idle',
    countdownVal = null,
    liveWaveformRef,
    onStopRecord,
    onCancelRecord,
    homeReceipt = null,
    onDismissReceipt,
    onDiscardReceipt,
    onStartSongWithBeat,
    onImportBeatFiles,
    isImportingBeat = false,
    onTogglePin,
    onUpdateSongInfo,
    onDeleteSession,
    onShareSession,
    onExportBackup,
    onImportBackup,
  } = props;

  const [view, setView] = useState<'everything' | 'songbooks'>('everything');
  const [pileId, setPileId] = useState<string | null>(null);
  const [prefs, setPrefs] = useHomePrefs();
  const pileDrag = useDragControls();
  const [openId, setOpenId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const [beatsOpen, setBeatsOpen] = useState(false);
  const [dockOpen, setDockOpen] = useState(false);
  const [transcriptExpanded, setTranscriptExpanded] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchOpenedByKey, setSearchOpenedByKey] = useState(false);
  const [pullPx, setPullPx] = useState(0);
  const [promptIdx, setPromptIdx] = useState(0);
  const [query, setQuery] = useState('');
  const [infoId, setInfoId] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const beatInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const dragDepthRef = useRef(0);
  const pullStateRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    active: boolean;
    cancelled: boolean;
    lastDamped: number;
  } | null>(null);
  const colCount = useColumnCount();
  const isMobile = colCount <= 2;
  const audio = useCardAudio();

  const allItems = useMemo(() => itemsFromLibrary(sessions, beats), [sessions, beats]);
  // Keep a freshly recorded take in Playback review until the user clicks away (auto-saves) or opens Editor (saves).
  const items = useMemo(
    () => (homeReceipt ? allItems.filter(it => it.sessionId !== homeReceipt.sessionId) : allItems),
    [allItems, homeReceipt]
  );
  const bits = useMemo(() => items.map(i => i.bit), [items]);
  const byId = useMemo(() => new Map(allItems.map(i => [i.bit.id, i])), [allItems]);
  const mind = useMind(bits);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(it => {
      const title = itemTitle(it).toLowerCase();
      const text = it.bit.text.toLowerCase();
      return title.includes(q) || text.includes(q);
    });
  }, [items, query]);

  const piles = useMemo(() => buildPiles(items), [items]);
  const openPile = pileId ? piles.find(p => p.id === pileId) ?? null : null;
  const groups = useMemo(() => groupByTime(shown.slice(0, limit)), [shown, limit]);

  // Rotate starting prompts every 3.2s on the empty state (pauses when tab is hidden)
  useEffect(() => {
    if (items.length > 0 || view !== 'everything') return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setPromptIdx(i => (i + 1) % STARTING_PROMPTS.length);
      }
    }, 3200);
    return () => window.clearInterval(id);
  }, [items.length, view]);

  // PWA-safe native pull-down-to-reveal Search on the Home scroll container.
  // Guards against iOS Safari / standalone PWA pull-to-refresh by preventing default
  // ONLY when pulling downward at scrollTop <= 0 with single-finger vertical intent.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || view !== 'everything' || searchOpen || recordState !== 'idle' || Boolean(homeReceipt)) {
      setPullPx(0);
      pullStateRef.current = null;
      return;
    }

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || el.scrollTop > 2) {
        pullStateRef.current = null;
        return;
      }
      const t = e.touches[0];
      pullStateRef.current = {
        startX: t.clientX,
        startY: t.clientY,
        startTime: performance.now(),
        active: false,
        cancelled: false,
        lastDamped: 0,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const st = pullStateRef.current;
      if (!st || st.cancelled) return;
      if (e.touches.length !== 1) {
        st.cancelled = true;
        setPullPx(0);
        return;
      }
      const t = e.touches[0];
      const dx = t.clientX - st.startX;
      const dy = t.clientY - st.startY;

      if (!st.active) {
        if (dy < -4 || el.scrollTop > 2 || (Math.abs(dx) > 10 && Math.abs(dx) >= dy)) {
          st.cancelled = true;
          return;
        }
        if (dy > 8 && dy > Math.abs(dx) * 1.4) {
          st.active = true;
        } else {
          return;
        }
      }

      if (dy <= 0) {
        st.lastDamped = 0;
        setPullPx(0);
        return;
      }

      if (e.cancelable) e.preventDefault();
      const damped = Math.min(72, Math.pow(dy, 0.82) * 1.45);
      st.lastDamped = damped;
      setPullPx(damped);
    };

    const finishPull = () => {
      const st = pullStateRef.current;
      pullStateRef.current = null;
      if (!st || !st.active) {
        setPullPx(0);
        return;
      }
      const elapsed = Math.max(16, performance.now() - st.startTime);
      const velocity = st.lastDamped / elapsed;
      setPullPx(0);
      if (st.lastDamped >= PULL_SEARCH_THRESHOLD_PX || (st.lastDamped >= 24 && velocity > 0.22)) {
        setSearchOpenedByKey(false);
        setSearchOpen(true);
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', finishPull, { passive: true });
    el.addEventListener('touchcancel', finishPull, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', finishPull);
      el.removeEventListener('touchcancel', finishPull);
    };
  }, [view, searchOpen, recordState, homeReceipt]);

  // Invisible keyboard shortcut (Cmd/Ctrl+K) for desktop users without adding chrome
  useEffect(() => {
    if (view !== 'everything') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpenedByKey(true);
        setSearchOpen(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view]);

  useEffect(() => {
    if (pileId && !piles.some(p => p.id === pileId)) setPileId(null);
  }, [pileId, piles]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || shown.length <= limit) return;
    const io = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) setLimit(l => l + PAGE);
      },
      { root: scrollRef.current, rootMargin: '600px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shown.length, limit, view]);

  useEffect(() => {
    if (!highlightId) return;
    const t = window.setTimeout(() => setHighlightId(null), 1600);
    return () => window.clearTimeout(t);
  }, [highlightId]);

  const openItem = openId ? byId.get(openId) ?? null : null;
  const infoSong = sessions.find(s => s.id === infoId) ?? null;

  const isBrandNew = items.length === 0;
  const isRecordingNow = recordState !== 'idle';

  // When a freshly recorded take arrives (Stop tapped during Home recording), load it paused at its full
  // recorded duration right inside the Playback tray so the user sees their recorded waveform immediately.
  const loadedReceiptIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!homeReceipt) {
      loadedReceiptIdRef.current = null;
      return;
    }
    if (loadedReceiptIdRef.current === homeReceipt.take.id) return;
    loadedReceiptIdRef.current = homeReceipt.take.id;
    setDockOpen(false);
    setTranscriptExpanded(false);
    const dur = Math.max(0.5, homeReceipt.take.duration || 1);
    audio.load(homeReceipt.take.id, homeReceipt.take.audioUrl, {
      fallbackDuration: dur,
      autoPlay: false,
      startAtSec: dur,
    });
  }, [homeReceipt, audio]);

  // Reset expanded transcript if playback ends/dismisses
  const hasPlayback = Boolean(homeReceipt || audio.activeId);
  useEffect(() => {
    if (!hasPlayback && transcriptExpanded) setTranscriptExpanded(false);
  }, [hasPlayback, transcriptExpanded]);

  // Collapse dock automatically when entering recording or switching view
  useEffect(() => {
    if (isRecordingNow || view !== 'everything') setDockOpen(false);
  }, [isRecordingNow, view]);

  const dismissPlaybackAndSave = useCallback(() => {
    audio.stop();
    setTranscriptExpanded(false);
    if (homeReceipt) {
      onDismissReceipt?.();
    }
  }, [audio, homeReceipt, onDismissReceipt]);

  // Escape collapses full-screen transcription, playback, or open dock cleanly on desktop
  useEffect(() => {
    if (view !== 'everything') return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (transcriptExpanded) {
        setTranscriptExpanded(false);
      } else if (hasPlayback) {
        dismissPlaybackAndSave();
      } else if (dockOpen) {
        setDockOpen(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [view, transcriptExpanded, hasPlayback, dockOpen, dismissPlaybackAndSave]);

  const play = useCallback(
    (it: LibraryItem) => {
      // Auto-save any freshly recorded take if user jumps to playing another card
      if (homeReceipt) onDismissReceipt?.();
      setDockOpen(false);
      setTranscriptExpanded(false);
      const fallbackDur = it.take?.duration || it.beat?.duration || it.bit.durationSec || 14;
      audio.toggle(it.bit.id, playUrl(it), fallbackDur);
    },
    [audio, homeReceipt, onDismissReceipt]
  );

  const write = useCallback(
    (id: string) => {
      const it = byId.get(id);
      if (!it) return;
      audio.stop();
      setDockOpen(false);
      setTranscriptExpanded(false);
      if (homeReceipt) onDismissReceipt?.();
      setOpenId(null);
      if (it.bit.kind === 'beat' && !it.session && it.beat) return onStartSongWithBeat(it.beat);
      if (!it.sessionId) return;
      onOpenSession(it.sessionId);
    },
    [byId, audio, homeReceipt, onDismissReceipt, onOpenSession, onStartSongWithBeat]
  );

  const open = useCallback(
    (id: string) => {
      // Clicking away on a card while dock or playback is active closes/saves cleanly first
      if (dockOpen) {
        setDockOpen(false);
        return;
      }
      if (hasPlayback) {
        dismissPlaybackAndSave();
        return;
      }
      write(id);
    },
    [dockOpen, hasPlayback, dismissPlaybackAndSave, write]
  );

  const leaveFor = (fn: () => void) => {
    audio.stop();
    setDockOpen(false);
    setTranscriptExpanded(false);
    fn();
  };

  const playbackTarget: HomePlaybackTarget | null = useMemo(() => {
    if (homeReceipt) {
      const t = homeReceipt.take;
      const firstLine = (t.transcript ?? '').split('\n').map(l => l.trim()).find(Boolean);
      return {
        id: t.id,
        title: firstLine || t.name || `Take ${homeReceipt.takeNumber}`,
        duration: Math.max(0.5, t.duration || 1),
        waveform: t.waveform ?? [],
        isFreshTake: true,
        sessionId: homeReceipt.sessionId,
        transcript: t.transcript,
        sttData: t.sttData,
        transcriptionStatus: t.transcriptionStatus,
      };
    }
    if (audio.activeId) {
      const it = byId.get(audio.activeId);
      if (!it) return null;
      const sessionText = it.session?.sections
        .map(s => s.text.trim())
        .filter(Boolean)
        .join('\n');
      return {
        id: it.bit.id,
        title: itemTitle(it),
        duration: Math.max(0.5, it.take?.duration || it.beat?.duration || it.bit.durationSec || audio.duration || 1),
        waveform: it.take?.waveform ?? it.beat?.waveform ?? [],
        isFreshTake: false,
        sessionId: it.sessionId,
        transcript: it.take?.transcript || sessionText || it.bit.text || undefined,
        sttData: it.take?.sttData,
        transcriptionStatus: it.take?.transcriptionStatus,
      };
    }
    return null;
  }, [homeReceipt, audio.activeId, audio.duration, byId]);

  const trayMode: HomeTrayMode = useMemo(() => {
    if (isRecordingNow) return 'recording';
    if (playbackTarget) return transcriptExpanded ? 'playback-transcript' : 'playback';
    if (dockOpen && view === 'everything') return 'dock';
    return 'idle';
  }, [isRecordingNow, playbackTarget, transcriptExpanded, dockOpen, view]);

  const handleTrayTrash = useCallback(() => {
    audio.stop();
    setTranscriptExpanded(false);
    if (homeReceipt) {
      onDiscardReceipt?.(homeReceipt.sessionId);
      return;
    }
    if (playbackTarget?.sessionId) {
      onDeleteSession(playbackTarget.sessionId);
    }
  }, [audio, homeReceipt, onDiscardReceipt, playbackTarget, onDeleteSession]);

  const handleTrayOpenEditor = useCallback(() => {
    audio.stop();
    setTranscriptExpanded(false);
    if (homeReceipt) {
      const sid = homeReceipt.sessionId;
      onDismissReceipt?.();
      onOpenSession(sid);
      return;
    }
    if (playbackTarget) {
      write(playbackTarget.id);
    }
  }, [audio, homeReceipt, onDismissReceipt, onOpenSession, playbackTarget, write]);

  const handleHomeSheetClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, a, input, textarea, [data-testid="card"]')) return;
      if (dockOpen) {
        setDockOpen(false);
      } else if (hasPlayback) {
        dismissPlaybackAndSave();
      }
    },
    [dockOpen, hasPlayback, dismissPlaybackAndSave]
  );

  const importBeats = async (files: FileList | File[]) => {
    const ids = await onImportBeatFiles(files);
    if (!ids || !ids.length) return;
    setView('everything');
    setHighlightId(`beat:${ids[0]}`);
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBeatFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length > 0) await importBeats(files);
    event.target.value = '';
  };

  const handleDragEnter = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFile(true);
  };
  const handleDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) e.preventDefault();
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
    if (e.dataTransfer.files?.length) await importBeats(e.dataTransfer.files);
  };

  const renderBalancedGrid = (list: LibraryItem[]) => {
    const cols = distributeColumns(list, colCount);
    return (
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 items-start">
        {cols.map((col, colIdx) => (
          <div key={colIdx} className="flex flex-col gap-3 min-w-0">
            {col.map(it => (
              <ItemCard
                key={it.bit.id}
                item={it}
                playing={audio.playingId === it.bit.id}
                progress={audio.activeId === it.bit.id ? audio.progress : 0}
                highlight={highlightId === it.bit.id}
                onOpen={open}
                onPlay={play}
                onMore={setOpenId}
              />
            ))}
          </div>
        ))}
      </div>
    );
  };

  // Dynamic curved-sheet geometry synced to the hardware tray beneath
  const homeSheetStyle: React.CSSProperties =
    trayMode === 'playback-transcript'
      ? {
          bottom: '100%',
          borderBottomLeftRadius: 0,
          borderBottomRightRadius: 0,
        }
      : trayMode === 'playback'
        ? {
            bottom: 'calc(194px + env(safe-area-inset-bottom))',
            borderBottomLeftRadius: 32,
            borderBottomRightRadius: 32,
            boxShadow: 'inset 0 -1px 0 rgba(255, 255, 255, 0.055)',
          }
        : trayMode === 'recording'
          ? {
              bottom: 'calc(108px + env(safe-area-inset-bottom))',
              borderBottomLeftRadius: 32,
              borderBottomRightRadius: 32,
              boxShadow: 'inset 0 -1px 0 rgba(255, 255, 255, 0.055)',
            }
          : trayMode === 'dock'
            ? {
                bottom: 'calc(88px + env(safe-area-inset-bottom))',
                borderBottomLeftRadius: 34,
                borderBottomRightRadius: 34,
                boxShadow: 'inset 0 -1px 0 rgba(255, 255, 255, 0.055)',
              }
            : {
                bottom: 0,
                borderBottomLeftRadius: 0,
                borderBottomRightRadius: 0,
              };

  return (
    <div
      className="lq-slide-back relative h-svh w-full overflow-hidden bg-[#000000] text-[var(--lq-ink)]"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      data-testid="mind-home"
      data-tray-mode={trayMode}
    >
      <input
        ref={beatInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
        onChange={handleBeatFileChange}
        className="hidden"
        data-testid="beat-file-input"
      />

      {/* LAYER 2 (TOP): Full-bleed #141416 Home Sheet — lifts cleanly with rounded bottom corners when dock/recording/playback is open */}
      <div
        onClick={handleHomeSheetClick}
        className="absolute inset-x-0 top-0 z-20 flex flex-col overflow-hidden bg-[var(--lq-home-bg)]"
        style={{
          ...homeSheetStyle,
          transition:
            'bottom 400ms cubic-bezier(0.32, 0.72, 0, 1), border-radius 400ms cubic-bezier(0.32, 0.72, 0, 1), box-shadow 400ms cubic-bezier(0.32, 0.72, 0, 1)',
        }}
      >
        {/* Top Utility Bar: [Account] (left) | LYRIQ (center) | [Settings] (right) */}
        <header className="mx-auto flex w-full max-w-5xl shrink-0 items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 select-none">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Account"
            data-testid="home-account-btn"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--lq-home-util-bg)] border border-[var(--lq-home-util-border)] text-[var(--lq-ink)] hover:bg-white/[0.1] active:scale-[0.97] transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
          >
            <User className="h-[19px] w-[19px]" strokeWidth={1.9} />
          </button>

          <button
            type="button"
            onClick={() => {
              if (isBrandNew) return;
              setPileId(null);
              setPrefs({ layout: prefs.layout === 'piles' ? 'grid' : 'piles' });
            }}
            aria-label={prefs.layout === 'piles' ? 'Show all cards' : 'Show piles'}
            data-testid="layout-toggle"
            className="lq-no-press flex min-h-[44px] items-center rounded-full px-3 text-[19px] font-semibold tracking-[0.22em] cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            LYRIQ
          </button>

          <button
            type="button"
            onClick={() => setLookOpen(true)}
            aria-label="Settings"
            data-testid="home-settings-btn"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--lq-home-util-bg)] border border-[var(--lq-home-util-border)] text-[var(--lq-ink)] hover:bg-white/[0.1] active:scale-[0.97] transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
          >
            <Settings className="h-[19px] w-[19px]" strokeWidth={1.9} />
          </button>
        </header>

      {/* Native Pull-to-Reveal Search Bar (hidden at rest; revealed via downward pull at scrollTop === 0 or Cmd/Ctrl+K) */}
      {view === 'everything' && (
        <div className="mx-auto w-full max-w-5xl shrink-0 px-4">
          {/* Live rubber-band pull indicator before snapping open */}
          {!searchOpen && pullPx > 4 && (
            <div
              aria-hidden="true"
              className="flex items-center justify-center overflow-hidden pointer-events-none"
              style={{
                height: `${Math.round(pullPx * 0.72)}px`,
                opacity: Math.min(1, pullPx / PULL_SEARCH_THRESHOLD_PX),
              }}
            >
              <div
                className="flex items-center gap-2 rounded-full bg-[#141416]/80 backdrop-blur-xl border border-white/[0.08] px-3.5 py-1.5 text-xs font-medium text-white/75"
                style={{
                  transform: `scale(${0.92 + Math.min(0.08, (pullPx / PULL_SEARCH_THRESHOLD_PX) * 0.08)})`,
                }}
              >
                <Search className="h-3.5 w-3.5 text-white/70" />
                <span>{pullPx >= PULL_SEARCH_THRESHOLD_PX ? 'Release to search' : 'Pull to search'}</span>
              </div>
            </div>
          )}

          <AnimatePresence initial={false}>
            {searchOpen && (
              <motion.div
                key="pull-search-bar"
                initial={searchOpenedByKey ? false : { opacity: 0, y: -10, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.97 }}
                transition={{ duration: searchOpenedByKey ? 0 : 0.18, ease: [0.23, 1, 0.32, 1] }}
                className="pb-2.5 flex items-center gap-2"
              >
                <div className="flex flex-1 min-h-[44px] items-center gap-2 rounded-2xl bg-[#141416]/85 backdrop-blur-xl border border-white/[0.08] px-3.5 py-1.5 shadow-[0_6px_20px_rgba(0,0,0,0.3)] focus-within:border-[#F59E0B]/50 transition-colors">
                  <Search className="h-4 w-4 text-[var(--lq-muted)] shrink-0" aria-hidden="true" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    inputMode="search"
                    enterKeyHint="search"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Escape') {
                        setQuery('');
                        setSearchOpen(false);
                      }
                    }}
                    placeholder="Search songs, lyrics, beats…"
                    aria-label="Search songs, lyrics, and beats"
                    data-testid="home-search-input"
                    autoFocus
                    className="flex-1 min-w-0 bg-transparent text-[15px] text-[var(--lq-ink)] placeholder:text-[var(--lq-muted)] outline-none"
                  />
                  {query.trim().length > 0 && !isBrandNew && (
                    <span className="text-[11px] tabular-nums text-[var(--lq-muted)] shrink-0">
                      {shown.length}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (query) {
                        setQuery('');
                        searchInputRef.current?.focus();
                      } else {
                        setSearchOpen(false);
                      }
                    }}
                    aria-label={query ? 'Clear search' : 'Close search'}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--lq-muted)] hover:text-[var(--lq-ink)] hover:bg-white/[0.08] active:scale-[0.97] transition-[transform,background-color,color] duration-150 cursor-pointer shrink-0"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {view === 'everything' ? (
        <div
          ref={scrollRef}
          onScroll={e => {
            if (searchOpen && !query.trim() && e.currentTarget.scrollTop > 36) {
              setSearchOpen(false);
            }
          }}
          className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
          data-testid="everything"
        >
          <div className="mx-auto w-full max-w-5xl px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))]">
            {isBrandNew ? (
              /* Calm Empty State Card with Rotating Starting Prompts */
              <div
                data-testid="empty-home"
                className={`mx-auto max-w-sm transition-[margin] duration-200 ${searchOpen ? 'mt-[4vh]' : 'mt-[10vh]'}`}
              >
                {query.trim() ? (
                  <p className="mt-8 text-center text-[15px] text-[var(--lq-muted)]" style={{ fontFamily: SERIF }}>
                    No ideas matching &ldquo;{query.trim()}&rdquo; yet.
                  </p>
                ) : (
                  <div className="rounded-[24px] bg-[var(--lq-home-card)] border border-[var(--lq-home-card-border)] px-7 py-10 text-center flex flex-col items-center">
                    {/* Subtle coral sine-wave motif */}
                    <svg
                      width="112"
                      height="26"
                      viewBox="0 0 112 26"
                      fill="none"
                      aria-hidden="true"
                      className="mb-5"
                    >
                      <path
                        d="M2 13 C8 13, 10 11, 14 13 C18 15, 20 9, 25 13 C30 17, 32 6, 37 13 C42 20, 44 4, 49 13 C54 22, 56 3, 61 13 C66 23, 68 5, 73 13 C78 21, 80 7, 85 13 C90 19, 92 10, 97 13 C101 15, 104 12, 110 13"
                        stroke="#E54836"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                      />
                    </svg>
                    <p
                      className="text-[22px] leading-snug text-[var(--lq-ink)]"
                      style={{ fontFamily: SERIF }}
                    >
                      Your ideas will show up here.
                    </p>
                    <div className="mt-3 h-7 relative flex items-center justify-center overflow-hidden w-full">
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.p
                          key={STARTING_PROMPTS[promptIdx]}
                          data-testid="rotating-prompt"
                          initial={{ opacity: 0, y: 6, filter: 'blur(3px)' }}
                          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                          exit={{ opacity: 0, y: -6, filter: 'blur(3px)' }}
                          transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                          className="text-[17px] leading-snug text-[var(--lq-ink)]/75 tracking-[-0.01em]"
                        >
                          {STARTING_PROMPTS[promptIdx]}
                        </motion.p>
                      </AnimatePresence>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                <HomeNudge songCount={sessions.length} onBackup={onExportBackup} />
                {openPile ? (
                  <motion.section
                    key={openPile.id}
                    data-testid="pile-open"
                    aria-label={openPile.label}
                    initial={{ opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 38 }}
                    drag="y"
                    dragControls={pileDrag}
                    dragListener={false}
                    dragConstraints={{ top: 0, bottom: 0 }}
                    dragElastic={{ top: 0, bottom: 0.6 }}
                    onDragEnd={(_, info) => {
                      if (shouldDismissSheet(info.offset.y, info.velocity.y)) setPileId(null);
                    }}
                  >
                    <div
                      className="touch-none"
                      onPointerDown={e => {
                        if (isSheetDragStartTarget(e.target)) pileDrag.start(e);
                      }}
                    >
                      <div className="mx-auto mt-1 h-1 w-9 rounded-full bg-[rgb(var(--lq-ink-rgb)/0.2)]" aria-hidden="true" />
                      <div className="mt-1 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPileId(null)}
                          aria-label="Back to piles"
                          className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-[var(--lq-muted)] cursor-pointer"
                        >
                          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                        </button>
                        <h2 className="text-[22px] font-light italic" style={{ fontFamily: SERIF }}>
                          {openPile.label}
                        </h2>
                        <span className="text-[13px] tabular-nums text-[var(--lq-muted)]">{openPile.items.length}</span>
                      </div>
                    </div>
                    <div className="mt-2">{renderBalancedGrid(openPile.items)}</div>
                  </motion.section>
                ) : prefs.layout === 'piles' ? (
                  <PilesView piles={piles} onOpen={setPileId} />
                ) : null}

                {prefs.layout === 'piles' ? null : shown.length === 0 ? (
                  <p className="mt-16 text-center text-[15px] text-[var(--lq-muted)]" style={{ fontFamily: SERIF }}>
                    No matches for &ldquo;{query}&rdquo;.
                  </p>
                ) : (
                  <div data-testid="grid">
                    {groups.map(g => (
                      <section key={g.key} aria-label={g.label} data-testid="time-group">
                        <h2 className="mt-4 mb-2.5 text-[11px] font-semibold tracking-[0.14em] uppercase text-[var(--lq-muted)]">
                          {g.label}
                        </h2>
                        {renderBalancedGrid(g.items)}
                      </section>
                    ))}
                  </div>
                )}
              </>
            )}
            {shown.length > limit ? <div ref={sentinelRef} className="h-10" aria-hidden="true" /> : null}
            {audio.error && !openItem ? <p className="mt-2 text-center text-xs text-[#ff453a]">{audio.error}</p> : null}
          </div>
        </div>
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col pb-[env(safe-area-inset-bottom)]" data-testid="songbooks">
          <div className="flex shrink-0 items-center gap-1 px-2 pb-1.5">
            <button
              type="button"
              onClick={() => setView('everything')}
              className="flex min-h-[44px] items-center gap-0.5 rounded-full pr-3 pl-1 text-[15px] text-[var(--lq-muted)] hover:text-[var(--lq-ink)] cursor-pointer"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              Everything
            </button>
          </div>
          <div className="flex shrink-0 items-baseline gap-3 px-4 pb-1.5">
            <h2 className="text-[24px] font-light italic md:text-[32px]" style={{ fontFamily: SERIF }}>
              Songbooks
            </h2>
            <p className="min-w-0 truncate text-xs text-[var(--lq-muted)]">
              {mind ? `${mind.songbooks.length} ${mind.songbooks.length === 1 ? 'songbook' : 'songbooks'} · sorted by LYRIQ` : 'Sorting…'}
            </p>
          </div>
          <SongbooksWeb items={items} mind={mind} isMobile={isMobile} onOpenCard={open} onWrite={write} />
        </div>
      )}
      </div>

      {/* LAYER 1 & 3: Pure-Black Hardware Tray + Floating Fan-Out (+) Dock / Recording / Playback / Full-Screen Transcription */}
      {view === 'everything' ? (
        <HomeTray
          mode={trayMode}
          recordState={recordState}
          countdownVal={countdownVal}
          liveWaveformRef={liveWaveformRef}
          playbackTarget={playbackTarget}
          isPlaying={audio.isPlaying}
          currentTime={audio.currentTime}
          duration={audio.duration}
          onPlusClick={() => {
            if (!dockOpen) {
              setDockOpen(true);
            } else {
              leaveFor(onCreateSong);
            }
          }}
          onBeatsClick={() => {
            setDockOpen(false);
            setBeatsOpen(true);
          }}
          onRecordClick={() => leaveFor(onQuickRecord)}
          onStopRecord={() => onStopRecord?.()}
          onCancelRecord={() => onCancelRecord?.()}
          onTogglePlay={() => audio.togglePlayPause()}
          onSeek={sec => audio.seek(sec)}
          onTrash={handleTrayTrash}
          onOpenEditor={handleTrayOpenEditor}
          onToggleTranscript={setTranscriptExpanded}
        />
      ) : null}

      <ItemSheet
        item={openItem}
        onClose={() => setOpenId(null)}
        onWrite={write}
        onTogglePin={onTogglePin}
        onSongInfo={id => {
          setOpenId(null);
          setInfoId(id);
        }}
        onShare={onShareSession}
        onDelete={id => {
          audio.stop();
          setOpenId(null);
          onDeleteSession(id);
        }}
      />

      <BottomSheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Account">
        <div className="mb-3 flex items-center gap-3 rounded-2xl bg-[var(--lq-surface)] border border-[var(--lq-keyline)] px-3.5 py-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--lq-elevated)] text-[var(--lq-ink)]">
            <HardDrive className="h-[18px] w-[18px]" strokeWidth={1.9} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-[var(--lq-ink)] truncate">Local Studio</p>
            <p className="text-xs text-[var(--lq-muted)] tabular-nums truncate">
              {items.length === 0
                ? 'On this device · No sign-in required'
                : `${items.length} ${items.length === 1 ? 'idea' : 'ideas'} · ${beats.length} ${beats.length === 1 ? 'beat' : 'beats'} on device`}
            </p>
          </div>
        </div>

        <div className="py-1">
          {!isBrandNew ? (
            <button
              type="button"
              className={sheetRow}
              onClick={() => {
                setMenuOpen(false);
                setPileId(null);
                setPrefs({ layout: prefs.layout === 'piles' ? 'grid' : 'piles' });
              }}
            >
              <LayoutGrid className="h-4 w-4 text-[var(--lq-muted)]" />
              {prefs.layout === 'piles' ? 'Switch to Grid view' : 'Switch to Piles view'}
            </button>
          ) : null}
          {onExportBackup ? (
            <button
              type="button"
              className={sheetRow}
              onClick={() => {
                setMenuOpen(false);
                onExportBackup();
              }}
            >
              <Download className="h-4 w-4 text-[var(--lq-muted)]" />
              Back up everything
            </button>
          ) : null}
          {onImportBackup ? (
            <button
              type="button"
              className={sheetRow}
              onClick={() => {
                setMenuOpen(false);
                backupInputRef.current?.click();
              }}
            >
              <Upload className="h-4 w-4 text-[var(--lq-muted)]" />
              Restore from backup
            </button>
          ) : null}
        </div>
        <p className="mt-3 px-2 text-center text-[11px] text-[var(--lq-muted)]">
          {DEVICE_NOTE}
          {FEEDBACK_URL ? (
            <>
              {' '}
              <a href={FEEDBACK_URL} className="underline underline-offset-4 hover:text-[var(--lq-ink)]">
                Send feedback
              </a>
            </>
          ) : null}{' '}
          <a href="/privacy" className="underline underline-offset-4 hover:text-[var(--lq-ink)]">
            Privacy and terms
          </a>
        </p>
      </BottomSheet>

      <SongInfoSheet song={infoSong} onClose={() => setInfoId(null)} onSave={onUpdateSongInfo} />
      <BeatsSheet
        open={beatsOpen}
        beats={beats}
        isImporting={isImportingBeat}
        onClose={() => setBeatsOpen(false)}
        onPick={beat => {
          setBeatsOpen(false);
          onStartSongWithBeat(beat);
        }}
        onImport={() => {
          setBeatsOpen(false);
          beatInputRef.current?.click();
        }}
      />
      <input
        ref={backupInputRef}
        type="file"
        className="hidden"
        onChange={e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f && onImportBackup) onImportBackup(f);
        }}
      />
      <LookSettingsSheet open={lookOpen} onClose={() => setLookOpen(false)} />

      {isDraggingFile && (
        <div className="pointer-events-none fixed inset-4 z-50 flex flex-col items-center justify-center rounded-3xl border border-dashed border-[var(--lq-accent)] bg-[rgb(0_0_0/0.8)] backdrop-blur-md">
          <Upload className="mb-3 h-7 w-7 text-[var(--lq-accent)]" />
          <p className="text-sm font-medium text-[#f5f5f7]">Drop a beat to keep it</p>
          <p className="mt-1 font-mono text-[11px] text-[#a1a1a6]">MP3 · WAV · M4A · FLAC</p>
        </div>
      )}
    </div>
  );
}
