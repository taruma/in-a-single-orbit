# Media map

Only this guide and [the universe catalog](universes/map.js) belong in this directory in the published source. The catalog describes seven poster groups, fragments and film titles. Its cast list was cleared for publication.

## Supplied locally

Paths below are relative to the repository root. Two different directories are called `assets` in the production workflow.

| Path | Purpose |
| --- | --- |
| `../assets/` | External footage library. [prepare.py](../scripts/prepare.py) resolves each `assets/...` source against the repository's **parent**. |
| `../assets/_voice/` | Dialogue and coastal ambience inputs in [audio.json](../config/audio.json) |
| `assets/universes/` | Seven poster JPEGs named by each group's `file` field |
| `assets/fonts/` | `BASKVILL.TTF` and `segoeui.ttf` referenced by [index.html](../index.html) |
| `assets/vendor/gsap.min.js` | Local timeline library |
| `assets/audio/` | `tail.wav`, `flutter.wav`, `light.wav`, `chime.wav` and `air.wav` |
| `assets/audio/es/` | Eight effects named in [build_audio.py](../scripts/build_audio.py), from `drone_airy.wav` through `bloom_warm.wav` |

The alternate cuts of *Afraid* and *The Event Boundary* use an `alternate/` subdirectory so each version keeps its own source path and the same on-screen title.

Names in the public snapshot include descriptive replacements for private filenames. A path documents the intended role of a file. It does not provide a download.

## Generated locally

| Output | Producer |
| --- | --- |
| `assets/media/bg/bg0.jpg` through `bg924.jpg` | Background extraction |
| `assets/media/panels/panel{id}.jpg` | 125 flight sprite sheets |
| `assets/media/grids/grid{id}.jpg` | 39 gallery sprite sheets |
| `config/bundle.js` | [Configuration compiler](../scripts/sync_config.py) |
| `assets/audio/dialogue/`, `assets/audio/ambient/` and WAV mixes | Audio builder |
| `assets/cache*/layer{frame}.jpg` and `renders/` | [Direct renderer](../scripts/render.mjs) |

When adapting media, keep a mapping between your filenames and the original title keys. [Caption extraction and card assignment](../docs/techniques.md#moving-panels) read the filenames themselves.
