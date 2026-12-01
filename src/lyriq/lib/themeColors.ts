// Canvas drawing can't use CSS classes, so it reads the active theme's tokens here.
// Cached and refreshed whenever the theme changes (see themes/index.ts).
interface ThemeColors {
  inkRgb: string; // "245 245 247"
  accent: string;
  accentRgb: string;
  surface: string;
}

let cache: ThemeColors | null = null;

if (typeof window !== 'undefined') {
  window.addEventListener('lyriq-theme', () => {
    cache = null;
  });
}

export function themeColors(): ThemeColors {
  if (cache) return cache;
  if (typeof document === 'undefined') {
    return { inkRgb: '245 245 247', accent: '#2997ff', accentRgb: '41 151 255', surface: '#1d1d1f' };
  }
  const cs = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  cache = {
    inkRgb: read('--lq-ink-rgb', '245 245 247'),
    accent: read('--lq-accent', '#2997ff'),
    accentRgb: read('--lq-accent-rgb', '41 151 255'),
    surface: read('--lq-surface', '#1d1d1f'),
  };
  return cache;
}

/** The theme's ink (text) color at an alpha, e.g. ink(0.22) for an inactive waveform bar. */
export const ink = (alpha: number) => `rgb(${themeColors().inkRgb} / ${alpha})`;
/** The theme's accent at an alpha. */
export const accent = (alpha = 1) => (alpha === 1 ? themeColors().accent : `rgb(${themeColors().accentRgb} / ${alpha})`);
