/**
 * Words -> signals, offline. Tokenize, drop filler, light stemming, songwriting themes.
 */

// Function words plus lyric filler that says nothing about what a bit is about.
const STOP = new Set(`
a about above after again against all am an and any are aren't as at be because been before being below
between both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during each
few for from further had hadn't has hasn't have haven't having he he'd he'll he's her here here's hers herself
him himself his how how's i i'd i'll i'm i've if in into is isn't it it's its itself let's me more most mustn't
my myself no nor not of off on once only or other ought our ours ourselves out over own same shan't she she'd
she'll she's should shouldn't so some such than that that's the their theirs them themselves then there there's
these they they'd they'll they're they've this those through to too under until up very was wasn't we we'd
we'll we're we've were weren't what what's when when's where where's which while who who's whom why why's with
won't would wouldn't you you'd you'll you're you've your yours yourself yourselves
oh ooh ohh ah yeah yea yeh ya uh huh hey la na mm mmm hmm woah whoa ay ayy baby gonna wanna gotta got get gets
just like know cause 'cause cuz really still ever never always every thing things way say said tell told
go goes going went gone come comes coming came make makes made take takes took one two lot little much
will shall may might must also even back now well right left new old
`.trim().split(/\s+/));

/** Lowercase words, apostrophes kept inside words. */
export function words(text: string): string[] {
    return (text.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) ?? []);
}

/**
 * Tiny suffix stripper: enough that "dreaming/dreamed/dreams" meet, without a dictionary.
 * Not Porter: it only needs to be consistent, not pretty.
 */
export function stem(w: string): string {
    let s = w.replace(/'s$/, '').replace(/in'$/, 'ing');
    if (s.length <= 3) return s;
    const rules: Array<[RegExp, string]> = [
        [/ies$/, 'y'], [/ied$/, 'y'], [/sses$/, 'ss'], [/([^s])s$/, '$1'],
        [/eed$/, 'ee'], [/(..)ing$/, '$1'], [/(..)ed$/, '$1'], [/(..)ly$/, '$1'], [/(..)ness$/, '$1'],
    ];
    for (const [re, rep] of rules) {
        if (re.test(s)) { s = s.replace(re, rep); break; }
    }
    // dreamm -> dream (running -> runn -> run)
    s = s.replace(/([bdgmnprt])\1$/, '$1');
    return s;
}

/** Short words that still mean something in a lyric. */
const SHORT_KEEP = new Set(['dj', 'ex', 'ny', 'tv']);

/** Stemmed content terms with counts. */
export function terms(text: string): Map<string, number> {
    const out = new Map<string, number>();
    for (const w of words(text)) {
        if (SHORT_KEEP.has(w)) { out.set(w, (out.get(w) ?? 0) + 1); continue; }
        if (w.length < 3 || STOP.has(w)) continue;
        const s = stem(w);
        if (s.length < 3 || STOP.has(s)) continue;
        out.set(s, (out.get(s) ?? 0) + 1);
    }
    return out;
}

/**
 * Words every other song uses. They still count, at half weight, so two lines don't
 * end up "related" just because both say light or heart (a background prior a corpus
 * IDF would give us on a big library, needed on a small one).
 */
export const COMMON_LYRIC = new Set(['light', 'heart', 'love', 'time', 'night', 'life', 'eye', 'feel', 'world', 'soul', 'day', 'man', 'girl', 'boy', 'face', 'hand', 'head', 'mind', 'want', 'need', 'look', 'see', 'hear', 'call', 'stay', 'run', 'fall', 'last', 'more', 'long', 'true', 'real', 'fire', 'cold', 'home']);

/**
 * Songwriting themes. Each word family points at a theme so "ocean" and "tide"
 * meet even with no shared word. Stems, matched after `stem()`.
 * Kept small and musical on purpose; an embedding model can replace it later.
 */
export const THEMES: Record<string, string[]> = {
    night: ['night', 'midnight', 'dark', 'moon', 'star', 'late', 'neon', 'shadow', 'dusk', 'insomnia', 'sleep', 'dream', 'awake', 'tonight', '3am', 'streetlight'],
    love: ['love', 'lover', 'kiss', 'heart', 'hold', 'touch', 'darling', 'honey', 'desire', 'romance', 'want', 'need', 'crush', 'forever', 'devot'],
    heartbreak: ['break', 'broke', 'broken', 'goodbye', 'leave', 'gone', 'cry', 'tear', 'miss', 'lonely', 'alone', 'hurt', 'pain', 'over', 'regret', 'ghost', 'ex', 'apart', 'lost'],
    water: ['water', 'ocean', 'sea', 'wave', 'tide', 'river', 'rain', 'drown', 'shore', 'swim', 'flood', 'storm', 'lake', 'deep', 'sink', 'salt'],
    fire: ['fire', 'flame', 'burn', 'smoke', 'ash', 'spark', 'heat', 'blaze', 'ember', 'light', 'match'],
    road: ['road', 'drive', 'highway', 'car', 'miles', 'mile', 'run', 'ride', 'leave', 'train', 'wheel', 'gas', 'map', 'street', 'journey', 'escape'],
    home: ['home', 'house', 'porch', 'door', 'kitchen', 'room', 'window', 'mama', 'mom', 'dad', 'papa', 'family', 'town', 'hometown', 'yard', 'roof', 'bed'],
    money: ['money', 'cash', 'rich', 'paid', 'pay', 'dollar', 'bank', 'stack', 'gold', 'diamond', 'chain', 'bag', 'hustle', 'grind', 'broke', 'rent', 'bill'],
    faith: ['god', 'pray', 'prayer', 'heaven', 'angel', 'soul', 'grace', 'church', 'bless', 'sin', 'faith', 'hell', 'devil', 'holy', 'lord'],
    party: ['party', 'dance', 'club', 'drink', 'shot', 'tequila', 'whiskey', 'wine', 'drunk', 'high', 'weekend', 'floor', 'dj', 'lit', 'turn'],
    time: ['time', 'clock', 'year', 'yesterday', 'tomorrow', 'memory', 'remember', 'past', 'young', 'age', 'summer', 'winter', 'season', 'minute', 'hour', 'wait'],
    self: ['myself', 'mirror', 'face', 'skin', 'mind', 'head', 'voice', 'name', 'real', 'fake', 'mask', 'pride', 'doubt', 'worth', 'enough', 'becom'],
    city: ['city', 'block', 'corner', 'subway', 'traffic', 'tower', 'concrete', 'downtown', 'siren', 'avenue', 'roof', 'skyline', 'hood'],
    nature: ['sun', 'sky', 'tree', 'flower', 'field', 'mountain', 'wind', 'bird', 'earth', 'grass', 'garden', 'rose', 'leaf', 'snow', 'cloud'],
    war: ['fight', 'war', 'gun', 'blood', 'battle', 'enemy', 'soldier', 'scar', 'wound', 'knife', 'bullet', 'armor', 'win', 'lose', 'survive'],
};

const THEME_OF = (() => {
    const m = new Map<string, string[]>();
    for (const [theme, ws] of Object.entries(THEMES)) {
        for (const w of ws) {
            const s = stem(w);
            m.set(s, [...(m.get(s) ?? []), theme]);
        }
    }
    return m;
})();

/** Theme weights from stemmed terms. A word in two themes splits its weight. */
export function themesOf(t: Map<string, number>): Map<string, number> {
    const out = new Map<string, number>();
    for (const [term, n] of t) {
        const th = THEME_OF.get(term);
        if (!th) continue;
        for (const name of th) out.set(name, (out.get(name) ?? 0) + n / th.length);
    }
    return out;
}

/** Line-ending words (the ones that rhyme in a lyric), one per non-empty line. */
export function lineEndings(text: string): string[] {
    const out: string[] = [];
    for (const line of text.split(/\n+/)) {
        const ws = words(line);
        if (ws.length) out.push(ws[ws.length - 1]);
    }
    return out;
}
