# Phase 0 — Baseline Audit

- **Commit audited:** `3e8560f5cd7def333088754b9e8ed5dd312cffab` (`main`)
- **Date:** 2026-12-27
- **Runtime:** Node `v22.23.5`, npm `12.2.2`, Next.js `16.1.4`, React `19.2.3`, Vitest `4.0.18`
- **Known unmerged PRs check:** Neither the email-signup UI PR nor the playback tempo-control PR is merged in `main`. Legacy server actions `joinBetaWaitlist` and `saveEmailCapture` exist in `src/app/actions.ts` but are not wired into `src/lyriq/`.

---

## 1. Gate Summary (Lint, Typecheck, Unit Tests, Production Build)

| Check | Command | Exit | Result | Notes |
| --- | --- | --- | --- | --- |
| Install | `npm ci` | 0 | PASS (with warnings) | 882 packages; **45 npm audit vulnerabilities** (6 critical, 23 high, 15 moderate, 1 low); npm 12 blocked 6 install scripts (`esbuild`, `sharp`, `@google/genai`, `msw`, `protobufjs`, `unrs-resolver`). |
| Lint | `npm run lint` | **1** | **FAIL** | **256 problems (68 errors, 188 warnings)**. Worse: `eslint.config.mjs:17` globally ignores `src/lyriq/**`, so the launched app is **not linted at all**. Even in active `src/app/(lyriq)/privacy/page.tsx:14`, there is a lint error (`@next/next/no-html-link-for-pages`). |
| Typecheck | `npx tsc --noEmit` | 0 | PASS | Zero TypeScript errors across `src/`. |
| Unit tests (full) | `npm test -- --run` | **1** | **FAIL (flaky timeout)** | **43/44 files passed, 510 passed, 1 skipped, 1 failed** (`src/lyriq/__tests__/structure.test.ts:205` — `runs in a few seconds for a 3-minute beat` timed out at 5000ms under parallel worker contention, taking 8939ms). |
| Unit tests (isolated) | `npx vitest run src/lyriq/__tests__/structure.test.ts` | 0 | PASS (slow) | Passed standalone in 10.3s; the 3-minute beat test alone took **3760ms** against Vitest's default 5000ms timeout (very thin margin). |
| Coverage | `npx vitest run --coverage` | 0 (aborted) | **UNAVAILABLE** | `MISSING DEPENDENCY Cannot find dependency '@vitest/coverage-v8'`. Per Rule 1, `package.json` was not modified. |
| Production build (default Turbopack) | `npm run build` | **1** | **FAIL (env + font fetch)** | Failed fetching `Geist` and `JetBrains Mono` from Google Fonts for the **disabled** `src/app/(classic)/layout.tsx`. Under this VM's TLS proxy, default Turbopack failed TLS; with `NEXT_TURBOPACK_EXPERIMENTAL_USE_SYSTEM_TLS_CERTS=1`, `Geist` succeeded while `JetBrains Mono` hit a proxy semicolon-truncation quirk (`wght@300;400;500;600` -> HTTP 400). |
| Production build (webpack + `NEXT_FONT_GOOGLE_MOCKED_RESPONSES`) | `NEXT_FONT_GOOGLE_MOCKED_RESPONSES=audit/tools/mocked-google-fonts.js npx next build --webpack` | 0 | **PASS** | Compiled in 20.8s; generated all 18 static/dynamic routes cleanly. Used to run `npm run start` for Phases 1–7. |

---

## 2. Production Route & Bundle Inventory

Build produced 17 routes (`○` static prerendered, `ƒ` dynamic server-rendered):
- **Active LYRIQ routes:** `/` (`○`), `/player` (`○`), `/privacy` (`○`), `/manifest.webmanifest` (`○`), `/_not-found` (`○`)
- **Hidden/redirected routes (still compiled & shipped):** `/classic` (`○`), `/mission-control` (`○`)
- **API routes (`ƒ`):** `/api/health`, `/api/transcribe-audio`, `/api/embed`, `/api/analyze-beat`, `/api/song-assistant`, `/api/transcribe`, `/api/mission-control-sync`, `/api/muse/analyze`, `/api/muse/upload-init`, `/api/muse/upload-chunk`

### Per-Route Client Assets (from `.next/server/app/*_client-reference-manifest.js` + `.next/static/`)

| Route | Initial Manifest JS (raw / gzip) | Dynamic / Key Chunks Loaded on Route | CSS in Build (raw / gzip) |
| --- | --- | --- | --- |
| `/` (`(lyriq)/page`) | 113.0 KB / 37.0 KB (4 chunks) | `LyriqApp` (`ssr: false` dynamic import): `chunks/1670.*.js` **325.8 KB / 104.3 KB gz** + `chunks/7424.*.js` (lucide/motion) **135.0 KB / 45.3 KB gz** + `chunks/3794.*.js` **184.1 KB / 49.9 KB gz** + React (`193.8 KB / 60.9 KB gz`) + polyfills (`110.0 KB / 38.5 KB gz`) | `afeb81acfcefdebd.css` (165.0 KB / 24.5 KB gz) + `33ba47d1116c292d.css` (178.1 KB / 27.8 KB gz) + `a321166956edfacb.css` (8.6 KB / 0.9 KB gz) |
| `/player` | 117.9 KB / 38.8 KB (5 chunks) | Dynamic `PlayerScreen` + Three.js (`bd904a5c` 362.7 KB + `b536a0f1` 340.8 KB + `3166` 90.1 KB + `4680` 89.4 KB = **~883 KB raw / ~233 KB gz**) | Same CSS bundle |
| `/privacy` | 113.0 KB / 37.0 KB | Static server page; minimal hydration | Same CSS bundle |
| `/classic` (redirected) | 565.5 KB / 169.6 KB (7 chunks) | Still compiled into `.next/static` (`app/(classic)/classic/page` 274.2 KB raw) | Same CSS bundle |
| `/mission-control` (redirected) | 156.5 KB / 50.0 KB (6 chunks) | Still compiled into `.next/static` (`mission-control/page` 36.0 KB raw) | Same CSS bundle |

> Note: Exact wire transfer sizes on `/` (cold vs repeat) are measured via browser network waterfall in Phase 4. Note also that `/` uses `dynamic(() => import('@/lyriq/App'), { ssr: false })` with **no `loading` fallback** (`src/app/(lyriq)/page.tsx:8`), meaning the browser paints a blank black screen until JS downloads, parses, and hydrates.

---

## 3. Unit Test Inventory & Coverage Gaps

- **44 test files total (512 tests):** 24 in `src/lyriq/`, 3 in `src/app/api/`, 17 in legacy `src/components/studio/` & `src/lib/`.
- **Covered well (pure logic):** `structure.ts` (31 tests), `backup.ts` (4), `storage.ts`, `timeline.ts`, `loopRegion.ts`, `lyricAlign.ts`, `vocalDrift.ts`, `transcribeLong.ts`, `beatImport.ts`, `shareSong.ts`, `sheetGesture.ts`, `onboarding.ts`, `nudges.ts`, `mind.ts`, `piles.ts`, `timeGroups.ts`, `pwaCapabilities.ts`, `api/embed`, `api/lyriq-routes`, `api/routes`.
- **Critical paths with ZERO automated tests (~74 of 111 `src/lyriq/` modules):**
  1. **All UI components (`0` component tests in `src/lyriq/`):** `App.tsx` (2,592 lines!), `Header.tsx`, `SectionBlock.tsx`, `MasterPlaybackDock.tsx`, `MindHome.tsx`, `AddFab.tsx`, `OnboardingFlow.tsx`, `KaraokeLyricsModal.tsx`, `LookSettingsSheet.tsx`, `LyricToolbar.tsx`, `SyncSettingsPanel.tsx`, `ErrorBoundary.tsx`.
  2. **Core audio/recording hooks:** `src/lyriq/hooks/useAudioEngine.ts`, `src/lyriq/hooks/useVoiceRecorder.ts`.
  3. **Crash recovery:** `src/lyriq/utils/recordingRescue.ts` (zero tests for IndexedDB flush/read/clear!).
  4. **Beat sectioning Web Worker bridge:** `src/lyriq/utils/structure/structure.worker.ts` and `src/lyriq/utils/structure/features.ts`.
  5. **AI client error handling & feature gating:** `src/lyriq/services/ai.ts`.
  6. **All of `/player`:** `PlayerScreen.tsx`, `SimplePlayer.tsx`, `CdxStage.tsx`, `cdx/**` (25+ files).
  7. **Server actions:** `src/app/actions.ts` (zero tests).
  8. **Service worker:** `public/sw.js` (zero tests).

---

## 4. Dead Code, Leftover Routes, Repo Bloat & TODO/FIXME Inventory

- **Repo bloat tracked in git (801 MB working tree before `node_modules`):**
  - `SongwriterCore_Write_Songs_That_Work.pdf` (**47.5 MB** tracked in git root)
  - `pdfs_to_convert/` (~10.3 MB of PDFs)
  - `backend/venv/` — an entire macOS Python 3.9 virtualenv (`*.darwin.so`, `pip/_vendor`, `.exe` stubs!) is committed to git!
  - `nested_files.txt` (172 KB)
  - Both `package-lock.json` (524 KB) and `bun.lock` (251 KB) committed simultaneously (lockfile drift risk).
  - Default Next.js starter SVGs unused in `public/`: `file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg`.
- **Dead / leftover code:**
  - Entire legacy classic app (`src/app/(classic)/`, `src/components/studio/`, `src/components/LandingPage.tsx`, `src/components/ui/`, `src/hooks/`, `src/lib/muse/`, `src/lib/supabase/`) remains compiled and tested alongside `src/lyriq/`.
  - No custom `src/app/not-found.tsx` or `src/app/error.tsx` (falls back to bare Next.js default 404 page).
  - `tsconfig.json:41` excludes `"Lyric stufio"` (typo for a removed local folder).
- **Unused / classic-only `package.json` dependencies:**
  - **0 imports in `src/`:** `gsap`, `shadcn`, `dotenv`, `tw-animate-css` (CSS check in Phase 3).
  - **Unused by LYRIQ `/` (classic-only):** `axios`, `cmdk`, `class-variance-authority`, `next-themes`, `radix-ui`, `sonner`, `@supabase/ssr`, `@supabase/supabase-js`.
- **TODO / FIXME / Suppressions (`rg` across `src/`):**
  - 1 `TODO`: `src/components/studio/FeedbackModal.tsx:15` (`// TODO: Replace this with your actual Tally Form URL`).
  - 18 `eslint-disable` comments across `src/` (including 3 in `src/lyriq/App.tsx` and 2 in `OnboardingFlow.tsx`—despite `src/lyriq/**` already being ignored by ESLint!).

---

## 5. Phase 0 Findings

### B-01 — ESLint fails (68 errors) AND globally ignores the entire launched app (`src/lyriq/**`)
- **Severity:** Medium | **Status:** CONFIRMED
- **Where:** `eslint.config.mjs:15-17`, `src/app/(lyriq)/privacy/page.tsx:14`, `src/app/actions.ts:294,315`
- **Steps to reproduce:** Run `npm run lint` on commit `3e8560f`.
- **Expected vs Actual:** Expected clean lint covering shipped app code; actual exits with code `1` (68 errors, 188 warnings—including linting `.claude/skills/impeccable/scripts/*.js` with 93 warnings!) while completely skipping `src/lyriq/**`.
- **Suggested fix:** Remove `src/lyriq/**` from `globalIgnores`, ignore `.claude/**` and `backend/**`, and fix the lint errors starting with `src/app/(lyriq)/` and `src/lyriq/`.

### B-02 — Flaky unit test timeout in `structure.test.ts` under normal `npm test -- --run`
- **Severity:** Medium | **Status:** CONFIRMED
- **Where:** `src/lyriq/__tests__/structure.test.ts:205`
- **Steps to reproduce:** Run `npm test -- --run`.
- **Expected vs Actual:** Expected all unit tests to pass reliably; actual failed `runs in a few seconds for a 3-minute beat` with `Test timed out in 5000ms` (took 8939ms under parallel suite execution; 3760ms even standalone).
- **Suggested fix:** Optimize the 3-minute beat analysis loop in `src/lyriq/utils/structure/` (which directly affects mobile CPU performance) and set an explicit timeout only for the benchmark assertion.

### B-03 — Disabled `/classic` layout couples production builds to external Google Fonts fetches
- **Severity:** Low | **Status:** CONFIRMED
- **Where:** `src/app/(classic)/layout.tsx:2,6-12`
- **Steps to reproduce:** Run `npm run build` in an offline or TLS-proxied CI environment.
- **Expected vs Actual:** Expected `npm run build` to succeed without fetching fonts for disabled/redirected routes; actual fails `next/font` for `Geist` and `JetBrains Mono` in `(classic)/layout.tsx`.
- **Suggested fix:** Remove `src/app/(classic)/` before public launch (or switch its fonts to system/local fonts).

### B-04 — Zero automated tests on LYRIQ UI, audio/recording hooks, and crash rescue
- **Severity:** Medium | **Status:** CONFIRMED
- **Where:** `src/lyriq/App.tsx` (2,592 LOC), `src/lyriq/hooks/useAudioEngine.ts`, `src/lyriq/hooks/useVoiceRecorder.ts`, `src/lyriq/utils/recordingRescue.ts`, `public/sw.js`
- **Steps to reproduce:** Inspect `src/lyriq/__tests__/` and grep test imports across `src/lyriq/`.
- **Expected vs Actual:** Expected core recording, playback, rescue, and UI state transitions to have unit/integration tests; actual has 0 tests for any LYRIQ component, hook, or `recordingRescue.ts`.
- **Suggested fix:** Add Vitest tests for `recordingRescue.ts`, `services/ai.ts`, and hooks, plus CI Playwright smoke tests (see Final Report).

### B-05 — 47.5 MB PDF, macOS Python virtualenv, and unused starter assets committed to repo
- **Severity:** Low | **Status:** CONFIRMED
- **Where:** `SongwriterCore_Write_Songs_That_Work.pdf`, `pdfs_to_convert/`, `backend/venv/`, `public/{file,globe,next,vercel,window}.svg`, `bun.lock` + `package-lock.json`
- **Steps to reproduce:** Run `git ls-files -z | xargs -0 ls -laS | head -n 30`.
- **Expected vs Actual:** Expected lean web app repository; actual tracks ~60+ MB of non-runtime PDFs and a platform-specific `backend/venv/` (macOS `.so` and Windows `.exe` pip stubs), slowing clones and Vercel uploads.
- **Suggested fix:** Remove non-runtime binaries/PDFs and `backend/venv/` from git tracking, add to `.gitignore`, and delete unused `public/*.svg`.

---

## Not Covered in Phase 0
- Line/branch code coverage percentages (blocked by missing `@vitest/coverage-v8` dependency under Rule 1 read-only constraint).
