/**
 * LYRIQ's home: everything the artist has kept, in one grid, plus the Songbooks web that
 * LYRIQ builds on its own. The Add button works as before (Lyrics, Beats, Record) plus a
 * Quick line that lands here without opening the editor; whatever gets added, uploaded or
 * recorded shows up as a card. Tapping a card opens it, and "Write with this" goes into the
 * editor, which stays the place for full songwriting. A new home shows one Get started card
 * that walks through the app. Replaces the old Projects home (fan carousel, Ideas inbox,
 * Beats page).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutGrid, Menu, Settings2, Upload, Waypoints, Loader2 } from 'lucide-react';
import type { ImportedBeat, SongSession } from '../../../types';
import { ITEM_TYPES, TYPE_COLORS, TYPE_NAMES, itemsFromLibrary, type ItemType, type LibraryItem } from '../../../utils/mind';
import LookSettingsSheet from '../../LookSettingsSheet';
import BeatsSheet from '../BeatsSheet';
import BottomSheet, { sheetRow } from '../BottomSheet';
import SongInfoSheet, { type SongInfoPatch } from '../SongInfoSheet';
import AddFab from '../AddFab';
import { GetStartedCard, WALK_STEPS, WalkthroughPanel, isGetStartedDone, markGetStartedDone } from './GetStarted';
import ItemCard, { SERIF, itemTitle } from './ItemCard';
import ItemSheet, { playUrl } from './ItemSheet';
import KeepSheet from './KeepSheet';
import SongbooksWeb from './SongbooksWeb';
import { useCardAudio } from './useCardAudio';
import { useMind } from './useMind';

/** Optional public feedback link (form, email, Discord). Hidden when unset. */
const FEEDBACK_URL = process.env.NEXT_PUBLIC_FEEDBACK_URL || '';
const DEVICE_NOTE = 'Songs are saved on this device only.';
const PAGE = 60;
const TAB_KEY = 'lyriq.home.tab';

export interface MindHomeProps {
  sessions: SongSession[];
  beats: ImportedBeat[];
  onOpenSession: (id: string) => void;
  onCreateSong: () => void;
  onQuickIdea: () => void;
  onKeepText: (text: string) => string | null;
  onStartSongWithBeat: (beat: ImportedBeat) => void;
  onImportBeatFiles: (files: FileList | File[]) => Promise<string[] | void>;
  isImportingBeat?: boolean;
  onTogglePin: (id: string) => void;
  onUpdateSongInfo: (id: string, patch: SongInfoPatch) => void;
  onTurnIntoSong: (id: string) => void;
  onDeleteSession: (id: string) => void;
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
    sessions, beats, onOpenSession, onCreateSong, onQuickIdea, onKeepText, onStartSongWithBeat,
    onImportBeatFiles, isImportingBeat = false, onTogglePin, onUpdateSongInfo, onTurnIntoSong, onDeleteSession,
  } = props;

  const [tab, setTab] = useState<'everything' | 'songbooks'>(() => {
    try { return localStorage.getItem(TAB_KEY) === 'songbooks' ? 'songbooks' : 'everything'; } catch { return 'everything'; }
  });
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<ItemType | null>(null);
  const [bookFilter, setBookFilter] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [keepOpen, setKeepOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const [beatsOpen, setBeatsOpen] = useState(false);
  const [infoId, setInfoId] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [getStartedDone, setGetStartedDone] = useState(isGetStartedDone);
  const [walkIndex, setWalkIndex] = useState<number | null>(null);
  const [addRequest, setAddRequest] = useState(0);
  const [webFocused, setWebFocused] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const beatInputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const dragDepthRef = useRef(0);
  const isMobile = useIsMobile();
  const audio = useCardAudio();

  useEffect(() => { try { localStorage.setItem(TAB_KEY, tab); } catch { /* ignore */ } }, [tab]);

  const items = useMemo(() => {
    const all = itemsFromLibrary(sessions, beats);
    return all.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.bit.createdAt - a.bit.createdAt);
  }, [sessions, beats]);
  const bits = useMemo(() => items.map(i => i.bit), [items]);
  const byId = useMemo(() => new Map(items.map(i => [i.bit.id, i])), [items]);
  const mind = useMind(bits);

  const typeCounts = useMemo(() => {
    const c = Object.fromEntries(ITEM_TYPES.map(t => [t, 0])) as Record<ItemType, number>;
    for (const it of items) c[it.type] += 1;
    return c;
  }, [items]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const book = bookFilter && mind ? mind.songbooks.find(s => s.id === bookFilter) : undefined;
    const inBook = book ? new Set(book.bitIds) : null;
    return items.filter(it => {
      if (typeFilter && it.type !== typeFilter) return false;
      if (inBook && !inBook.has(it.bit.id)) return false;
      if (!q) return true;
      const sb = mind?.songbookOf.get(it.bit.id)?.name ?? '';
      const tags = mind?.autoTags.get(it.bit.id)?.join(' ') ?? '';
      return `${itemTitle(it)}\n${it.bit.text}\n${sb}\n${tags}\n${it.bit.key ?? ''}`.toLowerCase().includes(q);
    });
  }, [items, query, typeFilter, bookFilter, mind]);

  useEffect(() => setLimit(PAGE), [query, typeFilter, bookFilter]);

  // Render the grid in pages so a big library stays quick on phones.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || shown.length <= limit) return;
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) setLimit(l => l + PAGE);
    }, { root: scrollRef.current, rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [shown.length, limit, tab]);

  useEffect(() => {
    if (!highlightId) return;
    const t = window.setTimeout(() => setHighlightId(null), 1600);
    return () => window.clearTimeout(t);
  }, [highlightId]);

  const openItem = openId ? byId.get(openId) ?? null : null;
  const infoSong = sessions.find(s => s.id === infoId) ?? null;

  const play = useCallback((it: LibraryItem) => audio.toggle(it.bit.id, playUrl(it)), [audio]);
  const open = useCallback((id: string) => setOpenId(id), []);

  /** Into the editor: a song or idea opens itself, a take opens its song, a beat starts a song. */
  const write = useCallback((id: string) => {
    const it = byId.get(id);
    if (!it) return;
    audio.stop();
    setOpenId(null);
    if (it.bit.kind === 'beat' && it.beat) return onStartSongWithBeat(it.beat);
    if (it.sessionId) onOpenSession(it.sessionId);
  }, [byId, audio, onOpenSession, onStartSongWithBeat]);

  const leaveFor = (fn: () => void) => { audio.stop(); setKeepOpen(false); fn(); };

  const walkStep = walkIndex !== null ? WALK_STEPS[walkIndex] : null;
  const goToStep = (i: number) => {
    const step = WALK_STEPS[i];
    setWalkIndex(i);
    setOpenId(null);
    if (step.target === 'songbooks') setTab('songbooks');
    else if (step.target === 'everything' || step.target === 'card') {
      setTab('everything');
      scrollRef.current?.scrollTo({ top: 0 });
    }
  };
  const endWalk = (openAdd: boolean) => {
    setWalkIndex(null);
    markGetStartedDone();
    setGetStartedDone(true);
    setTab('everything');
    if (openAdd) setAddRequest(n => n + 1);
  };
  const startWalk = () => goToStep(0);

  const keep = (text: string) => {
    const id = onKeepText(text);
    setKeepOpen(false);
    if (!id) return;
    setTab('everything');
    setTypeFilter(null);
    setBookFilter(null);
    setQuery('');
    setHighlightId(id);
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /** Imported beats show up as cards at the top of Everything. */
  const importBeats = async (files: FileList | File[]) => {
    const ids = await onImportBeatFiles(files);
    if (!ids || !ids.length) return;
    setTab('everything');
    setTypeFilter(null);
    setBookFilter(null);
    setQuery('');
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
  const chipBase = 'hit-44 inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] transition-colors cursor-pointer';
  const chipOn = 'bg-[var(--lq-ink)] text-[var(--lq-bg)]';
  const chipOff = 'bg-[var(--lq-surface)] text-[var(--lq-ink)] hover:bg-[rgb(var(--lq-ink-rgb)/0.1)]';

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
        <button type="button" onClick={() => setMenuOpen(true)} aria-label="Menu" className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full cursor-pointer">
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {tab === 'everything' ? (
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="everything">
          <div className="mx-auto w-full max-w-5xl px-4 pb-[calc(9rem+env(safe-area-inset-bottom))]">
            {isBrandNew ? null : <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search my songbook…"
              aria-label="Search everything"
              className="mt-2 min-h-[44px] w-full bg-transparent text-[26px] font-light text-[var(--lq-ink)] italic outline-none placeholder:text-[rgb(var(--lq-ink-rgb)/0.35)] md:text-[32px]"
              style={{ fontFamily: SERIF }}
            />}
            {isBrandNew ? <p className="mt-3 text-[26px] font-light italic md:text-[32px]" style={{ fontFamily: SERIF }}>Everything</p> : null}
            {isBrandNew ? null : <div className="-mx-4 mt-[7px] flex gap-1.5 overflow-x-auto px-4 py-[5px]" role="group" aria-label="Filter by type">
              <button type="button" onClick={() => setTypeFilter(null)} aria-pressed={typeFilter === null} className={`${chipBase} ${typeFilter === null ? chipOn : chipOff}`}>
                All <span className="opacity-60">{items.length}</span>
              </button>
              {ITEM_TYPES.filter(t => typeCounts[t] > 0).map(t => (
                <button key={t} type="button" onClick={() => setTypeFilter(f => (f === t ? null : t))} aria-pressed={typeFilter === t} className={`${chipBase} ${typeFilter === t ? chipOn : chipOff}`}>
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: TYPE_COLORS[t] }} aria-hidden="true" />
                  {TYPE_NAMES[t]} <span className="opacity-60">{typeCounts[t]}</span>
                </button>
              ))}
            </div>}
            {mind && mind.songbooks.length ? (
              <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-[5px]" role="group" aria-label="Songbooks">
                {mind.songbooks.slice(0, 12).map((sb, i) => (
                  <button key={sb.id} type="button" onClick={() => setBookFilter(f => (f === sb.id ? null : sb.id))} aria-pressed={bookFilter === sb.id} className={`${chipBase} border border-[var(--lq-keyline)] ${bookFilter === sb.id ? chipOn : 'text-[var(--lq-muted)] hover:text-[var(--lq-ink)]'}`}>
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: ['#E3962B', '#0071E3', '#3E9B6B', '#8E5BB5', '#D9577C', '#14A3A3', '#C2563A', '#6B7BD6', '#A68A2B', '#5E8F3E'][i % 10] }} aria-hidden="true" />
                    {sb.name}
                  </button>
                ))}
              </div>
            ) : null}

            {isBrandNew ? (
              <div className="mt-4 columns-2 gap-2.5 md:columns-3 lg:columns-4" data-testid="grid">
                <GetStartedCard onStart={startWalk} />
              </div>
            ) : shown.length === 0 ? (
              <p className="mt-16 text-center text-[15px] text-[var(--lq-muted)]" style={{ fontFamily: SERIF }}>Nothing here matches.</p>
            ) : (
              <div className="mt-4 columns-2 gap-2.5 md:columns-3 lg:columns-4" data-testid="grid">
                {!getStartedDone && !query && !typeFilter && !bookFilter ? <GetStartedCard onStart={startWalk} /> : null}
                {shown.slice(0, limit).map((it, idx) => (
                  <ItemCard
                    key={it.bit.id}
                    item={it}
                    songbookName={mind?.songbookOf.get(it.bit.id)?.name}
                    playing={audio.playingId === it.bit.id}
                    progress={audio.playingId === it.bit.id ? audio.progress : 0}
                    highlight={highlightId === it.bit.id || (walkStep?.target === 'card' && idx === 0)}
                    onOpen={open}
                    onPlay={play}
                  />
                ))}
              </div>
            )}
            {shown.length > limit ? <div ref={sentinelRef} className="h-10" aria-hidden="true" /> : null}
            {audio.error && !openItem ? <p className="mt-2 text-center text-xs text-[#ff453a]">{audio.error}</p> : null}
          </div>
        </div>
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col pb-[calc(3.75rem+env(safe-area-inset-bottom))]" data-testid="songbooks">
          <div className="flex shrink-0 items-baseline gap-3 px-4 pt-1 pb-1.5">
            <h2 className="text-[24px] font-light italic md:text-[32px]" style={{ fontFamily: SERIF }}>Songbooks</h2>
            <p className="min-w-0 truncate text-xs text-[var(--lq-muted)]">
              {mind ? `${mind.songbooks.length} ${mind.songbooks.length === 1 ? 'songbook' : 'songbooks'} · sorted by LYRIQ` : 'Sorting…'}
            </p>
          </div>
          {isBrandNew ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6">
              {walkStep ? (
                <p className="max-w-xs text-center text-[15px] text-[var(--lq-muted)]" style={{ fontFamily: SERIF }}>Your songbooks will appear here as you add pieces.</p>
              ) : (
                <GetStartedCard onStart={startWalk} compact />
              )}
            </div>
          ) : (
            <SongbooksWeb items={items} mind={mind} isMobile={isMobile} onOpenCard={open} onWrite={write} onFocusChange={setWebFocused} />
          )}
        </div>
      )}

      {/* Bottom bar: Everything and Songbooks at the sides, the Add button in the middle */}
      <nav className="absolute inset-x-0 bottom-0 z-40 flex h-[calc(3.75rem+env(safe-area-inset-bottom))] items-start justify-between border-t border-[var(--lq-keyline)] bg-[var(--lq-bg)]/90 px-4 pt-1.5 backdrop-blur-md" aria-label="Home">
        {([
          ['everything', 'Everything', LayoutGrid],
          ['songbooks', 'Songbooks', Waypoints],
        ] as const).map(([id, label, Icon]) => {
          const lit = walkStep?.target === id;
          return (
            <button key={id} type="button" onClick={() => setTab(id)} aria-current={tab === id ? 'page' : undefined} className={`flex min-w-[88px] flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[11px] cursor-pointer ${tab === id ? 'text-[var(--lq-ink)]' : 'text-[var(--lq-muted)]'} ${lit ? 'ring-2 ring-[var(--lq-accent)]' : ''}`}>
              <Icon className="h-5 w-5" />
              {label}
            </button>
          );
        })}
      </nav>
      {webFocused && tab === 'songbooks' && !isMobile ? null : (
        <AddFab
          docked={isMobile && tab === 'songbooks'}
          onLyrics={() => leaveFor(onCreateSong)}
          onBeats={() => setBeatsOpen(true)}
          onRecord={() => leaveFor(onQuickIdea)}
          onQuickLine={() => setKeepOpen(true)}
          pulse={walkStep?.target === 'add'}
          openRequest={addRequest}
        />
      )}
      {walkStep && walkIndex !== null ? (
        <WalkthroughPanel
          step={walkStep}
          index={walkIndex}
          total={WALK_STEPS.length}
          onNext={() => (walkIndex < WALK_STEPS.length - 1 ? goToStep(walkIndex + 1) : endWalk(true))}
          onClose={() => endWalk(false)}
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
        onDelete={id => { audio.stop(); setOpenId(null); onDeleteSession(id); }}
      />

      <BottomSheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Menu">
        <div className="py-1">
          <button type="button" className={sheetRow} disabled={isImportingBeat} onClick={() => { setMenuOpen(false); beatInputRef.current?.click(); }}>
            {isImportingBeat ? <Loader2 className="h-4 w-4 animate-spin text-[var(--lq-muted)]" /> : <Upload className="h-4 w-4 text-[var(--lq-muted)]" />}
            Import beat
          </button>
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
