"use client"

// A full-bleed editorial hero driven by a filmstrip.
//
// Every card shares one top edge. The focused card unfurls to full height while
// its neighbours stay clipped to half, so the strip reads as a row of cropped
// heads with one complete portrait standing in the middle of it. Changing the
// focus re-grades the whole background to that image.
//
// Geometry is measured, never hard-coded: one ResizeObserver reads the stage and
// every size below is a ratio of it, so the same component is pixel-identical in
// a 600px preview box and on a 4K display.
//
// LYRIQ changes to the original (crafterui "hero-carousel"):
// - `onActivate`: tapping the focused card (or Enter) opens it.
// - `actions`: a slot bottom-right, level with the position rail.
// - Safe-area insets on the top bar and rail (iPhone notch / home bar).
// - Theme-aware: stage colour, accent rail, fonts come from the app's CSS tokens
//   (--lq-bg, --lq-accent, --font-display, --font-mono) with neutral fallbacks.
//   Text stays light on purpose: it always sits on a darkened photo.
// - A drag that ends over a card no longer counts as a tap on it.
// - If an image fails to load, it falls back to a gradient made from the accent.
import * as React from "react"
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
} from "framer-motion"
import { ArrowUpLeft, Menu } from "lucide-react"

import { cn } from "@/lib/utils"

export interface HeroCarouselItem {
  /** Stable key; falls back to the index. @default undefined */
  id?: string | number
  /** Headline for the active slide. Newlines become separate reveal lines. */
  title: string
  /** Image URL, used both in the card and as the graded background. */
  image: string
  /** Byline printed beside the headline, e.g. "BY AURELIA STUDIO." @default undefined */
  credit?: string
  /** Right-aligned facts, e.g. ["SAT NOV 15", "5-10 PM", "MIAMI"]. @default undefined */
  meta?: string[]
  /**
   * CSS colour the background is graded to. The photo keeps its luminance and
   * takes this hue, which is what makes the backdrop swing on every change.
   * @default "#8a8a8a"
   */
  accent?: string
}

export interface HeroCarouselProps {
  /** Slides, in strip order. */
  items: HeroCarouselItem[]
  /** Focused slide when controlled. Leave unset for internal state. @default undefined */
  index?: number
  /** Focused slide on mount when uncontrolled. @default 0 */
  defaultIndex?: number
  /** Fires on every focus change, from any input. @default undefined */
  onIndexChange?: (index: number) => void
  /** Fires when the focused card is tapped again, or Enter is pressed. @default undefined */
  onActivate?: (index: number) => void
  /**
   * Fixed wallpaper behind every slide. When set, the backdrop shows this
   * image (still graded to the focused slide's accent) instead of the
   * focused card's photo. @default undefined
   */
  backgroundImage?: string
  /** Wordmark in the middle of the top bar. @default undefined */
  brand?: React.ReactNode
  /** Renders the "Back" control when provided. @default undefined */
  onBack?: () => void
  /** Text of the back control. @default "Back" */
  backLabel?: string
  /** Renders the "Menu" control when provided. @default undefined */
  onMenu?: () => void
  /** Text of the menu control. @default "Menu" */
  menuLabel?: string
  /** Content placed bottom-right, level with the position rail. @default undefined */
  actions?: React.ReactNode
  /** Accessible name of the carousel. @default "Featured" */
  label?: string
  /** Advance on a timer. Pauses on hover, drag and focus. @default false */
  autoplay?: boolean
  /** Milliseconds between autoplay steps. @default 4000 */
  autoplayDelay?: number
  /** Extra classes for the stage. @default undefined */
  className?: string
}

/* Ratios lifted from the reference layout, all relative to the stage box. */
const CARD_H = 0.264 // active card height ÷ stage height
const CARD_AR = 0.75 // active card is 3:4
const GAP = 0.038 // gap ÷ card width
const STRIP_TOP = 0.5 // strip's shared top edge, down the stage
const TITLE = 0.067 // headline cap size ÷ stage height
const LABEL = 0.0103 // small mono label ÷ stage height
const PAD = 0.017 // page gutter ÷ stage width
const RAIL = 0.2 // progress rail width ÷ stage width

/** Wheel distance that commits to a step, and the lockout after one. */
const WHEEL_THRESHOLD = 60
const WHEEL_COOLDOWN = 420
/** A click this soon after a drag ends is the drag's own release, not a tap. */
const DRAG_CLICK_GUARD_MS = 250

/* Light ink for type over the graded photo. Literal on purpose: themes remap
   Tailwind's white/black, and this text always sits on a dark image. */
const INK = "#f5f5f7"
const ACCENT = "var(--lq-accent, #ffffff)"

/* Film grain, as a self-contained SVG so the component carries no assets. */
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")"

const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n))

/** A soft two-stop gradient in the slide's accent, used when its image fails. */
export function gradientImage(accent = "#8a8a8a"): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='600' height='800'><defs><radialGradient id='g' cx='30%' cy='25%' r='90%'><stop offset='0' stop-color='${accent}'/><stop offset='1' stop-color='#050505'/></radialGradient></defs><rect width='600' height='800' fill='url(#g)'/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

function useFallbackSrc(accent: string) {
  return React.useCallback(
    (e: React.SyntheticEvent<HTMLImageElement>) => {
      const img = e.currentTarget
      if (img.dataset.fallback) return
      img.dataset.fallback = "1"
      img.src = gradientImage(accent)
    },
    [accent]
  )
}

export function HeroCarousel({
  items,
  index: controlled,
  defaultIndex = 0,
  onIndexChange,
  onActivate,
  backgroundImage,
  brand,
  onBack,
  backLabel = "Back",
  onMenu,
  menuLabel = "Menu",
  actions,
  label: ariaLabel = "Featured",
  autoplay = false,
  autoplayDelay = 4000,
  className,
}: HeroCarouselProps) {
  const stageRef = React.useRef<HTMLDivElement>(null)
  const [box, setBox] = React.useState({ w: 0, h: 0 })
  const [uncontrolled, setUncontrolled] = React.useState(defaultIndex)
  const [dragging, setDragging] = React.useState(false)
  const [paused, setPaused] = React.useState(false)
  const lastDragEnd = React.useRef(0)
  const reduced = useReducedMotion()

  const last = items.length - 1
  const index = clamp(controlled ?? uncontrolled, 0, Math.max(0, last))

  const go = React.useCallback(
    (next: number) => {
      const clamped = clamp(next, 0, Math.max(0, last))
      if (controlled === undefined) setUncontrolled(clamped)
      if (clamped !== index) onIndexChange?.(clamped)
    },
    [controlled, index, last, onIndexChange]
  )

  // One observer feeds every measurement below.
  React.useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const read = () => setBox({ w: stage.clientWidth, h: stage.clientHeight })
    read()
    const ro = new ResizeObserver(read)
    ro.observe(stage)
    return () => ro.disconnect()
  }, [])

  const fullH = clamp(box.h * CARD_H, 96, 360)
  const halfH = fullH / 2
  const cardW = fullH * CARD_AR
  const gap = Math.max(4, Math.round(cardW * GAP))
  const step = cardW + gap
  const pad = Math.max(16, Math.round(box.w * PAD))
  // Phones are short: keep the mono labels readable there.
  const label = Math.max(10, Math.round(box.h * LABEL))

  // Centre the focused card: the track slides, the card never moves itself.
  const xFor = React.useCallback(
    (i: number) => box.w / 2 - (i * step + cardW / 2),
    [box.w, step, cardW]
  )
  const x = useMotionValue(0)
  const target = xFor(index)

  const swing = reduced
    ? { duration: 0 }
    : { duration: 0.7, ease: "easeOut" as const }
  const spring = reduced
    ? { duration: 0 }
    : { type: "spring" as const, stiffness: 260, damping: 34, mass: 0.9 }

  // The track is driven by a motion value rather than an `animate` prop so a
  // drag that starts mid-spring reads the real position, not where the spring
  // was headed - otherwise the release snaps a card off.
  React.useEffect(() => {
    if (dragging) return
    const run = animate(x, target, spring)
    return () => run.stop()
    // `spring` is a literal, so `reduced` (all it derives from) stands in for it.
  }, [target, dragging, reduced, x]) // eslint-disable-line react-hooks/exhaustive-deps

  // Wheel and trackpad. Both axes step the strip.
  React.useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    let acc = 0
    let until = 0

    const onWheel = (e: WheelEvent) => {
      // Trackpads report the dominant axis; take whichever is stronger.
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      // Scroll chaining: once the strip is against an end, hand the gesture
      // back to the page. Without this a full-height carousel is a scroll trap
      // with no way past it.
      const stuck = (delta > 0 && index === last) || (delta < 0 && index === 0)
      if (stuck) {
        acc = 0
        return
      }
      e.preventDefault()
      const now = e.timeStamp
      if (now < until) return
      acc += delta
      if (Math.abs(acc) < WHEEL_THRESHOLD) return
      go(index + Math.sign(acc))
      acc = 0
      until = now + WHEEL_COOLDOWN
    }

    stage.addEventListener("wheel", onWheel, { passive: false })
    return () => stage.removeEventListener("wheel", onWheel)
  }, [go, index, last])

  React.useEffect(() => {
    if (!autoplay || paused || dragging || items.length < 2) return
    const id = window.setTimeout(
      () => go(index === last ? 0 : index + 1),
      autoplayDelay
    )
    return () => window.clearTimeout(id)
  }, [autoplay, autoplayDelay, dragging, go, index, items.length, last, paused])

  const active = items[index]
  const accent = active?.accent ?? "#8a8a8a"
  const onBgError = useFallbackSrc(accent)
  if (!active) return null

  const lines = active.title.split("\n")
  const topInset = `calc(${Math.max(16, box.h * 0.029)}px + env(safe-area-inset-top, 0px))`
  const bottomInset = `calc(${Math.max(14, box.h * 0.022)}px + env(safe-area-inset-bottom, 0px))`

  return (
    <div
      ref={stageRef}
      tabIndex={0}
      role="group"
      aria-roledescription="carousel"
      aria-label={ariaLabel}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return
        if (e.key === "Enter" || e.key === " ") {
          if (!onActivate) return
          e.preventDefault()
          onActivate(index)
          return
        }
        const keys: Record<string, number> = {
          ArrowLeft: index - 1,
          ArrowRight: index + 1,
          Home: 0,
          End: last,
        }
        if (!(e.key in keys)) return
        e.preventDefault()
        go(keys[e.key]!)
      }}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={cn(
        "relative h-full min-h-[24rem] w-full overflow-hidden select-none",
        "outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--lq-accent,#fff)]",
        className
      )}
      style={{ backgroundColor: "var(--lq-bg, #000)", color: INK }}
    >
      {/* ── Background: the focused photo, blown up and re-hued to its accent ── */}
      <AnimatePresence initial={false}>
        <motion.div
          key={`${active.id ?? index}`}
          className="absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={swing}
        >
          <motion.img
            src={backgroundImage ?? active.image}
            alt=""
            aria-hidden
            draggable={false}
            onError={onBgError}
            className="absolute inset-0 h-full w-full object-cover"
            initial={{ scale: reduced ? 1.28 : 1.42 }}
            animate={{ scale: 1.28 }}
            transition={reduced ? { duration: 0 } : { duration: 6, ease: "linear" }}
          />
          {/* Keep the photo's luminance, take the accent's hue. */}
          <div
            className="absolute inset-0"
            style={{ backgroundColor: accent, mixBlendMode: "color" }}
          />
          <div
            className="absolute inset-0 opacity-55"
            style={{ backgroundColor: accent, mixBlendMode: "multiply" }}
          />
        </motion.div>
      </AnimatePresence>

      {/* Legibility wash + grain, above the swap so they never flicker. */}
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(to bottom, rgb(0 0 0 / 0.45), rgb(0 0 0 / 0.05) 50%, rgb(0 0 0 / 0.55))",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.22] mix-blend-overlay"
        style={{ backgroundImage: GRAIN, backgroundSize: "180px 180px" }}
      />

      {/* ── Top bar: a centred cluster, not edge-to-edge ── */}
      <div
        className="absolute inset-x-0 z-10 flex items-center justify-center"
        style={{ top: topInset, gap: `${Math.max(20, box.w * 0.06)}px` }}
      >
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[44px] items-center gap-1 opacity-90 transition-opacity hover:opacity-100"
            style={{ fontSize: label * 1.3 }}
          >
            <ArrowUpLeft aria-hidden className="h-[1.1em] w-[1.1em]" /> {backLabel}
          </button>
        ) : null}
        {brand ? (
          <div
            className="font-semibold tracking-[0.06em]"
            style={{ fontSize: label * 1.5, fontFamily: "var(--font-display, inherit)" }}
          >
            {brand}
          </div>
        ) : null}
        {onMenu ? (
          <button
            type="button"
            onClick={onMenu}
            aria-haspopup="dialog"
            className="inline-flex min-h-[44px] items-center gap-1 opacity-90 transition-opacity hover:opacity-100"
            style={{ fontSize: label * 1.3 }}
          >
            {menuLabel} <Menu aria-hidden className="h-[1.1em] w-[1.1em]" />
          </button>
        ) : null}
      </div>

      {/* ── Headline block, sitting just above the strip's top edge ── */}
      <div
        className="absolute inset-x-0 top-0 flex flex-col justify-end"
        style={{
          height: `${STRIP_TOP * 100}%`,
          paddingLeft: pad,
          paddingRight: pad,
          paddingBottom: Math.round(box.h * 0.028),
        }}
      >
        <div className="flex w-full flex-wrap items-end gap-x-[6vw] gap-y-2">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.h2
              key={`${active.id ?? index}`}
              className="font-semibold leading-[0.88] tracking-[-0.03em] [overflow-wrap:anywhere]"
              style={{
                fontSize: Math.max(24, Math.round(box.h * TITLE)),
                fontFamily: "var(--font-display, inherit)",
              }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.18 } }}
            >
              {lines.map((line, i) => (
                // Each line wipes up from behind its own edge.
                <span key={i} className="block overflow-hidden pb-[0.06em]">
                  <motion.span
                    className="block"
                    initial={{ y: "110%" }}
                    animate={{ y: 0 }}
                    transition={
                      reduced
                        ? { duration: 0 }
                        : { duration: 0.62, delay: i * 0.07, ease: [0.22, 1, 0.36, 1] }
                    }
                  >
                    {line}
                  </motion.span>
                </span>
              ))}
            </motion.h2>
          </AnimatePresence>

          {active.credit ? (
            <motion.p
              key={`credit-${active.id ?? index}`}
              className="font-mono uppercase tracking-[0.14em] opacity-80"
              style={{ fontSize: label }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.8 }}
              transition={{ duration: 0.5, delay: 0.1 }}
            >
              {active.credit}
            </motion.p>
          ) : null}

          {active.meta?.length ? (
            <div
              className="ml-auto flex flex-wrap items-end justify-end gap-y-1"
              style={{ columnGap: `${Math.max(16, box.w * 0.055)}px` }}
            >
              {active.meta.map((fact, i) => (
                <motion.span
                  key={`${active.id ?? index}-${fact}`}
                  className="font-mono whitespace-nowrap uppercase tracking-[0.14em] opacity-80"
                  style={{ fontSize: label }}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 0.8, y: 0 }}
                  transition={
                    reduced ? { duration: 0 } : { duration: 0.45, delay: 0.12 + i * 0.06 }
                  }
                >
                  {fact}
                </motion.span>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {/* ── The strip: one shared top edge, the focused card twice as tall ── */}
      <div
        className="absolute inset-x-0"
        style={{ top: `${STRIP_TOP * 100}%`, height: fullH }}
      >
        <motion.div
          className="flex items-start"
          style={{ gap, x, cursor: dragging ? "grabbing" : "grab" }}
          drag="x"
          dragMomentum={false}
          dragElastic={0.08}
          dragConstraints={{ left: xFor(last), right: xFor(0) }}
          onDragStart={() => setDragging(true)}
          onDragEnd={(_, info) => {
            setDragging(false)
            lastDragEnd.current = performance.now()
            // Land on whatever card the release sits nearest, nudged by throw
            // velocity so a flick clears more than one card.
            const thrown = x.get() + info.velocity.x * 0.12
            go(Math.round((box.w / 2 - thrown - cardW / 2) / step))
          }}
        >
          {items.map((item, i) => (
            <StripCard
              key={item.id ?? i}
              item={item}
              focused={i === index}
              width={cardW}
              height={i === index ? fullH : halfH}
              spring={spring}
              activatable={Boolean(onActivate)}
              onClick={() => {
                if (performance.now() - lastDragEnd.current < DRAG_CLICK_GUARD_MS) return
                if (i === index) onActivate?.(i)
                else go(i)
              }}
            />
          ))}
        </motion.div>
      </div>

      {/* ── Position rail ── */}
      <div
        className="absolute"
        style={{ left: pad, bottom: bottomInset, width: Math.max(96, box.w * RAIL) }}
      >
        <div
          className="flex justify-between font-mono tabular-nums opacity-80"
          style={{ fontSize: label }}
        >
          <span>{String(index + 1).padStart(2, "0")}</span>
          <span>{String(items.length).padStart(2, "0")}</span>
        </div>
        <div className="relative mt-2 h-px w-full" style={{ backgroundColor: "rgb(255 255 255 / 0.25)" }}>
          <motion.div
            className="absolute inset-y-0"
            style={{ width: `${100 / items.length}%`, backgroundColor: ACCENT }}
            animate={{ left: `${(index / items.length) * 100}%` }}
            transition={spring}
          />
        </div>
      </div>

      {actions ? (
        <div
          className="absolute z-10 flex items-center gap-2"
          style={{ right: pad, bottom: bottomInset }}
        >
          {actions}
        </div>
      ) : null}
    </div>
  )
}

function StripCard({
  item,
  focused,
  width,
  height,
  spring,
  activatable,
  onClick,
}: {
  item: HeroCarouselItem
  focused: boolean
  width: number
  height: number
  spring: object
  activatable: boolean
  onClick: () => void
}) {
  const onError = useFallbackSrc(item.accent ?? "#8a8a8a")
  const name = item.title.replace(/\n/g, " ")
  return (
    <motion.button
      type="button"
      aria-label={focused && activatable ? `Open ${name}` : name}
      aria-current={focused}
      onClick={onClick}
      className="relative shrink-0 overflow-hidden rounded-none"
      style={{ width, backgroundColor: "rgb(255 255 255 / 0.05)" }}
      animate={{ height }}
      transition={spring}
    >
      {/* The focused card is exactly 3:4, so object-position does nothing to
          it - it only picks which band of the image the half-height
          neighbours keep. */}
      <img
        src={item.image}
        alt=""
        draggable={false}
        onError={onError}
        className="h-full w-full object-cover"
        style={{ objectPosition: "50% 26%" }}
      />
      {/* Unfocused cards sit back a touch without going grey. */}
      <motion.span
        aria-hidden
        className="absolute inset-0"
        style={{ backgroundColor: "#000" }}
        animate={{ opacity: focused ? 0 : 0.12 }}
        transition={spring}
      />
    </motion.button>
  )
}
