'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import type { SongSession } from '../../types';
import VesperSongCard from './VesperSongCard';

export interface OrbitGalleryProps {
  songs: SongSession[];
  onOpenSession: (id: string) => void;
  onOpenSongMenu: (id: string) => void;
  previewingId?: string | null;
  onTogglePreview?: (id: string) => void;
}

interface OrbitNode {
  /** Base azimuth around the Y axis (radians). */
  theta: number;
  /** Vertical band offset (-1..1) so cards float organically, not in a flat ring. */
  elevation: number;
  /** Subtle radial variance (0.86..1.14) for an unorganized, organic feel. */
  radiusFactor: number;
  /** Slight permanent organic Z tilt (degrees). */
  tiltZ: number;
  /** Bobbing phase offset. */
  phase: number;
}

/** Deterministic string hash so each song always keeps its own organic orbit spot. */
function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededUnit(seed: number, salt: number): number {
  const x = Math.sin(seed * 0.0001 + salt * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const DRAG_THRESHOLD_PX = 8;

/**
 * Unorganized 3D spatial card gallery orbiting a floating 3D LYRIQ centerpiece.
 * Pure GPU-composited transforms (translate3d / scale / rotate3d + opacity),
 * pointer-captured drag with momentum, and reduced-motion awareness.
 */
export default function OrbitGallery({
  songs,
  onOpenSession,
  onOpenSongMenu,
  previewingId = null,
  onTogglePreview,
}: OrbitGalleryProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const centerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [dims, setDims] = useState({ w: 0, h: 0 });
  const [reducedMotion, setReducedMotion] = useState(false);

  // Physics state kept in refs for 60fps zero-re-render animation
  const yawRef = useRef(0);
  const pitchRef = useRef(0.08);
  const velYawRef = useRef(0);
  const velPitchRef = useRef(0);

  // Pointer drag state (single-pointer protected)
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    lastTime: number;
    moved: boolean;
  } | null>(null);
  const suppressTapUntilRef = useRef(0);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setDims({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Build organic, unorganized orbital coordinates for every real song
  const nodes = useMemo<OrbitNode[]>(() => {
    const n = songs.length;
    return songs.map((song, i) => {
      const seed = hashString(song.id);
      // Evenly spread around 360° with slight organic jitter so nothing stacks awkwardly
      const baseTheta =
        n <= 1
          ? 0
          : (i / n) * Math.PI * 2 + (seededUnit(seed, 1) - 0.5) * (Math.PI / Math.max(3, n));
      // Organic vertical scatter across upper & lower hemispheres
      const band = n <= 1 ? -0.05 : Math.sin(i * GOLDEN_ANGLE + seededUnit(seed, 2) * 1.4);
      const radiusFactor = n <= 1 ? 0.68 : 0.88 + seededUnit(seed, 3) * 0.26;
      const tiltZ = (seededUnit(seed, 4) - 0.5) * 9;
      const phase = seededUnit(seed, 5) * Math.PI * 2;
      return {
        theta: baseTheta,
        elevation: band,
        radiusFactor,
        tiltZ,
        phase,
      };
    });
  }, [songs]);

  const isDragging = useCallback(() => performance.now() < suppressTapUntilRef.current, []);

  // 60fps GPU-composited 3D projection loop
  useEffect(() => {
    if (!dims.w || !dims.h) return;

    let rafId = 0;
    let last = performance.now();

    const rx = Math.min(dims.w * 0.38, 300);
    const ry = Math.min(dims.h * 0.24, 170);
    const rz = Math.min(dims.w * 0.42, 320);

    const frame = (now: number) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(frame);

      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      const dragging = dragRef.current !== null;
      if (!dragging) {
        // Gentle ambient orbital drift unless reduced motion is requested
        const idleDrift = reducedMotion ? 0 : 0.085;
        yawRef.current += (velYawRef.current + idleDrift) * dt;
        pitchRef.current += velPitchRef.current * dt;

        // Exponential damping for momentum
        const decay = Math.exp(-4.2 * dt);
        velYawRef.current *= decay;
        velPitchRef.current *= decay;

        // Softly settle pitch back toward a pleasant slight angle
        pitchRef.current += (0.06 - pitchRef.current) * Math.min(1, dt * 1.4);
      }

      // Clamp pitch so the constellation never flips upside down
      pitchRef.current = Math.max(-0.48, Math.min(0.48, pitchRef.current));

      const yaw = yawRef.current;
      const pitch = pitchRef.current;
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);

      // Float the 3D LYRIQ centerpiece gently with subtle inverse parallax
      if (centerRef.current) {
        const floatY = reducedMotion ? 0 : Math.sin(now * 0.0014) * 5;
        const rotY = Math.sin(yaw * 0.7) * 14;
        const rotX = -pitch * 28;
        centerRef.current.style.transform = `translate3d(-50%, calc(-50% + ${floatY.toFixed(2)}px), 0) perspective(900px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
      }

      const t = now * 0.001;
      for (let i = 0; i < nodes.length; i++) {
        const el = cardRefs.current[i];
        if (!el) continue;
        const node = nodes[i];
        const angle = node.theta + yaw;

        const rX = rx * node.radiusFactor;
        const rZ = rz * node.radiusFactor;
        const x0 = Math.sin(angle) * rX;
        const z0 = Math.cos(angle) * rZ;
        const bob = reducedMotion ? 0 : Math.sin(t * 0.9 + node.phase) * 5;
        const y0 = node.elevation * ry + bob;

        // Rotate around X axis by pitch
        const y = y0 * cosP - z0 * sinP;
        const z = y0 * sinP + z0 * cosP;

        // Normalize depth (-1 back .. +1 front)
        const depthNorm = Math.max(-1, Math.min(1, z / Math.max(1, rz * 1.15)));
        const scale = 0.66 + (depthNorm + 1) * 0.2; // 0.66 in back -> 1.06 in front
        const opacity = 0.28 + (depthNorm + 1) * 0.36; // 0.28 in back -> 1.0 in front
        const cardRotY = (x0 / Math.max(1, rx)) * 16;
        const cardRotX = -(y / Math.max(1, ry)) * 7;

        // Center LYRIQ lives at zIndex 20; cards behind go 1..19, cards in front go 21..45
        const zIndex = z >= 0 ? 21 + Math.round(depthNorm * 24) : 1 + Math.round((depthNorm + 1) * 18);

        el.style.transform = `translate3d(calc(-50% + ${x0.toFixed(1)}px), calc(-50% + ${y.toFixed(1)}px), 0) scale(${scale.toFixed(3)}) perspective(1000px) rotateX(${cardRotX.toFixed(2)}deg) rotateY(${cardRotY.toFixed(2)}deg) rotateZ(${node.tiltZ.toFixed(2)}deg)`;
        el.style.opacity = opacity.toFixed(3);
        el.style.zIndex = String(zIndex);
      }
    };

    const onVisibility = () => {
      if (!document.hidden && !rafId) {
        last = performance.now();
        rafId = requestAnimationFrame(frame);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    rafId = requestAnimationFrame(frame);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      cancelAnimationFrame(rafId);
    };
  }, [dims.w, dims.h, nodes, reducedMotion]);

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current !== null) return; // Multi-touch protection
    if ((e.target as HTMLElement).closest('button')) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    velYawRef.current = 0;
    velPitchRef.current = 0;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: performance.now(),
      moved: false,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const now = performance.now();
    const dt = Math.max(8, now - d.lastTime) / 1000;
    const dx = e.clientX - d.lastX;
    const dy = e.clientY - d.lastY;

    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > DRAG_THRESHOLD_PX) {
      d.moved = true;
    }

    const sensitivityX = 0.0068;
    const sensitivityY = 0.0045;
    yawRef.current += dx * sensitivityX;
    pitchRef.current = Math.max(-0.48, Math.min(0.48, pitchRef.current + dy * sensitivityY));

    // Track instantaneous angular velocity for momentum on release
    velYawRef.current = Math.max(-5.5, Math.min(5.5, (dx * sensitivityX) / dt));
    velPitchRef.current = Math.max(-3.0, Math.min(3.0, (dy * sensitivityY) / dt));

    d.lastX = e.clientX;
    d.lastY = e.clientY;
    d.lastTime = now;
  };

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (d.moved) {
      suppressTapUntilRef.current = performance.now() + 180;
    }
    dragRef.current = null;
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      velYawRef.current = -2.2;
    } else if (e.key === 'ArrowLeft') {
      velYawRef.current = 2.2;
    }
  };

  return (
    <div
      ref={stageRef}
      tabIndex={0}
      role="region"
      aria-label="3D song orbit gallery. Drag to spin around LYRIQ, tap any card to open."
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onWheel={(e) => {
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        velYawRef.current = Math.max(-4.5, Math.min(4.5, velYawRef.current - delta * 0.0045));
      }}
      onKeyDown={handleKeyDown}
      className="relative h-full w-full overflow-hidden touch-none select-none outline-none cursor-grab active:cursor-grabbing"
    >
      {/* Vesper dark liquid-silk ambient backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 60% at 22% 18%, rgba(72, 108, 178, 0.24) 0%, transparent 62%), radial-gradient(ellipse 75% 55% at 82% 84%, rgba(62, 96, 165, 0.2) 0%, transparent 60%), radial-gradient(circle at 50% 50%, rgba(16, 22, 38, 0.72) 0%, #03050a 78%)',
        }}
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-55"
      >
        <defs>
          <linearGradient id="vesper-silk-1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(205, 224, 255, 0.28)" />
            <stop offset="50%" stopColor="rgba(78, 110, 172, 0.06)" />
            <stop offset="100%" stopColor="rgba(205, 224, 255, 0.16)" />
          </linearGradient>
          <linearGradient id="vesper-silk-2" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(180, 206, 252, 0.2)" />
            <stop offset="55%" stopColor="rgba(48, 72, 124, 0.04)" />
            <stop offset="100%" stopColor="rgba(215, 232, 255, 0.24)" />
          </linearGradient>
        </defs>
        <path
          d="M -120 260 C 180 60, 460 340, 1120 120 L 1120 280 C 520 460, 220 210, -120 410 Z"
          fill="url(#vesper-silk-1)"
        />
        <path
          d="M -100 840 C 260 660, 620 920, 1120 680 L 1120 820 C 660 1040, 280 790, -100 960 Z"
          fill="url(#vesper-silk-2)"
        />
      </svg>

      {/* Floating 3D LYRIQ centerpiece (zIndex 20 so orbiting cards pass in front & behind it) */}
      <div
        ref={centerRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 z-20 flex flex-col items-center justify-center"
        style={{
          transform: 'translate3d(-50%, -50%, 0)',
          transformStyle: 'preserve-3d',
        }}
      >
        {/* Soft core halo behind the 3D wordmark */}
        <div
          className="absolute h-36 w-56 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(164, 198, 255, 0.22) 0%, rgba(74, 112, 186, 0.08) 48%, transparent 74%)',
            transform: 'translateZ(-30px)',
          }}
        />
        {/* Extruded 3D LYRIQ typography */}
        <div className="relative" style={{ transformStyle: 'preserve-3d' }}>
          {[5, 4, 3, 2, 1].map((layer) => (
            <span
              key={layer}
              className="absolute inset-0 block text-[42px] sm:text-[56px] font-semibold tracking-[0.26em] text-[#7c94c2]/22"
              style={{
                fontFamily: 'var(--font-display)',
                transform: `translateZ(${-layer * 2.5}px) translateY(${layer * 0.7}px)`,
              }}
            >
              LYRIQ
            </span>
          ))}
          <span
            className="relative block text-[42px] sm:text-[56px] font-semibold tracking-[0.26em] text-[#f4f7ff]"
            style={{
              fontFamily: 'var(--font-display)',
              textShadow:
                '0 1px 0 rgba(255,255,255,0.45), 0 12px 32px rgba(10, 18, 36, 0.85), 0 0 28px rgba(165, 200, 255, 0.28)',
              transform: 'translateZ(2px)',
            }}
          >
            LYRIQ
          </span>
        </div>
        {songs.length === 0 ? (
          <p className="mt-4 max-w-[240px] text-center text-[13px] leading-relaxed text-[#a8b6d1]">
            Your songs, melodies, and beats orbit here. Tap Start below.
          </p>
        ) : null}
      </div>

      {/* Unorganized 3D orbiting song cards */}
      {songs.map((song, i) => (
        <div
          key={song.id}
          ref={(el) => {
            cardRefs.current[i] = el;
          }}
          className="absolute top-1/2 left-1/2"
          style={{
            transform: 'translate3d(-50%, -50%, 0) scale(0.85)',
            opacity: 0,
            transformStyle: 'preserve-3d',
          }}
        >
          <VesperSongCard
            song={song}
            onOpen={onOpenSession}
            onMenu={onOpenSongMenu}
            isPreviewing={previewingId === song.id}
            onTogglePreview={onTogglePreview}
            isDragging={isDragging}
          />
        </div>
      ))}
    </div>
  );
}
