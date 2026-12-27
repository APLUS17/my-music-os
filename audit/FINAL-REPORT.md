# LYRIQ — Final Independent Launch Audit Report

- **Commit audited:** `3e8560f5cd7def333088754b9e8ed5dd312cffab` (`main`, `APLUS17/my-music-os`)
- **Production checked (read-only headers & `/api/health`):** `https://my-music-os.vercel.app`
- **Audit date:** 2026-12-27
- **Audit posture:** Strict READ-ONLY (`git status` confirms zero modifications outside `audit/`).

---

## 1. Verdict

**NO-GO for public launch as-is (fixable in ~1–2 focused days to reach GO).** The core songwriting craft, local beat-sectioning Web Worker, mid-recording crash rescue (`recordingRescue.ts`), transcription failure degradation, and mobile responsive layout are surprisingly solid and genuinely human-feeling. However, five concrete, empirically confirmed launch blockers would immediately hurt real users or expose the owner after launch: **(1) Critical data loss on backup restore** (`FN-01`: restoring a `.lyriqbackup` on a clean browser/new phone silently drops the user's first song, its lyrics, and all its vocal takes due to a hardcoded `'session-1'` ID collision); **(2) Live privacy violation & undisclosed Gemini spend** (`API-01`/`SEC-03`: production `/api/health` has `embeddings: true`, causing `MindHome` to silently upload every song's lyrics to Google Gemini via `/api/embed` for an unreachable Songbooks view, contradicting `/privacy`); **(3) Destructive corrupt-beat import** (`FN-02`: selecting an unreadable audio file wipes the song's existing working beat with no Undo); **(4) Missing security headers, Critical `next@16.1.4` CVEs, and weak Groq rate limiting** (`SEC-01`/`SEC-02`/`API-02`: no CSP/X-Frame-Options, `Access-Control-Allow-Origin: *`, 4 Critical prod CVEs, and spoofable in-memory rate limiting exposing Groq Whisper to \$67–\$540+/day scripted abuse); and **(5) Mobile cold-load performance collapse** (`PERF-01`/`PERF-02`: onboarding `SiriWave` pulls `703.5 KB` of `Three.js` onto `/` while `createStarterBeats()` synthesizes 512,000 WAV samples synchronously on the main thread, yielding Lighthouse Mobile `0/100` and `3.07s`–`13.7s` cold LCP).

---

## 2. Top 10 Findings (Ranked by Severity × Likelihood × User Impact)

1. **`FN-01` (Critical — Data Loss):** Backup restore on a clean browser/new iPhone silently drops the user's first song (`session-1`), its lyrics, and all its vocal takes, showing `"Restored 0 songs."` -> [Detail](01-functional.md#fn-01--backup-restore-on-a-clean-browsernew-phone-silently-loses-the-users-first-song-lyrics-and-all-its-vocal-takes-session-1-id-collision)
2. **`API-01` / `SEC-03` (High — Privacy & Spend):** Production has `embeddings: true`, silently uploading every song's titles & lyrics to Google Gemini (`/api/embed`) on every Home visit for an unreachable feature, contradicting `/privacy`. -> [Detail](02-backend.md#api-01--apiembed-is-live-in-production-embeddings-true-and-silently-sends-user-lyrics-to-google-gemini-for-an-unreachable-feature)
3. **`PERF-01` (High — First-Impression UX):** Onboarding `SiriWave` pulls `703.5 KB` of `Three.js` + WebGL onto `/` cold load (Lighthouse Mobile `0/100`, LCP `3.07s` 4G / `13.7s` Lighthouse). -> [Detail](04-performance.md#perf-01--onboarding-siriwave-pulls-7035-kb-of-threejs--webgl-onto--first-load-lighthouse-mobile-score-0100-lcp-137s--307s-4g)
4. **`PERF-02` (High — Boot Responsiveness):** `createStarterBeats()` synchronously synthesizes 512,000 audio samples on the main thread during initial mount (`450ms` Desktop TBT, `5.57s` mobile scripting). -> [Detail](04-performance.md#perf-02--createstarterbeats-synchronously-synthesizes-512000-audio-samples-on-the-main-thread-during-initial-mount-450-ms-desktop-tbt-55s-mobile-scripting)
5. **`API-02` (High — Spend / Abuse Exposure):** In-memory, leftmost-`X-Forwarded-For` rate limiter + missing WAV validation expose Groq Whisper to \$67–\$540+/day scripted abuse and availability DoS. -> [Detail](02-backend.md#api-02--in-memory-leftmost-xff-rate-limiter-is-easily-bypassed-and-exposes-groq-whisper-to-67540day-scripted-abuse)
6. **`FN-02` (High — Data Loss):** Importing a corrupt/unreadable beat onto a song that already has a beat permanently wipes the previous working beat with no Undo. -> [Detail](01-functional.md#fn-02--importing-a-corrupt-or-unreadable-beat-on-a-song-that-already-has-a-beat-permanently-wipes-the-previous-valid-beat)
7. **`SEC-01` (High — Security Posture):** Zero defensive HTTP headers on production (`CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) plus `Access-Control-Allow-Origin: *` allow clickjacking. -> [Detail](03-security.md#sec-01--zero-defensive-http-security-headers-on-production-csp-x-frame-options-x-content-type-options-referrer-policy-permissions-policy--access-control-allow-origin-)
8. **`SEC-02` (High — Supply Chain):** 38 production dependency CVEs (4 Critical, 20 High), led by `next@16.1.4` and unused runtime packages (`shadcn`, `axios`, proprietary-licensed `gsap`). -> [Detail](03-security.md#sec-02--38-production-dependency-vulnerabilities-4-critical-20-high-led-by-outdated-next1614-and-unused-shadcn--axios--gsap)
9. **`FN-03` (High — Safari/WebKit Persistence Risk):** Single-transaction IDB `put(Blob)` failure in WebKit aborts saving plain-text lyrics alongside starter-beat blobs; storing `{ data: ArrayBuffer, type }` and separating metadata from blob writes eliminates the risk. -> [Detail](01-functional.md#fn-03--single-transaction-indexeddb-blob-write-aborts-saving-plain-text-lyrics-when-webkit-rejects-putblob)
10. **`RES-01` (High — Edge-Case Data Loss):** Recovering from a partially corrupt IndexedDB workspace leaves autosave armed to prune all surviving audio blobs on the very next edit. -> [Detail](07-resilience.md#res-01--recovering-from-a-partially-corrupt-indexeddb-record-leaves-autosave-armed-to-overwrite-the-entire-database-and-delete-surviving-audio-blobs)

---

## 3. Full Findings Table

| ID | Phase | Severity | Status | Title | Evidence Path | Suggested Fix | Effort |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `FN-01` | 1 | **Critical** | Confirmed | Backup restore silently drops user's first song (`session-1`) & its takes | `audit/01-functional.md`, `src/lyriq/App.tsx:169`, `utils/backup.ts:77` | Generate random IDs for initial blank sessions; drop untouched blanks before `mergeBackup` | **S** |
| `API-01` | 2 | **High** | Confirmed | Live `/api/embed` (`embeddings: true`) silently sends lyrics to Gemini for hidden feature | `audit/02-backend.md`, `useMind.ts:57`, prod `/api/health` | Unset `GEMINI_API_KEY` in prod / disable `withEmbeddings` until Songbooks ships & `/privacy` updated | **S** |
| `API-02` | 2 | **High** | Confirmed | In-memory leftmost-XFF rate limiter bypassable; \$67–\$540+/day Groq abuse risk | `audit/02-backend.md`, `src/lib/server/apiGuard.ts:8-32` | Use Upstash/Vercel Firewall rate limit on `x-real-ip` + Groq spend cap + WAV validation | **M** |
| `SEC-01` | 3 | **High** | Confirmed | Missing CSP, X-Frame-Options, nosniff, Referrer/Permissions-Policy + `ACAO: *` | `audit/03-security.md`, `next.config.ts` | Add `headers()` block in `next.config.ts` with non-breaking CSP & clickjacking protection | **S** |
| `SEC-02` | 3 | **High** | Confirmed | 38 prod CVEs (4 Critical, 20 High); `next@16.1.4` + unused `shadcn`/`axios`/`gsap` | `audit/03-security.md`, `audit/tools/npm-audit-prod.json` | Upgrade `next` to `16.5.3+`; remove unused `shadcn`, `gsap`, `axios`, `dotenv`, classic deps | **S** |
| `SEC-03` | 3 | **High** | Confirmed | Undisclosed lyric exfiltration to Google Gemini contradicts `/privacy` | `audit/03-security.md`, `privacy/page.tsx:24-31`, `embeddings.ts:63` | Disable `/api/embed` or disclose Gemini plainly in `/privacy` and gate behind opt-in UI | **S** |
| `FN-02` | 1 | **High** | Confirmed | Corrupt beat import wipes existing valid beat on song with no Undo | `audit/01-functional.md`, `Header.tsx:204-216` | Decode beat before calling `onImportBeat()`, or restore previous beat on decode failure | **S** |
| `FN-03` | 1 | **High** | Confirmed | WebKit `put(Blob)` failure aborts combined IDB transaction, losing lyrics too | `audit/01-functional.md`, `utils/storage.ts:319-336` | Store audio as `{ data: ArrayBuffer, type }` and commit `meta` separately from `blobs` | **M** |
| `PERF-01` | 4 | **High** | Confirmed | Onboarding `SiriWave` loads `703.5 KB` `Three.js` on `/` (Lighthouse Mobile `0/100`) | `audit/04-performance.md`, `audit/tools/lh-mobile.json`, `SiriWave.tsx` | Replace Three.js `SiriWave` with 20-line Canvas2D/CSS wave | **M** |
| `PERF-02` | 4 | **High** | Confirmed | Sync `createStarterBeats()` synthesizes 512k samples on boot (`450ms` Desktop TBT) | `audit/04-performance.md`, `beatImport.ts:172-251` | Serve tiny static starter MP3/M4A files on demand or generate lazily in a Web Worker | **M** |
| `RES-01` | 7 | **High** | Confirmed | Corrupt IDB fallback leaves autosave armed to delete all surviving audio blobs | `audit/07-resilience.md`, `utils/storage.ts:177-194,328-334` | Salvage valid sessions individually; disable orphan blob pruning during corrupt-load fallback | **M** |
| `B-01` | 0 | Medium | Confirmed | ESLint fails (68 errors) AND globally ignores `src/lyriq/**` | `audit/00-baseline.md`, `eslint.config.mjs:17` | Remove `src/lyriq/**` from ignores, ignore `.claude/**`, fix lint errors | **M** |
| `B-02` | 0 | Medium | Confirmed | Flaky `structure.test.ts` timeout (`8.9s > 5s`) under parallel `npm test` | `audit/00-baseline.md`, `structure.test.ts:205` | Optimize 3-min beat structure analysis loop and adjust benchmark test timeout | **M** |
| `B-04` | 0 | Medium | Confirmed | Zero unit tests for LYRIQ UI components, audio/recording hooks, and `recordingRescue` | `audit/00-baseline.md`, `src/lyriq/__tests__/` | Add tests for `recordingRescue.ts`, `services/ai.ts`, hooks, and CI Playwright smoke | **L** |
| `FN-04` | 1 | Medium | Confirmed | `BottomSheet` dialogs (`BeatsSheet`, `Menu`, `ItemSheet`) ignore `Escape` key | `audit/01-functional.md`, `BottomSheet.tsx:37-58` | Bind `Escape` on `document`/`window` while open and move focus into modal | **S** |
| `FN-05` | 1 | Medium | Confirmed | Missing custom 404 page strands standalone iPhone PWA users | `audit/01-functional.md`, `src/app/` | Add themed `src/app/(lyriq)/not-found.tsx` with `<Link href="/">` | **S** |
| `API-03` | 2 | Medium | Confirmed | `/api/transcribe-audio` forwards non-WAV bytes, wrong Content-Type & truncated files to Groq | `audit/02-backend.md`, `audit/tools/fuzz_api.test.ts`, `route.ts:24` | Validate `>= 44` bytes, `RIFF....WAVE` PCM header, and `Content-Type` before forwarding | **S** |
| `API-04` | 2 | Medium | Confirmed | `MAX_AUDIO_BYTES` (12 MB) exceeds Vercel's 4.5 MB function payload ceiling | `audit/02-backend.md`, `transcribe-audio/route.ts:8` | Set `MAX_AUDIO_BYTES = 4_400_000` and pre-check `Content-Length` | **S** |
| `API-05` | 2 | Medium | Confirmed | Unhandled `res.json()` throw in `/api/transcribe-audio` causes HTTP 500 on non-JSON upstream | `audit/02-backend.md`, `transcribe-audio/route.ts:69` | Wrap `await res.json()` in `try/catch` returning clean JSON `502` | **S** |
| `API-06` | 2 | Medium | Confirmed | 11 legacy Server Actions (`analyzeVocalSections`, `saveEmailCapture`) lack internal guards | `audit/02-backend.md`, `src/app/actions.ts:158-318` | Delete `src/app/actions.ts` and `src/app/(classic)/` before launch | **S** |
| `SEC-04` | 3 | Medium | Confirmed | `/player` loads executable Draco JS/WASM from third-party `cdn.mint.gg` without SRI | `audit/03-security.md`, `mint-assets.json:668` | Self-host Draco decoder in `public/` or isolate/remove `/player` | **S** |
| `SEC-05` | 3 | Medium | Confirmed | `parseBackup()` accepts negative blob sizes (`-100`), non-array `blobs`, arbitrary MIME types | `audit/03-security.md`, `utils/backup.ts:48-66` | Cap `headerLen`, check `Array.isArray(blobs)`, `b.size >= 0`, allow only `audio/*` MIME | **S** |
| `PERF-03` | 4 | Medium | Confirmed | `ssr: false` blank black load screen + 5 eager Google Fonts stylesheets on cold load | `audit/04-performance.md`, `(lyriq)/page.tsx:8`, `SongWheel.tsx` | Add lightweight loading shell to `dynamic()` and lazy-load non-active theme fonts | **S** |
| `PERF-04` | 4 | Medium | Confirmed | 300-line typing latency `69.6ms` p50 (`>50ms`), `215ms` rec Long Task, `773ms` beat prep | `audit/04-performance.md`, `phase4_runtime_results.json` | Defer rhyme/parent recompute off keystrokes; move waveform/WAV downsampling to Worker | **M** |
| `UX-R01` | 5 | Medium | Confirmed | Beat-loaded toast overlaps Stanza menu & lyrics; translucent menu bleeds white lyrics through | `audit/05-responsive.md`, `audit/shots/iphone-15-stanza-menu.png` | Increase stanza menu backdrop opacity (`95%`) and dismiss/reposition toast on menu open | **S** |
| `A11Y-01` | 6 | Medium | Confirmed | WCAG AA `color-contrast` failures on default Dark Editor (`4.14:1`) & Settings (`4.07:1`) | `audit/06-ux-a11y.md`, `phase5_6_results.json` | Lighten `--color-ios-tertiary` to `#8e8e93` and active settings subtitle to `#a1a1a6` | **S** |
| `A11Y-02` | 6 | Medium | Confirmed | Modal sheets (`BottomSheet`, `LookSettingsSheet`) lack focus trapping & clean scrim semantics | `audit/06-ux-a11y.md`, `BottomSheet.tsx`, `LookSettingsSheet.tsx:59` | Add focus trap + `Escape` listener; remove backdrop `<button>` from Tab order | **M** |
| `B-03` | 0 | Low | Confirmed | Disabled `/classic` layout couples builds to external Google Fonts fetches | `audit/00-baseline.md`, `(classic)/layout.tsx:2` | Delete `src/app/(classic)/` | **S** |
| `B-05` | 0 | Low | Confirmed | 47.5 MB PDF, macOS Python `backend/venv/`, and unused starter SVGs committed in git | `audit/00-baseline.md`, repo root | Remove non-runtime binaries/PDFs and `backend/venv/` from git | **S** |
| `FN-06` | 1 | Low | Confirmed | SW `VERSION = 'v2'` is manual with no user-facing update prompt | `audit/01-functional.md`, `public/sw.js:13`, `(lyriq)/page.tsx` | Inject build-SHA version into SW and prompt reload on `controllerchange` | **S** |
| `API-07` | 2 | Low | Confirmed | API routes omit `Cache-Control: no-store` and `X-Content-Type-Options: nosniff` | `audit/02-backend.md`, `api/health/route.ts` | Set `Cache-Control: no-store` on `/api/:path*` in `next.config.ts` | **S** |
| `SEC-06` | 3 | Low | Confirmed | `?theme=toString` / `?font=constructor` passes prototype lookup in `themeBootScript()` | `audit/03-security.md`, `themes/index.ts:45-58` | Guard with `Object.prototype.hasOwnProperty.call(M, q)` | **S** |
| `UX-R02` | 5 | Low | Confirmed | Touch targets `< 44×44 px` on `/privacy` (`87×15`) and `/player` (`36px`/`24px`) | `audit/05-responsive.md`, `privacy/page.tsx:14` | Add `min-h-[44px]` touch hit areas on `/privacy` and `/player` controls | **S** |
| `UX-R03` | 5 | Low | Confirmed | Lyric `<textarea>` lacks `dir="auto"`, left-aligning RTL Arabic/Hebrew lyrics | `audit/05-responsive.md`, `SectionBlock.tsx:566` | Add `dir="auto"` on lyric `<textarea>` and title `<input>` | **S** |
| `UX-R04` | 5 | Low | Confirmed | Collapsed-to-expanded dock transition briefly flashes empty bottom gap | `audit/05-responsive.md`, `MasterPlaybackDock.tsx:1313-1339` | Animate dock in place with `220ms cubic-bezier(0.32, 0.72, 0, 1)` | **S** |
| `A11Y-03` | 6 | Low | Confirmed | Expanded dock minimize handle is a non-semantic `<div>` unreachable by keyboard/VoiceOver | `audit/06-ux-a11y.md`, `MasterPlaybackDock.tsx:1341-1352` | Change to `<button type="button" aria-label="Minimize playback dock">` | **S** |
| `UX-01` | 6 | Low | Confirmed | `/privacy` points to `"Send feedback in the app menu"` which is hidden when env var unset | `audit/06-ux-a11y.md`, `privacy/page.tsx:43`, `MindHome.tsx:37` | Set `NEXT_PUBLIC_FEEDBACK_URL` in prod or put contact link directly on `/privacy` | **S** |
| `UX-02` | 6 | Low | Confirmed | Home `LYRIQ` layout toggle has no visual affordance; Welcome Step 1 has no `Skip` | `audit/06-ux-a11y.md`, `MindHome.tsx:207`, `OnboardingFlow.tsx:168` | Add subtle grid/pile icon affordance and a quiet `Skip` link on Welcome Step 1 | **S** |
| `RES-02` | 7 | Low | Confirmed | No multi-tab sync (`BroadcastChannel`), causing silent last-write-wins across 2 tabs | `audit/07-resilience.md`, `utils/storage.ts:308` | Broadcast `savedAt` over `BroadcastChannel` or check freshness before saving | **S** |

---

## 4. Prioritized Action Plan

### Launch Blockers (Must Fix Before Public Launch)
1. **`FN-01`** — Fix `session-1` ID collision in `App.tsx` + `mergeBackup()` so backup restore never silently loses the user's first song & takes.
2. **`API-01` / `SEC-03`** — Turn off `/api/embed` in production (unset `GEMINI_API_KEY` or gate `withEmbeddings`) so lyrics stop leaving the device undisclosed.
3. **`FN-02`** — Preserve existing beat when a corrupt/unreadable audio file fails to decode.
4. **`SEC-01` & `SEC-02`** — Add security headers (`CSP`, `X-Frame-Options: DENY`, `nosniff`, `Permissions-Policy`) in `next.config.ts`, upgrade `next` to `16.5.3+`, and remove unused `shadcn`/`axios`/`gsap`.
5. **`API-02` & `API-03`** — Harden `/api/transcribe-audio` with WAV magic-byte/header validation, `4.4 MB` cap (`API-04`), upstream JSON `try/catch` (`API-05`), and Vercel Firewall / Upstash rate limiting + Groq billing hard cap.
6. **`PERF-01` & `PERF-02`** — Remove `Three.js` from onboarding `SiriWave` and stop synthesizing 4 WAV beats synchronously on initial mount.

### Should Fix This Week
- `FN-03` (ArrayBuffer IDB storage + separate meta/blob transactions for Safari/WebKit safety)
- `RES-01` (Per-session salvage + disable orphan blob pruning on corrupt IDB load)
- `FN-05` (Custom `not-found.tsx` for standalone PWA safety)
- `SEC-05` (Validate `parseBackup()` blob sizes, array types, and MIME allowlist)
- `A11Y-01`, `A11Y-02`, `FN-04` (Dark theme contrast fixes + modal focus trap & `Escape` key)
- `UX-R01` (Stanza menu opacity & toast collision)
- `API-06` & `B-03` (Delete dead `/classic`, `/mission-control`, and `src/app/actions.ts`)
- `PERF-03` & `PERF-04` (Loading shell, defer extra Google Fonts, optimize 300-line typing + beat prep worker)

### Can Wait (Post-Beta Polish)
- `B-01`, `B-02`, `B-04`, `B-05` (Re-enable ESLint on `src/lyriq/**`, repo PDF/`venv` cleanup, expand hook/UI tests)
- `SEC-04` (Self-host Draco decoder for `/player`), `SEC-06` (`hasOwnProperty` in `themeBootScript`)
- `FN-06` (Automated SW version bump + update toast), `API-07` (`Cache-Control: no-store`)
- `UX-R02`, `UX-R03` (`dir="auto"`), `UX-R04`, `A11Y-03`, `UX-01`, `UX-02`, `RES-02`, plus CSS motion micro-polish (`transition: all`, `box-shadow` pulse, `blur(28px) -> blur(16px)`).

---

## 5. What's Solid (Do NOT Break These!)

- **Mid-recording crash rescue (`src/lyriq/utils/recordingRescue.ts`):** Empirically survived a hard page reload mid-recording and automatically restored the `0:03` clip with a clear user notice.
- **Transcription error resilience:** Never lost a recorded take across `429`, `503`, `500`, and mid-request offline aborts; clean human-readable error notices.
- **Beat sectioning Web Worker (`src/lyriq/utils/structure/`):** Accurately detected `6`, `5`, and `5` bar-aligned sections on 3 synthetic structured beats (`120`/`95`/`140` BPM) without freezing playback UI.
- **XSS & prototype pollution hygiene:** Zero XSS executed across lyrics, titles, beat filenames, or imported backups; `JSON.parse` did not pollute `Object.prototype`.
- **Two-tap Delete + Undo toast:** Safe, crisp destructive-action flow with real IndexedDB cleanup after reload.
- **Responsive layout discipline:** Zero horizontal overflow across all 7 tested viewports (including `360px` Android, `375px` iPhone SE, landscape, 130% text zoom, and 100-char titles), `CLS = 0.000`, `61 FPS` 20-song scrolling under 4x CPU throttle, `viewport-fit=cover` + safe-area insets + `prefers-reduced-motion` thoughtfully wired.
- **Offline PWA shell & Service Worker hygiene:** Works offline (`1.48s` LCP offline on 4x CPU), offline backup export succeeds cleanly, and `/api/*` is strictly excluded from SW caches.
- **Vocal drift tracker (`src/lyriq/utils/vocalDrift.ts`):** Zero false restarts over 3 minutes of realistic iOS jitter, cleanly catching sustained clock skew.

---

## 6. Coverage Matrix

| Phase | Status | Notes |
| --- | --- | --- |
| Phase 0 — Baseline | **Done** | Lint, typecheck, Vitest (512 tests), production build (webpack w/ mocked font CSS due to VM proxy `;` quirk), bundle & dead-code inventory. (`vitest --coverage` unavailable without `@vitest/coverage-v8`.) |
| Phase 1 — Functional E2E | **Done** | All 11 flows run in Playwright Chromium (iPhone 15, Pixel 7, Desktop, fake mic WAV) + WebKit smoke. |
| Phase 2 — Backend / API | **Done** | All 10 API routes + 11 Server Actions enumerated; isolated fuzz suite + local XFF rate-limit spoof test + gentle prod `/api/health` & header check. Live Supabase RLS not testable (PR unmerged). |
| Phase 3 — Security | **Done** | `npm audit --omit=dev`, licenses, regex secret scan across repo/git/bundle, live XSS/proto-pollution/backup tests, third-party host vs `/privacy` diff, prod headers. |
| Phase 4 — Performance | **Done** | Lighthouse Mobile + Desktop, CDP 4x CPU + 4G/Fast3G/Offline cold & repeat loads, 20-song / 5-min beat / 10-take / 300-line stress benchmark, 3-min `VocalDriftTracker` test, animation review. |
| Phase 5 — Responsive & Layout | **Done** | 32 screenshots across 7 viewports + light/dark + 130% text + RTL/emoji + 100-char title + simulated keyboard viewport + automated tap-target & overflow audit. |
| Phase 6 — UX & Accessibility | **Done** | First-time walkthrough, Nielsen 10 heuristics, `axe-core` v4.10.2 WCAG 2.2 AA on 8 screens, keyboard Tab pass, static ARIA & PWA audit. |
| Phase 7 — Resilience / Chaos | **Done** | Mid-recording crash rescue, corrupt IDB + `localStorage`, `QuotaExceededError`, offline backup export, rapid double-taps + 100 edits, `visibilitychange` + static unplug audit. |

---

## 7. NOT COVERED — Needs a Real Device

These items **cannot** be verified faithfully in headless Linux Chromium/WebKit and **must** be checked on a physical iPhone (Safari tab + "Add to Home Screen" standalone PWA) and physical Android Chrome before public launch:
1. **Real iPhone hardware microphone & CoreAudio latency:** Tap-to-first-sample latency, iOS silent-switch playback (`navigator.audioSession`), Bluetooth AirPods / wired headphone plug/unplug mid-take, and phone-call / Siri audio interruptions.
2. **Real iOS Safari IndexedDB `Blob` persistence & 7-day ITP eviction:** Confirm whether real iOS 17/18/19 Safari normal + Private Browsing handles `put(Blob)` cleanly and how standalone PWA storage persistence behaves under low device disk space.
3. **Real iOS virtual keyboard (`visualViewport`) & safe-area cutouts:** Dynamic Island / notch clearance in portrait & landscape, iOS Safari bottom URL bar collapse/expand, and whether the keyboard ever covers the active lyric line on real iOS.
4. **Real iOS VoiceOver & Android TalkBack:** Spoken labels, focus order across sheets/dock, and swipe gestures.
5. **Real "Add to Home Screen" install flow:** Splash screen rendering, icon masking on Android adaptive launchers, and status bar contrast in standalone mode.
6. **10-minute continuous real-time recording/playback soak:** Thermal throttling, audio buffer underruns/glitches, and long-term Safari tab memory kill threshold on older iPhones (e.g., iPhone 12/13/SE).
7. **Live Groq Whisper accuracy & latency with real human singing over a bleed-heavy beat** (untouched per Rule 5) and **live Supabase RLS verification** once the email-signup PR merges.
8. **Entropy-based git secret scan (`gitleaks`/`trufflehog`)** (not preinstalled; standard regex scan ran across git history).

---

## 8. Proposed CI Regression Suite

Keep these high-signal tests (ported to `@playwright/test` + existing Vitest) as mandatory PR gates in CI:
1. **`backup-roundtrip-clean-browser` (from `audit/e2e/phase1_part2.py` F8):** Create song + lyrics + beat + recorded take -> export `.lyriqbackup` -> wipe storage -> restore -> assert byte-for-byte blob hashes AND exact lyrics survive (guards `FN-01`).
2. **`corrupt-beat-preserves-existing` (from `audit/e2e/phase1_e2e.py` F3):** Load valid WAV -> upload corrupt MP3 -> assert error toast AND previous beat remains intact (guards `FN-02`).
3. **`transcribe-api-fuzz-and-headers` (`audit/tools/fuzz_api.test.ts`):** Fuzz `/api/transcribe-audio` (empty, oversized, non-WAV, wrong Content-Type, bad upstream JSON) and `/api/embed`; assert clean 4xx/502 JSON and zero unhandled 500s (guards `API-03`, `API-04`, `API-05`).
4. **`record-and-transcribe-degradation` (from `audit/e2e/phase1_verify_gaps.py` F5+F6):** Fake mic record over beat -> mock `429`/`503`/`500`/offline -> assert take is never lost.
5. **`crash-mid-recording-rescue` (from `audit/e2e/phase7_chaos.py`):** Reload mid-recording after >3s -> assert recovery card & notice appear on next launch.
6. **`offline-sw-reload-and-no-api-cache` (from `audit/e2e/phase1_e2e.py` F7+F11):** Reload offline via SW -> assert song renders and zero `/api/*` entries exist in Cache Storage.
7. **`security-xss-and-malformed-backup` (from `audit/e2e/phase3_security.py`):** Inject XSS payloads + negative-size/malformed backup + `?theme=toString` -> assert zero script execution and clean rejection.
8. **`axe-wcag-and-layout-overflow` (from `audit/e2e/phase5_6_responsive_a11y.py`):** Run `axe-core` WCAG 2.2 AA + horizontal-overflow check on Onboarding, Home, Editor, Settings, `/privacy` at `375×667` and `393×852`.
9. **`cold-load-budget` (from `audit/e2e/phase4_perf.py`):** Assert `/` cold load transfers `< 250 KB` gzipped JS (no `Three.js` on `/`) and `LCP < 2.5s` on simulated 4G.
