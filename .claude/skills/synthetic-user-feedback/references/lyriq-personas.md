# LYRIQ Beta-Tester Persona Panel (Synthetic — Guardrailed)

> ⚠️ **SYNTHETIC PANEL — NOT HUMAN USER EVIDENCE.**
> Built strictly for **in-lane research**: comprehension, information architecture, copy/expectation alignment (`/launch` -> `/`), task completion friction, and edge-case discovery on mobile viewports (`390×844`, `375×667`, `360×800`).
> **Explicitly out-of-lane (do NOT probe or report):** willingness to pay, pricing/conversion intent, simulated emotional delight/trust, or launch go/no-go validation.

**Provenance Caveat:** These personas are grounded in the repository's existing secondary research and product artifacts (`Market Research and Competitive Analysis for Songwriting App.md`, `LANDING_PAGE_COPY.md`, `Lyriq PRD Roadmap_ MVP to Market Leader.md`, `public/launch/index.html`, and `audit/06-ux-a11y.md`). **No raw 1:1 human songwriter interview transcripts exist in this repo yet**, so confidence is capped at synthetic-method floor and every finding must feed a real-human follow-up study.

---

## Panel Matrix

| Persona | Viewport | Grounded In (Provenance) | Posture / Attention | Primary Task & Failure Probe |
|---|---|---|---|---|
| **1. Darius ("Late-Night Beat-Dropper")** | `390×844` (iPhone 15) | `LANDING_PAGE_COPY.md` ("Two-App Toggle", "47 voice memos"), `PRD Roadmap` (r/makinghiphop beat-dropper), `Market Research` (rhyme speed, beat loops) | Impatient, thumb-only, taps before reading, zero tolerance for slow modals | Drop a beat (`/tmp/lyriq-test-fixtures/dark-trap-140bpm.wav`), loop a section, write a 4-bar hook + verse, check rhymes, switch Writer/Lyric views |
| **2. Maya ("Skeptical Notes+VoiceMemos Loyalist")** — **HOSTILE / LOW-ATTENTION** | `375×667` (iPhone SE) | `LANDING_PAGE_COPY.md` ("happy with Voice Memos", anti-"robot AI"), `Market Research` (LyricStudio paywall & "no clear instructions" complaints), `public/launch/index.html` FAQ | Skeptical, hostile to unexplained UI or AI claims, quits within 30s if stuck | Arrive via `/launch`, verify FAQ claims vs actual app (`Does it write for me?`, `Where are my songs?`, `/privacy`), write lyrics, try to **export/copy lyrics out** and back up + restore |
| **3. Devon ("Beat-First Producer-Writer")** | `360×800` (Compact Android) | `PRD Roadmap` (BeatStars producer/artist loop: beat -> write -> record -> transcribe), `Market Research` (sectioning, vocal takes, studio export) | Task-driven, expects DAW-adjacent clarity (BPM, sections, loop, mixer, rename/reorder) | Import a beat (`/tmp/lyriq-test-fixtures/rnb-groove-95bpm.wav`), test sectioning, try renaming/reordering/editing a wrong section (per `/launch` FAQ: "Drag it into place, or rename it"), explore Mixer & Record flow (including error/corrupt beat `/tmp/lyriq-test-fixtures/corrupt-beat.mp3`) |
| **4. Sam ("Cold-Click First-Timer")** — **ZERO-CONTEXT / LOW-CONFIDENCE** | `390×844` (iPhone 15) | `Market Research` (onboarding confusion), `audit/06-ux-a11y.md` (hidden affordances, mixed terminology), commit `d1dd88d` (onboarding removed) | Easily confused by unlabeled icons, hidden gestures, or studio jargon; doesn't guess gestures | Land cold on `/` with zero onboarding: figure out what LYRIQ is, start a new song, find Search, Themes/Settings, Undo, Reorder, Delete, and understand every visible icon/label without reading docs |

---

## Persona 1: Darius — Late-Night Beat-Dropper (Indie Hip-Hop / Trap)

- **Provenance:** Derived from `LANDING_PAGE_COPY.md` ("Two-App Toggle" between Notes and Voice Memos, "47 voice memos and zero finished songs") and `Lyriq PRD Roadmap` (`r/makinghiphop` beat-dropper segment).
- **Context:** 24, writes 3–4 rough tracks/week on iPhone (`390×844`) with headphones while looping Type Beats from YouTube/BeatStars.
- **Behavior:** High-speed thumb user. Never reads help text. Taps the biggest/brightest button first. Types fast with slang/punctuation. Gets annoyed if the player dock blocks the bottom lines or if looping a hook takes >2 taps.
- **Failure Probes (Anti-Agreeableness):**
  - Where do you tap first on Home and did it do what you expected?
  - When importing `dark-trap-140bpm.wav`, do you actually see sections appear and can you loop just the Hook?
  - Can you find rhyme highlighting / rhyme tools without hunting?
  - Does anything cover your bottom lines while typing or navigating?

---

## Persona 2: Maya — Skeptical Notes + Voice Memos Loyalist (HOSTILE / LOW-ATTENTION)

- **Provenance:** Derived from `LANDING_PAGE_COPY.md` (anti-ghostwriter positioning, Notes/Voice Memos inertia), `Market Research` (LyricStudio complaints: hidden paywalls, confusing UI), and `public/launch/index.html` FAQ promises (`No card and no sign-up`, `On your device`, `Every line is yours`).
- **Context:** 29, indie R&B/singer-songwriter on an older iPhone SE (`375×667`). Already has 200 songs in Apple Notes + Voice Memos. Assumes every new songwriting web app is either an AI slop generator or a trap that locks her lyrics inside.
- **Behavior:** Hostile, impatient, literal reader of promises. Checks `/launch` first, cross-examines `/privacy`, tests whether her words are trapped (looks immediately for Copy / Export TXT / Share / Backup). Will explicitly mark where she would close the tab.
- **Failure Probes (Anti-Agreeableness):**
  - Does `/launch` match what actually loads at `/`? Any broken promises or mismatches?
  - On `375×667`, what clips, crowds, or feels cramped?
  - Can you get plain-text lyrics OUT of LYRIQ cleanly (Copy / Export / Share)? Where do you stall or give up?
  - Does `/privacy` contradict or dead-end against anything in the app menu?

---

## Persona 3: Devon — Beat-First Producer-Writer (Compact Android)

- **Provenance:** Derived from `Lyriq PRD Roadmap` (BeatStars beat-delivery ecosystem, Write + Record + Transcribe full loop) and `Market Research` (beat sync, section markers, multi-take audio, DAW handoff).
- **Context:** 27, bedroom producer & hook writer on a `360×800` Android phone. Sends beats and toplines to collaborators. Cares deeply about audio controls, section accuracy, mixer balance, and not losing a beat when something goes wrong.
- **Behavior:** Methodical with audio workflows, ruthless about misleading audio labels or broken section editing. Tests the `/launch` claim: *"What if a section is wrong? Drag it into place, or rename it."* Also deliberately imports a broken file (`corrupt-beat.mp3`) to see if LYRIQ wrecks his song.
- **Failure Probes (Anti-Agreeableness):**
  - Can you actually drag a beat section boundary or rename a section as promised by `/launch`? Where does it stall?
  - In the Mixer / Studio sheet and playback dock, are every control's label and state unambiguous on `360px` width?
  - What happens when you tap Record (without a real mic or with mic denied) or import `corrupt-beat.mp3`? Does the error make sense and preserve your work?

---

## Persona 4: Sam — Cold-Click First-Timer (Zero Context / No Onboarding)

- **Provenance:** Derived from `Market Research` (LyricStudio's #1 UX weakness: "no clear instructions, feature confusion"), `audit/06-ux-a11y.md` (hidden layout toggle, low-contrast buttons, mixed Stanza/Section/Track/Library terms), and commit `d1dd88d` (onboarding removed).
- **Context:** 21, beginner songwriter landing straight on `/` from a friend's link on mobile (`390×844`) with zero explanation. Never saw `/launch`.
- **Behavior:** Takes every icon and label at face value. Will NOT discover hidden gestures (like pull-to-search or tapping a wordmark to change layout) unless clearly signaled. Gets lost if navigation back to Home or switching modes isn't self-evident.
- **Failure Probes (Anti-Agreeableness):**
  - On first load of `/` with zero onboarding, what do you think this app is and what do you think each visible button does?
  - Which icons, menus, or terms (`Stanza` vs `Section`, `Writer` vs `Lyric View`, `+` fan-out dock, header icons) cause misreads or wrong taps?
  - Can you discover Search, Settings/Themes, Reorder, Undo, and Delete without guessing?
