import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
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
  /** Card to centre on first paint. */
  initialIndex?: number;
}

/**
 * Centered card with its neighbours peeking in from the sides. Plain CSS scroll-snap,
 * so swiping is native and there is no gesture code to get wrong on iOS.
 * Text sits on a dark gradient, so it uses literal light colours (themes remap white/black).
 */
export default function HomeCarousel({ cards, initialIndex = 0 }: HomeCarouselProps) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(initialIndex);

  const stepOf = (el: HTMLDivElement): number => {
    const first = el.children[0] as HTMLElement | undefined;
    const second = el.children[1] as HTMLElement | undefined;
    if (!first) return 1;
    return second ? second.offsetLeft - first.offsetLeft : first.offsetWidth;
  };

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || initialIndex <= 0) return;
    el.scrollLeft = stepOf(el) * initialIndex;
    // Only on first paint: later re-renders must not yank the user's swipe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const idx = Math.round(el.scrollLeft / stepOf(el));
        setActive(Math.max(0, Math.min(cards.length - 1, idx)));
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('scroll', onScroll);
    };
  }, [cards.length]);

  const goTo = (i: number) => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTo({ left: stepOf(el) * i, behavior: 'smooth' });
  };

  return (
    <div>
      <div
        ref={scroller}
        role="group"
        aria-roledescription="carousel"
        aria-label="Ideas, recent and beats"
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto px-[16%] py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {cards.map((card, i) => (
          <div
            key={card.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${cards.length}: ${card.title}`}
            onClick={() => (i === active ? card.onOpen() : goTo(i))}
            className="relative flex aspect-[10/11] w-full shrink-0 basis-[100%] snap-center flex-col justify-between overflow-hidden rounded-[28px] p-5 text-[#f5f5f7] shadow-lg transition-[transform,opacity] duration-300 cursor-pointer"
            style={{
              background: coverGradient(card.accent),
              transform: i === active ? 'scale(1)' : 'scale(0.92)',
              opacity: i === active ? 1 : 0.7,
            }}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[rgb(255_255_255/0.18)] backdrop-blur-md">
              {card.icon}
            </div>
            <div>
              <p
                className="text-[28px] leading-tight font-semibold"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {card.title}
              </p>
              <p className="mt-1 text-sm text-[rgb(245_245_247/0.8)]">{card.subtitle}</p>
              <button
                type="button"
                tabIndex={i === active ? 0 : -1}
                onClick={(e) => {
                  e.stopPropagation();
                  card.onOpen();
                }}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[rgb(0_0_0/0.4)] px-5 text-sm font-semibold backdrop-blur-md transition-colors hover:bg-[rgb(0_0_0/0.55)] cursor-pointer"
              >
                {card.cta}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-center gap-1.5" aria-hidden="true">
        {cards.map((card, i) => (
          <span
            key={card.id}
            className={`h-1.5 rounded-full transition-all ${
              i === active
                ? 'w-4 bg-[var(--lq-ink)]'
                : 'w-1.5 bg-[rgb(var(--lq-ink-rgb)/0.25)]'
            }`}
          />
        ))}
      </div>
    </div>
  );
}
