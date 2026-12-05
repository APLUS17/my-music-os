// Generates src/lyriq/themes/themes.css from src/lyriq/themes/themes.json.
// Each design system is a handful of role colors (bg, surface, ink, accent...). This script expands
// them into every token the app's Tailwind classes read (zinc + amber scales, ios-*, white/black,
// radii, shadows, fonts), so components never hardcode a look. Run: npm run themes
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const data = JSON.parse(readFileSync(join(root, 'src/lyriq/themes/themes.json'), 'utf8'));
const { themes } = data;

const hex = (h) => {
  const s = h.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
};
const toHex = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
/** a weighted toward b by t (0 = a, 1 = b) */
const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t));
const rgbList = (h) => hex(h).join(' ');

function block(t) {
  // Role-based, not luminance-based: the same mapping works for light and dark systems because
  // the app already uses zinc-100 for "primary text", zinc-900 for "surface", white for "ink" etc.
  const zinc = {
    50: t.ink,
    100: t.ink,
    200: mix(t.ink, t.muted, 0.25),
    300: mix(t.ink, t.muted, 0.5),
    400: t.muted,
    500: t.tertiary,
    600: mix(t.tertiary, t.elevated, 0.5),
    700: t.elevated,
    800: t.keyline,
    900: t.surface,
    950: mix(t.surface, t.bg, 0.5),
  };
  const accent = {
    50: mix(t.accent, t.ink, 0.85),
    100: mix(t.accent, t.ink, 0.75),
    200: mix(t.accent, t.ink, 0.55),
    300: mix(t.accent, t.ink, 0.3),
    400: t.accent,
    500: t.accent,
    600: t.accentStrong,
    700: mix(t.accentStrong, t.bg, 0.25),
    800: mix(t.accentStrong, t.bg, 0.45),
    900: mix(t.accentStrong, t.bg, 0.65),
    950: mix(t.accentStrong, t.bg, 0.8),
  };
  const v = {
    'color-ios-bg': t.bg,
    'color-ios-sheet': t.surface,
    'color-ios-card': t.surface,
    'color-ios-elevated': t.elevated,
    'color-ios-border': t.keyline,
    'color-ios-text': t.ink,
    'color-ios-secondary': t.muted,
    'color-ios-tertiary': t.tertiary,
    'color-ios-amber': t.accent,
    'color-ios-yellow': t.accent,
    'color-ios-blue': t.accent,
    'color-background': t.bg,
    'color-foreground': t.ink,
    'color-muted': t.surface,
    'color-muted-foreground': t.muted,
    'color-white': t.ink,
    'color-black': t.bg,
    'color-gray-300': zinc[300],
    'color-neutral-400': t.muted,
    'color-neutral-500': t.tertiary,
    ...Object.fromEntries(Object.entries(zinc).map(([k, c]) => [`color-zinc-${k}`, c])),
    ...Object.fromEntries(Object.entries(accent).map(([k, c]) => [`color-amber-${k}`, c])),
    'radius-lg': `${t.radii.lg}px`,
    'radius-xl': `${t.radii.xl}px`,
    'radius-2xl': `${t.radii['2xl']}px`,
    'radius-3xl': `${t.radii['3xl']}px`,
    ...Object.fromEntries(['sm', '', 'md', 'lg', 'xl', '2xl'].map((s) => [s ? `shadow-${s}` : 'shadow', t.shadow])),
    'font-sans': t.fontSans,
    'font-display': t.fontDisplay,
    'font-serif': t.fontDisplay,
    'font-mono': t.fontMono,
    'font-reading': t.fontReading || t.fontDisplay,
    // Lyrics keep the theme's own text face even when the user picks a UI font pair.
    'lq-font-lyric': lyricFont(t),
    // App-level semantic tokens (read by index.css, components and canvas drawing).
    'lq-bg': t.bg,
    'lq-surface': t.surface,
    'lq-elevated': t.elevated,
    'lq-keyline': t.keyline,
    'lq-ink': t.ink,
    'lq-ink-rgb': rgbList(t.ink),
    'lq-muted': t.muted,
    'lq-accent': t.accent,
    'lq-accent-strong': t.accentStrong,
    'lq-accent-rgb': rgbList(t.accent),
    'lq-on-accent': t.onAccent,
    'lq-cta': t.cta,
    'lq-cta-hover': t.ctaHover,
    'lq-on-cta': t.onCta,
    'lq-glass': `rgb(${rgbList(t.surface)} / 0.86)`,
    'lq-tracking': t.tracking,
  };
  const body = Object.entries(v)
    .map(([k, val]) => `  --${k}: ${val};`)
    .join('\n');
  const ty = t.type || {};
  const fam = (f) =>
    f === 'mono' ? 'var(--font-mono)' : f === 'display' ? 'var(--font-display)' : f === 'reading' ? 'var(--font-reading)' : 'var(--font-sans)';
  const rule = (sel, props) => {
    const body = Object.entries(props)
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => `  ${k}: ${v};`)
      .join('\n');
    return body ? `:root[data-theme="${t.id}"] ${sel} {\n${body}\n}\n` : '';
  };
  // Typography + component rules from the system's DESIGN.md, applied to the app's data-lq hooks.
  let typeCss = '';
  if (ty.weights) {
    typeCss += `:root[data-theme="${t.id}"] {\n${Object.entries(ty.weights)
      .map(([k, w]) => `  --font-weight-${k}: ${w};`)
      .join('\n')}\n}\n`;
  }
  if (ty.features) typeCss += `:root[data-theme="${t.id}"] body {\n  font-feature-settings: ${ty.features};\n}\n`;
  if (ty.title) typeCss += rule('[data-lq="title"]', { 'font-weight': ty.title.weight, 'letter-spacing': ty.title.tracking });
  if (ty.label)
    typeCss += rule('[data-lq="section-label"]', {
      'text-transform': ty.label.transform,
      'letter-spacing': ty.label.tracking,
      'font-weight': ty.label.weight,
      'font-size': ty.label.size,
      'font-family': fam(ty.label.font),
      'font-style': ty.label.style,
    });
  if (ty.lyric)
    typeCss += rule('[data-lq="lyric"]', {
      'font-size': ty.lyric.size,
      'font-weight': ty.lyric.weight,
      'line-height': ty.lyric.lineHeight,
      'letter-spacing': ty.lyric.tracking,
      'font-family': ty.lyric.font ? fam(ty.lyric.font) : undefined,
    });
  if (ty.karaoke)
    typeCss += rule('[data-lq="karaoke-line"]', {
      'font-weight': ty.karaoke.weight,
      'letter-spacing': ty.karaoke.tracking,
      'font-family': ty.karaoke.font ? fam(ty.karaoke.font) : undefined,
    });
  if (ty.pill)
    typeCss += rule('[data-lq="time-pill"]', {
      'border-radius': ty.pill.radius,
      'font-weight': ty.pill.weight,
      'font-family': fam(ty.pill.font),
      'background-color': ty.pill.bg,
      color: ty.pill.color,
      'box-shadow': ty.pill.border,
    });

  // Optional: a light display weight for titles (Render's signature is a 300 headline).
  const extra = t.displayWeight
    ? `:root[data-theme="${t.id}"] .font-serif {\n  font-weight: ${t.displayWeight};\n}\n`
    : '';
  return `/* ${t.label}: ${t.source}${t.fontNote ? ` | fonts: ${t.fontNote}` : ''}${t.sourceUrl ? ` (${t.sourceUrl})` : ''} */\n:root[data-theme="${t.id}"] {\n  color-scheme: ${t.mode};\n${body}\n}\n${extra}${typeCss}`;
}

function lyricFont(t) {
  const f = t.type?.lyric?.font;
  if (f === 'mono') return t.fontMono;
  if (f === 'display') return t.fontDisplay;
  if (f === 'reading') return t.fontReading || t.fontDisplay;
  return t.fontSans;
}

// User font pairs (Settings > Font). They override the UI fonts of whatever theme is active;
// lyrics keep the theme's text face. `html:root[...]` outranks the theme blocks.
const stack = (f, kind) => `"${f}", ${kind === 'mono' ? 'ui-monospace, monospace' : 'system-ui, sans-serif'}`;
const fontCss = (data.fonts?.pairs || [])
  .map(
    (p) =>
      `/* Font pair: ${p.label} (${p.ui} + ${p.labels}) */\nhtml:root[data-font="${p.id}"] {\n  --font-sans: ${stack(p.ui)};\n  --font-display: ${stack(p.ui)};\n  --font-serif: ${stack(p.ui)};\n  --font-mono: ${stack(p.labels, p.labels === p.ui ? 'sans' : 'mono')};\n${p.reading ? `  --font-reading: "${p.reading}", Georgia, serif;\n` : ''}}\n` +
      (p.labelStretch
        ? `html:root[data-font="${p.id}"] [data-lq="section-label"],\nhtml:root[data-font="${p.id}"] [data-lq="time-pill"] {\n  font-stretch: ${p.labelStretch};\n}\n`
        : ''),
  )
  .join('\n');
const fontShared = `
html:root[data-font] [data-lq="lyric"],
html:root[data-font] [data-lq="karaoke-line"] {
  font-family: var(--lq-font-lyric);
}
html:root[data-font] [data-lq="section-label"],
html:root[data-font] [data-lq="time-pill"] {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}
`;

const out =
  '/* GENERATED by scripts/themes/build-themes.mjs from themes.json. Do not edit by hand: edit the JSON and run `npm run themes`. */\n\n' +
  themes
    .filter((t) => !t.builtIn)
    .map(block)
    .join('\n') +
  '\n' +
  fontCss +
  fontShared;
writeFileSync(join(root, 'src/lyriq/themes/themes.css'), out);
console.log(`wrote ${themes.filter((t) => !t.builtIn).length} themes`);
