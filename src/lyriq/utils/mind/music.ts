/** Key and tempo closeness, the way a producer hears it. */

const PC: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** "Am", "A minor", "C#m", "Eb", "F# maj", "Bbmin" -> { pc, minor }. Null if it doesn't parse. */
export function parseKey(raw?: string): { pc: number; minor: boolean } | null {
    if (!raw) return null;
    const m = raw.trim().toLowerCase().match(/^([a-g])\s*(#|♯|b|♭)?\s*(m|min|minor|maj|major)?(?![a-z])/);
    if (!m) return null;
    let pc = PC[m[1]];
    if (m[2] === '#' || m[2] === '♯') pc += 1;
    if (m[2] === 'b' || m[2] === '♭') pc -= 1;
    const minor = m[3] === 'm' || m[3] === 'min' || m[3] === 'minor';
    return { pc: (pc + 12) % 12, minor };
}

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export function keyName(k: { pc: number; minor: boolean }): string {
    return NAMES[k.pc] + (k.minor ? 'm' : '');
}

/** Position on the circle of fifths, relative keys share a slot (Am = C). */
function fifthsSlot(k: { pc: number; minor: boolean }): number {
    const majorPc = k.minor ? (k.pc + 3) % 12 : k.pc;
    return (majorPc * 7) % 12;
}

/** 1 same key, 0.8 relative major/minor, 0.5 a fifth apart, 0 otherwise. */
export function keyCloseness(a?: { pc: number; minor: boolean }, b?: { pc: number; minor: boolean }): number {
    if (!a || !b) return 0;
    if (a.pc === b.pc && a.minor === b.minor) return 1;
    const d = Math.abs(fifthsSlot(a) - fifthsSlot(b));
    const steps = Math.min(d, 12 - d);
    if (steps === 0) return 0.8;
    if (steps === 1) return 0.5;
    return 0;
}

/** 1 within 2 BPM, fading to 0 at 8 BPM. Half and double time count (70 ~ 140). */
export function tempoCloseness(a?: number, b?: number): number {
    if (!a || !b) return 0;
    const diffs = [Math.abs(a - b), Math.abs(a * 2 - b), Math.abs(a - b * 2)];
    const d = Math.min(...diffs);
    if (d <= 2) return 1;
    if (d >= 8) return 0;
    return 1 - (d - 2) / 6;
}

/** Tempo band name used in auto tags and songbook names. */
export function tempoBand(bpm?: number): string | null {
    if (!bpm) return null;
    const b = bpm < 60 ? bpm * 2 : bpm > 180 ? bpm / 2 : bpm;
    if (b < 80) return 'slow';
    if (b < 105) return 'mid-tempo';
    if (b < 130) return 'upbeat';
    return 'fast';
}
