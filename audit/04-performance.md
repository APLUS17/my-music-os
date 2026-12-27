# Phase 4 — Performance Audit

- **Commit audited:** `3e8560f5cd7def333088754b9e8ed5dd312cffab` (`main`)
- **Targets:** `LCP < 2.5s` on 4G mobile, `INP < 200ms`, `CLS < 0.1`, no main-thread Long Task `> 200ms` during recording, typing latency `< 50ms`.
- **Evidence:** `audit/tools/lh-mobile.json`, `audit/tools/lh-desktop.json`, `audit/e2e/phase4_perf.py`, `audit/e2e/phase4_runtime_results.json`, `audit/tools/drift_3min.test.ts`.

---

## 1. Metrics Summary & Pass/Fail Table

| Metric | Measured Value | Target | Pass / Fail | Notes |
| --- | --- | --- | --- | --- |
| **Lighthouse Mobile Performance** (`/`) | **0 / 100** | >= 85 | **FAIL** | FCP `7.0s`, LCP `13.7s`, Script bootup `8.0s`, Main-thread work `29.7s`, Unused JS `143 KiB` |
| **Lighthouse Desktop Performance** (`/`) | **80 / 100** | >= 90 | **FAIL** | FCP `0.3s`, LCP `0.3s`, **TBT `450 ms`** (score 0.34), CLS `0`, Unused JS `145 KiB` |
| **LCP — Mobile 4G Cold (4x CPU)** | **3,072 ms** (usable `4,606 ms`) | `< 2,500 ms` | **FAIL** | Fails target due to `ssr: false` + synchronous `createStarterBeats()` + `Three.js` in onboarding! |
| **LCP — Mobile 4G Repeat (4x CPU)** | **1,796 ms** (usable `3,082 ms`) | `< 2,500 ms` | **PASS** | Repeat skips onboarding / benefits from SW cache |
| **LCP — Mobile Offline SW (4x CPU)** | **1,484 ms** (usable `1,372 ms`) | `< 2,500 ms` | **PASS** | App shell loads cleanly offline |
| **LCP — Mobile Fast 3G Cold (4x CPU)** | **4,744 ms** (usable `6,252 ms`) | Informational | WARN | `1,209.7 KB` raw JS pulled on cold first visit |
| **LCP — Desktop Cold** | **784 ms** (usable `843 ms`) | `< 2,500 ms` | **PASS** | Smooth on desktop |
| **CLS (All viewports)** | **`0.000`** | `< 0.1` | **PASS** | Zero layout shifts observed |
| **First-visit JS downloaded on `/`** | **1,015 KB raw** (~285 KB gz + **703.5 KB raw `Three.js`**!) | `< 200 KB gz` | **FAIL** | `SiriWave.tsx` loads `Three.js` (`bd904a5c` 362.7 KB + `b536a0f1` 340.8 KB) on `/`! |
| **Scroll FPS (20-song Home, 4x CPU)** | **61 FPS** | >= 55 FPS | **PASS** | Smooth scrolling |
| **Typing Latency (300 lines, 4x CPU)** | **p50 `69.6 ms`**, p95 `96.4 ms`, max `120.8 ms` | `< 50 ms` | **FAIL** | Exceeds 50 ms target on long lyrics under mobile CPU throttle |
| **Long Tasks During Play + Record (4x CPU)** | `[58, 101, 52, 215] ms` (**max `215 ms`**) | No task `> 200 ms` | **FAIL** | Borderline violation (`215 ms` spike during recording setup/capture) |
| **Long Tasks During 64s Beat Sectioning (4x CPU)** | `[54, 773, 182] ms` (**max `773 ms`**) | `< 200 ms` | **FAIL** | Worker runs sectioning off-thread, **but initial `decodeAudioData` + sync waveform/WAV prep runs on main thread for 773 ms!** |
| **Tap-Record to Active UI (4x CPU)** | **2,603 ms** | `< 300 ms` | **FAIL** | Sluggish start feedback under 4x CPU (audio setup + count-in init) |
| **JS Heap Growth (stress session)** | `12.29 MB -> 19.22 MB` (`+6.93 MB`) | Stable | PASS (short run) | Note: 10-minute real-time soak not run (see Not Covered) |
| **3-Min Click Track Vocal Drift (`VocalDriftTracker`)** | `0` false corrections on 85ms±25ms jitter; catches 1500 ppm skew at `134s` | Bounded drift, no choppy false restarts | **PASS** | `audit/tools/drift_3min.test.ts` verified algorithm stability; note `toleranceSec = 0.2` allows up to 200ms steady drift before correcting |
| **Storage Growth (1 song: 5-min WAV + 10×20s takes + 20 songs)** | **42.83 MB** total (~12.8–16 MB per beat+5-take song) | Graceful at quota | **PASS** | ~60+ songs fit comfortably in 1 GB origin quota; `QuotaExceededError` handled cleanly in Phase 7 |

---

## 2. Root Causes of the Mobile Cold-Load Bottleneck

Three compounding choices destroy first-visit mobile performance (`Lighthouse Mobile: 0/100`, `LCP 13.7s` simulated / `3.07s` 4G CDP):
1. **`Three.js` (`703.5 KB` raw!) loaded on `/` during Onboarding (`PERF-01`):** `OnboardingFlow` -> `SongWheel` -> `ThemedScreen.tsx:185` -> `SiriWave.tsx` dynamically imports `three` + initializes WebGL just to draw a small decorative animated wave inside the Welcome carousel!
2. **Synchronous synthesis of 4 WAV audio files on initial mount (`PERF-02`):** `src/lyriq/services/beatImport.ts:172-251` (`createStarterBeats()`) computes **512,000 audio samples** (`4 × 8s × 16kHz`) of trig/exp math + 4× `encodeWAV` + 4× `calcWaveformSync` **synchronously on the main thread** during app boot — driving `5,574 ms` of mobile script evaluation and `450 ms` Desktop TBT!
3. **`ssr: false` with no loading shell + 5 Google Fonts stylesheets on first paint (`PERF-03`):** `src/app/(lyriq)/page.tsx:8` renders a blank black screen until JS downloads/hydrates, while `SongWheel` triggers **5 separate Google Fonts CSS requests** (`Inter`, `Unbounded+JetBrains Mono`, `Syne+Space Mono`, `Bricolage Grotesque+DM Mono`, `Sora+Martian Mono`) immediately on load!

---

## 3. Animation & Motion Audit (`emil-design-eng` + `antigravity-design-expert` Review)

| Before | After | Why |
| --- | --- | --- |
| `.ios-spring { transition: all 0.38s cubic-bezier(0.16, 1, 0.3, 1); }` (`src/lyriq/index.css:162-164`) | `transition: transform 220ms var(--ease-out), opacity 220ms var(--ease-out);` | Avoid `transition: all` (animates layout props unintentionally) and keep UI transitions under 300ms |
| `@keyframes lq-progress { from { width: 4%; } to { width: 100%; } }` (`index.css:314-315`) | `transform-origin: left; transform: scaleX(0.04) -> scaleX(1)` | Animating `width` triggers main-thread layout every frame; `scaleX` runs on the GPU compositor |
| `@keyframes pulse-ring` animates `box-shadow` infinitely (`index.css:215-219`) | Animate `opacity` + `transform: scale()` on a pseudo-element `::before` | Continuous `box-shadow` animation repaints every frame while recording (battery + main-thread hit on iPhone) |
| `.ios-glass { backdrop-filter: blur(28px); }` (`index.css:155-159`) | `backdrop-filter: blur(16px);` | Blur radii above 20px are disproportionately expensive on iOS Safari GPU compositing |
| `@keyframes lq-pop` starts at `scale(0.4)` and overshoots `scale(1.25)` (`index.css:250-254`) | Start at `scale(0.92); opacity: 0;` settle cleanly to `scale(1)` | Per design-engineering principles, UI elements feel artificial entering from `< 0.9` scale |
| Hover transitions (`hover:bg-...`) ungated on touch screens (`AddFab.tsx:22`, `BottomSheet.tsx:94`) | Wrap hover styles in `@media (hover: hover) and (pointer: fine)` | Prevents sticky false hover highlights after taps on iPhone Safari |
| `prefers-reduced-motion: reduce` (`index.css:345-361`) | **GOOD** — collapses motion cleanly to a 180ms `lq-fade` | Note: verify Framer Motion `<MotionConfig reducedMotion="user">` is set in `App.tsx` (checked: `MotionConfig` is imported; verify `reducedMotion="user"` prop!) |

---

## 4. Phase 4 Findings

### PERF-01 — Onboarding `SiriWave` pulls `703.5 KB` of `Three.js` + WebGL onto `/` first load (Lighthouse Mobile score: `0/100`, LCP `13.7s` / `3.07s` 4G)
- **Severity:** **High** | **Status:** CONFIRMED
- **Where:** `src/lyriq/components/onboarding/SiriWave.tsx`, `ThemedScreen.tsx:185`, `SavedCard.tsx:34`
- **Steps to reproduce:** Run Lighthouse mobile (`audit/tools/lh-mobile.json`) or inspect network requests on cold `/` (`bd904a5c.*.js` 362.7 KB + `b536a0f1.*.js` 340.8 KB).
- **Expected vs Actual:** Expected mobile 4G cold LCP `< 2.5s` with zero 3D engine on the songwriting app; actual loads 703 KB of `Three.js` + initializes WebGL on the Welcome screen.
- **Suggested fix:** Replace `SiriWave`'s Three.js shader wrapper with a lightweight `<canvas>` 2D sine-wave or pure CSS/SVG wave (0 KB dependency).

### PERF-02 — `createStarterBeats()` synchronously synthesizes 512,000 audio samples on the main thread during initial mount (`450 ms` Desktop TBT, `5.5s` mobile scripting)
- **Severity:** High | **Status:** CONFIRMED
- **Where:** `src/lyriq/services/beatImport.ts:172-251`, `src/lyriq/App.tsx`
- **Steps to reproduce:** Run Lighthouse desktop/mobile on clean `/` (`audit/tools/lh-desktop.json` TBT `450ms`; `lh-mobile.json` `1670.*.js` scripting `5,574ms`).
- **Expected vs Actual:** Expected instant boot (`TBT < 200ms`); actual blocks the main thread synthesizing 4 WAV beats before the user ever opens the beat picker.
- **Suggested fix:** Ship 4 tiny pre-encoded ~60 KB `.mp3`/`.m4a` starter loops in `public/starter-beats/` (fetched on demand) or move synthesis into a lazy Web Worker triggered only when Beats/Onboarding Step 2 opens.

### PERF-03 — `ssr: false` blank black shell + 5 eager Google Fonts stylesheets on cold load
- **Severity:** Medium | **Status:** CONFIRMED
- **Where:** `src/app/(lyriq)/page.tsx:8`, `src/app/(lyriq)/layout.tsx:42-45`, `src/lyriq/components/onboarding/SongWheel.tsx`
- **Steps to reproduce:** Inspect cold `/` network waterfall in `audit/tools/lh-mobile.json` (5 Google Fonts CSS requests + blank document until JS executes).
- **Expected vs Actual:** Expected immediate FCP with an app skeleton and <= 1 font stylesheet; actual paints nothing until JS hydrates and fires 5 Google Fonts requests on onboarding.
- **Suggested fix:** Add a lightweight static loading skeleton to `dynamic(..., { ssr: false, loading })` and defer non-active theme Google Fonts until the user opens Look Settings.

### PERF-04 — 300-line lyric typing latency (`69.6ms` p50 / `120.8ms` max) and `773ms` beat-import main-thread block under 4x CPU throttle
- **Severity:** Medium | **Status:** CONFIRMED
- **Where:** `src/lyriq/App.tsx`, `src/lyriq/components/SectionBlock.tsx:566`, `src/lyriq/utils/audio.ts` (`extractAudioWaveform`)
- **Steps to reproduce:** Run `python3 audit/e2e/phase4_runtime_stress.py` (4x CPU throttle, 300-line textarea + 64s WAV import).
- **Expected vs Actual:** Expected `< 50ms` typing latency and `< 200ms` max Long Task; actual hits `69.6ms` p50 typing, `215ms` max Long Task during recording, and `773ms` during beat decode/prep.
- **Suggested fix:** Debounce `buildRhymeWordMap()` / parent session updates off the keystroke path (`useDeferredValue` + local controlled buffer in `SectionBlock`), and move waveform/WAV downsampling into the existing beat Web Worker.

---

## Not Covered in Phase 4
- Full 10-minute continuous real-time recording/playback memory soak (short ~60s stress session measured `+6.93 MB` heap delta; long 10-min soak should be run on a physical iPhone with Safari Web Inspector).
- Real iPhone hardware audio latency (tap-to-first-PCM sample & CoreAudio hardware jitter/glitches under iOS Low Power Mode).
