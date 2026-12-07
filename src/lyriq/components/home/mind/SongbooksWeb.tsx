/**
 * Songbooks: the web of everything kept. Songbooks are the big piles LYRIQ makes on its own
 * (never named or filed by the artist); dots are the bits inside them, and lines link bits
 * that go together, inside and across songbooks (Eden-style graph).
 *
 * Tap a songbook label to zoom into it. Tap a dot to focus it: everything else dims, its
 * related bits stay lit with green lines, and < > hop through them one at a time while a
 * trail of the hops builds up top. Shuffle jumps to a random bit. View hides types/sources.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, Palette, Shuffle, X } from 'lucide-react';
import {
  ITEM_TYPES,
  SOURCES,
  SOURCE_NAMES,
  TYPE_COLORS,
  TYPE_NAMES,
  describeReason,
  relatedTo,
  shuffleBit,
  sourceOfBit,
  type BitSource,
  type ItemType,
  type LibraryItem,
} from '../../../utils/mind';
import type { MindState } from './useMind';
import { SERIF, itemTitle } from './ItemCard';

const BOOK_COLORS = ['#E3962B', '#0071E3', '#3E9B6B', '#8E5BB5', '#D9577C', '#14A3A3', '#C2563A', '#6B7BD6', '#A68A2B', '#5E8F3E'];
const FOCUS_GREEN = '#5BA66B';
const LOOSE_ID = '__loose';
const MAX_ZOOM = 5;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
interface UserCam { k: number; x: number; y: number }
const HOME_CAM: UserCam = { k: 1, x: 0, y: 0 };

interface Group {
  id: string;
  name: string;
  color: string;
  ids: string[];
  cx: number;
  cy: number;
  r: number;
}

interface Props {
  items: LibraryItem[];
  mind: MindState;
  isMobile: boolean;
  onOpenCard: (id: string) => void;
  onWrite: (id: string) => void;
  /** Tells the home when a bit is focused (the Add button hides under the focus sheet). */
  onFocusChange?: (focused: boolean) => void;
}

export default function SongbooksWeb({ items, mind, isMobile, onOpenCard, onWrite, onFocusChange }: Props) {
  const [zoomBook, setZoomBook] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [hopBase, setHopBase] = useState<string | null>(null);
  const [hopIndex, setHopIndex] = useState(0);
  const [trail, setTrail] = useState<string[]>([]);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [viewOpen, setViewOpen] = useState(false);
  const [colorBy, setColorBy] = useState<'songbook' | 'type'>('songbook');
  const [hiddenTypes, setHiddenTypes] = useState<Set<ItemType>>(new Set());
  const [hiddenSources, setHiddenSources] = useState<Set<BitSource>>(new Set());
  const seenRef = useRef(new Map<string, number>());
  useEffect(() => { onFocusChange?.(focusId !== null); }, [focusId, onFocusChange]);
  useEffect(() => () => onFocusChange?.(false), [onFocusChange]);

  const byId = useMemo(() => new Map(items.map(it => [it.bit.id, it])), [items]);

  const typeCounts = useMemo(() => {
    const c = Object.fromEntries(ITEM_TYPES.map(t => [t, 0])) as Record<ItemType, number>;
    for (const it of items) c[it.type] += 1;
    return c;
  }, [items]);
  const sourceCounts = useMemo(() => {
    const c = Object.fromEntries(SOURCES.map(s => [s, 0])) as Record<BitSource, number>;
    for (const it of items) c[sourceOfBit(it.bit)] += 1;
    return c;
  }, [items]);

  const visible = useMemo(
    () => new Set(items.filter(it => !hiddenTypes.has(it.type) && !hiddenSources.has(sourceOfBit(it.bit))).map(it => it.bit.id)),
    [items, hiddenTypes, hiddenSources],
  );

  // Groups and positions (virtual space; the SVG viewBox fits whatever this produces).
  const { groups, pos, box } = useMemo(() => {
    const raw: Omit<Group, 'cx' | 'cy' | 'r'>[] = [];
    const placed = new Set<string>();
    (mind?.songbooks ?? []).forEach((sb, i) => {
      const ids = sb.bitIds.filter(id => visible.has(id) && byId.has(id));
      ids.forEach(id => placed.add(id));
      if (ids.length) raw.push({ id: sb.id, name: sb.name, color: BOOK_COLORS[i % BOOK_COLORS.length], ids });
    });
    const loose = [...visible].filter(id => !placed.has(id) && byId.has(id));
    if (loose.length) raw.push({ id: LOOSE_ID, name: 'Just kept', color: '#8a8f98', ids: loose });

    const total = raw.reduce((n, g) => n + g.ids.length, 0) || 1;
    const spacing = Math.max(7, Math.min(17, 17 * Math.sqrt(120 / Math.max(120, total))));
    const radiusOf = (n: number) => 24 + spacing * Math.sqrt(Math.max(0, n - 1)) + 10;
    const sized = raw.map(g => ({ ...g, r: radiusOf(g.ids.length) }));
    // Biggest in the middle when there are several; the rest around it on an ellipse.
    const gs: Group[] = [];
    if (sized.length === 1) gs.push({ ...sized[0], cx: 500, cy: 300 });
    else if (sized.length > 1) {
      const sorted = [...sized].sort((a, b) => b.ids.length - a.ids.length);
      const around = sorted.length > 4 ? sorted.slice(1) : sorted;
      const center = sorted.length > 4 ? sorted[0] : null;
      const ring = around.reduce((s, g) => s + g.r * 2 + 50, 0) / (2 * Math.PI);
      const rx = Math.max(ring * 1.2, (center?.r ?? 0) + Math.max(...around.map(g => g.r)) + 60, 220);
      // Phones are tall: stretch the ring up and down so the web fills the screen instead of a wide strip.
      const ry = rx * (isMobile ? 1.5 : 0.62);
      if (center) gs.push({ ...center, cx: 500, cy: 300 });
      around.forEach((g, i) => {
        const a = -Math.PI / 2 + (i / around.length) * Math.PI * 2;
        gs.push({ ...g, cx: 500 + rx * Math.cos(a), cy: 300 + ry * Math.sin(a) });
      });
    }
    const p = new Map<string, { x: number; y: number; group: Group }>();
    for (const g of gs) {
      // Songs at the heart of each pile, then newest first.
      const ordered = [...g.ids].sort((a, b) => {
        const A = byId.get(a)!.bit, B = byId.get(b)!.bit;
        const sa = A.kind === 'song' ? 0 : 1, sb2 = B.kind === 'song' ? 0 : 1;
        return sa - sb2 || B.createdAt - A.createdAt;
      });
      ordered.forEach((id, i) => {
        const rr = i === 0 ? 0 : 24 * 0.5 + spacing * Math.sqrt(i);
        const th = i * 2.39996;
        p.set(id, { x: g.cx + rr * Math.cos(th), y: g.cy + rr * Math.sin(th), group: g });
      });
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const g of gs) {
      minX = Math.min(minX, g.cx - g.r); maxX = Math.max(maxX, g.cx + g.r);
      minY = Math.min(minY, g.cy - g.r - 30); maxY = Math.max(maxY, g.cy + g.r);
    }
    if (!gs.length) { minX = 0; minY = 0; maxX = 1000; maxY = 600; }
    const pad = 30;
    return { groups: gs, pos: p, box: { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 } };
  }, [mind, visible, byId, isMobile]);

  // Drop focus/zoom that a View change hid.
  useEffect(() => {
    if (focusId && !visible.has(focusId)) { setFocusId(null); setHopBase(null); }
    if (zoomBook && !groups.some(g => g.id === zoomBook)) setZoomBook(null);
  }, [visible, groups, focusId, zoomBook]);

  const related = useMemo(() => {
    if (!mind || !hopBase) return [];
    return relatedTo(mind.index, hopBase, 8).filter(r => visible.has(r.id)).slice(0, 4);
  }, [mind, hopBase, visible]);
  const focusRelated = useMemo(() => {
    if (!mind || !focusId) return [];
    return relatedTo(mind.index, focusId, 8).filter(r => visible.has(r.id)).slice(0, 4);
  }, [mind, focusId, visible]);
  const litIds = useMemo(() => new Set([focusId, ...focusRelated.map(r => r.id)].filter(Boolean) as string[]), [focusId, focusRelated]);

  const edges = useMemo(() => (mind?.edges ?? []).filter(e => visible.has(e.a) && visible.has(e.b) && pos.has(e.a) && pos.has(e.b)), [mind, visible, pos]);

  const colorOf = (id: string) => {
    const it = byId.get(id);
    if (!it) return '#888';
    return colorBy === 'type' ? TYPE_COLORS[it.type] : (pos.get(id)?.group.color ?? '#888');
  };

  // Camera: a base view (fit, a zoomed songbook, or a focused dot) plus whatever the finger
  // added on top (pan, pinch, wheel). The finger part resets whenever the base view changes.
  const vbCx = box.x + box.w / 2;
  const vbCy = box.y + box.h / 2;
  let k0 = 1, fx = vbCx, fy = vbCy;
  const focusPos = focusId ? pos.get(focusId) : undefined;
  const zoomGroup = zoomBook ? groups.find(g => g.id === zoomBook) : undefined;
  if (focusPos) { k0 = 2.4; fx = focusPos.x; fy = focusPos.y; }
  else if (zoomGroup) { k0 = Math.min(3, Math.max(1.3, Math.min(box.w, box.h) / (zoomGroup.r * 2.6))); fx = zoomGroup.cx; fy = zoomGroup.cy; }
  // On phones the focus sheet is a short strip at the bottom: keep the focused dot in the part above it.
  const targetY = focusPos && isMobile ? box.y + box.h * 0.36 : vbCy;
  const targetX = focusPos && !isMobile ? box.x + box.w * 0.4 : vbCx;
  const tx0 = targetX - k0 * fx;
  const ty0 = targetY - k0 * fy;
  const [user, setUserState] = useState<UserCam>(HOME_CAM);
  const userRef = useRef<UserCam>(HOME_CAM);
  const setUser = (u: UserCam) => { userRef.current = u; setUserState(u); };
  const [gesturing, setGesturing] = useState(false);
  useEffect(() => { setUser(HOME_CAM); }, [focusId, zoomBook]);
  const k = k0 * user.k;
  const tx = vbCx + user.k * (tx0 - vbCx) + user.x;
  const ty = vbCy + user.k * (ty0 - vbCy) + user.y;
  const moved = user.k > 1.02 || Math.abs(user.x) > 1 || Math.abs(user.y) > 1;

  const focusOn = (id: string, opts: { base?: boolean } = {}) => {
    setFocusId(id);
    if (opts.base !== false) { setHopBase(id); setHopIndex(0); }
    setTrail(t => (t[t.length - 1] === id ? t : [...t, id].slice(-12)));
    seenRef.current.set(id, (seenRef.current.get(id) ?? 0) + 1);
  };
  const hop = (dir: 1 | -1) => {
    if (!related.length) return;
    const next = (hopIndex + dir + related.length) % related.length;
    setHopIndex(next);
    focusOn(related[next].id, { base: false });
  };
  const clearFocus = () => { setFocusId(null); setHopBase(null); };
  const shuffle = () => {
    const pool = items.filter(it => visible.has(it.bit.id)).map(it => it.bit);
    const pick = shuffleBit(pool, { excludeId: focusId ?? undefined, seenCount: seenRef.current });
    if (pick) focusOn(pick.id);
  };

  const focusItem = focusId ? byId.get(focusId) : undefined;
  const hoverItem = hoverId && hoverId !== focusId ? byId.get(hoverId) : undefined;
  const hoverPos = hoverId ? pos.get(hoverId) : undefined;
  const nRelated = (id: string) => (mind ? relatedTo(mind.index, id, 8).filter(r => visible.has(r.id)).length : 0);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const sheetDown = useRef<number | null>(null);
  const toScreen = (x: number, y: number) => {
    const el = svgRef.current;
    if (!el) return { left: 0, top: 0 };
    const rect = el.getBoundingClientRect();
    const s = Math.min(rect.width / box.w, rect.height / box.h);
    const ox = (rect.width - box.w * s) / 2, oy = (rect.height - box.h * s) / 2;
    return { left: ox + ((x * k + tx) - box.x) * s, top: oy + ((y * k + ty) - box.y) * s };
  };

  // Gestures. One finger drags the web, two pinch it, the wheel zooms, a double tap zooms in
  // (or back out). A short press with little movement is a tap: it picks the nearest dot or label.
  const camRef = useRef<SVGGElement | null>(null);
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ start: UserCam; sx: number; sy: number; dist: number; moved: boolean; multi: boolean } | null>(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);

  /** Screen px -> viewBox units (the svg letterboxes with "meet"). */
  const toBox = (cx: number, cy: number) => {
    const el = svgRef.current;
    if (!el) return { x: 0, y: 0, s: 1 };
    const rect = el.getBoundingClientRect();
    const s = Math.min(rect.width / box.w, rect.height / box.h);
    const ox = (rect.width - box.w * s) / 2, oy = (rect.height - box.h * s) / 2;
    return { x: box.x + (cx - rect.left - ox) / s, y: box.y + (cy - rect.top - oy) / s, s };
  };
  const clampCam = (u: UserCam): UserCam => {
    const kk = clamp(u.k, 1, MAX_ZOOM);
    // Let the web travel only as far as its zoomed-in size needs, plus a little slack at fit.
    const mx = box.w * ((kk - 1) / 2 + 0.1), my = box.h * ((kk - 1) / 2 + 0.1);
    return { k: kk, x: clamp(u.x, -mx, mx), y: clamp(u.y, -my, my) };
  };
  /** New camera that scales by `kk` while keeping box point q under the same screen spot. */
  const zoomAbout = (start: UserCam, kk: number, qx: number, qy: number): UserCam => {
    const nk = clamp(kk, 1, MAX_ZOOM);
    const f = nk / start.k;
    return clampCam({ k: nk, x: (qx - vbCx) - f * (qx - vbCx - start.x), y: (qy - vbCy) - f * (qy - vbCy - start.y) });
  };
  const pinchMetrics = () => {
    const [a, b] = [...ptrs.current.values()];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 1) {
      gesture.current = { start: userRef.current, sx: e.clientX, sy: e.clientY, dist: 0, moved: false, multi: false };
    } else if (ptrs.current.size === 2 && gesture.current) {
      const m = pinchMetrics();
      gesture.current = { ...gesture.current, start: userRef.current, dist: m.dist, sx: m.mx, sy: m.my, multi: true, moved: true };
      setGesturing(true);
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g || !ptrs.current.has(e.pointerId)) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size >= 2) {
      const m = pinchMetrics();
      const q = toBox(m.mx, m.my);
      const startQ = toBox(g.sx, g.sy);
      const nk = clamp(g.start.k * (m.dist / Math.max(1, g.dist)), 1, MAX_ZOOM);
      const f = nk / g.start.k;
      // The spot between the fingers at the start follows the fingers as they move and spread.
      setUser(clampCam({ k: nk, x: (q.x - vbCx) - f * (startQ.x - vbCx - g.start.x), y: (q.y - vbCy) - f * (startQ.y - vbCy - g.start.y) }));
      return;
    }
    const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
    if (!g.moved && Math.hypot(dx, dy) < 8) return;
    if (!g.moved) { g.moved = true; setGesturing(true); }
    const { s } = toBox(0, 0);
    setUser(clampCam({ k: g.start.k, x: g.start.x + dx / s, y: g.start.y + dy / s }));
  };
  const endGesture = (e: React.PointerEvent, cancelled: boolean) => {
    const g = gesture.current;
    ptrs.current.delete(e.pointerId);
    if (ptrs.current.size > 0) {
      // A finger lifted mid-pinch: carry on dragging with the one that is left.
      if (g) {
        const [rest] = [...ptrs.current.values()];
        gesture.current = { ...g, start: userRef.current, sx: rest.x, sy: rest.y, dist: 0 };
      }
      return;
    }
    gesture.current = null;
    setGesturing(false);
    if (cancelled || !g || g.moved || g.multi) return;

    // A tap.
    const target = e.target as Element;
    const book = target.closest?.('[data-book]')?.getAttribute('data-book');
    if (book) {
      clearFocus();
      setZoomBook(zb => (zb === book ? null : book));
      return;
    }
    const cam = camRef.current;
    const m = cam?.getScreenCTM();
    if (m) {
      const reach = e.pointerType === 'mouse' ? 14 : 24;
      let best: string | null = null, bestD = reach;
      for (const [id, pp] of pos) {
        const sx = m.a * pp.x + m.c * pp.y + m.e;
        const sy = m.b * pp.x + m.d * pp.y + m.f;
        const dist = Math.hypot(sx - e.clientX, sy - e.clientY);
        if (dist < bestD) { bestD = dist; best = id; }
      }
      if (best) { focusOn(best); lastTap.current = null; return; }
    }
    // Empty space: double tap zooms in (or back to fit), a single tap steps back out one level.
    const now = Date.now();
    const lt = lastTap.current;
    if (lt && now - lt.t < 320 && Math.hypot(e.clientX - lt.x, e.clientY - lt.y) < 28) {
      lastTap.current = null;
      const q = toBox(e.clientX, e.clientY);
      const cur = userRef.current;
      setUser(cur.k > 1.5 ? HOME_CAM : zoomAbout(cur, 2.4, q.x, q.y));
      return;
    }
    lastTap.current = { t: now, x: e.clientX, y: e.clientY };
    if (focusId) clearFocus();
    else if (zoomBook) setZoomBook(null);
  };
  const fit = () => { clearFocus(); setZoomBook(null); setUser(HOME_CAM); };

  // Wheel / trackpad zoom needs a non-passive listener to stop the page scrolling.
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const s = Math.min(rect.width / box.w, rect.height / box.h);
      const ox = (rect.width - box.w * s) / 2, oy = (rect.height - box.h * s) / 2;
      const qx = box.x + (e.clientX - rect.left - ox) / s, qy = box.y + (e.clientY - rect.top - oy) / s;
      const cur = userRef.current;
      const nk = clamp(cur.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), 1, MAX_ZOOM);
      const f = nk / cur.k;
      const cx0 = box.x + box.w / 2, cy0 = box.y + box.h / 2;
      const next = { k: nk, x: (qx - cx0) - f * (qx - cx0 - cur.x), y: (qy - cy0) - f * (qy - cy0 - cur.y) };
      const mx = box.w * ((nk - 1) / 2 + 0.1), my = box.h * ((nk - 1) / 2 + 0.1);
      setUser({ k: nk, x: clamp(next.x, -mx, mx), y: clamp(next.y, -my, my) });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [box.x, box.y, box.w, box.h, mind, items.length]);

  if (!mind) {
    return <div className="flex flex-1 items-center justify-center text-sm text-[var(--lq-muted)]">Sorting your songbooks…</div>;
  }
  if (!items.length) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <p className="text-lg text-[var(--lq-ink)]" style={{ fontFamily: SERIF }}>Your songbooks fill themselves.</p>
        <p className="mt-1 text-sm text-[var(--lq-muted)]">Keep a few lines or hums and LYRIQ groups them here.</p>
      </div>
    );
  }

  const dotR = (id: string) => {
    const it = byId.get(id);
    const base = it?.bit.kind === 'song' ? 7.5 : 5;
    return base / Math.sqrt(k);
  };

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      {/* Trail */}
      {trail.length > 1 && focusId ? (
        <div className={`absolute top-2 left-3 z-10 flex items-center gap-1.5 overflow-x-auto ${isMobile ? 'right-[9.5rem]' : 'right-3'}`} aria-label="Trail">
          {trail.slice(-4).map((id, i, arr) => {
            const it = byId.get(id);
            if (!it) return null;
            const current = i === arr.length - 1;
            return (
              <span key={`${id}-${i}`} className="flex shrink-0 items-center gap-1.5">
                {i > 0 ? <ChevronRight className="h-3 w-3 text-[var(--lq-muted)]" aria-hidden="true" /> : null}
                <button
                  type="button"
                  onClick={() => focusOn(id)}
                  className={`max-w-[9rem] truncate rounded-full px-2.5 py-1 text-xs cursor-pointer ${current ? 'bg-[var(--lq-ink)] text-[var(--lq-bg)]' : 'bg-[var(--lq-surface)] text-[var(--lq-ink)]'}`}
                >
                  {itemTitle(it)}
                </button>
              </span>
            );
          })}
          <button type="button" onClick={() => { setTrail([]); clearFocus(); }} aria-label="Clear trail" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--lq-muted)] hover:text-[var(--lq-ink)] cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : zoomGroup && !focusId ? (
        <button type="button" onClick={() => setZoomBook(null)} className="absolute top-2 left-3 z-10 inline-flex items-center gap-1 rounded-full bg-[var(--lq-surface)] px-3 py-1.5 text-xs text-[var(--lq-ink)] cursor-pointer">
          <ChevronLeft className="h-3.5 w-3.5" /> All songbooks
        </button>
      ) : null}

      <svg
        ref={svgRef}
        className="h-full w-full touch-none select-none"
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={e => endGesture(e, false)}
        onPointerCancel={e => endGesture(e, true)}
        role="img"
        aria-label="Songbooks web"
      >
        <g ref={camRef} style={{ transform: `translate(${tx}px, ${ty}px) scale(${k})`, transformOrigin: '0 0', transition: gesturing ? 'none' : 'transform 480ms cubic-bezier(.2,.8,.2,1)' }}>
          {/* Lines */}
          <g>
            {edges.map(e => {
              // On a phone the web is dense: faint lines, and only the strong ones until you zoom in.
              if (isMobile && !focusId && k < 1.4 && e.score < 0.2) return null;
              const a = pos.get(e.a)!, b = pos.get(e.b)!;
              const lit = focusId && (e.a === focusId || e.b === focusId) && litIds.has(e.a) && litIds.has(e.b);
              const dim = focusId && !lit;
              return (
                <line
                  key={`${e.a}|${e.b}`}
                  x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                  stroke={lit ? FOCUS_GREEN : 'rgb(var(--lq-ink-rgb) / 1)'}
                  strokeOpacity={lit ? 0.95 : dim ? 0.03 : isMobile ? (0.035 + Math.min(0.06, e.score * 0.1)) * clamp(k, 1, 2.5) : 0.08 + Math.min(0.12, e.score * 0.2)}
                  strokeWidth={lit ? 1.8 : 0.8}
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
            {/* Focus lines to related bits that the web's top links didn't include. */}
            {focusPos ? focusRelated.map(r => {
              const p = pos.get(r.id);
              if (!p) return null;
              return <line key={`f-${r.id}`} x1={focusPos.x} y1={focusPos.y} x2={p.x} y2={p.y} stroke={FOCUS_GREEN} strokeOpacity={0.95} strokeWidth={1.8} vectorEffect="non-scaling-stroke" />;
            }) : null}
          </g>
          {/* Dots */}
          <g>
            {[...pos.entries()].map(([id, p]) => {
              const dim = focusId ? !litIds.has(id) : zoomBook ? p.group.id !== zoomBook : false;
              const isFocus = id === focusId;
              const r = dotR(id);
              return (
                <g
                  key={id}
                  style={{ opacity: dim ? 0.14 : 1, transition: 'opacity 300ms' }}
                  data-dot={id}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); focusOn(id); } }}
                  tabIndex={-1}
                  onPointerEnter={e => { if (e.pointerType === 'mouse') setHoverId(id); }}
                  onPointerLeave={() => setHoverId(h => (h === id ? null : h))}
                  className="cursor-pointer"
                  role="button"
                  aria-label={itemTitle(byId.get(id)!)}
                >
                  <circle cx={p.x} cy={p.y} r={r + 7 / Math.sqrt(k)} fill="transparent" />
                  {isFocus ? <circle cx={p.x} cy={p.y} r={r + 4 / k} fill="none" stroke={FOCUS_GREEN} strokeWidth={2} vectorEffect="non-scaling-stroke" /> : null}
                  <circle cx={p.x} cy={p.y} r={r} fill={colorOf(id)} />
                </g>
              );
            })}
          </g>
          {/* Songbook labels */}
          <g>
            {groups.map(g => {
              const dim = (focusId && !g.ids.some(id => litIds.has(id))) || (zoomBook && zoomBook !== g.id);
              const label = `${g.name}`;
              const fs = (isMobile ? 12 : 13) / Math.sqrt(k);
              const w = (label.length * 7.2 + 34) / Math.sqrt(k);
              const h = 24 / Math.sqrt(k);
              const y = g.cy - g.r - 6 / Math.sqrt(k);
              return (
                <g
                  key={g.id}
                  style={{ opacity: dim ? 0.2 : 1, transition: 'opacity 300ms' }}
                  data-book={g.id}
                  className="cursor-pointer"
                  role="button"
                  aria-label={`Songbook ${g.name}, ${g.ids.length} bits`}
                >
                  {/* Bigger invisible target so a fingertip finds the label */}
                  <rect x={g.cx - w / 2 - 8 / Math.sqrt(k)} y={y - h - 10 / Math.sqrt(k)} width={w + 16 / Math.sqrt(k)} height={h + 20 / Math.sqrt(k)} fill="transparent" />
                  <rect x={g.cx - w / 2} y={y - h} width={w} height={h} rx={h / 2} fill="var(--lq-surface)" stroke="var(--lq-keyline)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                  <circle cx={g.cx - w / 2 + 12 / Math.sqrt(k)} cy={y - h / 2} r={3.5 / Math.sqrt(k)} fill={g.color} />
                  <text x={g.cx + 6 / Math.sqrt(k)} y={y - h / 2} fontSize={fs} textAnchor="middle" dominantBaseline="central" fill="var(--lq-ink)" style={{ fontWeight: 500 }}>
                    {label}
                  </text>
                </g>
              );
            })}
          </g>
        </g>
      </svg>

      {/* Hover card (mouse only) */}
      {hoverItem && hoverPos && !isMobile ? (
        <div className="pointer-events-none absolute z-20 w-60 -translate-x-1/2 rounded-xl border border-[var(--lq-keyline)] bg-[var(--lq-elevated,var(--lq-surface))] p-3 shadow-xl" style={{ ...(() => { const s = toScreen(hoverPos.x, hoverPos.y); return { left: s.left, top: s.top + 14 }; })() }}>
          <p className="truncate text-sm font-semibold text-[var(--lq-ink)]">{itemTitle(hoverItem)}</p>
          {hoverItem.bit.text ? <p className="mt-1 text-xs text-[var(--lq-muted)] line-clamp-2" style={{ fontFamily: SERIF }}>{hoverItem.bit.text}</p> : null}
          <p className="mt-1.5 text-[11px] text-[var(--lq-muted)]">{hoverPos.group.name} · {nRelated(hoverItem.bit.id)} related</p>
        </div>
      ) : null}

      {/* Controls: top right on phones (clear of the thumb and the sheet), bottom right on wide screens */}
      <div className={`absolute z-20 flex gap-2 ${isMobile ? 'top-2 right-3 flex-row' : 'right-3 bottom-3 flex-col'}`}>
        {moved || zoomGroup ? (
          <button type="button" onClick={fit} aria-label="Fit all songbooks" className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--lq-keyline)] bg-[var(--lq-surface)] text-[var(--lq-ink)] shadow-md cursor-pointer">
            <Maximize2 className="h-4 w-4" />
          </button>
        ) : null}
        <button type="button" onClick={() => setViewOpen(v => !v)} aria-label="View" aria-expanded={viewOpen} className={`flex h-11 w-11 items-center justify-center rounded-full border border-[var(--lq-keyline)] shadow-md cursor-pointer ${viewOpen ? 'bg-[var(--lq-ink)] text-[var(--lq-bg)]' : 'bg-[var(--lq-surface)] text-[var(--lq-ink)]'}`}>
          <Palette className="h-4.5 w-4.5" />
        </button>
        <button type="button" onClick={shuffle} aria-label="Surprise me" className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--lq-keyline)] bg-[var(--lq-surface)] text-[var(--lq-ink)] shadow-md cursor-pointer">
          <Shuffle className="h-4.5 w-4.5" />
        </button>
      </div>

      {viewOpen ? (
        <div className={`absolute z-30 max-h-[calc(100%-4rem)] w-64 overflow-y-auto rounded-2xl border border-[var(--lq-keyline)] bg-[var(--lq-surface)] p-3 text-[var(--lq-ink)] shadow-2xl ${isMobile ? 'top-14 right-3' : 'right-16 bottom-3'}`}>
          <p className="text-[11px] font-semibold tracking-[0.12em] text-[var(--lq-muted)] uppercase">Color by</p>
          <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-full bg-[rgb(var(--lq-ink-rgb)/0.06)] p-1">
            {(['songbook', 'type'] as const).map(c => (
              <button key={c} type="button" onClick={() => setColorBy(c)} className={`rounded-full py-1.5 text-xs cursor-pointer ${colorBy === c ? 'bg-[var(--lq-ink)] text-[var(--lq-bg)]' : ''}`}>
                {c === 'songbook' ? 'Songbook' : 'Type'}
              </button>
            ))}
          </div>
          <p className="mt-3.5 text-[11px] font-semibold tracking-[0.12em] text-[var(--lq-muted)] uppercase">Show</p>
          <div className="mt-1">
            {ITEM_TYPES.map(t => (
              <Toggle key={t} label={TYPE_NAMES[t]} color={TYPE_COLORS[t]} count={typeCounts[t]} on={!hiddenTypes.has(t)} onChange={on => setHiddenTypes(s => { const n = new Set(s); if (on) n.delete(t); else n.add(t); return n; })} />
            ))}
          </div>
          <p className="mt-3 text-[11px] font-semibold tracking-[0.12em] text-[var(--lq-muted)] uppercase">Where it came from</p>
          <div className="mt-1">
            {SOURCES.map(s => (
              <Toggle key={s} label={SOURCE_NAMES[s]} count={sourceCounts[s]} on={!hiddenSources.has(s)} onChange={on => setHiddenSources(cur => { const n = new Set(cur); if (on) n.delete(s); else n.add(s); return n; })} />
            ))}
          </div>
          {hiddenTypes.size || hiddenSources.size ? (
            <button type="button" onClick={() => { setHiddenTypes(new Set()); setHiddenSources(new Set()); }} className="mt-3 w-full rounded-full border border-[var(--lq-keyline)] py-2 text-xs cursor-pointer">
              Show everything
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Phones: a short strip so the web stays in view. Tap the title or swipe up for the full card. */}
      {focusItem && isMobile ? (
        <div
          className="absolute inset-x-0 bottom-0 z-30 rounded-t-3xl border border-b-0 border-[var(--lq-keyline)] bg-[var(--lq-surface)] px-4 pt-2 pb-3 text-[var(--lq-ink)] shadow-2xl"
          role="dialog"
          aria-label={itemTitle(focusItem)}
          onPointerDown={e => { sheetDown.current = e.clientY; }}
          onPointerUp={e => { const y0 = sheetDown.current; sheetDown.current = null; if (y0 !== null && y0 - e.clientY > 36) onOpenCard(focusItem.bit.id); }}
        >
          <div className="mx-auto mb-1.5 h-1 w-9 rounded-full bg-[rgb(var(--lq-ink-rgb)/0.18)]" aria-hidden="true" />
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: colorOf(focusItem.bit.id) }} aria-hidden="true" />
            <button type="button" onClick={() => onOpenCard(focusItem.bit.id)} className="min-w-0 flex-1 truncate py-1.5 text-left text-[17px] font-semibold cursor-pointer">
              {itemTitle(focusItem)}
            </button>
            <button type="button" onClick={clearFocus} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--lq-muted)] cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-0.5 flex items-center gap-2">
            <p className="min-w-0 flex-1 truncate text-xs text-[var(--lq-muted)]">
              {pos.get(focusItem.bit.id)?.group.name ?? 'Just kept'}
              {related.length ? (focusId === hopBase ? ` · ${related.length} related` : ` · ${hopIndex + 1} of ${related.length} related`) : ' · nothing related yet'}
            </p>
            {related.length ? (
              <>
                <button type="button" onClick={() => hop(-1)} aria-label="Previous related" className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--lq-keyline)] cursor-pointer">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => hop(1)} aria-label="Next related" className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--lq-keyline)] cursor-pointer">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </>
            ) : null}
          </div>
          <button type="button" onClick={() => onWrite(focusItem.bit.id)} className="mt-2.5 inline-flex min-h-[48px] w-full items-center justify-center rounded-full bg-[var(--lq-cta,#0071E3)] text-[15px] font-semibold text-[var(--lq-on-cta,#fff)] cursor-pointer">
            Write with this
          </button>
        </div>
      ) : null}

      {/* Wide screens: side panel */}
      {focusItem && !isMobile ? (
        <div
          className="absolute top-3 right-3 bottom-3 z-30 w-80 overflow-y-auto rounded-2xl border border-[var(--lq-keyline)] bg-[var(--lq-surface)] p-4 text-[var(--lq-ink)] shadow-2xl"
          role="dialog"
          aria-label={itemTitle(focusItem)}
        >
          <div className="flex items-start gap-2">
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: colorOf(focusItem.bit.id) }} aria-hidden="true" />
            <h3 className="min-w-0 flex-1 text-[17px] leading-snug font-semibold">{itemTitle(focusItem)}</h3>
            <button type="button" onClick={clearFocus} aria-label="Close" className="-mt-1 -mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--lq-muted)] hover:text-[var(--lq-ink)] cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
          {focusItem.bit.text ? (
            <p className="mt-2 whitespace-pre-line text-[15px] leading-[1.45] line-clamp-6" style={{ fontFamily: SERIF }}>{focusItem.bit.text}</p>
          ) : null}
          <p className="mt-2 text-xs text-[var(--lq-muted)]">
            {pos.get(focusItem.bit.id)?.group.name ?? 'Just kept'} · {focusRelated.length} related
          </p>

          {related.length ? (
            <div className="mt-3 flex items-center gap-2">
              <button type="button" onClick={() => hop(-1)} aria-label="Previous related" className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--lq-keyline)] cursor-pointer">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="flex-1 text-center text-xs text-[var(--lq-muted)]">
                {focusId === hopBase ? `${related.length} related` : `${hopIndex + 1} of ${related.length} related`}
              </span>
              <button type="button" onClick={() => hop(1)} aria-label="Next related" className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--lq-keyline)] cursor-pointer">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {focusRelated.length ? (
            <ul className="mt-3 space-y-1">
              {focusRelated.map(r => {
                const it = byId.get(r.id);
                if (!it) return null;
                return (
                  <li key={r.id}>
                    <button type="button" onClick={() => focusOn(r.id)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[rgb(var(--lq-ink-rgb)/0.06)] cursor-pointer">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: colorOf(r.id) }} aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate text-sm">{itemTitle(it)}</span>
                      <span className="shrink-0 text-[11px] text-[var(--lq-muted)]">{r.reasons[0] ? describeReason(r.reasons[0]) : ''}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}

          <button type="button" onClick={() => onWrite(focusItem.bit.id)} className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-[var(--lq-cta,#0071E3)] text-[15px] font-semibold text-[var(--lq-on-cta,#fff)] cursor-pointer">
            Write with this
          </button>
          <button type="button" onClick={() => onOpenCard(focusItem.bit.id)} className="mt-1 w-full py-2 text-center text-sm text-[var(--lq-muted)] underline-offset-4 hover:text-[var(--lq-ink)] hover:underline cursor-pointer">
            Open the full card
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Toggle({ label, color, count, on, onChange }: { label: string; color?: string; count: number; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-sm">
      {color ? <span className="h-2 w-2 rounded-full" style={{ background: color }} aria-hidden="true" /> : null}
      <span className={`flex-1 ${on ? '' : 'text-[var(--lq-muted)]'}`}>{label}</span>
      <span className="text-xs tabular-nums text-[var(--lq-muted)]">{count}</span>
      <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} className="h-4 w-4 accent-[var(--lq-ink)]" />
    </label>
  );
}
