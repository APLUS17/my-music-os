# Claude Code Handoff — LYRIQ Beta Swarm (2027-01-02)

This branch adds:
1. **Installed skill + reusable grounded personas:** `.claude/skills/synthetic-user-feedback/` (with `references/lyriq-personas.md`)
2. **Full triangulated beta swarm report:** `user-research/2027-01-02-lyriq-beta-swarm.md`
3. **Curated mobile visual evidence:** `user-research/2027-01-02-lyriq-beta-swarm/screenshots/` (`360×800`, `375×667`, `390×844`)

---

## Suggested Prompt for Claude Code

> Read `user-research/2027-01-02-lyriq-beta-swarm.md` (focusing on Section 3 and Section 5). Implement all **6 P0 fixes** first, then verify each fix on mobile viewports (`360×800`, `375×667`, `390×844`) using `agent-browser` against a local production build (`npm run build && npx next start -p 3000`). Keep all "What Worked Cleanly" guarantees green (0 JS errors, 0 horizontal overflow, corrupt-beat preservation, reload persistence, custom 404, 153px OUTRO clearance).

## Ordered Fix Checklist (from Report)

### P0 — Do First (Before Next Human Beta Cohort)
- [ ] **DF-01 (`/launch` H1 mobile overflow):** Clamp `.hero h1` font size in `public/launch/index.html` so `"Write songs"` fits inside `360px–390px` (`h1ScrollW <= h1ClientW`).
- [ ] **DF-05 (`/launch` & `/privacy` copy + `"Send feedback"` dead-end):** Reconcile `/launch` FAQ `"Where are my songs?"` with `/privacy` (disclose section lyrics sent to Groq for timing), replace `"Menu"` → `"Settings"`, remove phantom waitlist copy, and either wire a real feedback contact/link or remove `"Send feedback in the app menu"`.
- [ ] **DF-02 (`Delete Stanza` data loss on mobile):** Add a visible `"Deleted [Section] · Undo"` toast (or 2-tap confirm matching Home delete) so touch users aren't reliant on `Ctrl+Z`.
- [ ] **Home Discoverability (`More` & Search):** Make Home song card `...` (`More`) visibly rendered (not `opacity: 0`) and add a visible Search button in the Home top rail so mobile users don't need `Ctrl+K`.
- [ ] **Dock Stability & Home `+` Fan-Out:** Lock `Tracks`, `Play`, and `Record` to consistent horizontal slots between Writer and Lyric View; add short labels (`Beat`, `Song`, `Record`) to the 3 Home `+` fan-out actions and make empty-state prompt card either tappable or clearly non-interactive.
- [ ] **Surface Core Songwriting Actions in Writer:** Expose `Loop` directly in Writer (and keep toggle visible when disabled), surface 1-tap `Copy / Export TXT` in Writer (not buried inside the audio Mixer sheet), and add a quiet `"+ Add section"` button (plus strip trailing `\n` on double-Enter stanza creation).

### P1 — Pre-Launch Polish
- [ ] **DF-03 / DF-06 (`Reorder Stanzas`):** Recalculate `<textarea>` height when card narrows in reorder mode; wrap drag grips in accessible `44×44px` buttons or add Move Up/Down controls.
- [ ] **DF-04 / DF-06 (Tracks/Mixer Sheet):** Theme Tracks/Mixer sheet for `Zen Linen` light mode and mark background Writer `inert` when expanded.
- [ ] **Settings vs Audio Settings:** Give Editor `Audio Settings` a distinct icon (not identical gear) + fix inaccurate `"Audio, sync & theme settings"` tooltip; add scroll indicator or compact spacing on `375×667` Settings so `"LIBRARY BACKUP"` isn't hidden below the fold.
- [ ] **Compact & Polish:** Reconcile `/launch` `"Drag it into place, or rename it"` claim, prevent `95 BPM` truncation at `360px`, fix `/player` `CDX-2089` digit overlap (`01`/`00`) & 5th preset clip, and fix `/launch` FAQ accessible numbering (`01`–`05`).
