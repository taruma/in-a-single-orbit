# Third-party software and assets

The [MIT license](LICENSE) covers the original software and documentation in this repository. The production code calls external tools and libraries. This source snapshot includes no copies of those packages, executables, fonts or media.

## External dependencies

This list explains what each integration does and links to the upstream terms. The project does not pin dependency versions. Check the license shipped with the particular package or build you use.

| Component | How the production uses it | Upstream terms |
| --- | --- | --- |
| HyperFrames | Preview, timeline registration and seek events | [Apache 2.0](https://github.com/heygen-com/hyperframes/blob/main/LICENSE) |
| GSAP | Paused browser timeline in [app.js](src/app.js). The referenced local script is omitted. | [GSAP Standard License](https://gsap.com/community/standard-license/) |
| Puppeteer Core | Browser automation and JPEG capture in [render.mjs](scripts/render.mjs) | [Apache 2.0](https://github.com/puppeteer/puppeteer/blob/main/LICENSE) |
| Chromium / Chrome headless shell | Separately installed browser for rendering | [Chromium source license](https://chromium.googlesource.com/chromium/src/+/main/LICENSE). Consult the selected browser distribution for additional terms. |
| Pillow | Image validation and frame comparisons in Python | [Pillow licensing](https://pillow.readthedocs.io/en/stable/about.html) |
| FFmpeg and FFprobe | External commands for extraction, audio processing, encoding and inspection | [FFmpeg licensing](https://ffmpeg.org/legal.html). Terms depend on build options, including support for libx264. |
| Rubber Band Library | Used through FFmpeg's rubberband filter in [build_audio.py](scripts/build_audio.py) | [GPL v2 or later, or commercial terms](https://breakfastquay.com/rubberband/license.html) |

## Media and redistribution

The [asset map](assets/README.md) describes inputs used in production. References to footage, posters, dialogue, music, sound effects and fonts do not grant rights to those files or the finished film.

If you distribute a version that includes third-party code, binaries or assets, review the terms for those exact files and include any required licenses, notices and other materials. This inventory alone does not cover such a bundle.
