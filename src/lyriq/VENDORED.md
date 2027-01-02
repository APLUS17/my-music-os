# `src/lyriq/` is a vendored copy of the minimal LYRIQ editor

Source: `APLUS17/LYRIQ-Minimal-Public`, `main` @ **b23e047**. It is the app served at `/`.
Treat it as upstream code: fix things there first, then re-sync, rather than diverging.

## Differences from upstream (keep this list short)

1. `motion/react` -> `framer-motion` (same API; `motion` isn't a dependency here).
2. `services/ai.ts`: `getAiFeatures()` reads `/api/health` once. `analyzeBeatArrangement` and
   `fetchSongSuggestions` throw `ai_unavailable` immediately when the server says the feature is
   off, so a whole beat is never uploaded just to be refused.
3. `App.tsx` + `components/LyricToolbar.tsx`: the **Suggest** button/menu item only appears when
   the server offers suggestions.
4. `__tests__/`: `node:test` -> `vitest`, each file pinned to the `node` environment. Their
   Express `server.test.ts` was dropped (there is no Express server here).
5. Not copied: `main.tsx`, `server.ts`, `vite.config.ts` (replaced by `src/app/(lyriq)/` and `src/app/api/`).
6. **Beat sectioning is ours.** `utils/structure/` + `services/structureAnalysis.ts` (new files) do the
   sectioning in a Web Worker. In `App.tsx`, `runBackgroundBeatAnalysis` calls `analyzeBeatStructure`
   instead of `analyzeBeatArrangement` (server), `isFinalArrangement` replaces the `source === 'ai'`
   checks, and `handleConfirmReanalysis` runs `markRepeatedLyricsAsHook`. Sections get beat-style names
   (Intro, Hook, Verse, Bridge, Outro). `types.ts`: `BeatAnalysis`
   gains `source: 'local-structure'`, `version`, `groups`; `ArrangementSource` gains `'structure'`.
   `utils/audio.ts` gains `decodeToMono`. `components/Header.tsx`: the import message no longer
   quotes the instant draft's BPM and section count ("loaded • finding sections…"); `App.tsx`
   announces the real ones when the analysis lands ("Sections ready: 8 sections • 140 BPM").

7. **Loop playback is click-free (ours).** `utils/mixer.ts` + `hooks/useAudioEngine.ts`. A section loop used
   to wrap by seeking the beat's media element and dipping the gain at that instant. Measured with a
   continuous tone: every wrap was a hard cut (one sample jumping ~98% of full scale), because the playback
   context's clock only advances in ~23 ms steps, so a 3-8 ms fade scheduled "now" ran in the past. Now:
   - while a section loops, the beat plays from a decoded copy of just that section
     (`AudioBufferSourceNode`, `loop = true`) with its end cross-faded into the audio before its start
     (`renderLoopRegion`), so the seam is continuous and the loop length is exact; the media element keeps
     running muted underneath and is the fallback while the copy decodes;
   - the playhead follows that loop's audio clock, and the vocal restart is booked on the same clock ahead of
     each wrap, so beat and vocal land on the same sample;
   - every fade is scheduled `scheduleMargin()` (>= 25 ms, from `baseLatency`) ahead of `ctx.currentTime`;
     vocal sources have their own fader and crossfade instead of stopping dead.
   Verified by recording the context's output (an AudioWorklet tap) while looping a continuous-phase tone:
   old engine 4 clicks in 4 wraps, new engine 0 in 4 (mid-file section) and none in steady-state wraps.
   `__tests__/loopRegion.test.ts` covers the seam maths.

8. **Vocal drift check tolerates iPhone's clock (ours).** `utils/vocalDrift.ts` (new) + `utils/mixer.ts`.
   `syncVocalBufferPlayback` used to restart the vocal whenever it was more than 80 ms from the song clock,
   checked every frame. iOS Safari reports the beat element's position late and in coarse steps, so that
   fired constantly and the vocal sounded choppy. Now it learns the normal offset after each start and only
   corrects drift that leaves it by more than 200 ms for 300 ms, at most once every 1.5 s. Seeks and loop
   wraps still restart the vocal at once. Tests: `__tests__/vocalDrift.test.ts`.

9. **Mobile fixes (ours).** The new flat dock (`MasterPlaybackDock.tsx`) plus: safe-area padding on every
   top bar (`Header`, `LibraryView`, `KaraokeLyricsModal`, notices), `h-dvh` root, 44 px touch targets
   (`hit-44` utility in `index.css` for icon buttons, `min-h-[44px]` for menu rows), song delete with
   Undo (`handleDeleteSession` / `restoreDeletedSession` in `App.tsx`), keyboard bar lifted clear of
   the dock bubble, dock menu opens Sync settings directly when it would hold one item.
10. **Auto latency reads the beat's context (ours).** `utils/mixer.ts` (`getPlaybackOutputLatencySec`),
   `utils/audio.ts` (`resolveAutoLatencySec`, `RecordingResult.inputLatencySec`), `hooks/useVoiceRecorder.ts`.
   Take placement used to subtract the *capture* context's `baseLatency + outputLatency`, but the beat plays
   through the mixer's `'playback'` context, which buffers more. Now, when the beat is playing and routed
   through the mixer, auto latency = mixer `baseLatency + outputLatency` (read with the first chunk) + the mic
   track's `latency`; otherwise it falls back to the old reading. Safari reports no `outputLatency`, so
   iPhone still undercounts until loopback calibration lands.

11. **Apple-style look (ours).** `index.css` remaps the theme to the LYRIQ design system (the same tokens as
   `/launch`): the `amber-*` scale now resolves to Electric Link blue (#2997ff), `zinc-*` and `ios-*` to the
   Apple grays (Obsidian, Carbon #1d1d1f, Steel, Ash, Porcelain), titles use SF Pro Display instead of
   Cormorant, `font-mono` is SF Pro with tabular figures, Tailwind shadows become a 1px keyline and radii
   grow (sheets 20px, cards 28px). Components only had hard-coded hex surfaces, drop shadows and a few
   uppercase labels swapped. Song-section colors are untouched and remain the only warm accent.

12. **Swappable design systems (ours).** Apple (#11) is the default; other systems are entries in
   `themes/themes.json` (role colors, fonts, radii, shadow, source URL). `npm run themes`
   (`scripts/themes/build-themes.mjs`) expands each into `themes/themes.css` as a `:root[data-theme=id]`
   override of every token the Tailwind classes read (zinc + amber scales, `ios-*`, white/black, radii,
   shadows, fonts) plus `--lq-*` semantic tokens. The mapping is by role, so light themes work too
   (`white` = ink, `black` = page). Pick with `?theme=<id>` (remembered) or Settings in the songs
   menu (`components/LookSettingsSheet.tsx`); `themes/index.ts` has the inline boot script that sets the
   theme before first paint. Components use tokens only (`bg-ios-sheet`, `bg-[var(--lq-cta)]`, ...);
   canvas drawing reads them via `lib/themeColors.ts` (`ink()`, `accent()`). To add a system: add a
   JSON entry, run `npm run themes`. Section colors stay per-section in every theme.
   An optional `type` block applies the system's DESIGN.md typography (font weights incl. Linear's 510/590,
   font features, title/label/lyric/lyric-view/time-pill styles) through `data-lq` hooks on those elements;
   `fontNote` records which fonts are the spec's and which are free substitutes.
   **Font pairs** are a separate user setting (`fonts.pairs` in the same JSON, default `unbounded`):
   a UI font (buttons, menus, titles) plus a label font (section labels, time pills), all free Google
   Fonts. They are emitted as `html:root[data-font=id]` so they beat any theme; lyrics keep the theme's
   text face via `--lq-font-lyric`. Pick with `?font=<id>` (`?font=theme` = the theme's own fonts) or
   Settings > Font.

## Server side (ours, not vendored)

- `src/app/api/transcribe-audio` -> Groq Whisper with word timestamps, your written lyrics as the
  `prompt` hint, mapped to lyric lines by `src/lib/server/whisperLines.ts`.
- `src/app/api/health` -> `{ ai, features: { transcription, arrangement, suggestions } }`.
- `src/app/api/analyze-beat`, `song-assistant` -> always `503 ai_unavailable` (beat sectioning is
  local; no AI service is wired for suggestions).
13. **Lyrics button in the expanded dock (ours).** `MasterPlaybackDock.tsx`: the expanded sheet's bottom-left
   dots button is now a speech-bubble quote button (`LyricsQuoteIcon`, inline SVG in `currentColor`) that opens
   the timed lyrics, same as swiping the sheet up. The "Swipe up for lyrics" hint line (`getDockHint`) is gone.
   Dock options (Mute vocals, Retry transcription, Snap to bar, Sync settings) stay on the collapsed bar's dots.
   Collapsed bar waveform: a tap opens the dock (no seek); a 220 ms hold or an 8 px horizontal drag scrubs, with
   the time pill scaling up as feedback; a swipe up opens the dock. Section colours (`getSectionColorPalette`) are
   one fixed hue per type at three opacities (verse is always amber, never the theme accent), so every section shows
   its colour ahead of the playhead and played vs upcoming differ by opacity only.

14. **Blank-song actions (ours).** A song with no beat and no take (and nothing recording) shows two floating
   round buttons instead of the transport bar: "upload beat" bottom-left (`AddBeatIcon`, a `<label>` for the
   header's hidden file input `BEAT_FILE_INPUT_ID`, so the picker opens natively on iOS) and a mic bottom-right
   that starts recording. The header hides "Add Beat" until the song has a beat or a take (`hideBeatButton`).
   `isBlankSong` / `hasNoBeatOrTakes` are computed in `App.tsx`.

15. **Home screen (ours).** The app opens on `components/home/mind/MindHome.tsx` (Dec 2026; it replaced
    ProjectsHome, HomeCarousel, IdeasScreen and BeatsScreen). Two tabs in a bottom bar with the Add pill in the
    middle:
    - **Everything:** italic search, type chips (Lyrics, Recordings, Songs and beats, Ideas, Inspo) and
      songbook chips, then a masonry grid of cards (`ItemCard`): lyric/idea text, recordings with play +
      waveform, song and beat covers with play. Paged 60 at a time. Tap opens `ItemSheet` (text, playback,
      "LYRIQ put this in <songbook>", "Goes with", one button into the editor, Pin / Song info / Turn into
      song / Let go). Items come from `utils/mind/fromLibrary.ts` (`itemsFromLibrary`).
    - **Songbooks:** `SongbooksWeb`, an SVG web of the engine's songbooks (tap a label to zoom, tap a dot to
      focus, < > hop through related with a trail, shuffle, View panel with Color by and type/source toggles).
      Taps are resolved to the nearest dot (the dots are small and the camera animates).
    - **Add** (`AddFab`) keeps Lyrics / Beats / Record and adds **Quick line** (`KeepSheet`), which saves a
      line as an idea without opening the editor. Imported or dropped beats now land on the home as cards
      (they no longer start a song right away); "Write over this beat" on the card does.
    - **First run:** a brand-new home is bare (Everything title, a "Start with a line…" row that opens Quick
      line, and a mic beside it). The welcome wheel is the only intro; the old Get started card and its 4-step
      walkthrough (`GetStarted.tsx`) were removed in #18.
    - The engine runs after first paint (`useMind`), songbook ids/names are kept in
      `lyriq.mind.songbooks.v1`, and meaning vectors are added when the server has an embedding key.
    - Song info (`SongInfoSheet`) and Pin (`isFavorite`) are unchanged; `utils/library.ts` is still used.
16. **LYRIQ Mind engine (ours).** `utils/mind/`: auto tags, related bits with reasons, auto songbooks
    (clusters) with names, stable ids across runs, new-bit placement, shuffle. Pure and offline; the home (#15) runs it. `utils/rhyme.ts` now exports `getRhymeKey` for it. See `utils/mind/README.md`; tests and the accuracy
    floors are in `__tests__/mind.test.ts`.
17. **Mobile polish pass (ours, from an Impeccable audit).** Not upstream yet, port these back or re-apply on re-sync:
    toast no longer double-translates (`index.css` `lq-toast-in`); bounce curves replaced by the ease-out one;
    `prefers-reduced-motion` keeps a short fade (`lq-fade`) for arriving things instead of killing all motion;
    44px hit areas on the take chip (`MasterPlaybackDock`), Home filter chips and search (`MindHome`), item-sheet actions,
    Settings close and the timed-lyrics Insert pill; 12px timestamps and sync hints; Home filter chips are a
    `group` with `aria-pressed` (not a `tablist`); Get started card also opens with Space.

## Re-syncing

Copy upstream `src/{components,hooks,services,utils,lib}`, `App.tsx`, `types.ts`, `index.css` over
this folder, re-apply the differences above, run `npx tsc --noEmit` and `npx vitest run src/lyriq`.
18. **Calmer first run + hidden Songbooks (ours, from an Impeccable shape pass).** Not upstream, re-apply on re-sync:
    - `MindHome.tsx`: removed the Get started card/walkthrough and the sparkle icon; the Everything/Songbooks bottom
      tabs and the songbook chip row are gone, the Add button stands alone. Songbooks (the engine, the "Goes with"
      links and `SongbooksWeb` are untouched) now open from a Menu row that shows only at `SONGBOOKS_MIN` (12) items or
      more, as a view with a back button; the view is not persisted. Cards no longer show a songbook name.
    - `ItemSheet.tsx`: dropped the "LYRIQ put this in {songbook}" row (it named a hidden concept).
    - `MasterPlaybackDock.tsx`: the blank editor's two round buttons now have visible 12px labels ("Add beat", "Record").
    - Left alone on purpose: themes, fonts, Settings, gradient initial cover tiles.
    - `MindHome.tsx`: tapping a song card opens the editor directly (no "Open song" sheet in between). Takes, beats and
      lines still open their card. Pin and Song info for songs are not reachable from Home for now.
19. **Record from Home really records (ours).** `App.tsx` `handleQuickRecord` (Add > Record, and the mic on an empty
    home): wakes the mixer and mic inside the tap (iOS needs the gesture), opens the blank idea without the keyboard,
    and an effect starts the count-in once that song is active. `MindHome` takes `onQuickRecord` instead of
    `onQuickIdea` (removed with `handleQuickIdea`).
20. **4-count and playhead fix (ours).** `hooks/useVoiceRecorder.ts`: the record pre-roll is always one bar (4 beats), it was
    2 bars (8 beats) at 115 BPM and up. `MasterPlaybackDock.tsx`: the expanded playhead line and knob share one x clamped inside
    the canvas, and the `rounded-xl overflow-hidden` wrapper around the canvas is gone (it clipped the knob at 0:00).
21. **Straight in from Home (ours).** `MindHome.tsx` `open`: a song card, a beat card and a take that belongs to a song go
    straight to the editor (beat starts a song over it); lines and loose recordings still open the card sheet.

20. **Ideas are a state, not a type (ours).** `isIdeaSession` in `utils/library.ts` decides it from the content: a session stays an
    idea until it has a name of its own (not "Untitled Track", not the imported beat's name) or two kinds of content (lyrics, a
    take, a beat). It then moves to Songs by itself. The old `isIdea` flag is ignored; "Turn into song" and the promote-on-open
    are gone.
22. **First look around (ours).** `components/onboarding/GuideTour.tsx` puts thin boxes on the main controls, showing where things are
    rather than an order to do them in. Home: +, then Beat / Song / Record as three equal ways in. Editor: beat, page and record at
    once. Each screen shows once, only for people who started with no songs, and goes as soon as something is used. Wording and rules
    live in `utils/guide.ts`; controls are marked with `data-guide="..."`, so keep those attributes on re-sync. `?onboarding=1` replays.
