# How a frame reaches the screen

Start at [index.html](../index.html). It loads GSAP and a generated configuration script, then registers the drawing modules as browser globals. [app.js](../src/app.js) loads last and connects them. The composition ID is `recap-2026`.

```mermaid
flowchart TD
  Config[Sources, text, style and catalog] --> Sync[sync_config.py]
  Sync --> Bundle[bundle.js]
  Video[Raw clips] --> Prep[prepare.py]
  Prep --> Sheets[Backgrounds and tile sheets]
  Sheets --> Loader[loader.js]
  Posters[Posters] --> Loader
  Bundle --> App[app.js]
  Loader --> App
  Seek[HyperFrames seek] --> App
  Worker[Puppeteer frame request] --> App
  App --> Travel[Travel and lighting]
  App --> Atlas[Atlas]
  Travel --> Screen[Browser layers]
  Atlas --> Screen
  App --> Overlay[Captions and dots]
  Overlay --> Screen
```

## Initialization

[sync_config.py](../scripts/sync_config.py) emits `RECAP_SOURCES`, `RECAP_TEXT`, `RECAP_STYLE` and `RECAP_CATALOG` on `window`. It checks background coverage, grid IDs, title counts and poster files before writing. [Audio](audio.md) bypasses this bundle.

Creating the travel scene scouts visibility before playback. Creating Atlas plans routes even if the first requested frame is in the opening. The startup promise `window.__hf.buildReady["recap-2026"]` waits for font readiness, poster loading and frame zero, then paints. This explains why a missing ending poster can block opening-frame experiments.

## Two ways to request a frame

| Preview | Export |
| --- | --- |
| A paused GSAP timeline supplies duration. HyperFrames sends `hf-seek` in seconds. | Each worker waits for startup and calls `window.__recapRenderFrame(f)` with an integer. |
| `renderAtTime` rounds, clamps and discards stale seeks after asynchronous loads. | The worker awaits the frame before capturing the browser viewport. |

Both paths call `loader.ensureFrame` before `paintFrame`. The [loader](../src/loader.js) waits for the exact background and active sheets, requests up to eight later backgrounds opportunistically and evicts older records. The app configures 64 background entries and a 36-frame panel retention margin.

## Follow frame 750

1. The loader obtains background 750 and the grid sheets whose source ranges include it.
2. The app builds the background with [rim effects](../src/bg-fx.js). [Travel](../src/travel.js) takes the gallery branch.
3. With lighting enabled, `renderLayers` produces depth and beam inputs before drawing color. The app combines the color overlay and background.
4. WebGL or CPU lighting processes that combination. With lighting off the app copies the base directly.
5. The overlay draws the constellation above the lit image. The worker captures the composed viewport.

At frame 887, the app instead calls Atlas with local frame zero. The background lookup still uses absolute frame numbers. See [the handoff timeline](timeline.md).
