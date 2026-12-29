# Techniques behind the shots

## Flight

In [travel.js](../src/travel.js), start at `renderLayers` and follow `draw` into `pose`. The camera has an eye position, a target and roll. The flight interpolates between neighboring keys. Yaw and pitch come from the eye-to-target vector. The nested `project` rotates each world point into camera space and scales its horizontal and vertical offsets by `1120 / depth`. Nearby panels grow quickly as they approach the camera. A near cutoff prevents projection through the eye.

`worldAt` reverses this calculation. Given a frame, a desired offset from screen center and a depth, it places a point in the world. This lets the director specify where the thread should land in the picture even while the camera moves.

The scene uses separate seeded sequences for world geometry and secondary details. Adding a random draw to the geometry sequence changes later placements. Use a separate seed for new particles. During initialization, scouting records continuous visibility spans, then removes short spans and assigns cards. During playback, the camera uses `travelClock` while frame selection stays on the edit clock.

## Moving panels

[prepare.py](../scripts/prepare.py) packs frames into 12-column JPEG sheets. [Travel](../src/travel.js) converts an absolute frame into a tile index relative to the panel start and clamps it to the clip. For local frame 25, column `25 % 12 = 1` and row `floor(25 / 12) = 2`. Canvas copies that rectangle into the projected card.

The 125 panel records describe the entire flight. [The loader](../src/loader.js) only waits for active ranges. For gallery cards, `normFilm` strips filename decoration and `titleLookup` chooses a title index. The title frame determines the card's birth. The source range selects its moving image.

## Thread

Search for `end23` in [travel.js](../src/travel.js). The target uses the camera at frame 672. The projected filament's last point becomes `waypoint23`, passed through the app to [drawConstellation](../src/overlay.js). The overlay converts those centered coordinates into its drawing space. During the handoff, the viewer follows one continuous point across two drawing systems.

If the point jumps, compare the projected tip and the first dot immediately before and after frame 672. Check the offsets and the two-thirds scale conversion before changing the easing.

## Lighting

[Background effects](../src/bg-fx.js) soften the elliptical rim before the cards appear. Panel depth is a separate effect. In its mask pass, `paintPanel` draws the same rounded geometry and stores a depth weight in red. The second pass paints full color. Both draws must sample the same pose.

The [WebGL implementation](../src/lighting-gl.js) extracts emission, panels and beams. Horizontal and vertical blur passes create soft focus, narrow halos, broad glow and spill at different buffer sizes. The final shader composites those textures. Compare the frame curves in [the CPU fallback](../src/lighting-cpu.js) when changing focus or the gallery lift. The two implementations can produce different pixels.

## Orbits

Trace one destination ID through [atlas.js](../src/atlas.js).

1. A planning draw at 3.85 seconds records destination IDs, colors and angles. The angle calculation compensates for the ellipse radii.
2. `match` separates warm and cool points. Within each color, it sorts both ends by angle and tries each circular shift. The cost is the sum of squared wrapped angular differences.
3. The best shift gives each destination a source index. That index can differ from the destination ID. This preserves circular order within each color while limiting travel.
4. During a real draw, `travel` reads the stored route and interpolates the angle and radius toward the moving destination. A small ID-dependent timing variation staggers arrivals.

The 39 points occupy a 41-slot angular layout. The overlay draws frame 886 after 212 rotation steps from frame 674. Atlas starts at global frame 887 (local frame 0), one step later. That is why [orbit.handoffFrames](../config/style.json) is 213. Reusing the last overlay angle would pause the rotation for one frame. To change the count, inspect the catalog, both color groups and the route-count check together.
