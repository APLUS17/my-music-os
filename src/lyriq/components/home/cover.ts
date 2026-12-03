// Accents the cover gradients grade to. A song's own `coverAccent` wins when it has one.
const ACCENT_POOL = [
  '#7b61ff',
  '#ff4114',
  '#00c8ff',
  '#e5231b',
  '#2f7bff',
  '#ff2f9c',
  '#4356c8',
  '#14a37f',
  '#ff9f1c',
  '#ff3b6b',
];

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function accentFor(id: string, own?: string): string {
  return own || ACCENT_POOL[hashString(`${id}:accent`) % ACCENT_POOL.length];
}

/** Soft gradient from an accent into near-black. Offline: no photos to fetch. */
export function coverGradient(accent: string): string {
  return `linear-gradient(155deg, ${accent} 0%, ${accent}99 38%, #0a0a0b 100%)`;
}

export function initialOf(title: string | undefined): string {
  const ch = (title ?? '').trim().charAt(0);
  return ch ? ch.toUpperCase() : '♪';
}
