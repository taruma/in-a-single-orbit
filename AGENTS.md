# Working with In a Single Orbit

This is a record of a specific film edit. Source inspection works without installing dependencies. Missing media, GSAP, fonts and generated files are intentional. For explanation requests, start with the relevant function and its caller. Avoid running media preparation or rendering just to answer a code question.

## Find the right entry point

1. Read [the film overview](README.md). For a timestamp, use the [frame map](docs/timeline.md).
2. Check [style.json](config/style.json) for output dimensions, frame count and orbit settings.
3. Follow `paintFrame` in [app.js](src/app.js) into the component below. Search by symbol because line numbers change.
4. For an adaptation, identify which original assumptions the requested change affects. See [adaptation examples](docs/adaptation.md).

| Question | Start here | Follow through |
| --- | --- | --- |
| How is time advanced? | [app.js](src/app.js) · `renderAtTime` | `hf-seek`, `__recapRenderFrame`, `paintFrame` |
| Where do images come from? | [prepare.py](scripts/prepare.py) · `extract_entry` | [loader.js](src/loader.js) · `ensureFrame` |
| How does the flight work? | [travel.js](src/travel.js) · `pose`, `travelClock` | `draw`, nested `project`, `paintPanel` |
| How are gallery cards assigned? | [travel.js](src/travel.js) · `titleLookup` | `normFilm`, `duoCards`, `galleryOnly` |
| Where are the captions and dots? | [overlay.js](src/overlay.js) · `extractCaption`, `drawConstellation` | `waypoint23` in travel.js and `source` in atlas.js |
| How does the ending work? | [atlas.js](src/atlas.js) · `match` | `draw` in planning mode, then nested `travel` |
| Where is blur applied? | [bg-fx.js](src/bg-fx.js) · `drawBackground` | Compare `apply` in [WebGL](src/lighting-gl.js) and [CPU](src/lighting-cpu.js) |
| How are tracks mixed? | [build_audio.py](scripts/build_audio.py) · `cue`, `cue_sec` | [audio.json](config/audio.json) and `encodeMp4` in [render.mjs](scripts/render.mjs) |

## Invariants to check before editing

- The film uses zero-based frames 0–1078. A source covers `start <= f < start + count`. CLI ranges include their last frame.
- `style.fps` alone cannot retime this production. Search for literal `24` in travel, Atlas, extraction and audio code, plus track times in [index.html](index.html).
- Gallery loading, drawing and editorial timing differ. Inspect frames 670, 672 and 674 independently.
- Panel IDs index the card array. Grid names match title text. The ending needs 39 routes, while the orbit uses 41 angular slots. Preserve these distinctions when changing the catalog.
- Preserve seeded random call order and time-based drawing when adapting a scene for nonsequential seeks. Compare frames on both sides of a cut.
- Treat [the catalog](assets/universes/map.js) as data. The compiler extracts a JSON object from its JS declaration. Keep it JSON-compatible.
- Edit source JSON and catalog data directly. `config/bundle.js` is generated. Audio is built separately.

## Check your work

For source-only edits, use syntax checks and [manifest checks](docs/production-notes.md#source-checks). Report which tests actually ran. [verify.py](scripts/verify.py) expects omitted assets and its audio check assumes a previous score-only export.

For rendering work, first identify available [media](assets/README.md) and read the [renderer caveats](docs/rendering.md). Work in a separate adaptation directory when experimenting with new footage. The production scripts write files and may replace existing outputs. Keep private inputs, generated bundles and renders out of the public source tree.
