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
import { ChevronLeft, Menu, Mic, Settings2, Upload, Waypoints, Loader2 } from 'lucide-react';
import type { ImportedBeat, SongSession } from '../../../types';
import { ITEM_TYPES, TYPE_COLORS, TYPE_NAMES, itemsFromLibrary, type ItemType, type LibraryItem } from '../../../utils/mind';
import LookSettingsSheet from '../../LookSettingsSheet';
import BeatsSheet from '../BeatsSheet';
import BottomSheet, { sheetRow } from '../BottomSheet';
import SongInfoSheet, { type SongInfoPatch } from '../SongInfoSheet';
import AddFab from '../AddFab';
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
/** Songbooks only start to earn their place once there is a real pile to sort. */
const SONGBOOKS_MIN = 12;

export interface MindHomeProps {
  sessions: SongSession[];
  beats: ImportedBeat[];
  onOpenSession: (id: string) => void;
  onCreateSong: () => void;
  /** Opens a blank idea and starts recording at once. */
  onQuickRecord: () => void;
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
    sessions, beats, onOpenSession, onCreateSong, onQuickRecord, onKeepText, onStartSongWithBeat,
    onImportBeatFiles, isImportingBeat = false, onTogglePin, onUpdateSongInfo, onTurnIntoSong, onDeleteSession,
  } = props;

  const [view, setView] = useState<'everything' | 'songbooks'>('everything');
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<ItemType | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [keepOpen, setKeepOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const [beatsOpen, setBeatsOpen] = useState(false);
  const [infoId, setInfoId] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const beatInputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const dragDepthRef = useRef(0);
  const isMobile = useIsMobile();
  const audio = useCardAudio();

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
    return items.filter(it => {
      if (typeFilter && it.type !== typeFilter) return false;
      if (!q) return true;
      const tags = mind?.autoTags.get(it.bit.id)?.join(' ') ?? '';
      return `${itemTitle(it)}\n${it.bit.text}\n${tags}\n${it.bit.key ?? ''}`.toLowerCase().includes(q);
    });
  }, [items, query, typeFilter, mind]);

  useEffect(() => setLimit(PAGE), [query, typeFilter]);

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
  /** Into the editor: a song or idea opens itself, a take opens its song, a beat starts a song. */
  const write = useCallback((id: string) => {
    const it = byId.get(id);
    if (!it) return;
    audio.stop();
    setOpenId(null);
    if (it.bit.kind === 'beat' && it.beat) return onStartSongWithBeat(it.beat);
    if (it.sessionId) onOpenSession(it.sessionId);
  }, [byId, audio, onOpenSession, onStartSongWithBeat]);

  /**
   * Choosing a song, starting one over a beat, or opening a song's take goes straight into the
   * editor (no sheet in between). Lines and loose recordings still open their card, since that is
   * where you listen to them, pin them or turn them into a song.
   */
  const open = useCallback((id: string) => {
    const it = byId.get(id);
    const straightIn = !!it && (
      it.bit.kind === 'song' ||
      it.bit.kind === 'beat' ||
      (it.bit.kind === 'take' && !!it.session && !it.session.isIdea)
    );
    if (straightIn) write(id);
    else setOpenId(id);
  }, [byId, write]);

  const leaveFor = (fn: () => void) => { audio.stop(); setKeepOpen(false); fn(); };

  const keep = (text: string) => {
    const id = onKeepText(text);
    setKeepOpen(false);
    if (!id) return;
    setView('everything');
    setTypeFilter(null);
    setQuery('');
    setHighlightId(id);
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /** Imported beats show up as cards at the top of Everything. */
  const importBeats = async (files: FileList | File[]) => {
    const ids = await onImportBeatFiles(files);
    if (!ids || !ids.length) return;
    setView('everything');
    setTypeFilter(null);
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

      {view === 'everything' ? (
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="everything">
          <div className="mx-auto w-full max-w-5xl px-4 pb-[calc(7rem+env(safe-area-inset-bottom))]">
            {isBrandNew ? (
              <div data-testid="empty-home">
                <h1 className="mt-3 text-[26px] font-light italic md:text-[32px]" style={{ fontFamily: SERIF }}>Everything</h1>
                <div className="mt-8 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setKeepOpen(true)}
                    className="flex min-h-[56px] min-w-0 flex-1 items-center border-b border-[var(--lq-keyline)] text-left text-[22px] font-light italic text-[rgb(var(--lq-ink-rgb)/0.55)] transition-colors hover:text-[var(--lq-ink)] cursor-pointer"
                    style={{ fontFamily: SERIF }}
                  >
                    Start with a line…
                  </button>
                  <button
                    type="button"
                    onClick={() => leaveFor(onQuickRecord)}
                    aria-label="Record an idea"
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--lq-surface)] text-[var(--lq-ink)] transition-transform active:scale-95 cursor-pointer"
                  >
                    <Mic className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : (
              <>
                <input
                  type="search"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="Search my songbook…"
                  aria-label="Search everything"
                  className="mt-2 min-h-[44px] w-full bg-transparent text-[26px] font-light text-[var(--lq-ink)] italic outline-none placeholder:text-[rgb(var(--lq-ink-rgb)/0.35)] md:text-[32px]"
                  style={{ fontFamily: SERIF }}
                />
                <div className="-mx-4 mt-[7px] flex gap-1.5 overflow-x-auto px-4 py-[5px]" role="group" aria-label="Filter by type">
                  <button type="button" onClick={() => setTypeFilter(null)} aria-pressed={typeFilter === null} className={`${chipBase} ${typeFilter === null ? chipOn : chipOff}`}>
                    All <span className="opacity-60">{items.length}</span>
                  </button>
                  {ITEM_TYPES.filter(t => typeCounts[t] > 0).map(t => (
                    <button key={t} type="button" onClick={() => setTypeFilter(f => (f === t ? null : t))} aria-pressed={typeFilter === t} className={`${chipBase} ${typeFilter === t ? chipOn : chipOff}`}>
                      <span className="h-1.5 w-1.5 rounded-full" style={{ background: TYPE_COLORS[t] }} aria-hidden="true" />
                      {TYPE_NAMES[t]} <span className="opacity-60">{typeCounts[t]}</span>
                    </button>
                  ))}
                </div>
                {shown.length === 0 ? (
                  <p className="mt-16 text-center text-[15px] text-[var(--lq-muted)]" style={{ fontFamily: SERIF }}>Nothing here matches.</p>
                ) : (
                  <div className="mt-4 columns-2 gap-2.5 md:columns-3 lg:columns-4" data-testid="grid">
                    {shown.slice(0, limit).map(it => (
                      <ItemCard
                        key={it.bit.id}
                        item={it}
                        playing={audio.playingId === it.bit.id}
                        progress={audio.playingId === it.bit.id ? audio.progress : 0}
                        highlight={highlightId === it.bit.id}
                        onOpen={open}
                        onPlay={play}
                      />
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

      {view === 'everything' ? (
        <AddFab
          onLyrics={() => leaveFor(onCreateSong)}
          onBeats={() => setBeatsOpen(true)}
          onRecord={() => leaveFor(onQuickRecord)}
          onQuickLine={() => setKeepOpen(true)}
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
          {items.length >= SONGBOOKS_MIN ? (
            <button type="button" className={sheetRow} onClick={() => { setMenuOpen(false); setView('songbooks'); }}>
              <Waypoints className="h-4 w-4 text-[var(--lq-muted)]" />
              Songbooks
            </button>
          ) : null}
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
