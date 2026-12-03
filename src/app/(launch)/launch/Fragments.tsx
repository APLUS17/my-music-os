/*
 * Small recreations of LYRIQ's real UI, built as HTML so they stay sharp at any size and can float
 * around the phone screenshots. They are decorative (aria-hidden); the surrounding copy carries the meaning.
 * Colors are the song-section "finishes" from the design system.
 */

export const SECTION = {
  intro: "#fb7185",
  verse: "#f59e0b",
  hook: "#38bdf8",
  bridge: "#a855f7",
  outro: "#818cf8",
} as const;

export const SONG_MAP = [
  { name: "Intro", bars: 4, color: SECTION.intro },
  { name: "Verse", bars: 16, color: SECTION.verse },
  { name: "Hook", bars: 8, color: SECTION.hook },
  { name: "Verse", bars: 16, color: SECTION.verse },
  { name: "Hook", bars: 8, color: SECTION.hook },
  { name: "Bridge", bars: 8, color: SECTION.bridge },
  { name: "Hook", bars: 8, color: SECTION.hook },
  { name: "Outro", bars: 4, color: SECTION.outro },
];

// Deterministic bar heights so server and browser render the same markup.
function heights(n: number, seed: number) {
  return Array.from({ length: n }, (_, i) => 0.28 + 0.72 * Math.abs(Math.sin(i * 1.7 + seed) * Math.cos(i * 0.61 + seed / 2)));
}

function Bars({ n, seed, color, tail }: { n: number; seed: number; color: string; tail?: number }) {
  return (
    <div className="fx-bars">
      {heights(n, seed).map((h, i) => (
        <span key={i} style={{ height: `${Math.round(h * 100)}%`, background: color, opacity: tail !== undefined && i > tail ? 0.35 : 1 }} />
      ))}
    </div>
  );
}

function SectionBars({ n }: { n: number }) {
  const total = SONG_MAP.reduce((s, x) => s + x.bars, 0);
  const hs = heights(n, 3.2);
  return (
    <div className="fx-bars">
      {hs.map((h, i) => {
        let acc = 0;
        let sec = SONG_MAP[0];
        for (const s of SONG_MAP) {
          if ((i / n) * total < acc + s.bars) {
            sec = s;
            break;
          }
          acc += s.bars;
        }
        return <span key={i} style={{ height: `${Math.round(h * 100)}%`, background: sec.color, opacity: i / n < 0.22 ? 1 : 0.4 }} />;
      })}
    </div>
  );
}

function Dot({ color }: { color: string }) {
  return <i className="fx-dot" style={{ background: color }} />;
}

/** The bottom dock: one vocal lane over the beat lane, with the record button. */
export function TakeDock({ section = "Verse", take = "V1", color = SECTION.verse }: { section?: string; take?: string; color?: string }) {
  return (
    <div className="fx fx-dock" aria-hidden="true">
      <div className="fx-label">
        <Dot color={color} />
        {section}
      </div>
      <div className="fx-lane">
        <span className="fx-lane-name" style={{ color }}>
          ‹ {take} ›
        </span>
        <Bars n={26} seed={1.3} color={color} />
      </div>
      <div className="fx-lane">
        <span className="fx-lane-name">♫ Beat</span>
        <SectionBars n={46} />
        <i className="fx-playhead" />
      </div>
      <div className="fx-time">
        0:31 <s>/ 2:03</s>
      </div>
      <div className="fx-ctrls">
        <span className="fx-more">···</span>
        <span className="fx-rec">
          <i />
        </span>
        <span className="fx-pause">
          <b />
          <b />
        </span>
      </div>
    </div>
  );
}

/** Timed lyrics: the active line is bright, the rest fade. */
export function TimedLyrics() {
  return (
    <div className="fx fx-timed" aria-hidden="true">
      <div className="fx-label">
        <Dot color={SECTION.verse} />
        Verse <span className="fx-sub">· V1</span>
      </div>
      <p className="fx-dim fx-blur">Who knew what I was searching for</p>
      <p className="fx-dim">Late nights talking to the floor</p>
      <p className="fx-on">Hummed it once into my phone</p>
      <p className="fx-dim">Now it finally has a home</p>
      <p className="fx-dim fx-blur">Chase the sky, chase the sky</p>
      <div className="fx-scrub">
        <span>0:19</span>
        <div>
          <i style={{ width: "38%" }} />
        </div>
        <span>-0:29</span>
      </div>
    </div>
  );
}

/** The beat, split into named sections. */
export function SectionStrip({ compact }: { compact?: boolean }) {
  return (
    <div className={`fx fx-strip${compact ? " is-compact" : ""}`} aria-hidden="true">
      <div className="fx-strip-top">
        <span>Beat sections</span>
        <span className="fx-sub">8 found</span>
      </div>
      <div className="fx-strip-bar">
        {SONG_MAP.map((s, i) => (
          <b key={i} style={{ flex: s.bars, background: s.color }} />
        ))}
      </div>
      <div className="fx-strip-names">
        {SONG_MAP.map((s, i) => (
          <span key={i} style={{ flex: s.bars }}>
            {s.name}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Looping the hook while typing. */
export function LoopCard() {
  return (
    <div className="fx fx-loop" aria-hidden="true">
      <div className="fx-label">
        <Dot color={SECTION.hook} />
        Hook <span className="fx-pill">⟲ Looping</span>
      </div>
      <p className="fx-on">Chase the sky, chase the sky</p>
      <p className="fx-on">
        I fall on myself, <i className="fx-caret" />
      </p>
    </div>
  );
}

/** Rhymes underline as you type. Offline. */
export function RhymeCard() {
  return (
    <div className="fx fx-rhyme" aria-hidden="true">
      <p>
        Who knew what I was searching <u>for</u>
      </p>
      <p>
        Late nights talking to the <u>floor</u>
      </p>
      <p>
        Hummed it once into my <u className="b">phone</u>
      </p>
      <p>
        Now it finally has a <u className="b">home</u>
      </p>
    </div>
  );
}

/** The bar above the keyboard while you write. */
export function KeyboardBar() {
  return (
    <div className="fx fx-kbar" aria-hidden="true">
      <span>↶ Undo</span>
      <span>↷ Redo</span>
      <span className="is-on">Rhymes</span>
      <span>Stanza</span>
      <span className="done">Done</span>
    </div>
  );
}

/** Takes are named after the section they belong to. */
export function TakeChips() {
  const chips = [
    { t: "V1", c: SECTION.verse },
    { t: "V2", c: SECTION.verse },
    { t: "C1", c: SECTION.hook, on: true },
    { t: "C2", c: SECTION.hook },
    { t: "B1", c: SECTION.bridge },
  ];
  return (
    <div className="fx fx-chips" aria-hidden="true">
      {chips.map((c) => (
        <span key={c.t} className={c.on ? "is-on" : ""} style={{ color: c.c, boxShadow: c.on ? `inset 0 0 0 1.5px ${c.c}` : undefined }}>
          {c.t}
        </span>
      ))}
    </div>
  );
}

/** Reorder sections by dragging. */
export function ReorderMini() {
  const rows = [
    { n: "Verse", c: SECTION.verse },
    { n: "Hook", c: SECTION.hook },
    { n: "Bridge", c: SECTION.bridge },
  ];
  return (
    <div className="fx fx-reorder" aria-hidden="true">
      {rows.map((r, i) => (
        <div key={r.n} className={i === 1 ? "is-lift" : ""}>
          <span className="grip">⋮⋮</span>
          <Dot color={r.c} />
          {r.n}
        </div>
      ))}
    </div>
  );
}

/** Where your songs live. */
export function StoredChip() {
  return (
    <div className="fx fx-stored" aria-hidden="true">
      <span className="lock">
        <svg viewBox="0 0 24 24" width="16" height="16">
          <path d="M7 10V8a5 5 0 0 1 10 0v2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <rect x="5" y="10" width="14" height="10" rx="3" fill="currentColor" />
        </svg>
      </span>
      <div>
        <b>Saved on this device</b>
        <small>No account. No upload until you transcribe.</small>
      </div>
    </div>
  );
}

/** Record button on its own. */
export function RecordCard() {
  return (
    <div className="fx fx-recordcard" aria-hidden="true">
      <div className="fx-rec big">
        <i />
      </div>
      <div>
        <b>Recording over the beat</b>
        <small>00:08.19</small>
      </div>
      <Bars n={18} seed={5} color="#ff453a" />
    </div>
  );
}
