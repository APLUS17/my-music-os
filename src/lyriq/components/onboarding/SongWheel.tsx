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
 * item), read by a single rAF pass. The cards are drawn in WebGL (Three.js, loaded on demand):
 * each is a subdivided plane whose vertices bend along the drum's arc, placed with the same
 * transform chain the CSS version used, through a camera that matches a CSS perspective.
 * A timeline moves `target` instead of wheel/drag input, so there is no input; the wheel is
 * decorative (aria-hidden). Reduced motion shows the still ring only.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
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
/* Each card is a WebGL plane (24 x 24 segments) whose vertices bend along the drum's arc: top and
   bottom fall back, the middle comes forward, like a card wrapped on the wheel. The bend is
   strongest on the front card and eases off with distance, so the side cards stay clean tilts.
   BEND is the depth of the bow as a share of the card height (negative bows it the other way). */
const BEND = 0.11;
const SEGMENTS = 24;
const EDGE_SHADE = 0.3; // how much the bent-back edges darken, so the curve reads
const CULL = 1.6; // front card plus one either side
const OMEGA = 6.5; // spring stiffness: critically damped, so moves start and land softly

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const rad = (deg: number) => (deg * Math.PI) / 180;
/** Sideways shift of a card on the drum: 0 at the front, -shift at one step either side (same both ways). */
const arcX = (drumDeg: number, shift: number) => (-shift * (1 - Math.cos(rad(drumDeg)))) / (1 - Math.cos(rad(STEP)));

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

/** Draws one song's cover (rounded gradient + title) for its texture, at `scale` px per CSS px. */
function drawCover(song: Song, w: number, h: number, scale: number, font: string) {
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w * scale));
  c.height = Math.max(2, Math.round(h * scale));
  const g = c.getContext('2d');
  if (!g) return c;
  g.scale(scale, scale);
  // CSS linear-gradient(155deg): the line runs through the centre, long enough to reach the corners.
  const a = rad(155);
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  const grad = g.createLinearGradient(w / 2 - dx * half, h / 2 - dy * half, w / 2 + dx * half, h / 2 + dy * half);
  grad.addColorStop(0, song.from);
  grad.addColorStop(1, song.to);
  g.fillStyle = grad;
  g.beginPath();
  g.roundRect(0, 0, w, h, 12);
  g.fill();
  g.font = `700 11px ${font}`;
  g.fillStyle = '#fff';
  g.shadowColor = 'rgba(0,0,0,0.35)';
  g.shadowBlur = 8 * scale;
  g.shadowOffsetY = 1 * scale;
  g.textBaseline = 'alphabetic';
  g.fillText(song.title, 12, h - 12, w - 24);
  return c;
}

export default function SongWheel({ bend = BEND }: { bend?: number }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const fromRect = useRef<Rect>({ top: 0, left: 0, right: 0, bottom: 0 });

  const turn = useRef(0);
  const target = useRef(0);
  const vel = useRef(0);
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
    return { cardW, cardH, ringR, ringScale, drumR: cardH * DRUM, shift: w * FRONT_X, depth: cardH * LENS, title: cardH * TITLE, hero: w * 0.105 };
  }, [stage, count]);

  // The WebGL scene and the one pass per frame: ease toward the target, place every card, render.
  useEffect(() => {
    const host = stageRef.current;
    if (!host || !stage.h || !metrics.cardW) return;
    let dead = false;
    let cleanup = () => {};

    (async () => {
      // The wheel is decoration and Three.js is ~700 KB. Let the heading and buttons paint first,
      // and skip the 3D scene on Data Saver or a very slow connection (the buttons still work).
      const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
      if (conn?.saveData || conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g') return;
      await new Promise<void>(resolve => {
        const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
        if (ric) ric(() => resolve(), { timeout: 1500 });
        else window.setTimeout(resolve, 600);
      });
      if (dead) return;
      const THREE = await import('three');
      if (dead) return;
      const { w, h: H, reserve } = stage;
      const { cardW, cardH, ringR, ringScale, drumR, shift, depth } = metrics;

      let renderer: import('three').WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      } catch {
        return; // no WebGL: the heading and buttons still work, the wheel just stays empty
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, H, false);
      renderer.setClearColor(0x000000, 0);
      const canvas = renderer.domElement;
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
      host.prepend(canvas);

      // A camera that matches CSS `perspective: depth` with the origin at the wheel's centre:
      // world units are CSS px, y up, the origin sits at the vanishing point.
      const cx = w / 2;
      const cy = (H - reserve) / 2;
      const near = 1;
      const far = depth * 20;
      const camera = new THREE.PerspectiveCamera();
      camera.position.set(0, 0, depth);
      camera.projectionMatrix.makePerspective((-cx * near) / depth, ((w - cx) * near) / depth, (cy * near) / depth, (-(H - cy) * near) / depth, near, far);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

      const scene = new THREE.Scene();
      const font = getComputedStyle(host).fontFamily || 'sans-serif';
      const texScale = Math.min(window.devicePixelRatio || 1, 2) * 1.5;
      const cards = SONGS.map(song => {
        const geometry = new THREE.PlaneGeometry(cardW, cardH, SEGMENTS, SEGMENTS);
        const base = Float32Array.from(geometry.attributes.position.array as Float32Array);
        const colors = new Float32Array((base.length / 3) * 3).fill(1);
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        const texture = new THREE.CanvasTexture(drawCover(song, cardW, cardH, texScale, font));
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        texture.generateMipmaps = false; // the card is never drawn much smaller than its texture: keep the title crisp
        texture.minFilter = THREE.LinearFilter;
        const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, vertexColors: true, side: THREE.FrontSide });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.matrixAutoUpdate = false;
        scene.add(mesh);
        return { mesh, geometry, material, texture, base, colors, bent: NaN };
      });

      /** Bend a card's vertices along a vertical arc: z = amount * (1 - v^2), v = y / half height. */
      const applyCardCurve = (card: (typeof cards)[number], amount: number) => {
        if (Math.abs(amount - card.bent) < 0.05) return;
        card.bent = amount;
        const pos = card.geometry.attributes.position;
        const arr = pos.array as Float32Array;
        const halfH = cardH / 2;
        const strength = bend ? Math.min(1, Math.abs(amount) / Math.abs(bend * cardH)) : 0;
        for (let j = 0; j < arr.length; j += 3) {
          const v = card.base[j + 1] / halfH;
          arr[j + 2] = amount * (1 - v * v);
          // Darken the edges that fall away, so the bend reads without real lights.
          const shade = 1 - EDGE_SHADE * strength * v * v;
          card.colors[j] = card.colors[j + 1] = card.colors[j + 2] = shade;
        }
        pos.needsUpdate = true;
        card.geometry.attributes.color.needsUpdate = true;
        card.geometry.computeVertexNormals();
        card.geometry.computeBoundingSphere();
      };

      // The CSS transform chain, as matrices (CSS is y-down; flip into three's y-up at the end).
      const flip = new THREE.Matrix4().makeScale(1, -1, 1);
      const M = new THREE.Matrix4();
      const tmp = new THREE.Matrix4();
      const mul = (m: import('three').Matrix4) => M.multiply(m);

      let frame = 0;
      let last = performance.now();
      let lastT = NaN;
      const draw = (now: number) => {
        frame = requestAnimationFrame(draw);
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        // Critically damped spring toward the target: frame-rate independent, no hard starts.
        const gap = target.current - turn.current;
        if (Math.abs(gap) < 0.0004 && Math.abs(vel.current) < 0.002) {
          turn.current = target.current;
          vel.current = 0;
        } else {
          vel.current += (OMEGA * OMEGA * gap - 2 * OMEGA * vel.current) * dt;
          turn.current += vel.current * dt;
        }
        const t = turn.current;
        if (t === lastT) return;
        lastT = t;
        const m = clamp(t, 0, 1);
        const pos = Math.max(0, t - 1);
        for (let i = 0; i < count; i++) {
          // Wrapped offset, so the drum loops and always has cards above and below the front one.
          const d = ((((i - pos) % count) + count + count / 2) % count) - count / 2;
          const dist = Math.abs(d);
          const card = cards[i];
          const opacity = m > 0.5 && dist > CULL ? 0 : lerp(1, drumAlpha(dist), m);
          card.mesh.visible = opacity > 0.01;
          if (!card.mesh.visible) continue;
          card.material.opacity = opacity;
          card.mesh.renderOrder = Math.round(100 - dist * 2);
          const drumDeg = d * STEP;
          const s = lerp(ringScale, drumScale(dist), m);
          M.makeTranslation(m * shift, 0, -m * drumR); // the wheel
          mul(tmp.makeTranslation(m * arcX(drumDeg, shift), 0, 0));
          mul(tmp.makeRotationZ(rad((1 - m) * d * (360 / count))));
          mul(tmp.makeTranslation(0, -(1 - m) * ringR, 0));
          mul(tmp.makeRotationX(rad(m * drumDeg)));
          mul(tmp.makeTranslation(0, 0, m * drumR));
          mul(tmp.makeRotationX(rad(m * clamp(d, -1, 1) * TILT)));
          mul(tmp.makeScale(s, s, s));
          card.mesh.matrix.copy(flip).multiply(M).multiply(flip);
          card.mesh.matrixWorldNeedsUpdate = true;
          // Bend: strongest on the front card, easing off as it moves away.
          applyCardCurve(card, m * clamp(1 - dist * 0.75, 0, 1) * bend * cardH);
        }
        if (titleRef.current) titleRef.current.style.opacity = String(m);
        renderer.render(scene, camera);
      };
      frame = requestAnimationFrame(draw);

      cleanup = () => {
        cancelAnimationFrame(frame);
        cards.forEach(c => {
          c.geometry.dispose();
          c.material.dispose();
          c.texture.dispose();
        });
        renderer.dispose();
        renderer.forceContextLoss();
        canvas.remove();
      };
      if (dead) cleanup();
    })();

    return () => {
      dead = true;
      cleanup();
    };
  }, [metrics, stage, count, bend]);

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
      // The front card sits flat at the wheel's centre, nudged right: open from exactly there.
      const left = stage.w / 2 + metrics.shift - metrics.cardW / 2;
      const top = (stage.h - stage.reserve) / 2 - metrics.cardH / 2;
      fromRect.current = { top, left, right: stage.w - left - metrics.cardW, bottom: stage.h - stage.reserve - top - metrics.cardH };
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
        vel.current = 0;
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
  }, [reduced, stage, metrics, count]);

  const r = fromRect.current;
  const collapsed = `inset(${r.top}px ${r.right}px ${r.bottom}px ${r.left}px round 10px)`;
  const song = open ? SONGS[open.index] : null;

  return (
    <div
      ref={stageRef}
      aria-hidden
      className="relative h-full w-full select-none overflow-hidden"
      style={{ opacity: faded ? 0 : 1, transition: 'opacity 0.5s ease' }}
    >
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
