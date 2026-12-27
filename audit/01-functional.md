# Phase 1 — Functional End-to-End Audit

- **Commit audited:** `3e8560f5cd7def333088754b9e8ed5dd312cffab` (`main`)
- **Target:** Local production build (`npm run start` on `http://localhost:3000`)
- **Browsers & Emulation:** Playwright Chromium (`chromium-1255`, iPhone 15 `393×852`, Pixel 7 `412×915`, Desktop `1280×800`, fake mic `--use-file-for-fake-audio-capture`) and Playwright WebKit (`webkit-2388`, iPhone 15 stand-in — **NOT a real iPhone**).
- **Test suites committed:** `audit/e2e/phase1_e2e.py`, `audit/e2e/phase1_verify_gaps.py`, `audit/e2e/phase1_part2.py`, `audit/e2e/phase1_final_checks.py`, plus synthetic audio fixtures in `audit/e2e/fixtures/`.

---

## 1. Flow-by-Flow Execution Matrix

| Flow | Test Case | Browser | Result | Evidence / Notes |
| --- | --- | --- | --- | --- |
| 1. Clean profile & onboarding | Welcome wheel -> Pick beat -> First line -> Save -> Finish | Chromium | **PASS** | `Continue` properly disabled until beat selected; zero app JS errors (`console` 400s were VM proxy truncating `;` on external `fonts.googleapis.com`). |
| 1. Clean profile & onboarding | Skip -> Empty Home | Chromium + WebKit | **PASS** | `empty-home` and centered `Add` pill render cleanly. |
| 2. Create & edit song | Add -> Lyrics, type, duplicate/delete sections, Add -> Beats, Add -> Record | Chromium | **FAIL (FN-04)** | Song creation, typing, stanza menu, and Record-from-Home (`record-bar`) work. **FAIL:** `BeatsSheet` (`BottomSheet`) ignores the `Escape` key because focus never enters the dialog (`BottomSheet.tsx:55-57`). Undo/Redo buttons only appear while textarea is focused. |
| 3. Import beat (happy) | WAV, MP3, M4A, and 22.5 MB WAV + play/pause | Chromium | **PASS** | All 4 formats decoded cleanly; playback started/paused with zero app errors. |
| 3. Import beat (failure/edge) | 0-byte WAV, corrupt MP3, renamed plain-text `.mp3` over existing good beat | Chromium | **FAIL (FN-02)** | All 3 bad files rejected with error toasts — **HOWEVER, uploading a corrupt beat on a song that already has a valid beat WIPES the previous good beat** (`Header.tsx:205,213`)! |
| 4. Beat sectioning | 3 synthetic structured beats (`120`, `95`, `140` BPM) via Web Worker | Chromium | **PASS** | Section counts matched exact synthetic structures (`6`, `5`, `5` sections); max `requestAnimationFrame` gap `167–183ms` (UI remained responsive). |
| 5. Record take over beat | Record with fake mic -> Stop -> Take chip -> Timed lyrics popup -> Sync settings | Chromium | **PASS** | Count-in, recording, take chip (`View timed lyrics`), mocked timed-lyrics popup, and `Audio and sync settings` panel all succeeded. |
| 6. Transcription degradation | Server `429`, `503`, `500`, network offline mid-request | Chromium | **PASS** | **Take preserved (`take_preserved=True`) in all 4 failure modes**; `429`/`503`/offline showed clear user-facing notices. |
| 6. Transcription degradation | Mic permission denied (`NotAllowedError`) | Chromium | **PASS (copy nit)** | Degrades safely without crash; showed `"No microphone found. Connect one and try again."` (Note: `NotAllowedError` mapped to "No microphone found" on headless Chromium when `enumerateDevices` had no audioinput; see UX copy review). |
| 7. Persistence | Reload, SW offline reload, IndexedDB blocked (private mode), two tabs | Chromium | **PASS** (with 2 notes) | Normal reload & offline SW reload restored song (`sw_active=True`). Private mode (IDB throwing `SecurityError`) stays usable and warns user (`warns_user_save_failed=True`). Two open tabs have no `BroadcastChannel` sync (last-write-wins risk if edited simultaneously). |
| 7. Persistence (WebKit) | Create song + import WAV + reload on WebKit | **WebKit** | **FAIL (FN-03)** | `Autosave failed: Error: Storage write failed` on every save! Diagnostic confirmed Playwright WebKit ephemeral context rejects `IDBObjectStore.put(Blob)` while accepting `ArrayBuffer` — and because `saveWorkspace()` puts `META_STORE` and `BLOB_STORE` in **one transaction**, failing a starter-beat Blob write **aborts saving even plain-text lyrics**! |
| 8. Backup / export / restore | Export -> Wipe site data -> Restore -> Compare byte-for-byte | Chromium | **FAIL (FN-01 CRITICAL)** | Exported `1,983,284` B backup containing lyrics + beat + `247,852` B take. On a fresh browser, **restore silently DROPPED the entire first song, its lyrics, and its vocal take** (`addedSongs === 0`!) because both original and clean browsers share hardcoded `id: 'session-1'` (`App.tsx:169` + `backup.ts:77-79`)! |
| 8. Backup / export / restore | Corrupt file & malformed negative-size blob (`size: -100`) | Chromium | **FAIL (SEC-05)** | Random garbage rejected cleanly (`That file is not a LYRIQ backup.`), **but `neg-blob.lyriqbackup` (`size: -100`, `type: "text/html"`) was accepted and imported without error!** |
| 9. Delete + Undo | Home card More -> Delete (2-tap confirm) -> Undo -> Delete again -> Reload | Chromium | **PASS** | Two-tap confirmation (`Delete` -> `Tap again to delete`), `Undo` toast restored the song cleanly, second delete permanently removed it after reload. Share button present. |
| 10. Settings, themes, routes, 404 | Look settings, theme switch, `/privacy`, `/player`, 404, `/classic`, `/mission-control` | Chromium + WebKit | **PASS (with FN-05)** | Theme switched (`default -> linear`), `/privacy` & `/player` rendered, `/classic` & `/mission-control` redirected to `/`, 404 returned HTTP 404 — **but 404 is bare Next.js default with NO link back to `/`** (dead end in standalone PWA!). |
| 11. Service Worker update | Cache hygiene + version bump (`v2 -> v3`) | Chromium | **PARTIAL / WARN (FN-06)** | Confirmed `/api/*` never cached (`api_cached=False`). Playwright `ctx.route("**/sw.js")` did not intercept Chromium's background SW update check; static audit of `public/sw.js:28-41` confirms `activate` deletes old `lyriq-*` caches when `VERSION` changes, **but `VERSION = 'v2'` is manual (not build-hashed) and `page.tsx` has no update/reload prompt (`controllerchange`)**. |
| Cross-device smoke | Pixel 7 (`412×915`) & Desktop (`1280×800`) | Chromium | **PASS** | Onboarding skip, song creation, and lyric typing succeeded cleanly. |

---

## 2. Phase 1 Findings

### FN-01 — Backup restore on a clean browser/new phone silently LOSES the user's first song, lyrics, and all its vocal takes (`session-1` ID collision)
- **Severity:** **Critical** | **Status:** CONFIRMED
- **Where:** `src/lyriq/App.tsx:169,1654-1663`, `src/lyriq/utils/backup.ts:71-86`
- **Steps to reproduce:**
  1. Open LYRIQ on a clean browser, skip onboarding, create a song (`Add -> Lyrics`), write lyrics, import a beat, record a take.
  2. Export backup via `Menu -> Back up everything` (`1.98 MB` `.lyriqbackup`).
  3. Clear site data (or open on a new browser/phone), skip onboarding, and restore via `Menu -> Restore from backup`.
  4. Inspect IndexedDB and Home.
- **Expected vs Actual:** Expected the restored song, its lyrics, its beat, and its `247 KB` vocal take to appear byte-for-byte; actual **silently drops the song (`id: 'session-1'`) and its take** because the clean browser already holds an untouched blank song with hardcoded `id: 'session-1'` and `mergeBackup()` skips any session whose ID already exists (`!haveSession.has(s.id)`). The toast even reports `"Restored 0 songs."` (or `"Everything in that backup is already here."` if no beat was imported)!
- **Suggested fix:** Give every initial blank song a random UUID/timestamp ID (never hardcoded `'session-1'`), AND in `mergeBackup()` drop untouched blank sessions (`isUntouchedBlankSong(s)`) before computing `haveSession`.

### FN-02 — Importing a corrupt or unreadable beat on a song that already has a beat permanently wipes the previous valid beat
- **Severity:** High | **Status:** CONFIRMED
- **Where:** `src/lyriq/components/Header.tsx:204-216`
- **Steps to reproduce:**
  1. Open a song and import a valid WAV beat (`beat-short.wav`).
  2. Now select a corrupt audio file (`audit/e2e/fixtures/corrupt.mp3`) from the beat picker.
- **Expected vs Actual:** Expected an error toast while preserving the song's existing working beat; actual calls `onImportBeat(immediate, null)` on line 205 (overwriting the good beat immediately) and then calls `onRemoveBeat?.()` on line 213 when decoding fails, leaving the song with **no beat at all** and no Undo.
- **Suggested fix:** Decode and validate the audio file *before* calling `onImportBeat()`, or restore the previous beat snapshot when `decodeBeatFile()` returns `null`.

### FN-03 — Single-transaction IndexedDB `Blob` write aborts saving plain-text lyrics when WebKit rejects `put(Blob)`
- **Severity:** High (Safari / WebKit risk) | **Status:** CONFIRMED (on Playwright WebKit ephemeral context; real iPhone untested)
- **Where:** `src/lyriq/utils/storage.ts:319-336`
- **Steps to reproduce:** Run `audit/e2e/phase1_final_checks.py` on Playwright WebKit (`webkit-2388`), type lyrics, import WAV, reload -> `Autosave failed: Error: Storage write failed`, all lyrics lost on reload. Isolated WebKit diagnostic showed `put(plainObj) === 'OK'`, `put(ArrayBuffer) === 'OK'`, `put(Blob) === TX_ERR`.
- **Expected vs Actual:** Expected lyrics (and audio) to persist reliably in WebKit; actual bundles `META_STORE` and `BLOB_STORE` (including 4 auto-created starter beat `Blob`s) into one transaction so any `Blob` serialization failure rolls back the user's lyrics too.
- **Suggested fix:** Store audio blobs as `{ data: ArrayBuffer, type: blob.type }` (WebKit-safe across all contexts) and commit `META_STORE` independently from `BLOB_STORE` so lyrics always persist even if an audio write fails.

### FN-04 — `BottomSheet` dialogs (`BeatsSheet`, `Menu`, `ItemSheet`) ignore the `Escape` key
- **Severity:** Medium | **Status:** CONFIRMED
- **Where:** `src/lyriq/components/home/BottomSheet.tsx:37-58`
- **Steps to reproduce:** Open Home -> `Add` -> `Beats` (`Start from a beat` dialog), then press `Escape`.
- **Expected vs Actual:** Expected the modal dialog to close on `Escape`; actual stays open because `onKeyDown` is attached to `<motion.div>` which never receives keyboard focus (`tabIndex` unset, no auto-focus, no `window` keydown listener).
- **Suggested fix:** Move focus into the dialog on open (with `tabIndex={-1}` and focus trap) and attach a `document` `keydown` listener for `Escape` while `open` is true.

### FN-05 — Missing custom 404 page strands standalone iPhone PWA users with no way back
- **Severity:** Medium | **Status:** CONFIRMED
- **Where:** `src/app/` (no `not-found.tsx` exists); `GET /nonexistent-404-audit`
- **Steps to reproduce:** Navigate to `http://localhost:3000/nonexistent-404-audit`.
- **Expected vs Actual:** Expected a themed LYRIQ 404 screen with a `"Back to LYRIQ"` link; actual renders Next.js's bare default 404 (`404 | This page could not be found.`) with zero navigation links (trapping users in `display: standalone` PWA mode where there is no URL bar or browser back button).
- **Suggested fix:** Add `src/app/(lyriq)/not-found.tsx` matching LYRIQ's theme with a clear `<Link href="/">Back to LYRIQ</Link>` button.

### FN-06 — Service Worker cache version is manually hardcoded (`v2`) with no user-facing update reload flow
- **Severity:** Low | **Status:** CONFIRMED (static + runtime inspection)
- **Where:** `public/sw.js:13,24,39`, `src/app/(lyriq)/page.tsx:13-18`
- **Steps to reproduce:** Inspect `public/sw.js` and `src/app/(lyriq)/page.tsx`.
- **Expected vs Actual:** Expected automatic build-tied cache busting and an `"Update ready -> Refresh"` prompt (or clean `controllerchange` reload) on new deploys; actual relies on manually remembering to bump `VERSION = 'v2'`, uses `skipWaiting()` + `clients.claim()` without notifying open tabs, and never caches `.jpg` assets (`lyrq-wallpaper.jpg`).
- **Suggested fix:** Generate `VERSION` from `VERCEL_GIT_COMMIT_SHA` / build ID at build time and listen for `navigator.serviceWorker` `controllerchange` (showing a non-disruptive "Update available · Reload" toast when not recording).

---

## Failing Test Names (Phase 1)
- `F2-CreateEdit :: sections-undo-redo-beats-esc-record` (`beats_sheet_ignores_Escape=True`)
- `F3-BeatImport :: failure-zero-corrupt-faketext` (`WIPED_PREVIOUS_GOOD_BEAT=True`)
- `F8-BackupRestore :: byte-for-byte-lyrics-beat-take` (`session-1` collision silently dropped restored song + take)
- `F8-BackupRestore :: corrupt-and-malformed-backups` (`neg_blob_size_accepted=True`)
- `F-WebKit :: safari-standin-full-smoke` (`persisted=False` due to WebKit `put(Blob)` aborting combined IDB transaction)

## Not Covered in Phase 1
- Real iPhone hardware (iOS Safari tab + Home Screen standalone PWA, hardware microphone, Bluetooth/AirPods routing, silent switch behavior, real iOS keyboard `visualViewport`).
- Live Groq Whisper transcription with real human singing/speech (Rule 5).
- Beat section drag/split/merge pointer precision on real iOS touchscreens (tested worker output & section editing programmatically).
