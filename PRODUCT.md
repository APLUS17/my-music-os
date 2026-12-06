# Product

<!-- impeccable:product-schema 1 -->

<!-- Written Dec 6 2026 from Ayo's confirmed project notes (project memory, CLAUDE.md, earlier launch briefs). Items marked (inferred) were not confirmed in an interview round; ask Ayo before relying on them. -->

## Platform

web

## Users
Songwriters and rappers who start songs on their phone: hum or freestyle an idea over a beat, then shape it into a song. Today those ideas end up scattered across voice memos and the Notes app. They use LYRIQ on an iPhone, often installed to the Home Screen as a PWA. (Age, genre and experience level: inferred, not confirmed.)

## Product Purpose
LYRIQ turns rough ideas into songs. You record over a beat, it writes down what you sang with each line timed to the take, it finds the sections of the beat on its own, and you loop one section while you fix a line. Success: a writer finishes more songs instead of collecting more memos.

## Positioning
"Songs, not memos. Songs, not notes." A voice memo app keeps audio, a notes app keeps text; LYRIQ keeps the two together on the beat's own timeline: timed lyrics per take plus automatic beat sections (Intro, Verse, Hook, Bridge, Outro) you can loop.

## Operating Context
- Phone first, one hand, often late at night with headphones in.
- Flow: open a song, load a beat, tap record, sing. The take shows up as a chip named by section and number (C1 = first chorus take); tap it for timed lyrics.
- Beat sectioning runs in the browser. Take transcription runs through Groq Whisper on the server.

## Capabilities and Constraints
- Free beta. No account, no sign-in. Works offline. Songs stay on the device (localStorage and IndexedDB).
- Shipped in the app at `/`: lyric editor, one-tap recording over a beat, take transcription with timed lines, automatic beat sections, per-section loop, rhyme highlighting, undo, reorder, swappable themes.
- Not built: AI lyric suggestions, export, cloud sync, accounts. Never claim them.
- The launch page's call-to-action target is not final (name under discussion, likely "heylyriq"). Use `/` until Ayo decides.

## Brand Commitments
- Name: LYRIQ (all caps).
- Tagline: "Songs, not memos. Songs, not notes."
- Voice: casual, short, fun. Ayo likes the casual tone of heyclicky.com for the mobile launch page. No hype words, no filler.
- App visual world: Apple-style LYRIQ system (black, carbon, Electric Link blue, SF Pro or Inter). Song-section colors are the only warm accent: verse #f59e0b, hook #38bdf8, bridge #a855f7, pre-chorus #34d399, intro #fb7185, outro #818cf8. See `/mnt/project-files/design-system/lyriq-apple-style.md` and `src/lyriq/VENDORED.md` #11.
- Ayo's rules: no AI-slop patterns, no lingering toasts, no redundant tiny CTAs, no micro-decisions.

## Evidence on Hand
- Launch film v3 and stills (in `public/launch/` on the unmerged `feat/launch-page` branch, and `/mnt/project-files/launch-video/`).
- No testimonials, user counts, press, ratings or benchmarks exist. Do not invent any.

## Product Principles
1. The song is the unit, not the file.
2. Capture first, organize later: never ask a writer to decide before they record.
3. Show the beat's shape, so writing follows the music.
4. Everything works with no account and no signal.
