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
import Link from 'next/link';
import { ChevronLeft, Download, Headphones, Menu, Settings2, Square, Upload, Waypoints, Loader2 } from 'lucide-react';
import type { ImportedBeat, SongSession } from '../../../types';
import { itemsFromLibrary, type LibraryItem } from '../../../utils/mind';
import LookSettingsSheet from '../../LookSettingsSheet';
import BeatsSheet from '../BeatsSheet';
import BottomSheet, { sheetRow } from '../BottomSheet';
import SongInfoSheet, { type SongInfoPatch } from '../SongInfoSheet';
import AddFab from '../AddFab';
import { GetStartedCard, WALK_STEPS, WalkthroughPanel, isGetStartedDone, markGetStartedDone } from './GetStarted';
import ItemCard, { SERIF } from './ItemCard';
import { groupByTime, inTab, type HomeTab } from './timeGroups';
import ItemSheet, { playUrl } from './ItemSheet';
import KeepSheet from './KeepSheet';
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
  onTurnIntoSong: (id: string, opts?: { quiet?: boolean }) => void;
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
    onImportBeatFiles, isImportingBeat = false, onTogglePin, onUpdateSongInfo, onTurnIntoSong, onDeleteSession, onShareSession,
    onExportBackup, onImportBackup,
  } = props;

  const [view, setView] = useState<'everything' | 'songbooks'>('everything');
  const [tab, setTab] = useState<HomeTab>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [keepOpen, setKeepOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [guideDone, setGuideDone] = useState(isGetStartedDone);
  const [walkIndex, setWalkIndex] = useState<number | null>(null);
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

  const tabCounts = useMemo(() => ({
    all: items.length,
    ideas: items.filter(it => inTab(it, 'ideas')).length,
    songs: items.filter(it => inTab(it, 'songs')).length,
  }), [items]);

  const shown = useMemo(() => items.filter(it => inTab(it, tab)), [items, tab]);
  const groups = useMemo(() => groupByTime(shown.slice(0, limit)), [shown, limit]);

  useEffect(() => setLimit(PAGE), [tab]);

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
    if (it.session?.isIdea) onTurnIntoSong(it.sessionId, { quiet: true });
    onOpenSession(it.sessionId);
  }, [byId, audio, onOpenSession, onStartSongWithBeat, onTurnIntoSong]);

  /** Tapping any card goes straight into the editor. Long-press (right-click) opens the card's menu. */
  const open = write;

  const walkStep = walkIndex !== null ? WALK_STEPS[walkIndex] : null;
  const endWalk = () => { setWalkIndex(null); markGetStartedDone(); setGuideDone(true); };
  const goToStep = (i: number) => {
    setWalkIndex(i);
    setOpenId(null);
    setMenuOpen(false);
    if (WALK_STEPS[i].target === 'card') scrollRef.current?.scrollTo({ top: 0 });
  };

  const leaveFor = (fn: () => void) => { audio.stop(); setKeepOpen(false); fn(); };

  const keep = (text: string) => {
    const id = onKeepText(text);
    setKeepOpen(false);
    if (!id) return;
    setView('everything');
    setTab('all');
    setHighlightId(id);
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /** Imported beats show up as cards at the top of Everything. */
  const importBeats = async (files: FileList | File[]) => {
    const ids = await onImportBeatFiles(files);
    if (!ids || !ids.length) return;
    setView('everything');
    setTab('all');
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
  const tabBase = 'hit-44 inline-flex min-h-[34px] items-center rounded-full px-3.5 text-[14px] transition-colors cursor-pointer';
  const tabOn = 'bg-[var(--lq-ink)] text-[var(--lq-bg)]';
  const tabOff = 'text-[var(--lq-muted)] hover:text-[var(--lq-ink)]';

  return (
    <div
      className="relative flex h-svh w-full flex-col overflow-hidden bg-[var(--lq-bg)] text-[var(--lq-ink)]"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      data-testid="mind-home"
    >
      <input ref={beatInputRef} type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac" onChange={handleBeatFileChange} className="hidden" data-testid="beat-file-input" />

      <header className="flex shrink-0 items-center gap-2 px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-1">
        <span className="text-[15px] font-semibold tracking-[0.18em]" style={{ fontFamily: 'var(--font-display)' }}>LYRIQ</span>
        <span className="flex-1" />
        <button type="button" onClick={() => setMenuOpen(true)} aria-label="Menu" className={`-mr-2 flex h-11 w-11 items-center justify-center rounded-full cursor-pointer${walkStep?.target === 'menu' ? ' ring-2 ring-[var(--lq-accent)]' : ''}`}>
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {view === 'everything' ? (
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="everything">
          <div className="mx-auto w-full max-w-5xl px-4 pb-[calc(7rem+env(safe-area-inset-bottom))]">
            {isBrandNew ? (
              <div data-testid="empty-home">
                <p className="pointer-events-none mt-[22vh] text-center text-[22px] font-light italic text-[rgb(var(--lq-ink-rgb)/0.22)]" style={{ fontFamily: SERIF }}>Your ideas will show up here.</p>
                {!guideDone ? <GetStartedCard onStart={() => goToStep(0)} /> : null}
              </div>
            ) : (
              <>
                {!guideDone ? <GetStartedCard onStart={() => goToStep(0)} /> : null}
                <div className="mt-2 flex gap-1" role="tablist" aria-label="Show">
                  {([['all', 'All'], ['ideas', 'Ideas'], ['songs', 'Songs']] as const).map(([k, label]) => (
                    <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`${tabBase} ${tab === k ? tabOn : tabOff}`}>
                      {label}{tabCounts[k] > 0 ? <span className="ml-1.5 opacity-60">{tabCounts[k]}</span> : null}
                    </button>
                  ))}
                </div>
                {shown.length === 0 ? (
                  <p className="mt-16 text-center text-[15px] text-[var(--lq-muted)]" style={{ fontFamily: SERIF }}>
                    {tab === 'songs' ? 'Open an idea and it becomes a song.' : 'Nothing here yet.'}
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
                              highlight={highlightId === it.bit.id || (walkStep?.target === 'card' && it.bit.id === shown[0]?.bit.id)}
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

      {view === 'everything' && !isRecordingNow ? (
        <AddFab
          pulse={walkStep?.target === 'add'}
          onLyrics={() => leaveFor(onCreateSong)}
          onBeats={() => setBeatsOpen(true)}
          onRecord={() => leaveFor(onQuickRecord)}
          onQuickLine={() => setKeepOpen(true)}
        />
      ) : null}

      {walkStep && walkIndex !== null ? (
        <WalkthroughPanel
          step={walkStep}
          index={walkIndex}
          total={WALK_STEPS.length}
          onNext={() => (walkIndex < WALK_STEPS.length - 1 ? goToStep(walkIndex + 1) : endWalk())}
          onClose={endWalk}
        />
      ) : null}

      <KeepSheet open={keepOpen} onClose={() => setKeepOpen(false)} onKeep={keep} />

      <ItemSheet
        item={openItem}
        mind={mind}
        byId={byId}
        audio={audio}
        onClose={() => setOpenId(null)}
        onOpenItem={open}
        onWrite={write}
        onTogglePin={onTogglePin}
        onSongInfo={id => { setOpenId(null); setInfoId(id); }}
        onTurnIntoSong={id => { onTurnIntoSong(id); }}
        onShare={onShareSession}
        onDelete={id => { audio.stop(); setOpenId(null); onDeleteSession(id); }}
      />

      <BottomSheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Menu">
        <div className="py-1">
          {items.length >= SONGBOOKS_MIN ? (
            <button type="button" className={sheetRow} onClick={() => { setMenuOpen(false); setView('songbooks'); }}>
              <Waypoints className="h-4 w-4 text-[var(--lq-muted)]" />
              Songbooks
            </button>
          ) : null}
          <Link href="/player" className={sheetRow} onClick={() => setMenuOpen(false)}>
            <Headphones className="h-4 w-4 text-[var(--lq-muted)]" />
            Player
          </Link>
          <button type="button" className={sheetRow} disabled={isImportingBeat} onClick={() => { setMenuOpen(false); beatInputRef.current?.click(); }}>
            {isImportingBeat ? <Loader2 className="h-4 w-4 animate-spin text-[var(--lq-muted)]" /> : <Upload className="h-4 w-4 text-[var(--lq-muted)]" />}
            Import beat
          </button>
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
              <a href={FEEDBACK_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-[var(--lq-ink)]">Send feedback</a>
            </>
          ) : null}
          {' '}
          <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-[var(--lq-ink)]">Privacy and terms</a>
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
