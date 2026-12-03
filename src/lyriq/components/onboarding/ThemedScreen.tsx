'use client';

/**
 * A small, self-contained picture of the app in one theme and one font pair, used inside the
 * opened Welcome cards. It is drawn from themes.json (not the real editor), with every color
 * and font set inline, so it keeps its own look no matter which theme the page is in.
 *
 * Three views: the timed-lyrics player, the editor mid-recording (dock with the wave), and an
 * empty editor with nothing written.
 */

import type { CSSProperties } from 'react';
import { ChevronLeft, Mic, Music, Pause, Square, Upload } from 'lucide-react';
import data from '../../themes/themes.json';
import SiriWave from './SiriWave';

export type ScreenKind = 'lyrics' | 'recording' | 'empty';

interface ThemeLook {
  mode: string;
  bg: string;
  surface: string;
  ink: string;
  muted: string;
  accent: string;
  onAccent: string;
  keyline: string;
  radius: number;
}

// The default (Apple) theme is built into index.css, so its values live here.
const APPLE: ThemeLook = {
  mode: 'dark',
  bg: '#000000',
  surface: '#1d1d1f',
  ink: '#f5f5f7',
  muted: '#86868b',
  accent: '#2997ff',
  onAccent: '#ffffff',
  keyline: '#282828',
  radius: 16,
};

export function themeLook(id: string): ThemeLook {
  const t = (data.themes as Array<Record<string, unknown>>).find(x => x.id === id);
  if (!t || t.builtIn) return APPLE;
  const radii = (t.radii ?? {}) as Record<string, number>;
  return {
    mode: String(t.mode),
    bg: String(t.bg),
    surface: String(t.surface),
    ink: String(t.ink),
    muted: String(t.muted),
    accent: String(t.accent),
    onAccent: String(t.onAccent),
    keyline: String(t.keyline),
    radius: radii['2xl'] ?? 12,
  };
}

export interface FontLook {
  ui: string;
  labels: string;
  href: string;
}

export function fontLook(id: string): FontLook {
  const p = (data.fonts.pairs as Array<{ id: string; ui: string; labels: string; href: string }>).find(x => x.id === id);
  return p ? { ui: p.ui, labels: p.labels, href: p.href } : { ui: 'Inter', labels: 'JetBrains Mono', href: '' };
}

/** Loads a font pair's stylesheet once, so the preview can use it. */
export function loadFontHref(href: string) {
  if (!href || typeof document === 'undefined') return;
  if (document.querySelector(`link[data-lq-preview-font="${href}"]`)) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = href;
  l.setAttribute('data-lq-preview-font', href);
  document.head.appendChild(l);
}

const RED = '#ff453a';

export default function ThemedScreen({
  kind,
  themeId,
  fontId,
  title,
  lines,
  beat,
  bare,
}: {
  kind: ScreenKind;
  themeId: string;
  fontId: string;
  title: string;
  lines: string[];
  beat: string;
  /** Draw on whatever is behind (the page), not the theme's own background. */
  bare?: boolean;
}) {
  const t = themeLook(themeId);
  const f = fontLook(fontId);
  const ui = `"${f.ui}", system-ui, sans-serif`;
  const mono = `"${f.labels}", ui-monospace, monospace`;
  const dim = `color-mix(in srgb, ${t.ink} 34%, transparent)`;
  const root: CSSProperties = {
    background: bare ? 'transparent' : t.bg,
    color: t.ink,
    fontFamily: ui,
    ['--m-ink' as string]: t.ink,
    ['--m-dim' as string]: dim,
  };

  const header = (
    <div className="flex h-11 shrink-0 items-center justify-between px-3">
      <ChevronLeft className="h-5 w-5" style={{ color: t.accent }} />
      <span className="max-w-[55%] truncate text-[14px] font-semibold">{title}</span>
      <span className="flex items-center gap-1 text-[11px] font-medium" style={{ color: t.accent }}>
        <Music className="h-3 w-3" /> {beat}
      </span>
    </div>
  );

  const label = (
    <span className="text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: t.accent, fontFamily: mono }}>
      Verse
    </span>
  );

  if (kind === 'lyrics') {
    return (
      <div className="flex h-full flex-col" style={root}>
        <div className="flex h-11 shrink-0 items-center justify-between px-4">
          {label}
          <span className="rounded px-1.5 py-0.5 text-[11px]" style={{ fontFamily: mono, background: t.surface, border: `1px solid ${t.keyline}`, color: t.muted }}>
            0:12
          </span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col justify-center gap-3 px-5">
          {lines.map((line, i) => (
            <p
              key={i}
              style={{ ['--i' as string]: i, animationDelay: `${0.6 + i * 1.2}s`, fontSize: 'clamp(17px, 5vw, 22px)' } as CSSProperties}
              className="lq-ink-lit font-semibold leading-tight tracking-tight"
            >
              {line}
            </p>
          ))}
        </div>
        <div className="shrink-0 px-5 pb-4">
          <div className="h-1 overflow-hidden rounded-full" style={{ background: t.keyline }}>
            <div className="lq-progress h-full rounded-full" style={{ background: t.accent }} />
          </div>
          <div className="mt-3 flex items-center justify-center">
            <span className="flex h-9 w-9 items-center justify-center rounded-full" style={{ background: t.accent, color: t.onAccent }}>
              <Pause className="h-4 w-4" fill="currentColor" />
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (kind === 'recording') {
    return (
      <div className="flex h-full flex-col" style={root}>
        {header}
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden px-5 pt-2">
          {label}
          {lines.map((line, i) => (
            <p key={i} style={{ fontSize: 'clamp(15px, 4.4vw, 19px)' }} className="lq-rise font-medium leading-snug tracking-tight">
              {line}
            </p>
          ))}
        </div>
        {/* The expanded dock while recording: timer, the wave, stop. */}
        <div className="shrink-0 px-3 pb-3">
          <div className="flex items-center gap-3 rounded-full px-3 py-2" style={{ background: t.surface, border: `1px solid ${t.keyline}`, borderRadius: Math.max(t.radius + 12, 24) }}>
            <span className="flex items-center gap-1.5 text-[12px] tabular-nums" style={{ fontFamily: mono }}>
              <span className="pulse-record h-2 w-2 rounded-full" style={{ background: RED }} /> 0:07
            </span>
            <div className="h-9 min-w-0 flex-1 overflow-hidden rounded-xl bg-black">
              <SiriWave renderScale={0.5} className="h-full w-full" />
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: RED }}>
              <Square className="h-3.5 w-3.5" fill="#fff" color="#fff" />
            </span>
          </div>
        </div>
      </div>
    );
  }

  // empty: a blank song, nothing written yet. Upload-beat bottom-left, floating mic bottom-right.
  return (
    <div className="flex h-full flex-col" style={root}>
      {header}
      <div className="flex min-h-0 flex-1 flex-col gap-2 px-5 pt-2">
        {label}
        <p style={{ fontSize: 'clamp(15px, 4.4vw, 19px)', color: dim }} className="flex items-center font-medium leading-snug tracking-tight">
          <span className="lq-caret mr-0.5 inline-block h-[1.1em] w-[2px]" style={{ background: t.accent }} />
          Start writing your lyrics...
        </p>
      </div>
      <div className="flex shrink-0 items-center justify-between px-4 pb-4">
        <span className="inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[13px] font-medium" style={{ background: t.surface, border: `1px solid ${t.keyline}`, color: t.ink }}>
          <Upload className="h-4 w-4" /> Beat
        </span>
        <span className="flex h-12 w-12 items-center justify-center rounded-full" style={{ background: RED }}>
          <Mic className="h-5 w-5" color="#fff" />
        </span>
      </div>
    </div>
  );
}
