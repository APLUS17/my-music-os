import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { motion, type PanInfo } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { coverGradient } from './cover';

export interface HomeCard {
  id: string;
  /** Accent the card gradient grades to. */
  accent: string;
  icon: ReactNode;
  title: string;
  subtitle: string;
  /** Label on the pill button. */
  cta: string;
  onOpen: () => void;
}

interface HomeCarouselProps {
  cards: HomeCard[];
  /** Card to bring to the front on first paint. */
  initialIndex?: number;
}

const SWIPE_DISTANCE = 40;
const SWIPE_VELOCITY = 300;

/**
 * Stacked fan: the front card sits centered and the others fan out behind it, tilted
 * and tucked to each side. Swipe (or arrow keys, or tap a card behind) to bring another forward.
 * Text sits on a dark gradient, so it uses literal light colours (themes remap white/black).
 */
export default function HomeCarousel({
  cards,
  initialIndex = 0,
}: HomeCarouselProps) {
  const [active, setActive] = useState(() =>
    Math.min(initialIndex, cards.length - 1),
  );
  const justDragged = useRef(false);
  const dragTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep the front card valid if the number of cards ever shrinks.
  const front = Math.min(active, cards.length - 1);

  useEffect(
    () => () => {
      if (dragTimer.current) clearTimeout(dragTimer.current);
    },
    [],
  );

  const go = (next: number) =>
    setActive(Math.max(0, Math.min(cards.length - 1, next)));

  // A drag ends with a click on whatever is under the finger: ignore it so a swipe never opens a card.
  const onDragStart = () => {
    justDragged.current = true;
  };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (dragTimer.current) clearTimeout(dragTimer.current);
    dragTimer.current = setTimeout(() => {
      justDragged.current = false;
    }, 120);
    if (info.offset.x < -SWIPE_DISTANCE || info.velocity.x < -SWIPE_VELOCITY)
      go(front + 1);
    else if (info.offset.x > SWIPE_DISTANCE || info.velocity.x > SWIPE_VELOCITY)
      go(front - 1);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') go(front + 1);
    if (e.key === 'ArrowLeft') go(front - 1);
  };

  return (
    <div>
      <motion.div
        role="group"
        aria-roledescription="carousel"
        aria-label="Ideas, recent and beats"
        onKeyDown={onKeyDown}
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.25}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        className="relative mx-auto aspect-[10/11] w-[66%]"
      >
        {cards.map((card, i) => {
          const d = i - front;
          const abs = Math.abs(d);
          const isFront = d === 0;
          return (
            <div
              key={card.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${cards.length}: ${card.title}`}
              onClick={() => {
                if (justDragged.current) return;
                if (isFront) card.onOpen();
                else go(i);
              }}
              className="absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[28px] p-5 text-[#f5f5f7] shadow-xl transition-[transform,filter] duration-300 ease-out cursor-pointer"
              style={{
                // The gradient fades through a translucent stop, so sit it on a solid base:
                // cards overlap in the fan and must not show through each other.
                background: coverGradient(card.accent),
                backgroundColor: '#0a0a0b',
                zIndex: 10 - abs,
                transform: `translateX(${d * 30}%) translateY(${abs * 2.5}%) rotate(${d * 6}deg) scale(${1 - abs * 0.06})`,
                filter: `brightness(${1 - abs * 0.3})`,
                transformOrigin: '50% 100%',
              }}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[rgb(255_255_255/0.18)] backdrop-blur-md">
                {card.icon}
              </div>
              <div>
                <p
                  className="text-[26px] leading-tight font-semibold"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {card.title}
                </p>
                <p className="mt-1 text-sm text-[rgb(245_245_247/0.8)]">
                  {card.subtitle}
                </p>
                <button
                  type="button"
                  tabIndex={isFront ? 0 : -1}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isFront) card.onOpen();
                    else go(i);
                  }}
                  className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[rgb(0_0_0/0.4)] px-5 text-sm font-semibold backdrop-blur-md transition-colors hover:bg-[rgb(0_0_0/0.55)] cursor-pointer"
                >
                  {card.cta}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
      </motion.div>
      <div className="mt-3 flex justify-center gap-1.5" aria-hidden="true">
        {cards.map((card, i) => (
          <span
            key={card.id}
            className={`h-1.5 rounded-full transition-all ${
              i === front
                ? 'w-4 bg-[var(--lq-ink)]'
                : 'w-1.5 bg-[rgb(var(--lq-ink-rgb)/0.25)]'
            }`}
          />
        ))}
      </div>
    </div>
  );
}
