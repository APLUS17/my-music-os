import { THEME_NAMES } from './engine';
import type { Reason } from './types';

/** One short line for the hover/focus card, e.g. "same beat · both say porch". */
export function describeReason(r: Reason): string {
    switch (r.kind) {
        case 'same-song': return 'same song';
        case 'same-beat': return 'same beat';
        case 'words': return `both say "${r.words[0]}"`;
        case 'theme': return (THEME_NAMES[r.theme] ?? r.theme).toLowerCase();
        case 'rhyme': return 'rhymes';
        case 'key': return `both in ${r.key}`;
        case 'tempo': return `~${r.bpm} BPM`;
        case 'same-session': return 'same session';
        case 'meaning': return 'similar meaning';
    }
}
