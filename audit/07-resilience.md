# Phase 7 — Resilience & Chaos Audit

- **Commit audited:** `3e8560f5cd7def333088754b9e8ed5dd312cffab` (`main`)
- **Test suite committed:** `audit/e2e/phase7_chaos.py`, results in `audit/e2e/phase7_chaos_results.json`.

---

## 1. Chaos & Fault-Injection Matrix

| Scenario | Test / Verification Method | Result | Evidence / Behavior Observed |
| --- | --- | --- | --- |
| **Kill tab / reload mid-recording** | Record 6s (> 3s `FLUSH_SEC`), inspect `lyriq-rescue` IDB, force `page.reload()` mid-take | **PASS** | `lyriq-rescue` stored `['c00000000', 'meta']`. Next launch automatically recovered a `0:03` take card (`"Recovered"`) and notified `"Your last take was interrupted. We saved what we had..."`. At most the last `< 3s` in RAM is lost. |
| **Corrupt IndexedDB + corrupt `localStorage` JSON** | Write invalid JSON to all 5 `localStorage` keys + put malformed `sessions: [{ id: 'corrupt-1', sections: null, importedBeat: 42 }]` into IDB `meta/workspace`, then reload | **PASS (with RES-01 risk!)** | App did **NOT** white-screen (`0` unhandled page errors) and showed `"Could not read saved songs in this browser."` — **HOWEVER**, see `RES-01`: on the next edit, autosave calls `saveWorkspace()` which **overwrites the entire IDB `workspace` and deletes all orphaned audio blobs**, permanently erasing any salvageable songs! |
| **Storage quota full (`QuotaExceededError`)** | Monkey-patch `IDBObjectStore.prototype.put` to throw `QuotaExceededError`, type lyrics | **PASS** | Zero uncaught exceptions; displays `"Could not save to this device (storage may be full or blocked). Free up space on this device. Changes since the last save may be lost."`. |
| **Network killed during backup export** | `ctx.set_offline(True)` -> Menu -> `Back up everything` | **PASS** | Downloaded `.lyriqbackup` cleanly 100% offline with 0 errors. |
| **Network killed during transcription** | Aborted `/api/transcribe-audio` with `internetdisconnected` (Phase 1 F6) | **PASS** | Take preserved intact; showed offline retry toast. |
| **Slow 3G / Fast 3G cold load** | CDP Fast 3G + 4x CPU (Phase 4) | **WARN** | Loads and functions without crashing, but takes `6.25s` to usable UI (`4.74s` LCP) because of `Three.js` + `createStarterBeats()` (`PERF-01`/`PERF-02`). |
| **Rapid 6x double-taps on Record/Stop + 100 rapid edits** | Automated burst in editor | **PASS** | `0` page errors; final lyric value exact (`Edit number 100`); recorder did not enter a broken/locked state. |
| **Tab backgrounding (`visibilitychange`) & mic disconnect (`track.onended`)** | Simulated `visibilitychange` + static code audit of `useVoiceRecorder.ts` & `audio.ts` | **PASS (static) / PARTIAL (runtime)** | Static audit confirms `audio.ts:781,828,1004` listens to `pagehide` and `track.addEventListener('ended')`, and `useVoiceRecorder.ts:182` + `useAudioEngine.ts:725` handle `visibilitychange`. In headless Chromium fake media stream, our `getUserMedia` wrapper didn't intercept the stream cached inside `UniversalVoiceRecorder` (`tracks_stopped=0`), so real hardware unplug still requires physical device testing. |
| **Two tabs open simultaneously** | Phase 1 F7 two-tab edit test | **WARN (RES-02)** | No `BroadcastChannel` or `storage` event coordination between tabs (`App.tsx` loads IDB once on mount); editing in Tab A while Tab B is open causes silent last-write-wins overwrites when switching back to Tab A. |
| **ErrorBoundary recovery** | Static audit of `src/lyriq/components/ErrorBoundary.tsx` | **PASS** | Displays friendly message (`"Something went wrong"`), error details, `"Try again"` and `"Reload"` buttons, and **never clears IndexedDB or `localStorage`**. |

---

## 2. Phase 7 Findings

### RES-01 — Recovering from a partially corrupt IndexedDB record leaves autosave armed to overwrite the entire database and delete surviving audio blobs
- **Severity:** High (Edge-case data loss) | **Status:** CONFIRMED (code trace + runtime corrupt-IDB test)
- **Where:** `src/lyriq/utils/storage.ts:177-194,328-334`, `src/lyriq/App.tsx` (workspace load + autosave effect)
- **Steps to reproduce:** Corrupt a single session inside IndexedDB `meta/workspace` (leaving other songs and all audio blobs in `blobs` intact) -> reload -> `rehydrateSessions()` throws -> app falls back to a fresh blank session and shows `"Could not read saved songs in this browser."` -> user taps anything triggering `saveWorkspace()` -> `storage.ts:328-333` deletes every key in `BLOB_STORE` not referenced by the new blank workspace!
- **Expected vs Actual:** Expected corrupt-load recovery to isolate/skip the bad session (or freeze destructive blob pruning & offer raw backup download) rather than wiping untouched audio blobs on the next save; actual prunes all unreferenced blobs in `BLOB_STORE` on the very next `saveWorkspace()`!
- **Suggested fix:** Validate/salvage sessions individually in `rehydrateSessions()`, and if `loadWorkspace()` fails on an existing DB, set a `readOnlyRecovery` flag that disables orphan blob deletion until the user explicitly confirms reset.

### RES-02 — No multi-tab synchronization (`BroadcastChannel` / `savedAt` check) risks silent overwrites when LYRIQ is open in two tabs
- **Severity:** Low | **Status:** CONFIRMED (code inspection + Phase 1 F7)
- **Where:** `src/lyriq/utils/storage.ts:308-339`, `src/lyriq/App.tsx`
- **Steps to reproduce:** Open LYRIQ in Tab 1 and Tab 2, edit Song A in Tab 2 (saves to IDB), then edit Song A in Tab 1 -> Tab 1 writes its stale workspace snapshot over Tab 2's changes.
- **Expected vs Actual:** Expected either cross-tab sync or a "Modified in another tab — Reload" warning; actual performs silent last-write-wins.
- **Suggested fix:** Broadcast workspace `savedAt` timestamps over `BroadcastChannel('lyriq-sync')` (or check `existing.savedAt > lastLoadedAt` in `saveWorkspace`) and prompt reload when stale.

---

## Not Covered in Phase 7
- Physical Bluetooth headphone / USB mic unplug during active iOS Safari recording.
- True 60-second OS-level iOS screen lock / app suspension (`AudioContext` interruption + `MediaRecorder` suspension on iOS Safari).
- Real device low-storage OS eviction of Safari IndexedDB after 7 days of inactivity (Safari ITP eviction behavior outside Home Screen PWA).
