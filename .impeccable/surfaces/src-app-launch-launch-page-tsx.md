---
version: 1
slug: "src-app-launch-launch-page-tsx"
primary_target: "src/app/(launch)/launch/page.tsx"
related_targets: []
---

# Launch page (/launch)

Scope: public launch page for LYRIQ, mobile first (iPhone width, Ayo tests on his phone). Mode: persuade.
Audience: phone songwriters whose ideas live in voice memos and Notes. Action: start a song in the app (START_URL constant, `/` for now). Proof: the app's own UI (dock, take chips, timed lines, sectioned beat) rebuilt in code; no testimonials or numbers exist.
Constraints: established LYRIQ Apple-style world; casual short copy; no slop, no lingering toasts, no redundant tiny CTAs. Unresolved: final CTA domain (likely heylyriq), whether /launch becomes the homepage. Supersedes unmerged PR 108.

## Direction contract
THESIS: The page is one song. Scrolling is playback through Intro, Verse, Pre-chorus, Hook, Bridge, Outro; the copy is sung lines that light up karaoke-style. Refuses the hero + feature-card-grid template.
OWN-WORLD: Black night stage, Porcelain lines, Ash for unsung lines, Electric Link for interactive accents, the six section hues only as the song's own data (label dot, beat bars). Inter/SF Pro, big tight display. Carbon pill dock with a 1px keyline, red record button. No glass, no gradients, no shadows.
STORY: Visitor sees the tagline, understands LYRIQ turns a hummed take into timed lyrics on a beat split into loopable parts, learns it is free, offline, no account, and taps Start a song.
FIRST VIEWPORT: Editor-style header (LYRIQ wordmark left in the song-title slot, beat "Night Drive 90 bpm" right). Section color dot set inline before the first line, then "Songs, not memos. Songs, not notes." at ~56px on 390 width, one plain line under it. Dock pinned at the bottom with the current part badge above it (like the app): play, section-colored waveform with a playhead tied to scroll, red record with "Start a song" as the primary action.
FORM: #6 of 7 (page as one song with the real dock), seed:2a86de6c972244ad. Signature interaction: play in the dock auto-plays the page (smooth scroll at song tempo), lines highlight as they cross the reading line, tapping a waveform section jumps to it.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
