/**
 * A hand-labeled songbook for the accuracy benchmark: what a writer would say belongs
 * together. `group` is the ground truth, never shown to the engine.
 * Lines are original, written for this test.
 */
import type { Bit } from '../types';

const T0 = Date.UTC(2026, 9, 1, 15, 0); // Oct 1 2026, afternoon UTC
const day = 86_400_000;
const at = (d: number, h = 15, m = 0) => T0 + d * day + (h - 15) * 3_600_000 + m * 60_000;

export type LabeledBit = Bit & { group: string };

export const BENCH_BITS: LabeledBit[] = [
    // Porchlight: a song, its takes, and stray porch/home lines written weeks apart.
    { group: 'porch', id: 'song-porch', kind: 'song', title: 'Porchlight', text: 'leave the porch light on for me\nmama hums in the kitchen\nscreen door singing in the summer wind', createdAt: at(2), beatId: 'beat-porch', bpm: 84, key: 'G' },
    { group: 'porch', id: 'take-porch-1', kind: 'take', text: 'porch light on porch light on', createdAt: at(3, 21), songId: 'song-porch', beatId: 'beat-porch', bpm: 84, key: 'G' },
    { group: 'porch', id: 'take-porch-2', kind: 'take', text: 'screen door singing', createdAt: at(4, 22), songId: 'song-porch', beatId: 'beat-porch', bpm: 84, key: 'G' },
    { group: 'porch', id: 'line-porch-1', kind: 'line', text: 'the house still smells like sunday on the porch', createdAt: at(9) },
    { group: 'porch', id: 'line-porch-2', kind: 'line', text: 'my hometown keeps a light in the window', createdAt: at(15) },
    { group: 'porch', id: 'line-porch-3', kind: 'line', text: 'dad fixing the roof of the old house', createdAt: at(21) },
    { group: 'porch', id: 'concept-porch', kind: 'concept', text: 'a song about coming home to a house that moved on without you', createdAt: at(25) },

    // Ocean heartbreak: drowning/tide imagery for a breakup.
    { group: 'ocean', id: 'line-ocean-1', kind: 'line', text: 'you pulled away like the tide', createdAt: at(1) },
    { group: 'ocean', id: 'line-ocean-2', kind: 'line', text: 'drowning in the space you left', createdAt: at(6) },
    { group: 'ocean', id: 'line-ocean-3', kind: 'line', text: 'salt water on my face, can’t tell the sea from tears', createdAt: at(11) },
    { group: 'ocean', id: 'line-ocean-4', kind: 'line', text: 'every wave brings back your goodbye', createdAt: at(17) },
    { group: 'ocean', id: 'line-ocean-5', kind: 'line', text: 'the river took the last of you', createdAt: at(30) },
    { group: 'ocean', id: 'concept-ocean', kind: 'concept', text: 'breakup told as a storm at sea', createdAt: at(31) },
    { group: 'ocean', id: 'insp-ocean', kind: 'inspiration', text: 'photo of an empty shore after a storm', createdAt: at(33), url: 'https://example.com/shore' },

    // Grind: money and hustle.
    { group: 'grind', id: 'line-grind-1', kind: 'line', text: 'stack it up, no days off', createdAt: at(2, 11) },
    { group: 'grind', id: 'line-grind-2', kind: 'line', text: 'rent due but the hustle never sleeps', createdAt: at(8, 12) },
    { group: 'grind', id: 'line-grind-3', kind: 'line', text: 'gold chain heavy like the bills', createdAt: at(14, 13) },
    { group: 'grind', id: 'line-grind-4', kind: 'line', text: 'cash in the bag, mama finally paid', createdAt: at(19, 14) },
    { group: 'grind', id: 'line-grind-5', kind: 'line', text: 'from broke to the bank on my own grind', createdAt: at(27, 10) },
    { group: 'grind', id: 'concept-grind', kind: 'concept', text: 'first money and what it cost', createdAt: at(28, 10) },

    // Midnight hums: wordless-ish takes on one dark beat, late at night.
    { group: 'hums', id: 'hum-1', kind: 'take', text: 'mm da da', createdAt: at(5, 2, 10), beatId: 'beat-dark', bpm: 140, key: 'F#m' },
    { group: 'hums', id: 'hum-2', kind: 'take', text: 'ooh na na', createdAt: at(5, 2, 25), beatId: 'beat-dark', bpm: 140, key: 'F#m' },
    { group: 'hums', id: 'hum-3', kind: 'take', text: 'hmm hmm yeah', createdAt: at(12, 3, 5), beatId: 'beat-dark', bpm: 140, key: 'F#m' },
    { group: 'hums', id: 'hum-4', kind: 'take', text: 'la la la', createdAt: at(12, 3, 20), beatId: 'beat-dark', bpm: 70, key: 'F#m' },
    { group: 'hums', id: 'hum-5', kind: 'take', text: 'woah', createdAt: at(20, 1, 40), beatId: 'beat-dark', bpm: 140, key: 'F#m' },

    // Road: escape and driving.
    { group: 'road', id: 'line-road-1', kind: 'line', text: 'highway lights in the rear view', createdAt: at(3, 18) },
    { group: 'road', id: 'line-road-2', kind: 'line', text: 'drive till the gas runs out', createdAt: at(10, 18) },
    { group: 'road', id: 'line-road-3', kind: 'line', text: 'two hundred miles of not looking back', createdAt: at(16, 19) },
    { group: 'road', id: 'line-road-4', kind: 'line', text: 'we ride with the windows down, no map', createdAt: at(22, 19) },
    { group: 'road', id: 'concept-road', kind: 'concept', text: 'escape song, leaving town in a borrowed car', createdAt: at(29, 18) },

    // Faith.
    { group: 'faith', id: 'line-faith-1', kind: 'line', text: 'pray for me when the lights go out', createdAt: at(4, 9) },
    { group: 'faith', id: 'line-faith-2', kind: 'line', text: 'heaven knows I tried', createdAt: at(13, 9) },
    { group: 'faith', id: 'line-faith-3', kind: 'line', text: 'grace found me in a church parking lot', createdAt: at(18, 9) },
    { group: 'faith', id: 'line-faith-4', kind: 'line', text: 'angels on my shoulder, devil in my ear', createdAt: at(26, 9) },

    // Party.
    { group: 'party', id: 'line-party-1', kind: 'line', text: 'tequila on the dance floor', createdAt: at(6, 20) },
    { group: 'party', id: 'line-party-2', kind: 'line', text: 'dj run it back one more time', createdAt: at(13, 20) },
    { group: 'party', id: 'line-party-3', kind: 'line', text: 'weekend in the club with my whole crew', createdAt: at(20, 20) },
    { group: 'party', id: 'line-party-4', kind: 'line', text: 'drunk on the music, dancing till sunrise', createdAt: at(27, 20) },
];

/**
 * Held-out set: written after the engine was tuned on BENCH_BITS and never tuned
 * against. Harder: themes overlap (night + love, road + heartbreak), a song with no
 * shared words in its takes, and inspiration links. Report this number, not the one above.
 */
const H0 = Date.UTC(2026, 10, 2, 16, 0);
const hat = (d: number, h = 16, m = 0) => H0 + d * day + (h - 16) * 3_600_000 + m * 60_000;

export const HOLDOUT_BITS: LabeledBit[] = [
    // "Neon" song: city at night, takes recorded on its beat.
    { group: 'neon', id: 'h-song-neon', kind: 'song', title: 'Neon', text: 'downtown glowing like a fever\nsirens singing me to sleep\nconcrete still warm at two', createdAt: hat(1), beatId: 'b-neon', bpm: 96, key: 'Dm' },
    { group: 'neon', id: 'h-take-neon-1', kind: 'take', text: 'glowing glowing', createdAt: hat(2, 23), songId: 'h-song-neon', beatId: 'b-neon', bpm: 96, key: 'Dm' },
    { group: 'neon', id: 'h-take-neon-2', kind: 'take', text: 'mm hmm ooh', createdAt: hat(3, 23), songId: 'h-song-neon', beatId: 'b-neon', bpm: 96, key: 'Dm' },
    { group: 'neon', id: 'h-line-neon-1', kind: 'line', text: 'subway rumbling under my feet', createdAt: hat(8) },
    { group: 'neon', id: 'h-line-neon-2', kind: 'line', text: 'the skyline never blinks', createdAt: hat(12) },
    { group: 'neon', id: 'h-insp-neon', kind: 'inspiration', text: 'long exposure of city traffic at night', createdAt: hat(14), url: 'https://example.com/traffic' },

    // Missing someone (heartbreak, no water).
    { group: 'miss', id: 'h-miss-1', kind: 'line', text: 'your side of the bed is cold', createdAt: hat(2) },
    { group: 'miss', id: 'h-miss-2', kind: 'line', text: 'I still miss the way you said my name', createdAt: hat(5) },
    { group: 'miss', id: 'h-miss-3', kind: 'line', text: 'lonely ain’t a feeling, it’s a room', createdAt: hat(9) },
    { group: 'miss', id: 'h-miss-4', kind: 'line', text: 'you left and took the music too', createdAt: hat(13) },
    { group: 'miss', id: 'h-miss-5', kind: 'concept', text: 'regret after a breakup, told from the empty apartment', createdAt: hat(20) },

    // Summer / youth / time.
    { group: 'summer', id: 'h-sum-1', kind: 'line', text: 'we were young and summer lasted forever', createdAt: hat(3) },
    { group: 'summer', id: 'h-sum-2', kind: 'line', text: 'remember the field behind the school', createdAt: hat(7) },
    { group: 'summer', id: 'h-sum-3', kind: 'line', text: 'yesterday felt like a whole year', createdAt: hat(11) },
    { group: 'summer', id: 'h-sum-4', kind: 'concept', text: 'nostalgia for the last summer before everyone moved away', createdAt: hat(18) },

    // Fight / survive.
    { group: 'fight', id: 'h-fight-1', kind: 'line', text: 'scars don’t lie, I survived', createdAt: hat(4) },
    { group: 'fight', id: 'h-fight-2', kind: 'line', text: 'came out of the battle with my armor cracked', createdAt: hat(10) },
    { group: 'fight', id: 'h-fight-3', kind: 'line', text: 'they tried to bury me, I win anyway', createdAt: hat(16) },
    { group: 'fight', id: 'h-fight-4', kind: 'line', text: 'blood on my knuckles from fighting myself', createdAt: hat(19) },

    // Voice memos on a trap beat, morning.
    { group: 'trap', id: 'h-trap-1', kind: 'take', text: 'yeah yeah uh', createdAt: hat(6, 9, 0), beatId: 'b-trap', bpm: 150, key: 'Cm' },
    { group: 'trap', id: 'h-trap-2', kind: 'take', text: 'skrrt yeah', createdAt: hat(6, 9, 12), beatId: 'b-trap', bpm: 150, key: 'Cm' },
    { group: 'trap', id: 'h-trap-3', kind: 'take', text: 'ay ay ay', createdAt: hat(15, 10, 0), beatId: 'b-trap', bpm: 75, key: 'Cm' },

    // Garden / nature calm.
    { group: 'nature', id: 'h-nat-1', kind: 'line', text: 'roses climbing up the fence', createdAt: hat(5, 8) },
    { group: 'nature', id: 'h-nat-2', kind: 'line', text: 'wind in the tall grass says slow down', createdAt: hat(12, 8) },
    { group: 'nature', id: 'h-nat-3', kind: 'line', text: 'mountain air and a quiet sky', createdAt: hat(17, 8) },
    { group: 'nature', id: 'h-nat-4', kind: 'inspiration', text: 'field of sunflowers at sunrise', createdAt: hat(21, 8), url: 'https://example.com/flowers' },
];
