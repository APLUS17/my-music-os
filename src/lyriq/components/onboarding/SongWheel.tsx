'use client';

/**
 * The Welcome visual: songs as a wheel that plays itself on a loop.
 *
 * Adapted from the supplied WorksWheel. At rest the songs sit in a ring around "Lyriq"; the
 * ring blows open into a vertical drum, the front card opens to its lyrics (a line at a
 * time lighting up over the wave), closes again, the drum turns a couple of songs on, a
 * different card opens, then it all folds back into the ring and starts over.
 *
 * Same engine as the original: one number, `turn` (0 ring, 1 drum with item 0 in front, +1 per
 * item), read by a single rAF pass that writes transforms straight to the DOM. The difference is
 * the driver: a timeline moves `target` instead of wheel/drag input, so there is no input.
 * Reduced motion shows the still ring only.
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Mic, Music, PenLine } from 'lucide-react';
import ThemedScreen, { fontLook, loadFontHref, type ScreenKind } from './ThemedScreen';

interface Song {
  title: string;
  from: string;
  to: string;
  lyrics: string[];
}

// Literal colors on purpose: themes remap Tailwind's white/black, and covers must not change with them.
const SONGS: Song[] = [
  { title: 'Porch Light', from: '#ff7a59', to: '#ffb347', lyrics: ['I keep the porch light on', 'Counting headlights, one by one', 'Come home before the dawn'] },
  { title: 'Static', from: '#7b61ff', to: '#3dd6f5', lyrics: ['Radio hums in the dark', 'Every station sounds like you', 'Turn it up till it’s gone'] },
  { title: 'Slow Burn', from: '#ff4d8d', to: '#ff9a62', lyrics: ['Match to the last page', 'We were never in a hurry', 'Let it burn slow'] },
  { title: 'Night Drive', from: '#1fd1a5', to: '#2b7bff', lyrics: ['Windows down, city blur', 'Nobody knows where we’re going', 'That’s the whole plan'] },
  { title: 'Paper Planes', from: '#f9d423', to: '#ff6a88', lyrics: ['Fold it twice, throw it high', 'Every wish a paper plane', 'See where it lands'] },
  { title: 'Hush', from: '#5b8cff', to: '#b06bff', lyrics: ['Say it quiet, say it twice', 'Louder than the whole room', 'Hush, I heard you'] },
  { title: 'Gold Hour', from: '#ffb347', to: '#ff5e62', lyrics: ['Sun slips down the brick', 'Everything looks like a song', 'Stay till it’s gone'] },
  { title: 'Echo', from: '#38ef7d', to: '#11998e', lyrics: ['Shout it off the water', 'It comes back sounding braver', 'Echo, echo, mine'] },
];

/* Geometry, tuned for a tall phone-width stage. The card is measured against the stage and
   everything else against the card, as in the original, so the wheel scales as one. */
const CARD_H = 0.34;
const CARD_MAX_W = 0.44;
const CARD_RATIO = 0.76; // tall song cards, to suit a phone
const STEP = 30; // pitch between cards on the drum
const DRUM = 2.22;
const RING_FIT = 0.47; // ring's outer edge as a share of the stage width
const RING_GAP = 1.0; // 1 = neighbours' inner corners just touch
/* The drum, as in the reference: the front card sits flat a little right of centre, and the
   cards above and below sit back on the curve, both shifted left by the same amount so they line
   up with each other, right under the vanishing point. That keeps them symmetric trapezoids (a
   clean tilt, no skew). FRONT_X is how far right the front card sits, as a share of the stage. */
const FRONT_X = 0.09;
const TILT = 8; // extra lean back on the side cards, past the drum's own slope, so they read as tilted
const LENS = 2.2; // perspective = card height x LENS
/* Off-front cards shrink and dim with distance so the eye locks on the flat front card. */
const SCALE_FLOOR = 0.78;
const ALPHA_FLOOR = 0.5;
const TITLE = 0.2;
/* The face is cut into vertical strips, each pushed forward and turned a little, so the front card
   bows towards you like a real curved card (a DOM middle ground, no WebGL). The curve fades off
   with distance from the front, so the side cards stay clean tilts. */
const STRIPS = 9;
const CURVE = 0.085; // how far the middle bows forward, as a share of the card width
const SHEEN = 0.1; // highlight down the middle of the curve
const SHADE = 0.16; // falloff towards the edges
/** Sheen down the middle, shade towards the edges, as a colour for a point u (-1 left, 1 right). */
const lightAt = (u: number, bend: number) => {
  const c = clamp(u, -1, 1);
  const light = SHEEN * (1 - c * c) - SHADE * c * c;
  return light >= 0 ? `rgba(255,255,255,${(light * bend).toFixed(3)})` : `rgba(0,0,0,${(-light * bend).toFixed(3)})`;
};
const STRIP_IDS = Array.from({ length: STRIPS }, (_, k) => k);
const CULL = 1.6; // front card plus one either side
const OMEGA = 6.5; // spring stiffness: critically damped, so moves start and land softly

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const rad = (deg: number) => (deg * Math.PI) / 180;
/** Sideways shift of a card on the drum: 0 at the front, -shift at one step either side (same both ways). */
const arcX = (drumDeg: number, shift: number) => (-shift * (1 - Math.cos(rad(drumDeg)))) / (1 - Math.cos(rad(STEP)));

function place(ringDeg: number, d: number, ringR: number, drumR: number, shift: number, m: number) {
  const drumDeg = d * STEP;
  const tilt = clamp(d, -1, 1) * TILT;
  return (
    `translateX(${m * arcX(drumDeg, shift)}px)` +
    ` rotateZ(${(1 - m) * ringDeg}deg) translateY(${-(1 - m) * ringR}px)` +
    ` rotateX(${m * drumDeg}deg) translateZ(${m * drumR}px)` +
    ` rotateX(${m * tilt}deg)`
  );
}

/** Distance falloff on the drum: scale and opacity ease down smoothly off the front card. */
const drumScale = (dist: number) => lerp(1, SCALE_FLOOR, clamp(dist * 0.45, 0, 1));
const drumAlpha = (dist: number) => lerp(1, ALPHA_FLOOR, clamp(dist * 0.55, 0, 1));

type Stage = { w: number; h: number; reserve: number };
type Rect = { top: number; left: number; right: number; bottom: number };
type Open = { index: number; phase: 'from' | 'to'; scene: number };

/* What each opened card shows: a different app screen, theme and font every time. */
interface Scene {
  kind: ScreenKind;
  themeId: string;
  fontId: string;
  beat: string;
}
const SCENE_ICONS = [Music, Mic, PenLine];
const SCENES: Scene[] = [
  { kind: 'lyrics', themeId: 'flighty', fontId: 'syne', beat: '92 BPM' },
  { kind: 'recording', themeId: 'splice', fontId: 'bricolage', beat: '84 BPM' },
  { kind: 'empty', themeId: 'linear', fontId: 'sora', beat: 'No beat' },
];

export default function SongWheel() {
  const stageRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const titleRef = useRef<HTMLDivElement>(null);
  const stripRefs = useRef<(HTMLElement | null)[][]>([]);
  const shadeRefs = useRef<(HTMLElement | null)[][]>([]);
  const labelRefs = useRef<(HTMLElement | null)[]>([]);
  const fromRect = useRef<Rect>({ top: 0, left: 0, right: 0, bottom: 0 });

  const turn = useRef(0);
  const target = useRef(0);
  const [stage, setStage] = useState<Stage>({ w: 0, h: 0, reserve: 0 });
  const [open, setOpen] = useState<Open | null>(null);
  const [faded, setFaded] = useState(false);
  const [iconScene, setIconScene] = useState(0);
  const [reduced, setReduced] = useState(false);
  const count = SONGS.length;

  useEffect(() => {
    const q = window.matchMedia('(prefers-reduced-motion: reduce)');
    const read = () => setReduced(q.matches);
    read();
    q.addEventListener('change', read);
    return () => q.removeEventListener('change', read);
  }, []);

  useEffect(() => {
    SCENES.forEach(sc => loadFontHref(fontLook(sc.fontId).href));
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const read = () => {
      // The parent may reserve room at the bottom (heading + buttons) via --lq-reserve.
      const reserve = parseFloat(getComputedStyle(el).getPropertyValue('--lq-reserve')) || 0;
      setStage({ w: el.clientWidth, h: el.clientHeight, reserve });
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const metrics = useMemo(() => {
    const { w, reserve } = stage;
    const h = stage.h - reserve;
    const cardW = Math.min(h * CARD_H * CARD_RATIO, w * CARD_MAX_W);
    const cardH = cardW / CARD_RATIO;
    // Ring: fit the outer edge to the screen, then size the cards so neighbours' inner corners
    // just meet. With k = tan(pi/n): R + Hs/2 = Ro and 2k(R - Hs/2) = gap * W * s.
    const k = Math.tan(Math.PI / count);
    const ringOuter = Math.min(w * RING_FIT, h * 0.44);
    const ringScale = clamp((2 * k * ringOuter) / (RING_GAP * cardW + 2 * k * cardH || 1), 0.12, 1);
    const ringR = ringOuter - (cardH * ringScale) / 2;
    const curveDepth = cardW * CURVE;
    // Each strip turns by the slope of the bow at its edge, so neighbours meet with no seam.
    const curveYaw = (Math.atan((4 * curveDepth) / (cardW || 1)) * 180) / Math.PI;
    return { curveDepth, curveYaw, cardW, cardH, ringR, ringScale, drumR: cardH * DRUM, shift: w * FRONT_X, depth: cardH * LENS, title: cardH * TITLE, hero: w * 0.105, heroRing: w * 0.12 };
  }, [stage, count]);

  // One pass per frame: ease toward the target, then write every transform.
  useEffect(() => {
    if (!stage.h) return;
    let frame = 0;
    let lastT = NaN;
    let last = performance.now();
    let vel = 0;
    const { ringR, ringScale, drumR, shift, curveDepth, curveYaw } = metrics;
    const reserve = stage.reserve;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      // Critically damped spring toward the target: frame-rate independent, no hard starts.
      const gap = target.current - turn.current;
      if (Math.abs(gap) < 0.0004 && Math.abs(vel) < 0.002) {
        turn.current = target.current;
        vel = 0;
      } else {
        vel += (OMEGA * OMEGA * gap - 2 * OMEGA * vel) * dt;
        turn.current += vel * dt;
      }
      const t = turn.current;
      if (t === lastT) return;
      lastT = t;
      const m = clamp(t, 0, 1);
      const pos = Math.max(0, t - 1);
      if (wheelRef.current) wheelRef.current.style.transform = `translateX(${m * shift}px) translateZ(${-m * drumR}px)`;
      // Vanishing point at the stage's centre line, where the side cards sit, lifted above the heading.
      if (stageRef.current) stageRef.current.style.perspectiveOrigin = `50% calc(50% - ${reserve / 2}px)`;
      for (let i = 0; i < count; i++) {
        // Wrapped offset, so the drum loops and always has cards above and below the front one.
        const d = ((((i - pos) % count) + count + count / 2) % count) - count / 2;
        const card = cardRefs.current[i];
        if (card) {
          const dist = Math.abs(d);
          card.style.transform = place(d * (360 / count), d, ringR, drumR, shift, m);
          card.style.opacity = m > 0.5 && dist > CULL ? '0' : String(lerp(1, drumAlpha(dist), m));
          card.style.zIndex = String(Math.round(100 - Math.abs(d) * 2));
        }
        const face = card?.firstElementChild as HTMLElement | null;
        if (face) face.style.transform = `scale(${lerp(ringScale, drumScale(Math.abs(d)), m)})`;
        // Curve the face: strongest on the front card, easing off as it moves away.
        const bend = m * clamp(1 - Math.abs(d) * 0.75, 0, 1);
        const strips = stripRefs.current[i];
        const shades = shadeRefs.current[i];
        if (strips) {
          for (let k = 0; k < STRIPS; k++) {
            const u = STRIPS > 1 ? (k / (STRIPS - 1)) * 2 - 1 : 0;
            const z = bend * curveDepth * (1 - u * u);
            const yaw = bend * curveYaw * u; // left strips face right and vice versa: a convex bow
            const el = strips[k];
            if (el) el.style.transform = `translate3d(0,0,${z.toFixed(2)}px) rotateY(${yaw.toFixed(2)}deg)`;
            // Light ramps smoothly across each strip (edge to edge), so no bands show between them.
            const sh = shades?.[k];
            if (sh) {
              const half = STRIPS > 1 ? 1 / (STRIPS - 1) : 0;
              sh.style.background = `linear-gradient(to right, ${lightAt(u - half, bend)}, ${lightAt(u + half, bend)})`;
            }
          }
        }
        const label = labelRefs.current[i];
        if (label) label.style.transform = `translateZ(${(bend * curveDepth + 1).toFixed(2)}px)`;
      }
      if (titleRef.current) titleRef.current.style.opacity = String(m);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [metrics, stage.h, stage.reserve, count]);

  // The loop. Each wait is cancellable so unmounting (leaving Welcome) stops everything.
  useEffect(() => {
    if (reduced || !stage.h) return;
    let dead = false;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const wait = (ms: number) =>
      new Promise<void>(resolve => {
        const id = setTimeout(() => {
          timers.delete(id);
          resolve();
        }, ms);
        timers.add(id);
      });
    const frontIndex = () => ((Math.round(Math.max(0, turn.current - 1)) % count) + count) % count;

    const showLyrics = async (scene: number, ms: number) => {
      const index = frontIndex();
      const stageEl = stageRef.current;
      const card = cardRefs.current[index];
      if (stageEl && card) {
        const s = stageEl.getBoundingClientRect();
        const c = card.getBoundingClientRect();
        fromRect.current = { top: c.top - s.top, left: c.left - s.left, right: s.right - c.right, bottom: s.bottom - c.bottom - stage.reserve };
      }
      setOpen({ index, phase: 'from', scene });
      await wait(40); // let the collapsed state paint, then transition out of it
      if (dead) return;
      setOpen({ index, phase: 'to', scene });
      await wait(ms);
      if (dead) return;
      setOpen({ index, phase: 'from', scene });
      await wait(650);
      if (dead) return;
      setOpen(null);
    };

    (async () => {
      while (!dead) {
        turn.current = 0;
        target.current = 0;
        setFaded(false);
        await wait(2400); // the ring at rest
        if (dead) return;
        setIconScene(0);
        target.current = 1; // blow open into the drum
        await wait(1900);
        if (dead) return;
        await showLyrics(0, 5200); // front card opens to the lyrics player, then closes
        if (dead) return;
        setIconScene(1);
        target.current = 3; // turn a couple of songs on
        await wait(1900);
        if (dead) return;
        await showLyrics(1, 5200); // a different card: the editor mid-recording
        if (dead) return;
        setIconScene(2);
        target.current = 5;
        await wait(1900);
        if (dead) return;
        await showLyrics(2, 4600); // and one more: an empty editor
        if (dead) return;
        setFaded(true); // fold back to the ring behind a fade, then restart
        await wait(550);
      }
    })();

    return () => {
      dead = true;
      timers.forEach(clearTimeout);
      setOpen(null);
    };
  }, [reduced, stage.h, stage.reserve, count]);

  const r = fromRect.current;
  const collapsed = `inset(${r.top}px ${r.right}px ${r.bottom}px ${r.left}px round 10px)`;
  const song = open ? SONGS[open.index] : null;

  return (
    <div
      ref={stageRef}
      aria-hidden
      className="relative h-full w-full select-none overflow-hidden"
      style={{ perspective: `${metrics.depth}px`, opacity: faded ? 0 : 1, transition: 'opacity 0.5s ease' }}
    >
      <div ref={wheelRef} className="absolute left-1/2 [transform-style:preserve-3d]" style={{ top: `calc(50% - ${stage.reserve / 2}px)` }}>
        {SONGS.map((s, i) => (
          <div
            key={s.title}
            ref={node => {
              cardRefs.current[i] = node;
            }}
            className="absolute [backface-visibility:hidden] [transform-style:preserve-3d]"
            style={{ width: metrics.cardW, height: metrics.cardH, marginLeft: -metrics.cardW / 2, marginTop: -metrics.cardH / 2 }}
          >
            {/* No overflow-hidden here: it would flatten the strips. Corners round on the end strips. */}
            <span className="relative block size-full rounded-xl shadow-[0_18px_40px_-18px_rgba(0,0,0,0.7)] [transform-style:preserve-3d]">
              <span className="absolute inset-0 [transform-style:preserve-3d]">
                {STRIP_IDS.map(k => (
                  <span
                    key={k}
                    ref={node => {
                      (stripRefs.current[i] ??= [])[k] = node;
                    }}
                    className="absolute inset-y-0"
                    style={{
                      // Each strip reaches 1px under its neighbours so no hairline shows between them.
                      left: (k * metrics.cardW) / STRIPS - (k > 0 ? 1 : 0),
                      width: metrics.cardW / STRIPS + (k > 0 ? 1 : 0) + (k < STRIPS - 1 ? 1 : 0),
                      borderRadius: k === 0 ? '12px 0 0 12px' : k === STRIPS - 1 ? '0 12px 12px 0' : 0,
                      // The whole card's artwork at card size, shifted so each strip shows its own column.
                      background: `linear-gradient(155deg, ${s.from}, ${s.to})`,
                      backgroundSize: `${metrics.cardW}px ${metrics.cardH}px`,
                      backgroundPosition: `${-((k * metrics.cardW) / STRIPS - (k > 0 ? 1 : 0))}px 0`,
                    }}
                  >
                    <span
                      ref={node => {
                        (shadeRefs.current[i] ??= [])[k] = node;
                      }}
                      className="absolute inset-0"
                    />
                  </span>
                ))}
              </span>
              <span
                ref={node => {
                  labelRefs.current[i] = node;
                }}
                className="absolute bottom-2.5 left-3 right-3 truncate text-left text-[11px] font-bold tracking-tight"
                style={{ color: '#fff', textShadow: '0 1px 8px rgba(0,0,0,0.35)' }}
              >
                {s.title}
              </span>
            </span>
          </div>
        ))}
      </div>

      {/* Beside the drum, an icon says which flow the next card shows: the song player (note),
          the recorder (mic) or a blank page (pen). It swaps each time the drum turns. */}
      <div
        ref={titleRef}
        className="pointer-events-none absolute left-[5%] -translate-y-1/2 text-foreground opacity-0"
        style={{ top: `calc(50% - ${stage.reserve / 2}px)` }}
      >
        <span key={iconScene} className="lq-pop block">
          {(() => {
            const Icon = SCENE_ICONS[iconScene];
            return <Icon style={{ width: metrics.hero * 1.15, height: metrics.hero * 1.15 }} strokeWidth={2.2} />;
          })()}
        </span>
      </div>

      {/* The opened card: grows out of the front card to fill the stage. */}
      {open && song && (
        <div
          className="absolute inset-x-0 top-0 z-[200] flex flex-col bg-ios-bg"
          style={{
            bottom: stage.reserve,
            clipPath: open.phase === 'to' ? 'inset(0px 0px 0px 0px round 0px)' : collapsed,
            transition: 'clip-path 0.65s cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          {/* The card's own colour, fading to the page black as it opens (and back as it closes). */}
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(155deg, ${song.from}, ${song.to})`,
              opacity: open.phase === 'to' ? 0 : 1,
              transition: 'opacity 0.55s ease',
            }}
          />
          <div
            className="relative min-h-0 flex-1"
            style={{ opacity: open.phase === 'to' ? 1 : 0, transition: 'opacity 0.35s ease', transitionDelay: open.phase === 'to' ? '0.3s' : '0s' }}
          >
            <ThemedScreen
                key={`${open.index}-${open.scene}`}
                kind={SCENES[open.scene].kind}
                themeId={SCENES[open.scene].themeId}
                fontId={SCENES[open.scene].fontId}
                beat={SCENES[open.scene].beat}
                title={song.title}
                lines={song.lyrics}
                bare
              />
          </div>
        </div>
      )}
    </div>
  );
}
