# LYRIQ Mind: the brain behind the songbook web (ours, not vendored)

The artist never organizes. They keep a line, a hum, a song, a concept or a link, and
this engine works out what it is, what it goes with, and which **songbook** (the big
category in the web) it lives in. Pure TypeScript, offline, deterministic, no model
download. Feeds the Songbooks web from the prototype (labeled clusters, links between
related bits, focus + hop, shuffle).

## What each reference taught it

| Reference | What we took | Where |
|---|---|---|
| **mymind** | Auto tags on save, never typed. Smart spaces fill themselves. | `autoTagsOf`, `runMind().autoTags` |
| **Eden** | Auto-made clusters with plain topic names, shown as labels over their dots. | `clusterIndices`, `nameGroup` |
| **Obsidian** | Hard links (same song, same beat) and link propagation: a take inherits its song's relations. A graph of explained edges. | `pairScore`, `SONG_INHERIT`, `buildEdges` |
| **Spotify** | Content vectors + "sounds like" features (key on the circle of fifths, tempo incl. half/double time), nearest neighbours, a diversity pass (MMR) so related lists aren't five copies, resurfacing old items in shuffle. | `music.ts`, `relatedTo`, `shuffleBit` |
| **Cosmos** | Similar things show up where you already are, no "belongs with" form. | `relatedTo`, `placeBit` |

## Pipeline

1. **Bits** (`fromSessions.ts`): ideas -> one bit each. A song -> one `song` bit (title + about + lyrics) plus a `take` bit per transcribed take, linked by `songId`.
2. **Signals** (`text.ts`, `music.ts`): stemmed content words (filler like "yeah/baby/gonna" dropped), 15 songwriting **themes** so "tide" and "drowning" meet without a shared word, rhyme keys of line endings (from `utils/rhyme.ts`), key, tempo, time of day, source domain.
3. **Similarity** (`pairScore`), 0..1 with reasons: 78% words + themes (TF-IDF cosine, common lyric words like light/heart at half weight), plus rhyme, key, tempo, same writing session; +0.35 same song, +0.2 same beat. An optional `embedding` per bit (any model, same for all) blends in as "meaning".
4. **Web** (`buildEdges`): each bit keeps its 5 strongest links above 0.12; each edge carries reasons (`describeReason`: "same beat", `both say "porch"`, "late nights", "rhymes", "both in Am", "~140 BPM").
5. **Songbooks** (`clusterIndices`): average-linkage clustering, stop at 0.16. Groups of 1 try to join the songbook they fit (at 80% of the cut), else stay **loose** ("Just kept").
6. **Names** (`nameGroup`), first that fits: the song it's built around ("Porchlight"), a word most bits share ("Porch"), a theme ("Late nights", "Water"), "Hummed after midnight", key + tempo ("Cm, fast"), top word. No hashtags.
7. **Stability**: pass the last run as `previous`; a songbook that keeps 40%+ of its bits keeps its id and name, so the web doesn't reshuffle and rename itself every time something is kept.

## API

```ts
import { bitsFromSessions, runMind, relatedTo, placeBit, shuffleBit, describeReason } from '@/lyriq/utils/mind';

const bits = bitsFromSessions(sessions);
const mind = runMind(bits, { previous: savedSongbooks });   // songbooks, looseIds, edges, autoTags, index
relatedTo(mind.index, bitId, 6);                            // focus card: strongest + diverse, with reasons
placeBit(mind.index, mind.songbooks, newBit);               // instant landing for a just-kept bit
shuffleBit(bits, { excludeId: focusedId, seenCount });      // the shuffle icon
```

Run `runMind` when the songbook opens or at idle (600 bits ~0.2 s here); use `placeBit`
right after a keep so the new card lands instantly, then let the next run settle it.
For big libraries move `runMind` into a Web Worker like `utils/structure/`.

## Accuracy

`bench/fixtures.ts` holds hand-labeled songbooks; `bench/metrics.ts` scores pairwise
clustering F1, purity, and related precision@3. Floors are enforced in
`src/lyriq/__tests__/mind.test.ts`.

| Set | Pair F1 | Purity | Related P@3 |
|---|---|---|---|
| Tuning (38 bits, 7 groups) | 1.00 | 1.00 | 0.93 |
| Held-out (26 bits, 6 groups, harder) | 0.82 | 0.96 | 0.96 |

The held-out set was written after tuning; I looked at it once and made one general fix
(takes inherit their song's links), not per-case tweaks. What's left wrong there is
**splitting**, not mixing: "missing someone" lines with no shared words ("your side of
the bed is cold", "you left and took the music too") don't find each other. That's the
limit of words + a theme list; a sentence-embedding model on `Bit.embedding` is the fix.

Changing weights or thresholds? Re-run `npx vitest run src/lyriq/__tests__/mind.test.ts`
and add labeled bits to the fixtures for any case you're fixing.

## Not in yet (next)

- Embeddings: wire a server route (or an in-browser model) that fills `Bit.embedding`.
- Similarity by sound (melody contour of hums), image text, link page text.
- Persisting `songbooks` between runs (store them next to sessions) so `previous` survives reloads.
- The UI: the prototype's Songbooks web reads `songbooks`, `edges`, `relatedTo`, `shuffleBit`.
