# CDX-2089 deck (vendored)

Ported from `experiences/cdx-2089-music-player` in https://github.com/mintdotgg/mint-playground (MIT, see `LICENSE-mint-playground`).

Changes from the original:
- Audio engine rewritten: plays our own beats and takes through an `<audio>` element + analyser (was five hardcoded mp3s decoded with mpg123).
- `TRACKS` is a mutable queue filled by `setQueue()` (the deck shows five slots).
- Dance floor, dancers and the portal button removed.
- The page shell (gate, dock, hint) is replaced by React in `../CdxStage.tsx`.

The decks' 3D models and the holo texture load from `cdn.mint.gg` at runtime; if that is unreachable the skins fall back to procedural shapes.
