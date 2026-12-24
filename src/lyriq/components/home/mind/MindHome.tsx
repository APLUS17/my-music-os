/**
 * LYRIQ's home: everything the artist has kept, in one grid. The Add button works as before
 * (Lyrics, Beats, Record) plus a Quick line that lands here without opening the editor;
 * whatever gets added, uploaded or recorded shows up as a card. Tapping a card opens it, and
 * "Write with this" goes into the editor, which stays the place for full songwriting.
 *
 * A brand-new home is deliberately bare: the title and one quiet "Start with a line…" row with
 * a mic beside it. The welcome wheel (onboarding) is the only intro.
 *
 * The Songbooks web is still built (utils/mind) but hidden until the library is big enough to
 * need it: it appears as a Menu row once there are SONGBOOKS_MIN items or more, and opens as a
 * view with a back button. Replaces the old Projects home (fan carousel, Ideas inbox, Beats page).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useDragControls } from 'framer-motion';
import { isSheetDragStartTarget, shouldDismissSheet } from '../../../utils/sheetGesture';
import { AudioLines, ChevronLeft, Download, Menu, Mic, Music2, PenLine, Settings2, Square, Upload, Waypoints, Loader2 } from 'lucide-react';
import type { ImportedBeat, SongSession } from '../../../types';
import { itemsFromLibrary, type LibraryItem } from '../../../utils/mind';
import { useHomePrefs } from '../../../utils/homePrefs';
import LookSettingsSheet from '../../LookSettingsSheet';
import BeatsSheet from '../BeatsSheet';
import BottomSheet, { sheetRow } from '../BottomSheet';
import SongInfoSheet, { type SongInfoPatch } from '../SongInfoSheet';
import AddFab from '../AddFab';
import HomeNudge from './HomeNudge';
import PilesView from './PilesView';
import { buildPiles } from './piles';
import ItemCard, { SERIF } from './ItemCard';
import { groupByTime } from './timeGroups';
import ItemSheet, { playUrl } from './ItemSheet';
import SongbooksWeb from './SongbooksWeb';
import { useCardAudio } from './useCardAudio';
import { useMind } from './useMind';

/** Optional public feedback link (form, email, Discord). Hidden when unset. */
const FEEDBACK_URL = process.env.NEXT_PUBLIC_FEEDBACK_URL || '';
const DEVICE_NOTE = 'Songs are saved on this device only.';
const PAGE = 60;
/** Songbooks only start to earn their place once there is a real pile to sort. */
const SONGBOOKS_MIN = 12;

export interface MindHomeProps {
  sessions: SongSession[];
  beats: ImportedBeat[];
  onOpenSession: (id: string) => void;
  onCreateSong: () => void;
  /** Opens a blank idea and starts recording at once. */
  onQuickRecord: () => void;
  /** Recording from Home never leaves Home: the Add pill turns into a stop bar. */
  recordState?: 'idle' | 'countdown' | 'recording';
  countdownVal?: number | null;
  onStopRecord?: () => void;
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

function useIsMobile(): boolean {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return m;
}

export default function MindHome(props: MindHomeProps) {
  const {
    sessions, beats, onOpenSession, onCreateSong, onQuickRecord, recordState = 'idle', countdownVal = null, onStopRecord, onKeepText, onStartSongWithBeat,
    onImportBeatFiles, isImportingBeat = false, onTogglePin, onUpdateSongInfo, onDeleteSession, onShareSession,
    onExportBackup, onImportBackup,
  } = props;

  const [view, setView] = useState<'everything' | 'songbooks'>('everything');
  const [pileId, setPileId] = useState<string | null>(null);
  const [prefs, setPrefs] = useHomePrefs();
  const pileDrag = useDragControls();
  const [openId, setOpenId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const [beatsOpen, setBeatsOpen] = useState(false);
  const [infoId, setInfoId] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const beatInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const dragDepthRef = useRef(0);
  const isMobile = useIsMobile();
  const audio = useCardAudio();

  const items = useMemo(() => itemsFromLibrary(sessions, beats), [sessions, beats]);
  const bits = useMemo(() => items.map(i => i.bit), [items]);
  const byId = useMemo(() => new Map(items.map(i => [i.bit.id, i])), [items]);
  const mind = useMind(bits);

  const shown = items;
  const piles = useMemo(() => buildPiles(items), [items]);
  const openPile = pileId ? piles.find(p => p.id === pileId) ?? null : null;
  const groups = useMemo(() => groupByTime(shown.slice(0, limit)), [shown, limit]);

  useEffect(() => { if (pileId && !piles.some(p => p.id === pileId)) setPileId(null); }, [pileId, piles]);

  // Render the grid in pages so a big library stays quick on phones.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || shown.length <= limit) return;
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) setLimit(l => l + PAGE);
    }, { root: scrollRef.current, rootMargin: '600px' });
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
  /**
   * Into the editor: a song opens itself, a take opens its song, a beat starts a song. Opening an
   * idea is the moment it becomes a song (quietly, no toast).
   */
  const write = useCallback((id: string) => {
    const it = byId.get(id);
    if (!it) return;
    audio.stop();
    setOpenId(null);
    if (it.bit.kind === 'beat' && !it.session && it.beat) return onStartSongWithBeat(it.beat);
    if (!it.sessionId) return;
    onOpenSession(it.sessionId);
  }, [byId, audio, onOpenSession, onStartSongWithBeat]);

  /** Tapping any card goes straight into the editor. Long-press (right-click) opens the card's menu. */
  const open = write;

  const leaveFor = (fn: () => void) => { audio.stop(); fn(); };

  /** Imported beats show up as cards at the top of Everything. */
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

  return (
    <div
      className="lq-slide-back relative flex h-svh w-full flex-col overflow-hidden bg-[var(--lq-bg)] text-[var(--lq-ink)]"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      data-testid="mind-home"
    >
      <input ref={beatInputRef} type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac" onChange={handleBeatFileChange} className="hidden" data-testid="beat-file-input" />

      <header className="flex shrink-0 items-center gap-2 px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-1">
        <button
          type="button"
          onClick={() => { setPileId(null); setPrefs({ layout: prefs.layout === 'piles' ? 'grid' : 'piles' }); }}
          aria-label={prefs.layout === 'piles' ? 'Show all cards' : 'Show piles'}
          data-testid="layout-toggle"
          className="lq-no-press -ml-2 flex min-h-[44px] items-center rounded-full px-2 text-[15px] font-semibold tracking-[0.18em] cursor-pointer"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          LYRIQ
        </button>
        <span className="flex-1" />
        <button type="button" onClick={() => setMenuOpen(true)} aria-label="Menu" className={`-mr-2 flex h-11 w-11 items-center justify-center rounded-full cursor-pointer`}>
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {view === 'everything' ? (
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="everything">
          <div className="mx-auto w-full max-w-5xl px-4 pb-[calc(7rem+env(safe-area-inset-bottom))]">
            {isBrandNew ? (
              <div data-testid="empty-home" className="mt-6 rounded-3xl bg-[var(--lq-elevated)] px-6 py-10 text-center">
                <AudioLines className="mx-auto h-10 w-10 text-[var(--lq-accent)]" aria-hidden />
                <p className="mt-4 text-[24px]" style={{ fontFamily: SERIF }}>Nothing here yet.</p>
                <p className="mt-1 text-[16px] text-[rgb(var(--lq-ink-rgb)/0.7)]">Hit record to get started.</p>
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
                    onDragEnd={(_, info) => { if (shouldDismissSheet(info.offset.y, info.velocity.y)) setPileId(null); }}
                  >
                    <div
                      className="touch-none"
                      onPointerDown={e => { if (isSheetDragStartTarget(e.target)) pileDrag.start(e); }}
                    >
                      <div className="mx-auto mt-1 h-1 w-9 rounded-full bg-[rgb(var(--lq-ink-rgb)/0.2)]" aria-hidden="true" />
                      <div className="mt-1 flex items-center gap-1">
                        <button type="button" onClick={() => setPileId(null)} aria-label="Back to piles" className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-[var(--lq-muted)] cursor-pointer">
                          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                        </button>
                        <h2 className="text-[22px] font-light italic" style={{ fontFamily: SERIF }}>{openPile.label}</h2>
                        <span className="text-[13px] tabular-nums text-[var(--lq-muted)]">{openPile.items.length}</span>
                      </div>
                    </div>
                    <div className="mt-2 columns-2 gap-2.5 md:columns-3 lg:columns-4">
                      {openPile.items.map(it => (
                        <ItemCard key={it.bit.id} item={it} playing={audio.playingId === it.bit.id} progress={audio.playingId === it.bit.id ? audio.progress : 0} highlight={false} onOpen={open} onPlay={play} onMore={setOpenId} />
                      ))}
                    </div>
                  </motion.section>
                ) : prefs.layout === 'piles' ? (
                  <PilesView piles={piles} onOpen={setPileId} />
                ) : null}
                {prefs.layout === 'piles' ? null : shown.length === 0 ? (
                  <p className="mt-16 text-center text-[15px] text-[var(--lq-muted)]" style={{ fontFamily: SERIF }}>
                    Nothing here yet.
                  </p>
                ) : (
                  <div data-testid="grid">
                    {groups.map(g => (
                      <section key={g.key} aria-label={g.label} data-testid="time-group">
                        <h2 className="mt-5 mb-2.5 text-[12px] font-semibold tracking-[0.14em] uppercase text-[var(--lq-muted)]">{g.label}</h2>
                        <div className="columns-2 gap-2.5 md:columns-3 lg:columns-4">
                          {g.items.map(it => (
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
            <button type="button" onClick={() => setView('everything')} className="flex min-h-[44px] items-center gap-0.5 rounded-full pr-3 pl-1 text-[15px] text-[var(--lq-muted)] hover:text-[var(--lq-ink)] cursor-pointer">
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              Everything
            </button>
          </div>
          <div className="flex shrink-0 items-baseline gap-3 px-4 pb-1.5">
            <h2 className="text-[24px] font-light italic md:text-[32px]" style={{ fontFamily: SERIF }}>Songbooks</h2>
            <p className="min-w-0 truncate text-xs text-[var(--lq-muted)]">
              {mind ? `${mind.songbooks.length} ${mind.songbooks.length === 1 ? 'songbook' : 'songbooks'} · sorted by LYRIQ` : 'Sorting…'}
            </p>
          </div>
          <SongbooksWeb items={items} mind={mind} isMobile={isMobile} onOpenCard={open} onWrite={write} />
        </div>
      )}

      {view === 'everything' && isRecordingNow ? (
        <button
          type="button"
          onClick={onStopRecord}
          aria-label={recordState === 'countdown' ? 'Cancel count-in' : 'Stop recording'}
          data-testid="record-bar"
          className="fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex min-h-[52px] -translate-x-1/2 items-center gap-3 rounded-full bg-[#ff453a] pr-5 pl-4 text-[15px] font-semibold text-white shadow-2xl active:scale-95 cursor-pointer"
        >
          {recordState === 'countdown' ? (
            <span className="w-4 text-center text-[17px] tabular-nums">{countdownVal ?? ''}</span>
          ) : (
            <Square className="h-4 w-4 fill-current" aria-hidden="true" />
          )}
          {recordState === 'countdown' ? 'Get ready' : 'Stop'}
        </button>
      ) : null}

      {view === 'everything' && !isRecordingNow && isBrandNew ? (
        <div className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex -translate-x-1/2 items-center gap-8" data-testid="empty-actions">
          <button type="button" onClick={() => setBeatsOpen(true)} aria-label="Add a beat" className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--lq-elevated)] text-[var(--lq-ink)] cursor-pointer">
            <Music2 className="h-6 w-6" />
          </button>
          <button type="button" onClick={() => leaveFor(onQuickRecord)} aria-label="Record" className="flex h-[88px] w-[88px] items-center justify-center rounded-full bg-[var(--lq-accent-strong,var(--lq-accent))] text-white shadow-2xl cursor-pointer">
            <Mic className="h-9 w-9" />
          </button>
          <button type="button" onClick={() => leaveFor(onCreateSong)} aria-label="Write lyrics" className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--lq-elevated)] text-[var(--lq-ink)] cursor-pointer">
            <PenLine className="h-6 w-6" />
          </button>
        </div>
      ) : null}

      {view === 'everything' && !isRecordingNow && !isBrandNew ? (
        <AddFab
          onLyrics={() => leaveFor(onCreateSong)}
          onBeats={() => setBeatsOpen(true)}
          onRecord={() => leaveFor(onQuickRecord)}
        />
      ) : null}

      <ItemSheet
        item={openItem}
        onClose={() => setOpenId(null)}
        onWrite={write}
        onTogglePin={onTogglePin}
        onSongInfo={id => { setOpenId(null); setInfoId(id); }}
        onShare={onShareSession}
        onDelete={id => { audio.stop(); setOpenId(null); onDeleteSession(id); }}
      />

      <BottomSheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Menu">
        <div className="py-1">
          {onExportBackup ? (
            <button type="button" className={sheetRow} onClick={() => { setMenuOpen(false); onExportBackup(); }}>
              <Download className="h-4 w-4 text-[var(--lq-muted)]" />
              Back up everything
            </button>
          ) : null}
          {onImportBackup ? (
            <button type="button" className={sheetRow} onClick={() => { setMenuOpen(false); backupInputRef.current?.click(); }}>
              <Upload className="h-4 w-4 text-[var(--lq-muted)]" />
              Restore from backup
            </button>
          ) : null}
          <button type="button" className={sheetRow} onClick={() => { setMenuOpen(false); setLookOpen(true); }}>
            <Settings2 className="h-4 w-4 text-[var(--lq-muted)]" />
            Settings
          </button>
        </div>
        <p className="mt-3 px-2 text-center text-[11px] text-[var(--lq-muted)]">
          {DEVICE_NOTE}
          {FEEDBACK_URL ? (
            <>
              {' '}
              <a href={FEEDBACK_URL} className="underline underline-offset-4 hover:text-[var(--lq-ink)]">Send feedback</a>
            </>
          ) : null}
          {' '}
          <a href="/privacy" className="underline underline-offset-4 hover:text-[var(--lq-ink)]">Privacy and terms</a>
        </p>
      </BottomSheet>

      <SongInfoSheet song={infoSong} onClose={() => setInfoId(null)} onSave={onUpdateSongInfo} />
      <BeatsSheet
        open={beatsOpen}
        beats={beats}
        isImporting={isImportingBeat}
        onClose={() => setBeatsOpen(false)}
        onPick={beat => { setBeatsOpen(false); onStartSongWithBeat(beat); }}
        onImport={() => { setBeatsOpen(false); beatInputRef.current?.click(); }}
      />
      <input
        ref={backupInputRef}
        type="file"
        className="hidden"
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f && onImportBackup) onImportBackup(f); }}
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
