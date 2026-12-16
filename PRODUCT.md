# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Independent rapper or songwriter who writes over a beat and records takes, mostly on a phone, with LYRIQ installed to the home screen as a PWA. Job: turn a beat and a half-formed idea into a finished song without bouncing between a notes app and a voice-memo app. They are often mid-idea and need the app to stay out of the way.

## Product Purpose
LYRIQ is a calm, one-tap songwriting app for mobile, used as a PWA. It is an offline-first music studio that combines lyric writing, beat playback, voice recording and take transcription in one place. Goals: get from opening the app to writing or recording with as few taps as possible, keep the writer's focus unbroken, and help them finish songs, not just start them.

## Positioning
A songwriting workspace, not a lyric generator: lyrics, takes and beat sections stay in sync in one flow. The user writes their own song. AI is assistive and does not write it for them. Beat sectioning runs in the browser. Take transcription uses the written lyrics as a spelling hint.

## Operating Context
- Phone first, installed as a PWA (`src/app/manifest.ts`, `public/sw.js`, icons in `public/`); desktop browser also works. Local-first storage (localStorage, IndexedDB for audio), no sign-in for now.
- Typical flow: import a beat, get beat-style sections (Intro, Hook, Verse, Bridge, Outro), write lyrics, record a take with one tap, read timed lyrics from the take chip.

## Capabilities and Constraints
- Stack: Next.js 16 (App Router), React 19, Tailwind CSS 4, Framer Motion. Two separate route groups with their own root layouts so CSS cannot collide.
- Design target: the minimal editor at `/` (`src/lyriq/`, a vendored copy, see `src/lyriq/VENDORED.md`). `/classic` and `/mission-control` stay as they are.
- Themes are swappable through `src/lyriq/themes/themes.json`.
- Open decisions: export (TXT/PDF), real AI lyric suggestions (not wired), genre/mood selection.

## Brand Commitments
Name: LYRIQ (the app is "Lyriq Lab"). Position: "Stop juggling apps. Start finishing songs." Binding product facts and feel are in `CLAUDE.md`, `LANDING_PAGE_COPY.md` and the PRD roadmap.

## Evidence on Hand
Positioning and copy: `LANDING_PAGE_COPY.md`, `Lyriq PRD Roadmap_ MVP to Market Leader.md`, `Market Research and Competitive Analysis for Songwriting App.md`. No real testimonials or usage numbers; do not invent any.

## Product Principles
1. The user's song, not the machine's: assist, never replace the writer.
2. One flow: lyrics, beat and takes stay together; leaving the screen to finish a song is a failure.
3. Calm and one-tap: one-tap recording, thumb reach, no setup before writing, nothing that competes with the lyric for attention.
4. Works offline and without an account.

## Accessibility & Inclusion
No specific requirements stated; follow good practice (WCAG AA as a baseline).
