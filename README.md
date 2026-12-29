# In a Single Orbit

**The production code behind my 2026 film recap** · Taruma Sakti

**Watch the film** · [in a single orbit.](https://www.youtube.com/watch?v=X-sDDRjBL8Y)  
**Behind the scenes** · [The Architecture of Memory](https://www.youtube.com/watch?v=YreO7QOmcvY)

Over 45 seconds, the camera flies between moving fragments of my films. A silver thread pulls the eye toward a single point. As the films return in a gallery, each leaves a dot behind. Those dots become the final orbit.

I’m sharing the code so you can pick a moment in the film and see how I made it. The camera paths, cut timings, shaders, sound cues and rendering scripts come from the production edit, called **Master50** in the source.

**This is a source-only release.** Footage, sound, fonts, third-party runtime files, generated frames and final exports are omitted. You can explore the whole edit in a text editor. Opening the HTML alone won't play the film.

## Start with a moment

| Time | What to look for | Where to read |
| --- | --- | --- |
| 00:00 | The camera flies past moving panels | [Camera and sprite sheets](docs/techniques.md#flight) |
| 00:25 | The thread tip becomes the first dot | [The handoff](docs/techniques.md#thread) |
| 00:28 | The gallery comes into focus | [Lighting passes](docs/techniques.md#lighting) |
| 00:35 | The last title takes over the frame | [Cut sheet](docs/timeline.md) |
| 00:37 | The dots find their places around the final map | [Orbital routing](docs/techniques.md#orbits) |

## Explore with an AI coding agent

Open this folder in your agent and try this question.

> Read AGENTS.md. At 37 seconds, how does each dot know where to go? Trace one dot from the gallery into the orbital map. Show me the functions, the coordinate systems and the assumptions I'd need to change for 12 films. Explain first, without editing files.

Or start with [adaptation prompts](docs/adaptation.md) for your own footage, lighting or camera movement.

## Inside the production

The original edit runs for **1,079 frames at 24 fps**. Its 260 media selections reuse 83 source files. The 125 flight panels and 39 gallery entries are scheduled across the edit, so a frame only needs a subset of the media.

- [Architecture](docs/architecture.md) follows one frame through HyperFrames, Canvas and WebGL.
- [Rendering](docs/rendering.md) explains how Puppeteer captures frames and FFmpeg encodes them.
- [Audio](docs/audio.md) traces dialogue, ambience, effects and the score through the mix.
- [Asset map](assets/README.md) distinguishes source inputs from generated files.
- [Production notes](docs/production-notes.md) cover the original constraints and known limitations.

## Credits

Created by **Taruma Sakti**. The implementation uses HyperFrames, GSAP, Canvas 2D, WebGL2, Puppeteer, Python, Pillow and FFmpeg. Third-party media and libraries are external to this snapshot.

## License

The original code and documentation are available under the [MIT License](LICENSE). See [Third-party notices](THIRD_PARTY_NOTICES.md) for external dependencies and excluded media.
