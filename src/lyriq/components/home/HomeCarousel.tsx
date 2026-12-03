import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import gsap from 'gsap';
import { coverGradient } from './cover';

export interface HomeCard {
  id: string;
  /** Accent the card gradient grades to. */
  accent: string;
  /** Icon shown in the top-left button. */
  icon: ReactNode;
  title: string;
  subtitle: string;
  /** What the top-left button does, for screen readers ("Open ideas"). */
  openLabel: string;
  /** Opens or plays the thing this card stands for. */
  onOpen: () => void;
}

interface HomeCarouselProps {
  cards: HomeCard[];
  /** Card to bring to the front on first paint. */
  initialIndex?: number;
}

const SWIPE_DISTANCE = 40;

/** Where a card sits, given how far (in slots) it is from the front. */
function slotPose(d: number, step: number) {
  const abs = Math.abs(d);
  return {
    x: d * step,
    y: abs * abs * 14,
    rotation: d * 10,
    scale: 1 - abs * 0.08,
    zIndex: 10 - abs,
    brightness: 1 - Math.min(abs, 2) * 0.3,
  };
}

/**
 * Stacked fan driven by GSAP. The front card sits centered, the others fan out behind it,
 * tilted and tucked to each side (the deck wraps, so swiping never runs out).
 * Each card has a top-left button that opens or plays what the card stands for. Tapping a
 * card behind brings it forward; swipe or arrow keys also work.
 * Text sits on a dark gradient, so it uses literal light colours (themes remap white/black).
 */
export default function HomeCarousel({
  cards,
  initialIndex = 0,
}: HomeCarouselProps) {
  const n = cards.length;
  const [front, setFront] = useState(() =>
    Math.max(0, Math.min(initialIndex, n - 1)),
  );
  const frontIdx = Math.min(front, n - 1);

  const stageRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const hasEntered = useRef(false);
  const dragStartX = useRef<number | null>(null);
  const didSwipe = useRef(false);
  const [dims, setDims] = useState({ w: 0 });

  // Card width follows the stage so the fan fits any phone or desktop width.
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setDims({ w: el.clientWidth });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cardW = Math.min(Math.max(dims.w * 0.58, 150), 260);
  const cardH = cardW * 1.2;
  const step = Math.min(cardW * 0.46, dims.w * 0.24);

  const go = useCallback(
    (dir: 1 | -1) => setFront((f) => (((f + dir) % n) + n) % n),
    [n],
  );

  // Position every card. The first run drops them in with a spring; later runs just glide.
  useEffect(() => {
    if (!dims.w || n === 0) return;
    const tweens: gsap.core.Tween[] = [];
    cardRefs.current.slice(0, n).forEach((el, i) => {
      if (!el) return;
      // Shortest signed distance around the deck, so cards wrap instead of flying across.
      let d = i - frontIdx;
      if (d > n / 2) d -= n;
      if (d < -n / 2) d += n;
      const p = slotPose(d, step);
      const target = {
        x: p.x,
        y: p.y,
        rotation: p.rotation,
        scale: p.scale,
        opacity: 1,
        filter: `brightness(${p.brightness})`,
      };
      el.style.zIndex = String(p.zIndex);
      if (!hasEntered.current) {
        gsap.set(el, { x: 0, y: 120, rotation: 0, scale: 0.5, opacity: 0 });
        tweens.push(
          gsap.to(el, {
            ...target,
            duration: 1.1,
            ease: 'elastic.out(1.05,.78)',
            delay: 0.1 + Math.abs(d) * 0.06,
          }),
        );
      } else {
        tweens.push(
          gsap.to(el, { ...target, duration: 0.5, ease: 'power2.out' }),
        );
      }
    });
    hasEntered.current = true;
    return () => {
      tweens.forEach((t) => t.kill());
    };
  }, [frontIdx, n, step, dims.w]);

  const onPointerDown = (e: PointerEvent) => {
    dragStartX.current = e.clientX;
    didSwipe.current = false;
  };
  const onPointerUp = (e: PointerEvent) => {
    if (dragStartX.current === null) return;
    const dx = e.clientX - dragStartX.current;
    dragStartX.current = null;
    if (Math.abs(dx) > SWIPE_DISTANCE) {
      didSwipe.current = true;
      go(dx < 0 ? 1 : -1);
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') go(1);
    if (e.key === 'ArrowLeft') go(-1);
  };

  if (n === 0) return null;

  return (
    <div>
      <div
        ref={stageRef}
        role="group"
        aria-roledescription="carousel"
        aria-label="Ideas, recent and beats"
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          dragStartX.current = null;
        }}
        className="relative mx-auto w-full touch-pan-y select-none overflow-hidden"
        style={{ height: cardH + 40 }}
      >
        {cards.map((card, i) => {
          const isFront = i === frontIdx;
          return (
            <div
              key={card.id}
              ref={(el) => {
                cardRefs.current[i] = el;
              }}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${n}: ${card.title}`}
              onClick={() => {
                if (didSwipe.current) {
                  didSwipe.current = false;
                  return;
                }
                if (isFront) card.onOpen();
                else setFront(i);
              }}
              className="absolute top-2 flex cursor-pointer flex-col justify-between overflow-hidden rounded-[28px] p-4 text-[#f5f5f7] shadow-xl"
              style={{
                left: '50%',
                width: cardW,
                height: cardH,
                marginLeft: -cardW / 2,
                // The gradient fades through a translucent stop, so sit it on a solid base:
                // cards overlap in the fan and must not show through each other.
                background: coverGradient(card.accent),
                backgroundColor: '#0a0a0b',
                transformOrigin: '50% 100%',
                opacity: 0,
              }}
            >
              <button
                type="button"
                aria-label={card.openLabel}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (didSwipe.current) {
                    didSwipe.current = false;
                    return;
                  }
                  card.onOpen();
                }}
                className="flex h-12 w-12 items-center justify-center self-start rounded-2xl bg-[rgb(255_255_255/0.2)] backdrop-blur-md transition-colors hover:bg-[rgb(255_255_255/0.32)] cursor-pointer"
              >
                {card.icon}
              </button>
              <div>
                <p
                  className="text-[24px] leading-tight font-semibold"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {card.title}
                </p>
                <p className="mt-1 text-sm text-[rgb(245_245_247/0.8)]">
                  {card.subtitle}
                </p>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex justify-center gap-1.5" aria-hidden="true">
        {cards.map((card, i) => (
          <span
            key={card.id}
            className={`h-1.5 rounded-full transition-all ${
              i === frontIdx
                ? 'w-4 bg-[var(--lq-ink)]'
                : 'w-1.5 bg-[rgb(var(--lq-ink-rgb)/0.25)]'
            }`}
          />
        ))}
      </div>
    </div>
  );
}
