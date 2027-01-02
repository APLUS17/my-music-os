import type { SectionType } from '../types';

export interface SectionColorPalette {
  solid: string;
  translucent: string;
  dim: string;
}

/** Each section type's own hue. Verse is amber everywhere, never the theme accent, so every section reads ahead of the playhead. */
const SECTION_HEX: Partial<Record<SectionType, string>> = {
  verse: '#f59e0b', // Amber / Gold
  chorus: '#38bdf8', // Sky / Cyan
  hook: '#38bdf8',
  bridge: '#a855f7', // Purple / Violet
  'pre-chorus': '#34d399', // Emerald / Mint
  intro: '#fb7185', // Coral / Rose
  outro: '#818cf8', // Indigo / Lavender
};

function hexToRgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Same hue at three strengths: played vs upcoming differ by opacity only, never by hue. */
export function getSectionColorPalette(type?: SectionType): SectionColorPalette {
  const hex = (type && SECTION_HEX[type]) || SECTION_HEX.verse!;
  return {
    solid: hex,
    translucent: hexToRgba(hex, 0.7),
    dim: hexToRgba(hex, 0.38),
  };
}

/**
 * Waveform colours: every bar takes its section's colour (verse amber, hook blue, ...),
 * so the song reads as coloured blocks. The section that is playing is brightest; played
 * bars are fuller than upcoming ones.
 */
export function sectionBarFill(type: SectionType | undefined, isActive: boolean, isPast: boolean): string {
  const palette = getSectionColorPalette(type);
  if (isActive) return isPast ? palette.solid : palette.translucent;
  return isPast ? palette.translucent : palette.dim;
}
