/**
 * LYRIQ's home: AudioPen-inspired calm empty state + direct thumb capture dock (Beats · Record · Lyrics),
 * sleek full-screen Home Recording Overlay → Take Receipt flow, and a balanced multi-column grid with even gutters.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { isSheetDragStartTarget, shouldDismissSheet } from '../../../utils/sheetGesture';
import {
  ChevronLeft,
  Download,
  HardDrive,
  LayoutGrid,
  Mic,
  Music2,
  PenLine,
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
import HomeCaptureOverlay, { type HomeReceiptData } from './HomeCaptureOverlay';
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
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [infoId, setInfoId] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const beatInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const dragDepthRef = useRef(0);
  const colCount = useColumnCount();
  const isMobile = colCount <= 2;
  const audio = useCardAudio();

  const items = useMemo(() => itemsFromLibrary(sessions, beats), [sessions, beats]);
  const bits = useMemo(() => items.map(i => i.bit), [items]);
  const byId = useMemo(() => new Map(items.map(i => [i.bit.id, i])), [items]);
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

  const play = useCallback((it: LibraryItem) => audio.toggle(it.bit.id, playUrl(it)), [audio]);

  const write = useCallback(
    (id: string) => {
      const it = byId.get(id);
      if (!it) return;
      audio.stop();
      setOpenId(null);
      if (it.bit.kind === 'beat' && !it.session && it.beat) return onStartSongWithBeat(it.beat);
      if (!it.sessionId) return;
      onOpenSession(it.sessionId);
    },
    [byId, audio, onOpenSession, onStartSongWithBeat]
  );

  const open = write;
  const leaveFor = (fn: () => void) => {
    audio.stop();
    fn();
  };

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

  const isBrandNew = items.length === 0;
  const isRecordingNow = recordState !== 'idle';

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
                progress={audio.playingId === it.bit.id ? audio.progress : 0}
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

  return (
    <div
      className="lq-slide-back relative flex h-svh w-full flex-col overflow-hidden bg-[var(--lq-bg)] text-[var(--lq-ink)]"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      data-testid="mind-home"
    >
      <input
        ref={beatInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
        onChange={handleBeatFileChange}
        className="hidden"
        data-testid="beat-file-input"
      />

      {/* Top Utility Bar: [Account] (left) | LYRIQ (center) | [Settings] (right) */}
      <header className="mx-auto flex w-full max-w-5xl shrink-0 items-center justify-between px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-1.5">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Account"
          data-testid="home-account-btn"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--lq-surface)] border border-[var(--lq-keyline)] text-[var(--lq-ink)] hover:bg-[var(--lq-elevated)] active:scale-95 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
        >
          <User className="h-[18px] w-[18px]" strokeWidth={1.9} />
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
          className="lq-no-press flex min-h-[44px] items-center rounded-full px-3 text-[18px] font-semibold tracking-[0.16em] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          LYRIQ
        </button>

        <button
          type="button"
          onClick={() => setLookOpen(true)}
          aria-label="Settings"
          data-testid="home-settings-btn"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--lq-surface)] border border-[var(--lq-keyline)] text-[var(--lq-ink)] hover:bg-[var(--lq-elevated)] active:scale-95 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
        >
          <Settings className="h-[18px] w-[18px]" strokeWidth={1.9} />
        </button>
      </header>

      {/* Quiet Search Utility right below Settings (AudioPen top-right stack) */}
      {view === 'everything' && (
        <div className="mx-auto flex w-full max-w-5xl shrink-0 items-center justify-end px-4 pb-2">
          <AnimatePresence mode="wait" initial={false}>
            {searchOpen ? (
              <motion.div
                key="search-bar"
                initial={{ opacity: 0, y: -4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.98 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="flex w-full min-h-[44px] items-center gap-2 rounded-2xl bg-[var(--lq-surface)] border border-[var(--lq-keyline)] px-3.5 py-1.5 shadow-sm focus-within:border-[var(--lq-accent)]/60 transition-colors"
              >
                <Search className="h-4 w-4 text-[var(--lq-muted)] shrink-0" aria-hidden="true" />
                <input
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
                    } else {
                      setSearchOpen(false);
                    }
                  }}
                  aria-label={query ? 'Clear search' : 'Close search'}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--lq-muted)] hover:text-[var(--lq-ink)] hover:bg-[var(--lq-elevated)] active:scale-95 transition-all cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </motion.div>
            ) : (
              <motion.button
                key="search-btn"
                type="button"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={{ duration: 0.14 }}
                onClick={() => setSearchOpen(true)}
                aria-label="Search library"
                data-testid="home-search-btn"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--lq-surface)] border border-[var(--lq-keyline)] text-[var(--lq-muted)] hover:text-[var(--lq-ink)] hover:bg-[var(--lq-elevated)] active:scale-95 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lq-accent)]/60"
              >
                <Search className="h-[17px] w-[17px]" strokeWidth={1.9} />
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      )}

      {view === 'everything' ? (
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="everything">
          <div className="mx-auto w-full max-w-5xl px-4 pb-[calc(8.5rem+env(safe-area-inset-bottom))]">
            {isBrandNew ? (
              /* AudioPen-inspired Empty State Card */
              <div data-testid="empty-home" className={`mx-auto max-w-sm transition-[margin] duration-200 ${searchOpen ? 'mt-[4vh]' : 'mt-[8vh]'}`}>
                {query.trim() ? (
                  <p className="mt-8 text-center text-[15px] text-[var(--lq-muted)]" style={{ fontFamily: SERIF }}>
                    No ideas matching &ldquo;{query.trim()}&rdquo; yet.
                  </p>
                ) : (
                  <div className="rounded-[24px] bg-[var(--lq-surface)] border border-[var(--lq-keyline)] px-7 py-10 text-center flex flex-col items-center">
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
                        stroke="#E26D45"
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
                    <p className="mt-2 text-xs text-[var(--lq-muted)]">
                      Tap Record or Lyrics to start.
                    </p>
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

      {/* AudioPen-inspired Direct 3-Action Thumb Capture Dock: Beats | Record (Hero) | Lyrics */}
      {view === 'everything' && !isRecordingNow && !homeReceipt ? (
        <nav
          aria-label="Quick capture"
          className="pointer-events-none fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-[var(--lq-bg)] via-[var(--lq-bg)]/90 to-transparent pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        >
          <div className="pointer-events-auto mx-auto flex max-w-xs items-end justify-between px-6">
            {/* Left: Beats */}
            <button
              type="button"
              onClick={() => setBeatsOpen(true)}
              aria-label="Pick a beat"
              data-testid="home-beats-btn"
              className="flex flex-col items-center gap-1.5 active:scale-95 transition-transform cursor-pointer group focus-visible:outline-none"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--lq-surface)] border border-[var(--lq-keyline)] text-[var(--lq-ink)] group-hover:bg-[var(--lq-elevated)] group-focus-visible:ring-2 group-focus-visible:ring-[var(--lq-accent)]/60 transition-colors">
                <Music2 className="h-5 w-5" strokeWidth={1.9} />
              </span>
              <span className="text-[11px] font-medium text-[var(--lq-muted)]">Beats</span>
            </button>

            {/* Center: Hero Record Button */}
            <button
              type="button"
              onClick={() => leaveFor(onQuickRecord)}
              aria-label="Record voice idea"
              data-testid="home-record-btn"
              className="flex flex-col items-center gap-1.5 -translate-y-1 active:scale-95 transition-transform cursor-pointer group focus-visible:outline-none"
            >
              <span className="flex h-[68px] w-[68px] items-center justify-center rounded-full bg-[#E26D45] hover:bg-[#eb7850] text-white shadow-[0_10px_28px_rgba(226,109,69,0.42)] group-focus-visible:ring-2 group-focus-visible:ring-white/70 transition-colors">
                <Mic className="h-7 w-7" strokeWidth={2.1} />
              </span>
              <span className="text-[11px] font-semibold text-[var(--lq-ink)]">Record</span>
            </button>

            {/* Right: Lyrics */}
            <button
              type="button"
              onClick={() => leaveFor(onCreateSong)}
              aria-label="Write new lyrics"
              data-testid="home-lyrics-btn"
              className="flex flex-col items-center gap-1.5 active:scale-95 transition-transform cursor-pointer group focus-visible:outline-none"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--lq-surface)] border border-[var(--lq-keyline)] text-[var(--lq-ink)] group-hover:bg-[var(--lq-elevated)] group-focus-visible:ring-2 group-focus-visible:ring-[var(--lq-accent)]/60 transition-colors">
                <PenLine className="h-5 w-5" strokeWidth={1.9} />
              </span>
              <span className="text-[11px] font-medium text-[var(--lq-muted)]">Lyrics</span>
            </button>
          </div>
        </nav>
      ) : null}

      {/* Sleek Home Recording Overlay → Take Receipt Flow */}
      <HomeCaptureOverlay
        recordState={recordState}
        countdownVal={countdownVal}
        liveWaveformRef={liveWaveformRef}
        receipt={homeReceipt}
        onStopRecord={() => onStopRecord?.()}
        onCancelRecord={() => onCancelRecord?.()}
        onDiscardReceipt={sid => onDiscardReceipt?.(sid)}
        onSaveReceipt={() => onDismissReceipt?.()}
        onOpenInStudio={sid => {
          onDismissReceipt?.();
          onOpenSession(sid);
        }}
      />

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
