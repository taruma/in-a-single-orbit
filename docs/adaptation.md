# Explore or adapt a technique

Start with one moment. Ask the agent to trace it through the original code, state what depends on the original edit and propose a small experiment using your own material.

## Camera flight

> Read [travel.js](../src/travel.js). Trace a panel from a world position through camera yaw, pitch, roll and projection into screen coordinates. Build a separate experiment with three labeled rectangles. Show which parameter changes the feeling of speed and which changes perspective.

Check the same frame after seeking forward and backward. A different arrangement suggests that animation state depends on previous draws.

## A smaller orbit

> I have 12 images. Trace the original 39 routes through [overlay.js](../src/overlay.js) and [atlas.js](../src/atlas.js). Design a 12-point version with two colors. Explain how to assign destinations and keep the first Atlas frame continuous with the previous orbit.

Ask for a table of source index, destination ID, color and angular displacement. Every destination should appear once. Check the catalog groups, fragments, title counts, reserved final card and 41-slot spacing before changing constants.

## Panel lighting

> Compare the red depth mask in [travel.js](../src/travel.js) with the blur and glow passes in [lighting-gl.js](../src/lighting-gl.js). Isolate the effect on two cards at different depths. Show the mask, unlit color and final composite side by side.

Use the same pose for all three views. Compare the CPU implementation if the target browser lacks WebGL2.

## My own footage

> Read the [asset map](../assets/README.md) and [source manifest](../config/sources.json). Given my clip list, propose a mapping for one background cut, one panel and one gallery card. Show the source seek in seconds, output frame range and expected sheet size. Identify the missing inputs before running anything.

A single selection can teach the extraction pipeline. The original compiler still checks the whole edit. For a small prototype, isolate the extraction and drawing functions in a separate working copy.

## Vertical composition

> Trace the coordinate systems used by the flight, the captions and the Atlas ending. For a 9:16 edit, propose new framing, orbit radii and title margins. Explain what changing output resolution alone would leave unchanged.

Inspect a close camera pass, the thread handoff and the final credit. They exercise different coordinate systems.

## Parallel rendering

> Read [render.mjs](../scripts/render.mjs) and [app.js](../src/app.js). Sketch an equivalent frame-ready promise, integer seek hook and capture loop for my existing browser animation. Explain how to test that two workers produce the same frame as one.
