# Synthetic Research & Dogfood Beta Pass: LYRIQ (`my-music-os` @ `1c76fef`) — ⚠️ SYNTHETIC SIGNAL, NOT USER EVIDENCE

- **Date:** 2027-01-02
- **Target Build:** `APLUS17/my-music-os` (`HEAD` `1c76fef`, Next.js `16.5.3` production build served locally at `http://127.0.0.1:3000`)
- **Stack Used:** `vercel-labs/agent-browser` (`v0.45.1`, 5 isolated `--session` mobile browser daemons) + `travisseh/synthetic-user-feedback` (installed in `.claude/skills/synthetic-user-feedback/` with reusable `references/lyriq-personas.md`) + **`synthetic-user-research` guardrails strictly enforced**.
- **Viewports Tested:** `390×844` (iPhone 15 — Dogfood QA, Darius, Sam), `375×667` (iPhone SE — Maya), `360×800` (Compact Android — Devon).
- **Evidence Captured:** 62 browser screenshots in `user-research/2027-01-02-lyriq-beta-swarm/screenshots/`, zero source code read by any tester.

---

## 1. Lane Check (Checked Before Anything Ran)

| Question | Verdict | Reason / Alternative |
|---|---|---|
| Can a first-time songwriter comprehend Home, `+` capture dock, Writer, Lyric View, Loop pills, Mixer, and Settings without onboarding? | **In-lane ✅** | Answer lives directly in the UI copy, icons, and navigation hierarchy. |
| Do `/launch` and `/privacy` promises match what `/` actually does? | **In-lane ✅** | Direct artifact-to-artifact comparison (exact quotes vs live behavior). |
| Can target personas complete core mobile flows (beat import, sectioning, looping, writing, editing, copying/exporting, backup, delete+undo, error recovery) on `360px`–`390px` viewports? | **In-lane ✅** | Concrete task-completion & DOM/layout verification. |
| Are there functional, layout, theme, console, or accessibility defects in the live mobile app? | **In-lane ✅** | Empirical QA dogfooding via `agent-browser` (measured in browser, zero simulation). |
| Will songwriters pay \$49 (Founding 50) or \$9/mo, prefer LYRIQ over Apple Notes + Voice Memos long-term, or feel "delight/trust"? | **Out-of-lane 🔴 — REFUSED** | Synthetic models have no budget, no real songwriting habit, and infinite agreeableness. **Human method required:** 10–15 real-songwriter moderated sessions + unmoderated 7-day diary test + real landing-page/Founding-50 smoke test. |
| Does this beta pass validate public launch readiness? | **Out-of-lane 🔴 — REFUSED** | Synthetic evidence catches comprehension/IA/QA defects *before* human testing; it never validates market demand or real-device iOS audio ergonomics. |

---

## 2. Panel & Provenance

> **Provenance Caveat:** Every persona below is grounded in repository market research, competitive analysis, landing copy, PRD roadmap, and prior audit artifacts — **no raw 1:1 human songwriter interview transcripts exist in the repo yet**. Therefore, all persona findings are capped at synthetic-method floor confidence and exist to sharpen fixes and human test hypotheses.

| Agent / Persona | Viewport | Grounded In (Provenance) | Posture |
|---|---|---|---|
| **Dogfood QA Hunter** (`dogfood-qa`) | `390×844` | `vercel-labs/agent-browser` `dogfood` taxonomy (empirical browser QA, non-synthetic) | Systematic bug hunter (0 source code read) |
| **1. Darius — Late-Night Beat-Dropper** (`persona-darius`) | `390×844` | `LANDING_PAGE_COPY.md` ("Two-App Toggle", "47 voice memos"), `PRD Roadmap` (`r/makinghiphop`), `Market Research` (rhyme speed, beat loops) | Impatient, thumb-only, taps first, never reads help |
| **2. Maya — Skeptical Notes+VoiceMemos Loyalist** (`persona-maya`) | `375×667` | `LANDING_PAGE_COPY.md` (anti-ghostwriter, Notes inertia), `Market Research` (LyricStudio paywall/confusion complaints), `public/launch/index.html` FAQ | **Hostile / Low-Attention** — cross-examines `/launch` vs `/privacy` vs `/`, hunts for lock-in, quits in <30s |
| **3. Devon — Beat-First Producer-Writer** (`persona-devon`) | `360×800` | `PRD Roadmap` (BeatStars beat->write->record loop), `Market Research` (section markers, vocal takes, DAW handoff) | Strict audio workflow expectations; tests section editing + corrupt-beat & mic failure |
| **4. Sam — Cold-Click First-Timer** (`persona-sam`) | `390×844` | `Market Research` (onboarding confusion), `audit/06-ux-a11y.md` (hidden affordances), commit `d1dd88d` (onboarding removed) | **Zero-Context / Low-Confidence** — lands cold on `/`, takes every icon/word literally |

---

## 3. Triangulated Findings (Ranked by Cross-Agent Convergence)

> Every synthetic usability/comprehension finding is labelled **[SYNTHETIC]** in-row so labelling survives copy-paste. Empirical browser/DOM bugs are labelled **[EMPIRICAL QA]**.

| # | Finding (Labelled) | Artifact Evidence (Quoted Verbatim) | Agents Affected | Confidence |
|---|---|---|---|---|
| 1 | **[SYNTHETIC] Bottom editor dock uses 4 unlabeled cryptic icons AND shifts button positions when toggling Writer ↔ Lyric View** | Writer footer slots: `[< ≡ ("Switch to Lyric View")]`, `[Sliders ("Open tracks and recording sheet")]`, `[Play]`, `[Record ("Start recording")]`. Lyric View shifts them left to `[Sliders]`, `[Play]`, `[Record ("Record take")]`, `[📄 > ("Back to Writer screen")]`. All 4 have `innerText: ""`. | **4 / 4 personas** (Darius, Maya, Devon, Sam) | **High (synthetic convergence)** |
| 2 | **[SYNTHETIC] Identical top-right gear icon opens two unrelated dialogs (`Settings` on Home vs `Audio Settings` in Song), while `/privacy` calls it `"Menu"`** | Home gear (`aria-label="Settings"`) opens `"THEME"`, `"FONT"`, `"LIBRARY BACKUP"`. Editor gear (`aria-label="Studio settings"`, `title="Audio, sync & theme settings"`) opens `"Audio Settings"` (`"MIX"`, `"MONITORING"`, `"RECORDING"`) with **no sync or theme controls**. Meanwhile bottom sliders icon (`"Open tracks and recording sheet"`) has no volume sliders. | **4 / 4 personas** (Darius, Maya, Devon, Sam) | **High (synthetic convergence)** |
| 3 | **[SYNTHETIC] `/launch` & `/privacy` contain direct copy mismatches and a broken `"Send feedback"` dead-end** | `/privacy` says `"Use Menu, Back up everything"` and `"Questions or something wrong? Use Send feedback in the app menu"` — no `"Send feedback"` item exists anywhere in `/`. `/launch` FAQ says `"Recordings are only sent off to be transcribed"`, while `/privacy` reveals `"the take's audio and the lyrics you wrote for that section are sent to our transcription provider (Groq)"`. | **3 / 5 agents** (Maya, Dogfood QA, Sam) | **High (verbatim artifact mismatch)** |
| 4 | **[SYNTHETIC] No visible `"+ Add section"` button; adding sections requires undocumented double-Enter (which spawns `"BRIDGE"` and leaves a trailing `\n`) or duplicating & erasing a verse** | Writer shows zero `+ Add section` control; `...` (`"Stanza actions"`) only shows `"Duplicate Stanza"` on a 1-section song. Double-Enter silently spawns `"BRIDGE"` (from `VERSE`) or duplicates `"HOOK"` while leaving a trailing newline (`\n`). | **3 / 5 agents** (Maya, Sam, Dogfood QA) | **High (synthetic convergence)** |
| 5 | **[SYNTHETIC] Section looping is absent from Writer and hidden behind an unhinted double-tap in Lyric View (and vanishes if toggled off in Writer)** | Writer has no loop button until activated in Lyric View via 2 taps on an already-selected tab (`"Hook"` → desktop-only `title="Tap to loop Hook"`). Returning to Writer reveals `"Loop enabled (Click to disable)"` which disappears completely when clicked off. | **2 / 2 audio-focused personas** (Darius, Devon) | **High (reproduced across 2 sessions)** |
| 6 | **[SYNTHETIC] No plain-text / PDF export; Copy Lyrics is buried inside the audio Mixer sheet behind an unlabeled icon, and Backup produces a 1 MB proprietary binary** | No Export TXT/PDF/Copy control on Writer or Lyric View. Only in-song copy is `"Share take or song"` (icon-only) inside `"Tracks and recording mixer"` → `"Lyrics copied."`. `"Back up everything"` downloads `lyriq-backup-2027-01-02.lyriqbackup` (`LYRIQBK1`, `1,027,866 bytes` for 1 text-only song because 4 starter beats are bundled). | **3 / 5 agents** (Maya, Darius, Sam) | **High (verbatim + file inspection)** |
| 7 | **[SYNTHETIC] Home song card `"More"` (`...`) button is invisible (`opacity: 0`) AND Search has zero visible mobile affordance** | Home song cards (`"Neon Skyline"`, `"Midnight Rain"`) hide `Pin / Share / Delete` behind an `opacity: 0` `"More"` button / context menu; no search bar, search icon, or pull-down hint is visible on Home (`Search songs, lyrics, and beats` only surfaced via `Ctrl+K`). | **3 / 5 agents** (Sam, Dogfood QA, Darius) | **High (DOM verified + 3 agents)** |
| 8 | **[SYNTHETIC] Home `+` fan-out expands into 3 unlabeled icons and reuses the identical `+` pill for `"New song"`** | Tapping `"Add"` (`+`) fans out `[eighth-note]` (`"Pick a beat"`), `[+]` (`"New song"`), `[red dot]` (`"Record voice idea"`) with `innerText: ""`. Empty card rotating prompts (`"Drop a beat"`, `"Start a song"`) look tappable and cause dead taps (Darius). | **3 / 4 personas** (Darius, Maya, Sam) | **High (synthetic convergence)** |
| 9 | **[SYNTHETIC] `/launch` FAQ `"What if a section is wrong? Drag it into place, or rename it."` does not match the app** | No draggable beat section boundaries or timestamps exist anywhere in Writer, Lyric View, `"Backing Beat"`, or Tracks/Mixer sheet. Section rename is restricted to 8 fixed presets (`HOOK`, `VERSE`, `CHORUS`, `BRIDGE`, `PRE-CHORUS`, `INTRO`, `OUTRO`, `STANZA`). Selecting built-in `"Night Drive"` creates a single `0:08` `"VERSE"` (`"Write Loop..."`), not multiple sections. | **3 / 4 personas** (Devon, Maya, Darius) | **High (artifact mismatch)** |
| 10 | **[EMPIRICAL QA] `/launch` hero `<h1>` `"Write songs"` overflows its container at `375px` and `390px`** | `h1ClientW: 326`, `h1ScrollW: 352` at `390px` (`311px` vs `339px` at `375px`), pushing `"s"` right to the viewport edge (`dogfood-01c-launch.png`, `maya-01-launch.png`). | **2 / 2 `/launch` testers** (Dogfood QA, Maya) | **Confirmed (DOM + screenshot)** |
| 11 | **[EMPIRICAL QA] `Delete Stanza` immediately deletes lyrics with no confirmation and no touch-accessible Undo** | `...` → `"Delete Stanza"` removes the section + lyrics immediately with zero confirmation and zero visible Undo toast or button (only desktop `Ctrl+Z` restores it; mobile touch users have no Undo control anywhere in Writer). | **2 / 5 agents** (Dogfood QA, Sam) | **Confirmed (DOM + screenshot)** |
| 12 | **[EMPIRICAL QA] `Reorder Stanzas` mode clips wrapped lyric lines (`clientHeight: 112 < scrollHeight: 140`) & grip handles are keyboard/a11y unreachable** | Narrowing stanza cards for reorder wraps text onto an extra line without recalculating `<textarea>` height (`dogfood-02f-reorder-mode.png`). 6-dot drag handles are `28×28px` non-button `<div>`s with no `aria-label` or Move Up/Down buttons. | **3 / 5 agents** (Dogfood QA, Devon, Sam) | **Confirmed (DOM + screenshot)** |
| 13 | **[EMPIRICAL QA] Tracks & Recording Mixer sheet ignores `Zen Linen` light theme & leaves Writer interactive behind expanded dialog** | In `Zen Linen` light theme, `"Tracks and recording mixer"` stays hardcoded pitch-black (`dogfood-04g-zen-linen-tracks.png`), and when expanded, underlying Writer inputs/buttons remain interactive in the accessibility tree. | **Dogfood QA** | **Confirmed (DOM + screenshot)** |
| 14 | **[SYNTHETIC] No rhyme highlighting / rhyme-assist tool found anywhere in Writer, Lyric View, or Settings** | Focused lyrics `<textarea>` shows plain text only with no keyboard accessory bar, rhyme toggle, or syllable tool (`darius-04-writing-and-dock.png`, `dogfood-03c-after-delete-stanza.png`). | **2 / 5 agents** (Darius, Dogfood QA) | **Confirmed (live UI check)** |
| 15 | **[SYNTHETIC] Narrow-screen clipping & below-the-fold traps (`360px` / `375px`)** | On `360×800`, Writer top beat pill clips `"rnb-groove-95bpm · 95 ..."` (cuts off `"BPM"`), and Tracks lane clips `"rnb-groove-..."` with an empty gray bar instead of waveform. On `375×667`, `"Settings"` hides `"LIBRARY BACKUP"` below the fold with no scroll indicator, and section picker dropdown (`"HOOK"` at `top: 48px`) overlaps header zone. | **2 / 2 compact-screen personas** (Devon, Maya) | **Confirmed (DOM + screenshot)** |
| 16 | **[SYNTHETIC] Terminology inconsistency across screens + minor `/player` & `/launch` polish** | Mixes `"ideas"` vs `"songs"` vs `"Untitled Track"` vs `"Untitled Song"`, `"Stanza"` vs `"sections"`, and counts `"4 beats"` in `"LIBRARY BACKUP"` before user imports any beat. `/player` (`CDX-2089`) overlaps time digits (`01`/`00`) and clips 5th preset `"B..."`; `/launch` FAQ accessible names drop the second digit (`"0 Does it write for me? +"`). | **3 / 5 agents** (Sam, Darius, Dogfood QA) | **Confirmed (DOM + screenshot)** |

---

## 4. What Worked Cleanly (Verified Empirically — Do NOT Regress)

- **Zero uncaught JS/page errors** across `/`, `/launch`, `/privacy`, `/player`, and `/does-not-exist-404`, and **zero horizontal page overflow** (`scrollWidth <= innerWidth`) on `360px`, `375px`, and `390px` viewports.
- **Corrupt beat import protection (previously `FN-02`) is FIXED:** Importing `corrupt-beat.mp3` onto a song with an existing beat shows `"This audio file could not be read. Try exporting as WAV or MP3."` AND preserves the existing beat intact and playable (verified independently by Devon & Dogfood QA!).
- **Missing microphone handling:** Displays `"No microphone found. Connect one and try again."` cleanly without breaking state.
- **Full reload persistence:** Theme (`Zen Linen`), song title, multi-section lyrics, and imported `.wav` beat blob all survived full browser reload and played audio cleanly.
- **Custom 404 page (previously `FN-05`) is FIXED:** Clean `"That page isn't here"` screen with working `"Back to LYRIQ"` link.
- **Bottom dock clearance in `OUTRO`:** `153px` vertical clearance above playback scrubber when scrolled to the bottom of `OUTRO` (no occlusion while typing).
- **Home song delete confirmation + Undo:** Two-tap `"Tap again to delete"` + `"Deleted ..."` toast with working `"Undo"` restored deleted songs cleanly (once the hidden menu was opened).

---

## 5. Fixes Now (Justified Directly by Empirical Bugs + High-Convergence Synthetic Signals)

### P0 — Ship Before Next Beta Cohort (High Impact, Small-to-Medium Effort)
1. **Fix `/launch` hero H1 mobile overflow (`DF-01`)** — Reduce mobile `font-size` clamp on `.hero h1` (e.g., `min(50px, 12.2vw)`) so `"Write songs"` fits inside `360px–390px` with clean margin.
2. **Fix `/launch` & `/privacy` copy contradictions + remove/wire `"Send feedback"` (`DF-05`)** — Either wire a real feedback link (`mailto:` or form) on `/privacy` & in `Settings` or remove the dead-end reference; update `/launch` FAQ `"Where are my songs?"` to accurately mention section lyrics sent to Groq for transcription timing; align `"Menu"` -> `"Settings"` and remove phantom waitlist wording.
3. **Add touch Undo toast to `Delete Stanza` (and visible mobile Undo/Redo) (`DF-02`)** — Never destroy a written verse/hook with 1 tap and zero mobile Undo; show a `"Deleted Hook · Undo"` toast (matching Home's song delete UX) or require two-tap confirm.
4. **Make Home song card `...` menu & Search visibly discoverable on mobile** — Show a subtle visible `...` (`More`) button on song cards (not `opacity: 0`) and a clean Search icon in the Home top rail so mobile users don't need `Ctrl+K` or blind long-press.
5. **Stabilize & clarify the Editor bottom dock + `+` Home fan-out** — Keep `Play`, `Record`, and `Tracks/Mixer` in fixed horizontal slots between Writer and Lyric View (don't shift muscle memory), add tiny labels or unambiguous icons to the 3 Home `+` fan-out actions (`Beat`, `Song`, `Record`), and make the empty-state card CTA tappable (or clearly passive).
6. **Surface Loop & Share/Export Lyrics directly in Writer** — Add a direct `Loop` toggle pill in Writer (or make the Lyric View double-tap explicit with a visible loop icon/hint), and put a 1-tap `Copy / Export TXT` action in Writer's top menu instead of hiding it inside the audio Mixer sheet.
7. **Add a quiet `"+ Add section"` button at the bottom of Writer** — Don't force users to discover double-Enter (and trim the trailing `\n` when double-Enter creates a section).

### P1 — High-Value Polish Before Public Launch
8. **Fix `Reorder Stanzas` `<textarea>` height recalculation (`DF-03`) & add `44×44px` accessible Move Up/Down or button-wrapped drag handles (`DF-06`)**.
9. **Theme the Tracks & Recording Mixer sheet for `Zen Linen` light mode (`DF-04`)** and apply `inert`/focus-trap when expanded (`DF-06`).
10. **Clarify Settings vs Audio Settings icon/title** — Use a distinct icon for Editor `Audio Settings` (e.g., sliders/knobs or label `"Audio"`) so it doesn't masquerade as global `"Settings"`, fix its misleading tooltip (`"Audio, sync & theme settings"`), and add a scroll shadow/compact layout in `Settings` on `375×667` so `"LIBRARY BACKUP"` isn't hidden below the fold.
11. **Reconcile `/launch` `"Drag it into place, or rename it"` claim** — Either clarify FAQ copy to `"Reorder sections or pick a label"` or ship actual beat-boundary dragging + custom section naming.
12. **Tighten `360px` beat pill truncation (`95 BPM` shouldn't clip), trim starter beats from text-only backups (or offer "Export lyrics (.txt)"), and fix `/player` `CDX-2089` digit overlap & `/launch` FAQ accessible numbering (`DF-07`)**.

---

## 6. For Real Humans — Follow-Up Research Plan

> *This synthetic + dogfood pass bought sharper fixes and better questions — **not** user validation. Run these 4 real-human studies after landing the P0 fixes above:*

| # | Hypothesis (Generated by This Pass) | Human Research Method | Sample (`n`) | What Confirms vs Refutes |
|---|---|---|---|---|
| **H1** | Removing onboarding (`d1dd88d`) + icon-only controls causes first-time mobile songwriters to stall >30s when starting their first beat-synced song or looping a hook. | **Unmoderated or moderated 15-min mobile usability test** (real iPhones & Androids, think-aloud, zero hints; task: "Import your own beat, loop the chorus, write 4 bars, copy lyrics to text your producer"). | `n = 6–8` independent songwriters (mix of Notes+VoiceMemos users and LyricStudio/BandLab users) | **Confirms:** >= 3/8 stall >30s or fail to find Loop / Copy Lyrics / Add Section. **Refutes:** >= 6/8 complete all 4 sub-tasks in <3 min without help. |
| **H2** | Real songwriters care about plain-text `.txt`/Notes copy-out and feel lock-in anxiety with `.lyriqbackup` binary-only backups. | **Task-based usability + 5-min post-task interview** ("Show me how you'd move this song into your studio session or phone notes"). | `n = 6–8` (same sessions as H1) | **Confirms:** Users look for `.txt`/Copy/AirDrop and express hesitation when shown `.lyriqbackup`. **Refutes:** Users only need clipboard Copy or stay purely inside LYRIQ. |
| **H3** | Real iPhone Safari + standalone PWA hardware recording/playback (CoreAudio latency, AirPods unplug, virtual keyboard over `visualViewport`, Groq transcription accuracy over speaker bleed) holds up during an actual 10-min songwriting session. | **In-situ 7-day beta diary study** on physical iPhones (iOS Safari + Add to Home Screen) & Android Chrome with 10 real songwriters (`r/makinghiphop` / BeatStars cohort). | `n = 10` active mobile songwriters | **Confirms:** >= 6/10 finish & export >= 1 real song draft within 7 days with zero lost takes. **Refutes:** Audio glitches, keyboard occlusion, or transcription errors cause drop-off after Day 1. |
| **H4** | Songwriters will convert on the `/launch` value prop ("Write songs to your beats — never writes for you") and pay for Pro / Founding 50. | **Real-world smoke test + 5 discovery interviews** (never synthetic!): track actual `/launch` -> `/` -> 1st saved song funnel + run Founding 50 offer with real checkout/waitlist commitment. | `n = 50–100` organic visitors (`r/makinghiphop` Beat Drop Thread) + `n = 5` discovery calls | **Confirms:** Real behavioral completion (>25% write >= 4 lines) and actual card/email commitments. **Refutes:** Bounce on `/launch` or zero real conversions despite clean UX. |
