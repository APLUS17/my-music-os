"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Music2, Pause, Play, Repeat, Share } from "lucide-react";
import { START_URL } from "./config";

type SectionId = "intro" | "verse" | "pre" | "hook" | "bridge" | "outro";

/** The song's own colors, same hues as the app's dock (MasterPlaybackDock SECTION_HEX). */
const HUE: Record<SectionId, string> = {
  intro: "#fb7185",
  verse: "#f59e0b",
  pre: "#34d399",
  hook: "#38bdf8",
  bridge: "#a855f7",
  outro: "#818cf8",
};

const NAME: Record<SectionId, string> = {
  intro: "Intro",
  verse: "Verse",
  pre: "Pre-chorus",
  hook: "Hook",
  bridge: "Bridge",
  outro: "Outro",
};

const ORDER: SectionId[] = ["intro", "verse", "pre", "hook", "bridge", "outro"];

/** Deterministic bar heights (0.25..1) so server and client render the same waveform. */
function barHeights(count: number, seed: number): number[] {
  let s = seed;
  return Array.from({ length: count }, (_, i) => {
    s = (s * 9301 + 49297) % 233280;
    const r = s / 233280;
    const pulse = i % 4 === 0 ? 0.35 : 0;
    return Math.min(1, 0.25 + r * 0.55 + pulse);
  });
}

const DOCK_BARS = barHeights(46, 7);
const LANE_BARS = barHeights(34, 19);

/** The section's color, set inline at the start of its first line (the dock badge names it). */
function Dot({ id }: { id: SectionId }) {
  return <span className="lq-dot lq-dot-lead" style={{ background: HUE[id] }} aria-hidden />;
}

/** Verse: the expanded dock, one vocal take over the beat. */
function TakeLanes() {
  return (
    <figure className="lq-panel" aria-label="A vocal take recorded over a beat">
      <div className="lq-panel-head">
        <span className="lq-dot" style={{ background: HUE.verse }} aria-hidden />
        <span className="lq-panel-title">Verse</span>
        <span className="lq-chip" style={{ color: HUE.verse }}>V1</span>
      </div>
      <div className="lq-lane">
        <span className="lq-lane-name">Take</span>
        <svg viewBox="0 0 340 40" preserveAspectRatio="none" className="lq-lane-wave" aria-hidden>
          {LANE_BARS.map((h, i) => {
            const quiet = i < 4 || (i > 15 && i < 19);
            const hh = quiet ? 2 : h * 34;
            return <rect key={i} x={i * 10} y={20 - hh / 2} width={4} height={hh} rx={2} fill={i < 20 ? HUE.verse : "rgba(245,158,11,0.38)"} />;
          })}
        </svg>
      </div>
      <div className="lq-lane">
        <span className="lq-lane-name">
          <Music2 size={13} strokeWidth={2} aria-hidden /> Beat
        </span>
        <svg viewBox="0 0 340 40" preserveAspectRatio="none" className="lq-lane-wave" aria-hidden>
          {LANE_BARS.map((h, i) => {
            const hh = (1.15 - h) * 30 + 4;
            return <rect key={i} x={i * 10} y={20 - hh / 2} width={4} height={hh} rx={2} fill={i < 20 ? "#f5f5f7" : "#3a3a3c"} />;
          })}
        </svg>
        <span className="lq-playhead" style={{ left: "calc(var(--lane-x) + (100% - var(--lane-x)) * 0.58)" }} aria-hidden />
      </div>
      <figcaption className="lq-time">
        0:11 <span>/ 0:24</span>
      </figcaption>
    </figure>
  );
}

const TIMED = [
  { t: "0:02", text: "Streetlights hum the way you used to" },
  { t: "0:06", text: "I keep the window down for you" },
  { t: "0:11", text: "Every mile a line I never sent" },
  { t: "0:15", text: "Songs, not memos, that's what I meant" },
];

/** Pre-chorus: what the take turned into, each line stamped with when it was sung. */
function TimedLyrics() {
  return (
    <figure className="lq-panel" aria-label="Lyrics written from the take, each line timed">
      <div className="lq-panel-head">
        <span className="lq-dot" style={{ background: HUE.hook }} aria-hidden />
        <span className="lq-panel-title">Hook</span>
        <span className="lq-chip" style={{ color: HUE.hook }}>C1</span>
      </div>
      <ol className="lq-timed">
        {TIMED.map((l, i) => (
          <li key={l.t} className={i === 2 ? "is-now" : i < 2 ? "is-past" : undefined}>
            <time>{l.t}</time>
            <span>{l.text}</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

const PARTS: { id: SectionId; bars: number }[] = [
  { id: "intro", bars: 4 },
  { id: "verse", bars: 8 },
  { id: "hook", bars: 8 },
  { id: "verse", bars: 8 },
  { id: "hook", bars: 8 },
  { id: "bridge", bars: 4 },
  { id: "outro", bars: 4 },
];

/** Hook: a whole beat, split into its parts. */
function BeatMap() {
  return (
    <figure className="lq-beatmap" aria-label="A beat split into Intro, Verse, Hook, Verse, Hook, Bridge and Outro">
      <div className="lq-beatmap-row">
        {PARTS.map((p, i) => (
          <div key={i} className="lq-part" style={{ flexGrow: p.bars, ["--hue" as string]: HUE[p.id] }}>
            <span className="lq-part-block" />
            <span className="lq-part-name">{NAME[p.id]}</span>
            <span className="lq-part-bars">{p.bars} bars</span>
          </div>
        ))}
      </div>
    </figure>
  );
}

/** Bridge: one part looping while a word gets swapped. */
function LoopEdit() {
  return (
    <figure className="lq-panel" aria-label="The hook looping while one word is rewritten">
      <div className="lq-panel-head">
        <span className="lq-dot" style={{ background: HUE.hook }} aria-hidden />
        <span className="lq-panel-title">Hook</span>
        <span className="lq-loop">
          <Repeat size={14} strokeWidth={2.2} aria-hidden /> Looping
        </span>
      </div>
      <p className="lq-edit">
        Every mile a line I <del>never</del> <ins>couldn&rsquo;t</ins> send
      </p>
    </figure>
  );
}

/** Notes app + voice memos, then LYRIQ. Copy carried over from the AI Studio launch page (Comparison). */
const SWAPS: [string, string][] = [
  ["Lyrics here, takes there", "One song"],
  ["A blank page", "Laid out from your beat"],
  ["Scrubbing for the hook", "Lyrics timed to your take"],
];

type Line = { text: string; big?: boolean };

const SONG: { id: SectionId; lines: Line[]; after?: React.ReactNode }[] = [
  {
    id: "verse",
    lines: [
      { text: "Hum it once.", big: true },
      { text: "Open a song, load a beat, hit record." },
      { text: "Get the idea down before it slips." },
    ],
    after: <TakeLanes />,
  },
  {
    id: "pre",
    lines: [
      { text: "It writes it down.", big: true },
      { text: "Every take turns into words," },
      { text: "each line timed to where you sang it." },
    ],
    after: <TimedLyrics />,
  },
  {
    id: "hook",
    lines: [
      { text: "Then it finds the song.", big: true },
      { text: "Drop in any instrumental." },
      { text: "LYRIQ hears where the hook hits and splits the beat into parts." },
    ],
    after: <BeatMap />,
  },
  {
    id: "bridge",
    lines: [
      { text: "Loop the hook.", big: true },
      { text: "Fix the line.", big: true },
      { text: "Run one part on repeat while you rewrite it." },
    ],
    after: <LoopEdit />,
  },
  {
    id: "outro",
    lines: [
      { text: "Free while it’s in beta.", big: true },
      { text: "No account. Works offline." },
      { text: "Your songs stay on your phone." },
    ],
  },
];

export default function LaunchSong() {
  const rootRef = useRef<HTMLElement>(null);
  const [progress, setProgress] = useState(0);
  const [bounds, setBounds] = useState<{ id: SectionId; start: number; end: number }[]>([]);
  const [playing, setPlaying] = useState(false);
  const playRef = useRef(false);

  // Section spans as fractions of the scroll, so the dock's bars take the color of the part they stand for.
  const measure = useCallback(() => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (max <= 0) return;
    const next = ORDER.map((id) => {
      const el = document.getElementById(id);
      if (!el) return { id, start: 0, end: 0 };
      const top = el.getBoundingClientRect().top + window.scrollY;
      return { id, start: top, end: top + el.offsetHeight };
    });
    const total = document.documentElement.scrollHeight;
    setBounds(next.map((b) => ({ id: b.id, start: b.start / total, end: b.end / total })));
  }, []);

  // Karaoke: lines above the reading line are sung (lit), the rest wait in gray.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    root.classList.add("is-live");
    const lines = Array.from(root.querySelectorAll<HTMLElement>("[data-line]"));
    let frame = 0;
    const update = () => {
      frame = 0;
      // Lines fill in as they reach the reading line and stay lit, like a karaoke fill.
      // At the very top the whole intro is lit, so the first screen reads in full.
      const readY = window.scrollY < 24 ? window.innerHeight : window.innerHeight * 0.72;
      for (const el of lines) {
        el.dataset.state = el.getBoundingClientRect().top < readY ? "sung" : "next";
      }
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const onResize = () => {
      measure();
      onScroll();
    };
    const first = requestAnimationFrame(onResize);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    document.fonts?.ready.then(onResize);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(first);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [measure]);

  // Play: the page plays itself at a steady tempo; any touch, wheel or key hands control back.
  useEffect(() => {
    playRef.current = playing;
    if (!playing) return;
    let last = performance.now();
    let raf = 0;
    let carry = 0;
    const speed = Math.max(70, window.innerHeight * 0.09); // px per second
    const tick = (now: number) => {
      if (!playRef.current) return;
      carry += ((now - last) / 1000) * speed;
      last = now;
      const step = Math.floor(carry);
      if (step > 0) {
        carry -= step;
        window.scrollBy(0, step);
      }
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (window.scrollY >= max - 1) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const stop = () => setPlaying(false);
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchstart", stop, { passive: true });
    window.addEventListener("keydown", stop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("keydown", stop);
    };
  }, [playing]);

  const togglePlay = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (!playing && window.scrollY >= max - 1) window.scrollTo({ top: 0 });
    setPlaying((p) => !p);
  };

  const seekTo = (fraction: number) => {
    setPlaying(false);
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo({ top: Math.max(0, Math.min(1, fraction)) * max, behavior: "smooth" });
  };

  const onWaveClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    // Jump to the start of the part that was tapped, like tapping a section in the app.
    // Same mapping as the bar colors: a bar stands for the part under the reading line at that scroll.
    const total = document.documentElement.scrollHeight;
    const max = total - window.innerHeight;
    const y = x * max + window.innerHeight * 0.4;
    const part = bounds.find((b) => y >= b.start * total && y < b.end * total);
    seekTo(part && max > 0 ? (part.start * total - 24) / max : x);
  };

  const onWaveKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight") seekTo(progress + 0.1);
    if (e.key === "ArrowLeft") seekTo(progress - 0.1);
  };

  const total = typeof document !== "undefined" ? document.documentElement.scrollHeight : 1;
  const maxScroll = typeof window !== "undefined" ? total - window.innerHeight : 1;
  const hueAt = (f: number): string => {
    const y = f * maxScroll + (typeof window !== "undefined" ? window.innerHeight * 0.4 : 0);
    const hit = bounds.find((b) => y >= b.start * total && y < b.end * total);
    return hit ? HUE[hit.id] : HUE.intro;
  };

  const nowY = progress * maxScroll + (typeof window !== "undefined" ? window.innerHeight * 0.4 : 0);
  const nowPart = bounds.find((b) => nowY >= b.start * total && nowY < b.end * total)?.id ?? "intro";
  const clock = Math.round(progress * 192); // the page plays like a 3:12 song

  return (
    <main ref={rootRef} className="lq-song">
      <header className="lq-top">
        <span className="lq-wordmark">LYRIQ</span>
        <span className="lq-beat">
          <Music2 size={14} strokeWidth={2} aria-hidden />
          Night Drive <span className="lq-bpm">90 bpm</span>
        </span>
      </header>

      <section id="intro" className="lq-section lq-intro" aria-label="Intro">
        <h1 className="lq-title">
          <span data-line>
            <Dot id="intro" />
            Songs, not memos.
          </span>
          <span data-line>Songs, not notes.</span>
        </h1>
        <p className="lq-line lq-sub" data-line>
          Hum it over a beat. LYRIQ writes down what you sang, times every line, and splits the beat into parts you
          can loop.
        </p>
        <ul className="lq-swap" aria-label="What changes">
          {SWAPS.map(([was, now]) => (
            <li key={now} data-line>
              <del>{was}</del>
              <span>{now}</span>
            </li>
          ))}
        </ul>
      </section>

      {SONG.map((s) => (
        <section key={s.id} id={s.id} className="lq-section" aria-label={NAME[s.id]}>
          <div className="lq-lines">
            {s.lines.map((l, i) => (
              <p key={l.text} className={l.big ? "lq-line lq-big" : "lq-line"} data-line>
                {i === 0 && <Dot id={s.id} />}
                {l.text}
              </p>
            ))}
          </div>
          {s.after}
          {s.id === "outro" && (
            <p className="lq-install">
              On iPhone, open it in Safari, tap <Share size={15} strokeWidth={2} aria-label="Share" /> then{" "}
              <strong>Add to Home Screen</strong>. It works like an app from there.
            </p>
          )}
        </section>
      ))}

      <footer className="lq-foot">
        <p>Songs are saved on your device. To time a take, its audio is sent to a transcription service.</p>
        <p>LYRIQ beta · 2026</p>
      </footer>

      <nav className="lq-dock" aria-label="Song playback">
        <button
          type="button"
          className="lq-play"
          onClick={togglePlay}
          aria-label={playing ? "Pause the page" : "Play the page"}
          aria-pressed={playing}
        >
          {playing ? <Pause size={20} fill="currentColor" strokeWidth={0} /> : <Play size={20} fill="currentColor" strokeWidth={0} />}
        </button>
        <div className="lq-track">
          <span className="lq-badge" style={{ color: HUE[nowPart] }} aria-live="polite">
          {NAME[nowPart]} <span>{Math.floor(clock / 60)}:{String(clock % 60).padStart(2, "0")}</span>
          </span>
        <div
          className="lq-wave"
          role="slider"
          tabIndex={0}
          aria-label="Song position"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          onClick={onWaveClick}
          onKeyDown={onWaveKey}
        >
          {DOCK_BARS.map((h, i) => {
            const f = (i + 0.5) / DOCK_BARS.length;
            const played = f <= progress;
            return (
              <span
                key={i}
                className="lq-bar"
                style={{ height: `${Math.round(h * 100)}%`, background: hueAt(f), opacity: played ? 1 : 0.34 }}
              />
            );
          })}
          <span className="lq-head" style={{ left: `${progress * 100}%` }} aria-hidden />
        </div>
        </div>
        <a className="lq-start" href={START_URL}>
          <span className="lq-rec" aria-hidden />
          Start a song
        </a>
      </nav>
    </main>
  );
}
