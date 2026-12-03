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
const STEP = 25; // pitch between cards on the drum (tall cards fan out too wide at the original 40)
const DRUM = 2.22;
const RING_FIT = 0.47; // ring's outer edge as a share of the stage width
const RING_GAP = 1.0; // 1 = neighbours' inner corners just touch
/* The strip curves away round an arc whose centre sits off to the left, as in the original:
   the front card stays centred and its neighbours swing back left as well as up and down, so
   perspective shears them into the original's leaning strips. BOW is the arc's radius. The
   original measures it in card heights for wide cards; these are tall, so it is measured in card
   widths and set to give the same swing relative to the card (about a quarter of its width). */
const BOW = 2.7; // keeps the swing at about a quarter card width at the shallower 25deg pitch
const LEAN = -12; // deg each card turns into the curve (rotateY) per step off the front
const PERSPECTIVE = 650; // px: deeper than the default lens, so the drum reads as a cylinder
/** Off-front cards shrink and dim so the eye locks on the flat front card. */
const SCALE_1 = 0.82;
const SCALE_2 = 0.65;
const DIM = 0.5;
const TITLE = 0.2;
const CULL = 1.6; // front card plus one either side
const OMEGA = 6.5; // spring stiffness: critically damped, so moves start and land softly

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const rad = (deg: number) => (deg * Math.PI) / 180;
const bowAt = (drumDeg: number, bow: number) => -bow * (1 - Math.cos(rad(drumDeg)));

function place(ringDeg: number, drumDeg: number, ringR: number, drumR: number, bow: number, m: number, lean: number) {
  return (
    `translateX(${m * bowAt(drumDeg, bow)}px)` +
    ` rotateZ(${(1 - m) * ringDeg}deg) translateY(${-(1 - m) * ringR}px)` +
    ` rotateX(${m * drumDeg}deg) translateZ(${m * drumR}px)` +
    // Turn into the curve: the arc's centre is to the left, so cards above and below both face round it.
    ` rotateY(${m * lean}deg)`
  );
}

/** Scale for a card `a` steps off the front: 1, then SCALE_1 at one step, SCALE_2 at two. */
const stepScale = (a: number) => (a <= 1 ? lerp(1, SCALE_1, a) : lerp(SCALE_1, SCALE_2, Math.min(a - 1, 1)));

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
    return { cardW, cardH, ringR, ringScale, drumR: cardH * DRUM, bow: cardW * BOW, depth: PERSPECTIVE, title: cardH * TITLE, hero: w * 0.105, heroRing: w * 0.12 };
  }, [stage, count]);

  // One pass per frame: ease toward the target, then write every transform.
  useEffect(() => {
    if (!stage.h) return;
    let frame = 0;
    let lastT = NaN;
    let last = performance.now();
    let vel = 0;
    const { ringR, ringScale, drumR, bow } = metrics;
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
      if (wheelRef.current) wheelRef.current.style.transform = `translateZ(${-m * drumR}px)`;
      // Vanishing point at the drum's centre (like the original), lifted with it above the heading.
      if (stageRef.current) stageRef.current.style.perspectiveOrigin = `50% calc(50% - ${reserve / 2}px)`;
      for (let i = 0; i < count; i++) {
        // Wrapped offset, so the drum loops and always has cards above and below the front one.
        const d = ((((i - pos) % count) + count + count / 2) % count) - count / 2;
        const card = cardRefs.current[i];
        if (card) {
          const a = Math.abs(d);
          card.style.transform = place(d * (360 / count), d * STEP, ringR, drumR, bow, m, LEAN * Math.min(a, 2));
          card.style.opacity = m > 0.5 && a > CULL ? '0' : String(lerp(1, 1 - DIM * Math.min(a, 1), m));
          card.style.zIndex = String(Math.round(100 - Math.abs(d) * 2));
        }
        const face = card?.firstElementChild as HTMLElement | null;
        if (face) face.style.transform = `scale(${lerp(ringScale, stepScale(Math.abs(d)), m)})`;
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
            className="absolute [backface-visibility:hidden]"
            style={{ width: metrics.cardW, height: metrics.cardH, marginLeft: -metrics.cardW / 2, marginTop: -metrics.cardH / 2 }}
          >
            <span
              className="relative block size-full overflow-hidden rounded-xl shadow-[0_18px_40px_-18px_rgba(0,0,0,0.7)]"
              style={{ background: `linear-gradient(155deg, ${s.from}, ${s.to})` }}
            >
              <span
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
