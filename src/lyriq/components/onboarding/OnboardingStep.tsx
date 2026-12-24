'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';

/**
 * One shell for every onboarding step: back, a progress bar, Skip, a heading, a body,
 * and one pill button (plus an optional secondary text button under it).
 * Colors are theme tokens only, so it follows every ?theme= look.
 */
export default function OnboardingStep({
  stepKey,
  progress,
  onBack,
  onSkip,
  eyebrow,
  title,
  subtitle,
  children,
  primaryLabel,
  onPrimary,
  primaryDisabled,
  secondaryLabel,
  onSecondary,
  hideTopBar,
  dir = 'fwd',
  hero,
  heroFull,
}: {
  /** Changes per step so the body replays its fade-in. */
  stepKey: string;
  /** 0..1 */
  progress: number;
  onBack?: () => void;
  onSkip?: () => void;
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  children?: ReactNode;
  primaryLabel: string;
  onPrimary: () => void;
  primaryDisabled?: boolean;
  secondaryLabel?: string;
  onSecondary?: () => void;
  hideTopBar?: boolean;
  /** Which way the step slides in. */
  dir?: 'fwd' | 'back';
  /** Visual above the heading (Welcome). Takes the free space. */
  hero?: ReactNode;
  /** The hero fills the whole screen behind the heading and buttons (Welcome). */
  heroFull?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  // Tell a full-screen hero how much room the heading and buttons take, so it centers above them.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const head = headRef.current;
    if (!heroFull || !root || !head) return;
    // Everything from the top of the heading to the bottom of the screen.
    const set = () => root.style.setProperty('--lq-reserve', `${Math.round(root.getBoundingClientRect().bottom - head.getBoundingClientRect().top + 8)}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(root);
    ro.observe(head);
    return () => ro.disconnect();
  }, [heroFull]);

  return (
    <div ref={rootRef} className="relative mx-auto flex h-full w-full max-w-md flex-col px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      {!hideTopBar && (
        <div className="flex h-11 shrink-0 items-center gap-2">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="-ml-2 inline-flex h-11 w-11 items-center justify-center rounded-full text-ios-secondary hover:text-ios-text cursor-pointer"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
          ) : (
            <span className="h-11 w-9" aria-hidden />
          )}
          <div
            className="h-1 flex-1 overflow-hidden rounded-full bg-ios-elevated"
            role="progressbar"
            aria-label="Intro progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
          >
            <div className="h-full rounded-full bg-amber-500 transition-[width] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]" style={{ width: `${Math.max(4, progress * 100)}%` }} />
          </div>
          {onSkip ? (
            <button
              type="button"
              onClick={onSkip}
              className="-mr-2 h-11 min-w-[44px] px-2 text-sm font-medium text-ios-secondary hover:text-ios-text cursor-pointer"
            >
              Skip
            </button>
          ) : (
            <span className="h-11 w-9" aria-hidden />
          )}
        </div>
      )}

      {heroFull && hero && (
        <>
          <div className="absolute inset-0">{hero}</div>
          {/* Cards fade out behind the heading and buttons. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-ios-bg from-60% to-transparent"
            style={{ height: 'calc(var(--lq-reserve, 0px) + 56px)' }}
          />
        </>
      )}

      <div key={stepKey} className={`flex min-h-0 flex-1 flex-col ${dir === 'back' ? 'lq-slide-back' : 'lq-slide-fwd'}`}>
        {hero && !heroFull && (
          <div className="relative mt-2 min-h-0 flex-1">
            <div className="absolute inset-0">{hero}</div>
          </div>
        )}
        <div ref={headRef} className={heroFull ? 'relative z-10 mt-auto' : hideTopBar && !hero ? 'mt-auto' : 'mt-6'}>
          {eyebrow && <div className="mb-3">{eyebrow}</div>}
          <h1 data-lq="title" className={heroFull ? 'text-[clamp(52px,16vw,68px)] leading-none font-bold tracking-tight text-ios-text' : 'text-[28px] leading-[1.15] font-semibold tracking-tight text-ios-text'}>
            {title}
          </h1>
          {subtitle && <p className="mt-2 text-[15px] leading-relaxed text-ios-secondary">{subtitle}</p>}
        </div>
        {children && (
          <div className={`min-h-0 overflow-y-auto no-scrollbar ${hideTopBar ? 'mt-4' : 'mt-6 flex-1'}`}>{children}</div>
        )}
      </div>

      <div className="relative z-10 shrink-0 pt-3">
        <button
          type="button"
          onClick={onPrimary}
          disabled={primaryDisabled}
          className="w-full min-h-[52px] rounded-full bg-[var(--lq-accent-strong,var(--lq-accent))] text-[var(--lq-on-accent)] text-[16px] font-semibold active-press cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {primaryLabel}
        </button>
        {secondaryLabel && onSecondary ? (
          <button
            type="button"
            onClick={onSecondary}
            className="mt-1 w-full min-h-[44px] text-[15px] font-medium text-ios-secondary hover:text-ios-text cursor-pointer"
          >
            {secondaryLabel}
          </button>
        ) : null}
      </div>
    </div>
  );
}
