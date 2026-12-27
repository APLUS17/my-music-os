# Phase 5 — Responsiveness & Layout Audit

- **Commit audited:** `3e8560f5cd7def333088754b9e8ed5dd312cffab` (`main`)
- **Viewports captured (`audit/shots/`):** iPhone SE (`375×667`), iPhone 15 (`393×852`), iPhone 15 Pro Max (`430×932`), Small Android (`360×640`), iPad Portrait (`768×1024`), Desktop (`1280×800`), and iPhone 15 Landscape (`852×393`).
- **Evidence:** `audit/e2e/phase5_6_responsive_a11y.py`, `audit/e2e/phase5_6_results.json`, and 27 screenshots in `audit/shots/`.

---

## 1. Viewport & Layout Matrix

| Viewport | Onboarding Overflow | Home Overflow | Editor Overflow | Safe Area / `dvh` | Key Visual Notes |
| --- | --- | --- | --- | --- | --- |
| iPhone SE (`375×667`) | None | None | None | `viewport-fit=cover`, `h-dvh`/`h-svh` | Onboarding `SongWheel` fits cleanly with zero cutoff (`audit/shots/iphone-se-onboarding.png`). |
| iPhone 15 (`393×852`) | None | None | None | `env(safe-area-inset-*)` applied | Toast overlaps top of Stanza menu + first lyric line (`audit/shots/iphone-15-stanza-menu.png`). |
| iPhone 15 Pro Max (`430×932`) | None | None | None | Clean | Good spacing and proportions. |
| Small Android (`360×640`) | None | None | None | Clean | No horizontal scroll or clipped header controls. |
| iPad Portrait (`768×1024`) | None | None | None | Clean | Centered `max-w-5xl` Home grid and `max-w-xl` dock scale well. |
| Desktop (`1280×800`) | None | None | None | Clean | Clean single-column lyric canvas; `/privacy` & `/player` fit well. |
| iPhone 15 Landscape (`852×393`) | None | None | None | `pl/pr-[env(safe-area-inset-left/right)]` on `Header` | Clean horizontal layout (`audit/shots/iphone-15-landscape-editor.png`); toast still floats over `VERSE` heading. |

---

## 2. Specific Responsive Checks

- **Safe-area insets & `viewport-fit=cover`:** PASS. `src/app/(lyriq)/layout.tsx:8-13` sets `viewportFit: "cover"`, `width: "device-width"`, `initialScale: 1` (pinch-zoom remains enabled for accessibility — good!). `Header`, `MindHome`, `MasterPlaybackDock`, `AddFab`, `BottomSheet`, `LookSettingsSheet`, `KaraokeLyricsModal`, and `OnboardingStep` all pad with `env(safe-area-inset-top/bottom/left/right)`.
- **`100dvh`/`svh` vs `100vh`:** Mostly PASS (`App.tsx:2306` uses `h-dvh`, `MindHome.tsx:197` uses `h-svh`, `OnboardingFlow.tsx:383` uses `h-dvh`, `PlayerScreen.tsx:98` uses `h-dvh`). One leftover: `ErrorBoundary.tsx:26` uses `min-h-screen` (`100vh`), minor.
- **Overscroll / bounce:** PASS. `src/lyriq/index.css:115` sets `overscroll-behavior: none` on `html, body`, and scroll containers use `overscroll-contain`.
- **Keyboard open (`visualViewport` shrink to `393×460`):** PASS (`audit/shots/iphone-15-edge-keyboard-open.png`). Textarea (`top: 115, bottom: 255`) stays completely clear above the bottom dock (`top: 366`), and `LyricToolbar.tsx:34` listens to `window.visualViewport`. (Real iOS Safari hardware keyboard animations still require physical iPhone testing.)
- **130% text scaling (`20.8px` root `font-size`):** PASS (`audit/shots/iphone-15-edge-130pct-font.png`). Zero horizontal overflow.
- **100-char song title & unbroken words:** PASS (`audit/shots/iphone-15-edge-long-rtl-emoji.png`). Title truncates cleanly with ellipsis; unbroken 80-char word wraps inside textarea without horizontal scroll.
- **RTL & Emoji text:** PARTIAL (`audit/shots/iphone-15-edge-long-rtl-emoji.png`). Emoji renders cleanly, **but Arabic/Hebrew lines stay left-aligned** because `<textarea>` in `SectionBlock.tsx` omits `dir="auto"`.
- **Dark & Light themes:** PASS (`audit/shots/iphone-15-settings.png` & `iphone-15-settings-light.png`). Light theme (`Zen Linen`) renders cleanly with zero `axe-core` contrast violations; default dark theme (`Apple`) has 3 contrast failures (see Phase 6).
- **Tap targets `< 44×44 px` (exhaustive list by selector):**
  1. `/privacy` -> `a[href="/"]` (`"Back to LYRIQ"`): **`87×15 px`** (`src/app/(lyriq)/privacy/page.tsx:14`) — too small vertically for iPhone thumb taps!
  2. `/player` -> `button` (`"Simple"`): **`79×36 px`**, `button` (`"CDX-2089"`): **`101×36 px`**, `input[aria-label="Seek"]`: **`353×24 px`** (`src/lyriq/player/`).
  3. Editor -> `button[aria-label="Expand playback and waveform dock"]`: visual rect is `85×24 px`, **mitigated** by `before:-inset-x-2 before:-inset-y-2.5` pseudo-element (~`101×44 px` effective touch target, `MasterPlaybackDock.tsx:1297`).

---

## 3. Phase 5 Findings

### UX-R01 — Editor toast overlaps Stanza Actions menu and top lyric lines; translucent stanza menu lets bright lyrics bleed through
- **Severity:** Medium | **Status:** CONFIRMED
- **Where:** `src/lyriq/components/Header.tsx:645`, `src/lyriq/components/SectionBlock.tsx:363`, `audit/shots/iphone-15-stanza-menu.png`
- **Steps to reproduce:** Import a beat into a song that already has lyrics, then immediately tap the `...` Stanza Actions menu.
- **Expected vs Actual:** Expected crisp, legible popover without colliding with status toasts; actual shows the floating `"loaded • kept your existing lyrics & takes"` toast overlapping the stanza menu and first lyric line, while the menu's translucent background allows underlying lyrics to bleed through behind `"Highlight Rhymes"`.
- **Suggested fix:** Position toasts above/clear of section headers or dismiss on popover open, and increase stanza menu background opacity (`bg-[var(--lq-surface)]/95`) for clean text separation.

### UX-R02 — Tap targets `< 44×44 px` on `/privacy` (`Back to LYRIQ`: `87×15 px`) and `/player` (`Simple`/`CDX-2089`: `36 px` height, Seek slider: `24 px`)
- **Severity:** Low | **Status:** CONFIRMED
- **Where:** `src/app/(lyriq)/privacy/page.tsx:14`, `src/lyriq/player/PlayerScreen.tsx`, `src/lyriq/player/Transport.tsx`
- **Steps to reproduce:** Run `audit/e2e/phase5_6_responsive_a11y.py` and inspect `smallTargets` on `/privacy` and `/player`.
- **Expected vs Actual:** Expected >= `44×44 px` touch targets across all mobile routes; actual links/buttons measure `15 px`–`36 px` tall.
- **Suggested fix:** Add `inline-flex min-h-[44px] items-center` to the `/privacy` back link and `/player` mode toggle buttons, and pad the Seek input hit area to `44 px`.

### UX-R03 — Lyric textarea lacks `dir="auto"`, left-aligning RTL (Arabic/Hebrew) songwriting
- **Severity:** Low | **Status:** CONFIRMED
- **Where:** `src/lyriq/components/SectionBlock.tsx:566`, `audit/shots/iphone-15-edge-long-rtl-emoji.png`
- **Steps to reproduce:** Type Arabic (`مرحبا بالعالم`) or Hebrew (`שלום עולם`) into a section textarea.
- **Expected vs Actual:** Expected natural right-to-left alignment per paragraph; actual forces left-to-right alignment.
- **Suggested fix:** Add `dir="auto"` to the lyric `<textarea>` and title `<input>` elements.

### UX-R04 — Collapsed-to-expanded dock transition briefly leaves an empty bottom gap during `AnimatePresence` swap
- **Severity:** Low | **Status:** CONFIRMED
- **Where:** `src/lyriq/components/MasterPlaybackDock.tsx:1313-1339`, `audit/shots/iphone-15-dock-expanded.png`
- **Steps to reproduce:** Tap the `VERSE 0:00` pill to expand the playback dock and observe the ~350ms transition frame.
- **Expected vs Actual:** Expected a continuous, native-feeling morph from pill to sheet (`emil-design-eng` spatial continuity); actual unmounts the pill before mounting the expanded sheet, creating a visible blink.
- **Suggested fix:** Transition the dock container in place (or use `AnimatePresence` without blocking exit-before-enter) with a fast `220ms cubic-bezier(0.32, 0.72, 0, 1)` iOS drawer curve.

---

## Not Covered in Phase 5
- Real iOS Safari dynamic toolbar collapse/expand, physical notch/Dynamic Island cutouts, and native iOS software keyboard (`visualViewport`) push animation on a physical iPhone.
