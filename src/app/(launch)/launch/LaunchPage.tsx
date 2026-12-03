"use client";

import { useEffect, useRef, useState } from "react";
import {
  KeyboardBar,
  RecordCard,
  ReorderMini,
  RhymeCard,
  SectionStrip,
  SONG_MAP,
  StoredChip,
  TakeChips,
  TakeDock,
  TimedLyrics,
} from "./Fragments";

// The app itself lives at `/` on the same deployment, so every primary call to action goes straight there.
const APP_URL = "/";

const COMPARE: { row: string; memos: boolean; lyriq: boolean }[] = [
  { row: "Record an idea", memos: true, lyriq: true },
  { row: "Record over your beat", memos: false, lyriq: true },
  { row: "Lyrics and takes in one place", memos: false, lyriq: true },
  { row: "Takes turned into timed lyrics", memos: false, lyriq: true },
  { row: "Beat split into sections", memos: false, lyriq: true },
  { row: "Loop one section while you write", memos: false, lyriq: true },
];

const FAQ: { q: string; a: string }[] = [
  {
    q: "What is LYRIQ?",
    a: "A songwriting studio that runs in your browser. Write lyrics, record vocal takes over a beat, and see each take timed line by line. LYRIQ also splits your instrumental into sections, so you can loop the hook while you rewrite it.",
  },
  {
    q: "Do I need an account?",
    a: "No. There is no sign-up. Open LYRIQ and start writing.",
  },
  {
    q: "Where are my songs stored?",
    a: "In your browser, on the device you are using. Clearing your browser's site data removes them, and there is no cloud sync yet, so a song on your phone will not appear on your laptop.",
  },
  {
    q: "Does it work offline?",
    a: "After your first visit, LYRIQ opens without a connection, and writing, recording and playback keep working. Transcribing a take needs to be online.",
  },
  {
    q: "How does the transcription work?",
    a: "When you ask for it, LYRIQ sends that take's audio, plus the lyrics you have written as a spelling hint, to our server, which uses Groq's Whisper model to return timed lines. Takes longer than about two minutes cannot be transcribed yet.",
  },
  {
    q: "What beats can I use?",
    a: "Import your own instrumental as an audio file. LYRIQ listens for the kick and the 808 to find beat one, then lines every section up to the bar. That analysis runs in your browser.",
  },
  {
    q: "Which phones and browsers does it work on?",
    a: "LYRIQ is built for phones and works best in the latest Safari or Chrome. On iPhone, tap Share, then Add to Home Screen, and it opens full screen like an app.",
  },
  {
    q: "Is it free? Can I export my lyrics?",
    a: "LYRIQ is free while it is in beta. Export is not in the beta yet.",
  },
];

const STEPS = [
  { n: "1", t: "Open LYRIQ", b: "In Safari or Chrome on your phone. No account, nothing to install." },
  { n: "2", t: "Add it to your Home Screen", b: "Optional, and worth it: it opens full screen and works offline." },
  { n: "3", t: "Drop in a beat, or just start writing", b: "Import an instrumental and LYRIQ maps its sections. No beat? Write first." },
  { n: "4", t: "Tap record and sing", b: "Tap the take chip, like C1, to watch your words light up in time." },
];

function Note({ n }: { n: number }) {
  return (
    <sup className="lx-note">
      <a href={`#footnote-${n}`} aria-label={`Footnote ${n}`}>
        {n}
      </a>
    </sup>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path d="M7 4.5v15l13-7.5z" fill="currentColor" />
    </svg>
  );
}
function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor" />
      <rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor" />
    </svg>
  );
}
function Check({ on }: { on: boolean }) {
  return on ? (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-label="Yes" role="img">
      <circle cx="12" cy="12" r="11" fill="#1d1d1f" />
      <path d="M7 12.5l3.2 3.2L17 9" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-label="No" role="img">
      <path d="M7 12h10" stroke="#86868b" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
function Tick() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" className="lx-tick">
      <path d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function useReveal() {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>(".rv"));
    if (!("IntersectionObserver" in window)) {
      els.forEach((el) => el.classList.add("in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.1 }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

function Film({ filmRef }: { filmRef: React.RefObject<HTMLVideoElement | null> }) {
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);

  // Plays muted while on screen, like an ambient product film. Sound is one tap away.
  useEffect(() => {
    const v = filmRef.current;
    if (!v) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) v.play().catch(() => undefined);
        else v.pause();
      },
      { threshold: 0.5 }
    );
    io.observe(v);
    return () => io.disconnect();
  }, [filmRef]);

  return (
    <div className="lx-film-frame rv">
      <video
        ref={filmRef}
        src="/launch/lyriq-film.mp4"
        poster="/launch/film-poster.jpg"
        playsInline
        muted={muted}
        loop
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        aria-label="LYRIQ launch film: hum an idea, watch it become timed lyrics, drop the beat, loop the hook."
      />
      <div className="lx-film-ui">
        <button
          className="lx-glass-pill"
          onClick={() => {
            const v = filmRef.current;
            if (!v) return;
            if (v.paused) v.play().catch(() => undefined);
            else v.pause();
          }}
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
          <span>{playing ? "Pause" : "Play"}</span>
        </button>
        <button className="lx-glass-pill" onClick={() => setMuted((m) => !m)}>
          <span>{muted ? "Sound on" : "Sound off"}</span>
        </button>
      </div>
    </div>
  );
}

function SongMap() {
  const total = SONG_MAP.reduce((s, x) => s + x.bars, 0);
  const bars = Array.from({ length: 96 }, (_, i) => {
    const pos = (i / 96) * total;
    let acc = 0;
    let sec = SONG_MAP[0];
    for (const s of SONG_MAP) {
      if (pos < acc + s.bars) {
        sec = s;
        break;
      }
      acc += s.bars;
    }
    const loud = sec.name === "Hook" ? 0.95 : sec.name === "Verse" ? 0.7 : sec.name === "Bridge" ? 0.55 : 0.35;
    const h = 0.25 + loud * (0.55 + 0.45 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.61)));
    return { h: Math.min(1, h), color: sec.color };
  });
  return (
    <div className="lx-songmap rv" aria-hidden="true">
      <div className="lx-wave">
        {bars.map((b, i) => (
          <span key={i} style={{ height: `${Math.round(b.h * 100)}%`, background: b.color }} />
        ))}
        <i className="lx-playhead" />
      </div>
      <div className="lx-sections">
        {SONG_MAP.map((s, i) => (
          <div key={i} style={{ flex: s.bars }}>
            <b style={{ background: s.color }} />
            <span>{s.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function LaunchPage() {
  useReveal();
  const filmRef = useRef<HTMLVideoElement>(null);
  const [navSolid, setNavSolid] = useState(false);

  useEffect(() => {
    const onScroll = () => setNavSolid(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const watchFilm = (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById("film")?.scrollIntoView({ behavior: "smooth", block: "center" });
    const v = filmRef.current;
    if (v) {
      v.muted = false;
      v.currentTime = 0;
      v.play().catch(() => undefined);
    }
  };

  return (
    <>
      <a className="lx-skip" href="#main">
        Skip to content
      </a>

      {/* One sticky, contained navigation bar */}
      <header className={`lx-nav${navSolid ? " is-solid" : ""}`}>
        <div className="lx-nav-bar">
          <a href="#top" className="lx-logo" aria-label="LYRIQ home">
            LYRIQ
          </a>
          <nav aria-label="Page sections">
            <a href="#features">Features</a>
            <a href="#steps">How it works</a>
            <a href="#compare">Compare</a>
            <a href="#faq">FAQ</a>
          </nav>
          <a href={APP_URL} className="lx-blue-pill">
            Try free
          </a>
        </div>
      </header>

      <main id="main">
        {/* Hero: the product leads */}
        <section className="lx-hero" id="top">
          <div className="lx-hero-copy">
            <p className="lx-new">New · Beta</p>
            <h1 className="lx-display">Songs, not memos.</h1>
            <p className="lx-hero-sub">
              LYRIQ is the songwriting studio for your phone. Hum an idea, drop a beat, and watch every take turn into timed
              lyrics, in sections you can loop, rewrite and finish.
            </p>
            <div className="lx-hero-actions">
              <a href={APP_URL} className="lx-blue-pill lx-blue-pill--lg">
                Try LYRIQ free
              </a>
              <a href="#film" className="lx-link" onClick={watchFilm}>
                Watch the film&nbsp;›
              </a>
            </div>
            <ul className="lx-checks" aria-label="Highlights">
              <li>
                <Tick />
                Free in beta
              </li>
              <li>
                <Tick />
                No account
              </li>
              <li>
                <Tick />
                Works offline
              </li>
              <li>
                <Tick />
                Songs stay on your device
              </li>
            </ul>
          </div>

          <div className="lx-hero-visual" aria-label="The LYRIQ editor on a phone, with parts of the interface shown around it.">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/launch/editor.webp" alt="" className="lx-hero-phone" />
            <div className="fx-float f1">
              <TimedLyrics />
            </div>
            <div className="fx-float f2">
              <TakeChips />
            </div>
            <div className="fx-float f3">
              <SectionStrip compact />
            </div>
          </div>
        </section>

        {/* Three steps, each shown as a piece of the real UI */}
        <section className="lx-cards-section">
          <div className="lx-wrap">
            <p className="lx-eyebrow rv">New in the beta</p>
            <h2 className="lx-section-head rv">
              From idea to song,
              <br />
              <span className="lx-dim">in fewer steps.</span>
            </h2>
            <div className="lx-cards">
              <article className="lx-card rv">
                <div className="lx-card-art">
                  <RecordCard />
                </div>
                <h3>Hum it once.</h3>
                <p>One tap records your voice over the beat, already lined up with it.</p>
                <a href="#record" className="lx-link">
                  See how it works&nbsp;›
                </a>
              </article>
              <article className="lx-card rv">
                <div className="lx-card-art">
                  <TimedLyrics />
                </div>
                <h3>It writes it down.</h3>
                <p>Tap a take and your lyrics light up line by line, timed to your voice.</p>
                <a href="#takes" className="lx-link">
                  See how it works&nbsp;›
                </a>
              </article>
              <article className="lx-card rv">
                <div className="lx-card-art">
                  <SectionStrip />
                </div>
                <h3>Then it finds the song.</h3>
                <p>Drop in a beat and LYRIQ maps the intro, the verses and the hook.</p>
                <a href="#sections" className="lx-link">
                  See how it works&nbsp;›
                </a>
              </article>
            </div>
          </div>
        </section>

        {/* Built for songwriters: alternating blocks */}
        <section className="lx-blocks" id="features">
          <div className="lx-wrap">
            <p className="lx-eyebrow rv">Built for songwriters</p>
            <h2 className="lx-section-head rv">
              The home for your
              <br />
              <span className="lx-dim">songs in progress.</span>
            </h2>

            <div className="lx-block" id="record">
              <div className="lx-block-copy rv">
                <h3>Record over the beat</h3>
                <p>
                  Tap once and sing. Your take records on top of the instrumental, so what you hear is what you wrote. Keep the
                  best one, retry the rest, and step through every take on a single lane.
                </p>
                <ul className="lx-list">
                  <li>
                    <Tick />
                    One-tap recording, right in the dock
                  </li>
                  <li>
                    <Tick />
                    Vocal lane over the beat lane
                  </li>
                  <li>
                    <Tick />
                    Retry and mute live in the ··· menu
                  </li>
                </ul>
              </div>
              <div className="lx-visual rv">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/launch/memo.webp" alt="" className="lx-visual-phone" loading="lazy" />
                <div className="fx-float v1">
                  <RecordCard />
                </div>
              </div>
            </div>

            <div className="lx-block is-flip" id="takes">
              <div className="lx-block-copy rv">
                <h3>
                  Takes named by section<Note n={1} />
                </h3>
                <p>
                  C2 is your second chorus take. Every take belongs to a part of the song, and one tap on its chip opens timed
                  lyrics, with your words lit up line by line as you sing them.
                </p>
                <ul className="lx-list">
                  <li>
                    <Tick />
                    Colored by section, so you always know where you are
                  </li>
                  <li>
                    <Tick />
                    Tap the take chip for timed lyrics
                  </li>
                  <li>
                    <Tick />
                    Swipe the dock up to open lyrics, down to close them
                  </li>
                </ul>
              </div>
              <div className="lx-visual rv">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/launch/lyrics.webp" alt="" className="lx-visual-phone" loading="lazy" />
                <div className="fx-float v2">
                  <TakeChips />
                </div>
                <div className="fx-float v3">
                  <TakeDock section="Hook" take="C1" color="#38bdf8" />
                </div>
              </div>
            </div>

            <div className="lx-block" id="loop">
              <div className="lx-block-copy rv">
                <h3>Loop the hook. Fix the line.</h3>
                <p>
                  Keep the music playing while you rewrite. Loop any section from its menu, change a word, and hear it land in
                  place, without losing your spot or your last take.
                </p>
                <ul className="lx-list">
                  <li>
                    <Tick />
                    Loop a single section of the beat
                  </li>
                  <li>
                    <Tick />
                    Rhymes underline as you type, offline
                  </li>
                  <li>
                    <Tick />
                    Undo covers every word and every structure change
                  </li>
                </ul>
              </div>
              <div className="lx-visual rv">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/launch/loop.webp" alt="" className="lx-visual-phone" loading="lazy" />
                <div className="fx-float v5">
                  <KeyboardBar />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Features grid */}
        <section className="lx-grid-section">
          <div className="lx-wrap">
            <h2 className="lx-section-head rv">
              Everything your song
              <br />
              <span className="lx-dim">needs, nothing it doesn&apos;t.</span>
            </h2>
            <div className="lx-grid">
              <article className="lx-gcard rv">
                <div className="lx-gcard-art">
                  <RhymeCard />
                </div>
                <h3>Rhymes while you write</h3>
                <p>Rhymes underline in matching colors as you type, with no connection needed.</p>
              </article>
              <article className="lx-gcard rv">
                <div className="lx-gcard-art">
                  <KeyboardBar />
                </div>
                <h3>A bar above the keyboard</h3>
                <p>Undo, redo, rhymes and a new stanza are one tap away while you type.</p>
              </article>
              <article className="lx-gcard rv">
                <div className="lx-gcard-art">
                  <ReorderMini />
                </div>
                <h3>Drag sections to reorder</h3>
                <p>Move a hook up or a bridge down. Each section keeps its own length.</p>
              </article>
              <article className="lx-gcard rv">
                <div className="lx-gcard-art">
                  <TakeDock />
                </div>
                <h3>One dock for everything</h3>
                <p>Vocal lane, beat lane, record and play, in a single card you can swipe up for lyrics.</p>
              </article>
              <article className="lx-gcard rv">
                <div className="lx-gcard-art">
                  <StoredChip />
                </div>
                <h3>Yours, on your device</h3>
                <p>
                  Songs, takes and beats are saved in your browser. No account to make, nothing to lose to a sign-in.
                  <Note n={2} />
                </p>
              </article>
              <article className="lx-gcard rv" id="sections">
                <div className="lx-gcard-art">
                  <SectionStrip />
                </div>
                <h3>Sections that snap to the bar</h3>
                <p>Intro, Verse, Hook, Bridge and Outro, named from how full the arrangement gets.</p>
              </article>
            </div>
          </div>
        </section>

        {/* Beat sectioning spotlight */}
        <section className="lx-spotlight">
          <div className="lx-wrap lx-center">
            <p className="lx-eyebrow rv">Beat sectioning</p>
            <h2 className="lx-headline rv">
              The beat knows
              <br />
              <span className="lx-dim">its own shape.</span>
            </h2>
          </div>
          <div className="lx-wrap">
            <SongMap />
            <div className="lx-twocol">
              <p className="lx-body rv">
                LYRIQ listens for <strong>the kick and the 808</strong> to find beat one, then lines every section up to the bar,
                in 8 and 16 bar blocks.
              </p>
              <p className="lx-body rv">
                It all runs <strong>right in your browser</strong>, in the background, while you write.
              </p>
            </div>
          </div>
        </section>

        {/* Film */}
        <section className="lx-film" id="film" aria-label="The film">
          <div className="lx-wrap lx-center">
            <p className="lx-eyebrow rv">The film</p>
            <h2 className="lx-headline rv">
              Fifteen seconds.
              <br />
              <span className="lx-dim">One song.</span>
            </h2>
          </div>
          <Film filmRef={filmRef} />
        </section>

        {/* Pale comparison surface */}
        <section className="lx-compare" id="compare">
          <div className="lx-wrap">
            <h2 className="lx-compare-head rv">
              Voice Memos and Notes
              <br />
              were never meant to write songs.
            </h2>
            <div className="lx-compare-card rv">
              <table>
                <thead>
                  <tr>
                    <th scope="col">
                      <span className="lx-sr">Feature</span>
                    </th>
                    <th scope="col">Voice Memos + Notes</th>
                    <th scope="col">LYRIQ</th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARE.map((r) => (
                    <tr key={r.row}>
                      <th scope="row">{r.row}</th>
                      <td>
                        <Check on={r.memos} />
                      </td>
                      <td>
                        <Check on={r.lyriq} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <a href={APP_URL} className="lx-cobalt">
                Try LYRIQ free&nbsp;›
              </a>
            </div>
          </div>
        </section>

        {/* Free in beta */}
        <section className="lx-price-section" id="pricing">
          <div className="lx-wrap">
            <p className="lx-eyebrow rv">Pricing</p>
            <h2 className="lx-section-head rv">
              Free while we&apos;re
              <br />
              <span className="lx-dim">in beta.</span>
            </h2>
            <div className="lx-price rv">
              <div>
                <p className="lx-price-name">LYRIQ Beta</p>
                <p className="lx-price-amount">
                  $0<span>&nbsp;while in beta</span>
                </p>
                <a href={APP_URL} className="lx-blue-pill lx-blue-pill--lg">
                  Try LYRIQ free
                </a>
                <p className="lx-price-fine">No account. No card. Some parts are still rough, and we are fixing them fast.</p>
              </div>
              <ul className="lx-list">
                <li>
                  <Tick />
                  Record vocal takes over your beat
                </li>
                <li>
                  <Tick />
                  Timed lyrics from your takes
                  <Note n={1} />
                </li>
                <li>
                  <Tick />
                  Beat sections you can loop
                </li>
                <li>
                  <Tick />
                  Offline rhymes, undo and reorder
                </li>
                <li>
                  <Tick />
                  Works offline after your first visit
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="lx-faq-section" id="faq">
          <div className="lx-wrap">
            <p className="lx-eyebrow rv">FAQs</p>
            <h2 className="lx-section-head rv">
              Questions?
              <br />
              <span className="lx-dim">Here are the answers.</span>
            </h2>
            <div className="lx-faq rv">
              {FAQ.map((f) => (
                <details key={f.q}>
                  <summary>
                    <span>{f.q}</span>
                    <i aria-hidden="true" />
                  </summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Get started */}
        <section className="lx-final" id="steps">
          <div className="lx-wrap">
            <div className="lx-center">
              <p className="lx-new rv">New · Beta</p>
              <h2 className="lx-display lx-display--center rv">
                Your songs deserve
                <br />
                a studio.
              </h2>
              <p className="lx-lede lx-lede--center rv">Start in four steps. It takes about a minute.</p>
            </div>
            <ol className="lx-steps rv">
              {STEPS.map((s) => (
                <li key={s.n}>
                  <span className="lx-step-n">{s.n}</span>
                  <h3>{s.t}</h3>
                  <p>{s.b}</p>
                </li>
              ))}
            </ol>
            <div className="lx-final-actions rv">
              <a href={APP_URL} className="lx-blue-pill lx-blue-pill--lg">
                Try LYRIQ free
              </a>
              <a href="#film" className="lx-link" onClick={watchFilm}>
                Watch the film&nbsp;›
              </a>
            </div>
            <div className="lx-qr rv">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/launch/qr.svg" alt="QR code that opens LYRIQ" width="96" height="96" />
              <p>
                <strong>On a computer?</strong>
                <br />
                Scan to open LYRIQ on your phone.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="lx-footer">
        <div className="lx-wrap">
          <ol className="lx-footnotes">
            <li id="footnote-1">
              To transcribe a take, LYRIQ sends that take&apos;s audio to our server, which uses Groq&apos;s Whisper model to turn it
              into timed lines. Takes longer than about two minutes cannot be transcribed yet.
            </li>
            <li id="footnote-2">
              Songs, takes and beats are stored in this browser on this device. Clearing your browser&apos;s site data removes them.
              There is no cloud sync yet.
            </li>
          </ol>
          <p>Built for phones. Use the latest Safari or Chrome. Your microphone is used only while you record.</p>
          <div className="lx-footer-bottom">
            <span>Copyright © 2026 LYRIQ. All rights reserved.</span>
            <a href={APP_URL}>Open the app</a>
          </div>
        </div>
      </footer>
    </>
  );
}
