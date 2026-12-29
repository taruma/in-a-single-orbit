# Rendering the original composition

These are production reference commands. The [omitted files](../assets/README.md) must be supplied or remapped before a render. There is no pinned environment or one-command installer.

## Preparation

The pipeline uses Python with Pillow, FFmpeg and FFprobe, Node.js with `puppeteer-core`, a Chrome headless shell and a local GSAP browser build. HyperFrames supplies interactive preview. Advanced sound processing also uses the FFmpeg Rubber Band filter.

From a working copy with local inputs, [prepare.py](../scripts/prepare.py) extracts images in three threads and then runs [sync_config.py](../scripts/sync_config.py). The compiler can also run separately after a text or style edit. It requires the posters. Audio changes use [build_audio.py](../scripts/build_audio.py).

```sh
python scripts/prepare.py
python scripts/build_audio.py
npx hyperframes preview
```

Preview defaults to lighting off. The direct renderer defaults to the configured WebGL mode. Check `window.__recapDebug.status()` for the active backend. WebGL initialization can fall back to CPU.

## Direct capture

[render.mjs](../scripts/render.mjs) starts a loopback server and splits the requested frames into contiguous slices of the sorted list. Each worker uses its own browser to avoid the production machine's D3D11 contention. It paints the first frame and waits two animation frames before capturing its slice. JPEG screenshots use quality 96.

The original launch settings target Windows, force ANGLE D3D11 and disable Chromium sandboxing. Review them before running, especially with unfamiliar content. `HYPERFRAMES_BROWSER_PATH` selects the executable. The renderer also searches local caches for tooling. Inspect `resolveBrowser` and `resolvePuppeteer` when moving machines.

```sh
# Inspect both sides of transitions without attempting a full encode.
node scripts/render.mjs --frames 671-674,838-839,886-887 --resolution 720p --no-encode

# Capture a complete silent draft with a distinct output name.
node scripts/render.mjs --draft --resolution 720p --workers 2 --audio none -o renders/check.mp4

# Reuse a complete 720p sequence after rebuilding the audio.
node scripts/render.mjs --resolution 720p --encode-only --audio mix -o renders/check-mix.mp4
```

## Cache and output behavior

- `--frames` limits capture. Encoding expects the full sequence, or 674 frames for `--bg-only`. Use `--no-encode` for isolated frames.
- 720p uses `assets/cache/`. Other sizes use `assets/cache-WxH/`. Background-only and background-disabled variants have separate suffixes.
- `--reuse` skips nonempty files. `--encode-only` skips capture. Neither detects changes in text, fonts, lighting, source media or code. Rebuild affected frames before combining passes.
- `prepare.py --resume` has a similar limitation for extracted sheets. A changed seek can leave a stale sheet at the same path.
- FFmpeg writes H.264 video and optional AAC. A normal full render with default naming can also produce a music-free MP4 and copy available WAV stems. An explicit `-o` bypasses that bundle. Existing output paths can be overwritten.

For visual comparisons, [parity.py](../scripts/parity.py) expects a local 1280 × 720 reference in `.local/reference.mp4`. It compares selected frames with cached images, snapshots or another video. Its contact sheets and error metrics are local review aids.
