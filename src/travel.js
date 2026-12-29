/**
 * Decoupled port of master49/travel.js (Phase 1 3D multiverse flight + Phase 2 39-panel gallery).
 * Keeps the exact LCG seed=47, spline poses, silver thread math, and 39-card V24+Incompleteness layout
 * for frame-exact parity with Spatial-V49.mp4.
 */
(function () {
  "use strict";

  const { sin, cos, PI } = Math;
  const T = 2 * PI;

  function ease(x) {
    x = Math.max(0, Math.min(1, x));
    return x * x * (3 - 2 * x);
  }

  function mixHex(a, b, t) {
    t = Math.max(0, Math.min(1, t));
    const pa = parseInt(a.slice(1), 16);
    const pb = parseInt(b.slice(1), 16);
    const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
    const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
    const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
    return `rgb(${r},${g},${bl})`;
  }

  function mixRgba(a, b, t, alpha) {
    t = Math.max(0, Math.min(1, t));
    const pa = parseInt(a.slice(1), 16);
    const pb = parseInt(b.slice(1), 16);
    const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
    const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
    const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
    return `rgba(${r},${g},${bl},${alpha.toFixed(3)})`;
  }

  // Read renderLayers first for the per-frame entry point. Initialization builds the seeded world,
  // scouts visibility with draw, then binds the media manifest to the resulting cards.
  function create(sources, text, style, loader) {
    const W = style.width;
    const H = style.height;
    const sx = W / 1920;
    const sy = H / 1080;

    const overlayCanvas = document.createElement("canvas");
    overlayCanvas.width = W;
    overlayCanvas.height = H;
    const c = overlayCanvas.getContext("2d");

    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = W;
    maskCanvas.height = H;
    const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });

    const beamCanvas = document.createElement("canvas");
    beamCanvas.width = W;
    beamCanvas.height = H;
    const beamCtx = beamCanvas.getContext("2d", { willReadFrequently: true });

    let activeMask = null;
    let activeBeam = null;
    let waypoint23 = null;
    let lastActivePanels = 0;

    function light(x, y, r, color) {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, "transparent");
      c.fillStyle = g;
      c.fillRect(x - r, y - r, 2 * r, 2 * r);
    }

    // Smooth Gaussian bell-curve dark halo (zero Mach-band ring, zero visible oval edge).
    function gaussianShadow(x, y, r, rgb, peak) {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      const stops = [0.0, 0.18, 0.36, 0.54, 0.72, 0.88, 1.0];
      for (const s of stops) {
        const a = s === 1.0 ? 0 : peak * Math.exp(-3.8 * s * s) * (1 - s * 0.15);
        g.addColorStop(s, `rgba(${rgb},${a.toFixed(4)})`);
      }
      c.fillStyle = g;
      c.fillRect(x - r, y - r, 2 * r, 2 * r);
    }

    // Exact deterministic RNG & world geometry from master49/travel.js (seed=47).
    const ids = [30,24,17,32,22,26,15,18,6,25,37,10,28,8,35,12,20,16,9,3,34,31,21,27,4,42,33,41,38,13,14,1,23,40,36,5,19,39];
    let seed = 47;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

    const worlds = [
      [0,-27,2214,780,0.32,-1,17],[243,41,3390,700,-0.4,2.25,24],
      [-162,45,5150,860,0.28,5.2,41],[-306,-103,7529,920,-0.23,7.38,38],
      [230,-13,8695,740,0.48,9.9,33],[135,72,10299,1100,-0.17,12.8,27],
      [-175,32,12166,850,0.32,16.8,30],[207,-108,13528,760,-0.36,18.6,44],
      [54,83,15056,940,0.18,20.85,37],[-274,0,16800,710,-0.44,22.96,44],
      [149,-94,18400,910,0.36,24.95,47],[240,90,19800,890,-0.29,27.9,39],
      [0,0,21600,940,0.24,28.6,44],[0,0,23400,910,-0.31,30,43],
      [0,0,25300,975,0.2,31.6,47],[0,0,27400,850,-0.26,32.65,52],
    ];

    const shards = worlds.flatMap((o, k) =>
      Array.from({ length: o[6] }, (_, i) => ({
        k,
        id: k >= 11 ? 101 + ((i * 7 + k * 3) % 22) : ids[(i * 17 + 7 * k) % ids.length],
        phase: (T * (i + rand() * 0.95)) / o[6],
        radius: 0.57 + rand() * 0.8,
        dy: (rand() - 0.5) * 650,
        sz: 98 + rand() ** 2 * 205,
        tilt: (rand() - 0.5) * 0.19,
        birth: o[5] + rand() * (k < 11 ? 2.9 : 1.66),
      })),
    );

    const dust = Array.from({ length: 3200 }, () => [
      (rand() - 0.5) * 9000,
      (rand() - 0.5) * 5000,
      rand() * 29000,
      rand(),
    ]);

    // Isolated PRNG so seed=47 above stays bit-exact for Phase 2/3.
    let moteSeed = 2026;
    const mrand = () => ((moteSeed = (moteSeed * 16807) % 2147483647) / 2147483647);
    // Corridor-concentrated 3D ambient dust motes that softly drift past the camera in Phase 1.
    const memoryMotes = Array.from({ length: 900 }, () => {
      const spread = 0.25 + mrand() ** 0.72 * 0.75;
      const ang = mrand() * T;
      return {
        x: Math.cos(ang) * spread * 2100 + (mrand() - 0.5) * 420,
        y: Math.sin(ang) * spread * 1250 + (mrand() - 0.5) * 260,
        z: -300 + mrand() * 17600,
        k: 0.28 + mrand() * 0.72,
        warm: mrand() < 0.26,
        phase: mrand() * T,
        drift: 12 + mrand() * 22,
      };
    });

    // Per-ring orbiting dot configs from vector-film multiverse scene records
    // (+ Written Motion=7, Fragments=3, two 2-4 fills; isolated PRNG, seed=47 untouched).
    // Echoes Phase 2's warm/cool dot coding (cool narrative rings, muted warm personal/fragment rings).
    let ringSeed = 901;
    const rrand = () => ((ringSeed = (ringSeed * 16807) % 2147483647) / 2147483647);
    const ringCounts = [3, 1, 2, 4, 7, 1, 2, 3, 8, 2, 3];
    const ringWarmPatterns = {
      4: Array(7).fill(true),       // The Written Motion Series (poetic/personal)
      7: [false, true, false],      // Fill ring: subtle mix foreshadowing Phase 2
      9: [false, true],             // Fill ring: subtle mix foreshadowing Phase 2
      10: Array(3).fill(true),      // 00-Fragments (standalone/intimate)
    };
    const ringDots = ringCounts.map((count, k) => {
      const dir = k % 2 ? 1 : -1;
      const baseSpeed = count === 1 ? 0.92 : count === 2 ? 0.50 : count === 3 ? 0.36 : count === 4 ? 0.25 : 0.9 / Math.pow(count, 0.86);
      const speed = dir * (baseSpeed + (rrand() - 0.5) * (count >= 7 ? 0.03 : 0.06));
      const basePhase = rrand() * T;
      const jitter = count === 1 ? 0 : count >= 7 ? 0.24 : 0.48;
      const offsets = Array.from({ length: count }, (_, j) =>
        basePhase + (j * T) / count + (rrand() - 0.5) * jitter,
      );
      const warms = ringWarmPatterns[k] || Array(count).fill(false);
      return { count, speed, offsets, warms };
    });

    const path = [
      [0,-243,95,0,-18,-31,1600,-0.042],
      [74,-108,-114,1247,-3,-37,2847,0.013],
      [126,143,-70,2234,173,13,3834,0.052],
      [177,300,89,3265,117,43,4865,0.018],
      [222,30,152,4219,-141,35,5819,-0.054],
      [270,-334,-11,5276,-242,-56,6876,-0.064],
      [315,-403,-144,6303,-217,-78,7903,-0.022],
      [360,-167,-179,7361,73,-56,8961,0.038],
      [410,238,-30,8572,156,60,10172,0.056],
      [450,129,131,9565,-3,59,11165,-0.018],
      [496,-175,-23,10734,-152,15,12334,-0.06],
      [551,-103,-154,12166,113,-74,13766,0.005],
      [585,194,-123,13070,218,23,14670,0.064],
      [626,274,91,14178,67,96,15778,0.042],
      [654,118,80,14946,55,32,16546,0.014],
      [674,0,0,15500,0,0,17100,0],
      [694,-118,-80,16060,-55,-32,17660,-0.014],
    ].map(([f, ...a]) => [f / 24, ...a]);

    // pose takes seconds and tests the gallery boundary in frames. The seven outputs are eye XYZ, target XYZ and roll.
    function pose(t) {
      if (t * 24 >= 674) {
        const u = (t * 24 - 674) / 165;
        const z = 15500 - 890 * u * u * (3 - 2 * u);
        return [0, 0, z, 0, 0, z + 1600, 0];
      }
      let i = 0;
      while (i < path.length - 2 && t > path[i + 1][0]) i++;
      const a = path[Math.max(0, i - 1)];
      const b = path[i];
      const d = path[i + 1];
      const e = path[Math.min(i + 2, path.length - 1)];
      const dt = d[0] - b[0];
      const u = (t - b[0]) / dt;
      return b.slice(1).map((v, j) => {
        const k = j + 1;
        const m = (dt * (d[k] - a[k])) / (d[0] - a[0]);
        const n = (dt * (e[k] - v)) / (e[0] - b[0]);
        return v + (d[k] - v) * u * u * (3 - 2 * u) + u * (1 - u) * ((1 - u) * m - u * n);
      });
    }

    const cuts = [0,28,74,116,156,177,185,190,196,202,208,215,221,232,240,267,308,332,349,372,383,394,407,421,431,448,472,503,531,551,566,575,585,593,603,609,618,626,632,640,647,654,661,674,691,704,715,726,736,743,750,757,763,770,777,784,790,796,801,806,811,816,821,826,831,839];

    const sparks = [];
    for (const [i, f] of cuts.entries()) {
      if (f >= 616) break;
      const fast = cuts[i + 1] - f <= 13;
      const duo = f >= 674;
      const count = fast ? 1 : 3;
      const side = rand() * T;
      for (let j = 0; j < count; j++) {
        const birth = (f + (j ? rand() * (fast ? 4 : 11) : 0)) / 24;
        const [x, y, z, X, Y, Z, r] = pose(birth);
        const a = Math.atan2(X - x, Z - z);
        const b = Math.atan2(Y - y, Math.hypot(X - x, Z - z));
        const ang = side + j * 2.4 + rand() * 0.8;
        const rad = 0.43 + rand() * 0.67;
        const U = 920 * cos(ang) * rad;
        const V = 510 * sin(ang) * rad;
        const d = 2200 + rand() * 2000;
        const h = ((U * cos(r) + V * sin(r)) * d) / 1120;
        const l = ((V * cos(r) - U * sin(r)) * d) / 1120;
        const v = l * cos(b) + d * sin(b);
        const q = d * cos(b) - l * sin(b);
        const size = (j === 0 ? 175 + rand() * 143 : 68 + rand() ** 2 * 144) * (duo && f > 780 ? 0.65 : 1);
        sparks.push({
          birth,
          x: x + h * cos(a) + q * sin(a),
          y: y + v,
          z: z + q * cos(a) - h * sin(a),
          sz: (size * d) / 1120,
          id: duo ? 101 + ((i * 5 + j * 7) % 22) : ids[(i * 11 + j * 7) % ids.length],
          phase: ang,
          tilt: (rand() - 0.5) * 0.24,
          life: 2.65 + rand() * 0.65,
          duo,
        });
      }
    }

    // V24 38-card gallery (exact PRNG sequence preserved) + 39th Incompleteness card.
    const field = [];
    const gallery = [122,106,102,101,108,107,120,26,24,9,27,2,25,20,40,41,42,8,1,37,6,22,12,38,15,4,23,3,14,18,10,16,19,5,17,21,13,11,123];
    for (let i = 0; i < 38; i++) {
      const lead = i < 12;
      const birth = (674 + Math.floor((i * 110) / 38)) / 24;
      const d = i < 3 ? 5650 : 3900 + rand() * 2150;
      const w = [442,365,338,292,280,266,250][i] ?? (lead ? 170 + rand() * 63 : 96 + rand() ** 1.4 * 88);
      const fit = (d + pose(806 / 24)[2] - pose(birth)[2]) / d;
      const mx = 937 * fit - w * 0.52;
      const my = 519 * fit - w * 0.314;
      let best = -Infinity;
      let spot;
      for (let j = 0; j < 350; j++) {
        const x = (rand() * 2 - 1) * mx;
        const y = (rand() * 2 - 1) * my;
        let score = Math.max(Math.abs(x) / (190 + w * 0.46), Math.abs(y) / (120 + w * 0.26));
        for (const a of field) {
          score = Math.min(score, (Math.max(Math.abs(a.x - x), Math.abs(a.y - y) * 1.72) * 2) / (w + a.w));
        }
        score = Math.min(score, 1.28) + rand() * 0.12;
        if (score > best) {
          best = score;
          spot = { x, y, w };
        }
      }
      if (i < 3) spot = { x: [-540, 562, 526][i], y: [-238, 211, -260][i], w };
      field.push(spot);
      sparks.push({
        birth,
        x: (spot.x * d) / 1120,
        y: (spot.y * d) / 1120,
        z: pose(806 / 24)[2] + d,
        sz: (w * d) / 1120,
        id: gallery[i],
        phase: 0,
        tilt: (rand() - 0.5) * 0.095,
        duo: true,
        life: 10,
      });
    }
    // 39th card (Incompleteness Scene 2 observatory doorway) in clear right-middle pocket.
    {
      const birth = 784 / 24;
      const d = 4800;
      const spot = { x: 842, y: -66, w: 120 };
      field.push(spot);
      sparks.push({
        birth,
        x: (spot.x * d) / 1120,
        y: (spot.y * d) / 1120,
        z: pose(806 / 24)[2] + d,
        sz: (spot.w * d) / 1120,
        id: gallery[38],
        phase: 0,
        tilt: -0.02,
        duo: true,
        life: 10,
      });
    }

    const beats = [0, 33, 121, 220, 315, 405, 496, 607, 672];
    const copy = text.waypoints;
    const titles = text.titles;

    // This remaps flight camera time only. Keep media frame selection on the original 24 fps clock.
    function travelClock(f) {
      const x = Math.min(1, f / 24);
      return ((f - (12 * (1 - (1 - x) ** 3)) / 3) * 672) / 668;
    }

    // Reverse the projection in the nested project function to place a point at screen offset (U, V) and depth D.
    // Both directions use 1120 as the focal length in design coordinates.
    function worldAt(f, U, V, D) {
      const [x, y, z, X, Y, Z, r] = pose(travelClock(f) / 24);
      const a = Math.atan2(X - x, Z - z);
      const b = Math.atan2(Y - y, Math.hypot(X - x, Z - z));
      const h = ((U * cos(r) + V * sin(r)) * D) / 1120;
      const l = ((V * cos(r) - U * sin(r)) * D) / 1120;
      const v = l * cos(b) + D * sin(b);
      const q = D * cos(b) - l * sin(b);
      return [x + h * cos(a) + q * sin(a), y + v, z + q * cos(a) - h * sin(a)];
    }

    const nodes = beats.map((f, i) =>
      worldAt(f, 0, i === 0 ? 595 : i === 8 ? 160 : 62, i === 0 ? 340 : i === 8 ? 2750 : 1320),
    );
    const knots = nodes.flatMap((a, i) =>
      i === 8
        ? [a]
        : [
            a,
            a.map((v, j) => (v + nodes[i + 1][j]) / 2 + (j === 0 ? (i === 2 ? 95 : (i % 2 ? -1 : 1) * 55) : j === 1 ? (i === 2 ? -20 : 48) : 0)),
          ],
    );
    const second = knots.map(() => [0, 0, 0]);
    for (let pass = 0; pass < 22; pass++) {
      for (let i = 1; i < 16; i++) {
        for (let j = 0; j < 3; j++) {
          second[i][j] = (6 * (knots[i + 1][j] - 2 * knots[i][j] + knots[i - 1][j]) - second[i - 1][j] - second[i + 1][j]) / 4;
        }
      }
    }
    const filament = Array.from({ length: 1728 }, (_, n) => {
      const i = Math.floor(n / 108);
      const b = n / 108 - i;
      const a = 1 - b;
      return knots[i].map((v, j) => a * v + b * knots[i + 1][j] + ((a * a * a - a) * second[i][j] + (b * b * b - b) * second[i + 1][j]) / 6);
    });

    let scouting = true;

    // The mask pass writes depth into red using the same geometry as the color pass.
    // The color pass reads a row-major tile from the 12-column sheet built by scripts/prepare.py.
    function paintPanel(a, b, frame, d, w, h) {
      if (activeMask) {
        activeMask.save();
        activeMask.setTransform(c.getTransform());
        activeMask.globalAlpha = c.globalAlpha;
        activeMask.fillStyle = "rgb(" + Math.round(255 * ease((d - (b.duo ? 3850 : 1150)) / (b.duo ? 2000 : 2850))) + ",0,0)";
        activeMask.beginPath();
        activeMask.roundRect(-w / 2, -h / 2, w, h, w * 0.05);
        activeMask.fill();
        activeMask.restore();
        return;
      }
      const cols = 12;
      const sw = a.width / cols;
      const sh = (sw * 9) / 16;
      const f = Math.max(0, Math.min(b.last - b.first, frame - b.first));
      c.drawImage(a, (f % cols) * sw, Math.floor(f / cols) * sh, sw, sh, -w / 2, -h / 2, w, h);
    }

    function galleryOnly(t, opts) {
      c.setTransform(sx, 0, 0, sy, W / 2, H / 2);
      c.clearRect(-960, -540, 1920, 1080);
      const fade = 1 - ease((t * 24 - 800) / 39);
      if (fade <= 0) {
        lastActivePanels = 0;
        return;
      }
      c.globalAlpha = fade * (0.18 + 0.03 * sin(t * 0.72));
      if (!activeMask) {
        c.fillStyle = "#030816";
        c.fillRect(-960, -540, 1920, 1080);
      }

      const [x, y, z, tx, ty, tz, roll] = pose(t);
      const yaw = Math.atan2(tx - x, tz - z);
      const pitch = Math.atan2(ty - y, Math.hypot(tx - x, tz - z));
      const C = cos(roll), S = sin(roll), ca = cos(yaw), sa = sin(yaw), cb = cos(pitch), sb = sin(pitch);
      function project(X, Y, Z, minDepth = 70) {
        const u = X - x, v = Y - y, w = Z - z;
        const d = sa * u + ca * w, h = ca * u - sa * w;
        const j = cb * v - sb * d, depth = sb * v + cb * d;
        if (depth < minDepth) return null;
        const s = 1120 / depth;
        return [(h * C - j * S) * s, (h * S + j * C) * s, s, depth];
      }

      if (!scouting) {
        for (const [X, Y, Z, k] of dust) {
          const p = project(X, Y, Z);
          if (!p || Math.abs(p[0]) > 960 || Math.abs(p[1]) > 540) continue;
          c.globalAlpha = fade * (0.3 + 0.65 * k);
          c.fillStyle = "#e1edff";
          const w = Math.min(3.3, 0.7 + k * p[2] * 2);
          c.fillRect(p[0], p[1], w, w);
        }
      }

      const items = [];
      for (const b of sparks) {
        if (!scouting && !b.duo) continue;
        const age = t - b.birth;
        if (age < 0 || age > b.life) continue;
        const p = project(b.x, b.y, b.z);
        if (!p) continue;
        const u = p[0], v = p[1], d = p[3], w = b.sz * p[2];
        if (Math.abs(u) > 960 + (b.duo ? w / 2 : 0) || Math.abs(v) > 540 + (b.duo ? w * 0.29 : 0)) continue;
        const alpha = fade * (b.duo ? 0.42 + 0.58 * ease(age / 0.16) : ease(age / 0.22) * ease((b.life - age) / 0.38) * ease((d - 300) / 480));
        if (alpha > 0.01) items.push({ b, u, v, w, d, alpha, age });
      }

      const frame = Math.round(t * 24);
      items.sort((a, b) => b.d - a.d);
      let drawn = 0;
      if (opts.showPanels !== false) {
        for (const { b, u, v, w, d, alpha, age } of items) {
          if (!b.duo) continue;
          const a = loader.getGrid(b.gridId);
          if (!a || !a.naturalWidth) continue;
          // Per-card camera shutter snap (subtle warm/cool inner flash + 1.08->1.0 settle + crisp rim).
          const ageF = age * 24;
          const pop = ageF >= 0 && ageF < 7 ? 1 - ease(ageF / 7) : 0;
          const flash = ageF >= 0 && ageF < 7 ? Math.pow(1 - ease(ageF / 6.5), 1.6) : 0;
          const rim = ageF >= 0 && ageF < 10 ? Math.pow(1 - ease(ageF / 9.5), 1.3) : 0;
          const cardScale = 1 + 0.08 * pop;
          const cardAlpha = alpha * (1 - 0.32 * ease((430 - Math.abs(u)) / 270) * ease((320 - Math.abs(v)) / 190));
          const h = (w * 9) / 16;
          const rad = w * 0.05;
          c.save();
          c.translate(u, v);
          c.rotate(b.tilt);
          c.scale(cardScale, cardScale);
          c.globalAlpha = cardAlpha;
          c.beginPath();
          c.roundRect(-w / 2, -h / 2, w, h, rad);
          c.save();
          c.clip();
          paintPanel(a, b, frame, d, w, h);
          if (!activeMask && flash > 0.006) {
            c.globalAlpha = cardAlpha * 0.72 * flash;
            c.fillStyle = b.warm ? "#fff4dd" : "#e8f4ff";
            c.fillRect(-w / 2, -h / 2, w, h);
          }
          c.restore();
          if (!activeMask && rim > 0.008) {
            c.globalAlpha = Math.min(1, fade * 0.88 * rim);
            c.strokeStyle = b.warm ? "#fff4dd" : "#dff1ff";
            c.lineWidth = Math.max(1.2, w * 0.012);
            c.beginPath();
            c.roundRect(-w / 2, -h / 2, w, h, rad);
            c.stroke();
          }
          c.restore();
          drawn++;
        }
      }
      lastActivePanels = drawn;
      c.globalAlpha = 1;
    }

    function countdown(f) {
      function lettering(txt, X, Y, size, tracking, opacity, angle = 0) {
        if (opacity <= 0) return;
        c.save();
        c.translate(X, Y);
        c.rotate(angle);
        c.globalAlpha = opacity;
        c.font = size + 'px "Baskerville Old Face",Georgia,serif';
        c.letterSpacing = tracking + "px";
        c.textAlign = "center";
        c.textBaseline = "middle";
        const width = c.measureText(txt).width;
        c.save();
        c.scale((width + 260) / 210, 1);
        gaussianShadow(0, 0, 125, "4,9,22", 0.46);
        c.restore();
        c.fillStyle = "#fff9eb";
        if (!activeMask) {
          c.shadowColor = "rgba(2,3,11,0.72)";
          c.shadowBlur = 14;
          c.fillText(txt, 0, 2);
          c.shadowColor = "rgba(2,3,11,0.90)";
          c.shadowBlur = 5;
          c.fillText(txt, 0, 2);
        }
        c.restore();
      }
      if (f >= 674) {
        const i = titles.findLastIndex((r) => r[0] <= f);
        if (i >= 0) {
          const [, txt] = titles[i];
          const strength = ease((f - 673) / 4) * (1 - ease((f - 875) / 12));
          lettering(txt, 0, 0, 37, 3.9, strength);
        }
      }
    }

    function draw(time, opts = {}) {
      const real = Math.round(time * 24);
      const t = time;
      c.setTransform(sx, 0, 0, sy, W / 2, H / 2);
      c.clearRect(-960, -540, 1920, 1080);

      const fade = 1 - ease((t * 24 - 824) / 15);
      const pull = ease((t - 28) / 6.96);
      // The drawing path changes two frames before the first gallery title at 674.
      // Scouting still needs the flight geometry through frame 673 to finish its visibility spans.
      if (!scouting && real >= 672) {
        galleryOnly(t, opts);
        countdown(real);
        return;
      }

      c.globalAlpha = fade * (0.21 + 0.06 * sin(t * 0.72) + 0.19 * pull);
      if (!activeMask) {
        c.fillStyle = "#030816";
        c.fillRect(-960, -540, 1920, 1080);
      }

      const [x, y, z, tx, ty, tz, roll] = pose(scouting ? t : travelClock(Math.min(real, 672)) / 24);
      const yaw = Math.atan2(tx - x, tz - z);
      const pitch = Math.atan2(ty - y, Math.hypot(tx - x, tz - z));
      const C = cos(roll), S = sin(roll), ca = cos(yaw), sa = sin(yaw), cb = cos(pitch), sb = sin(pitch);
      // Return centered screen X/Y, perspective scale and camera depth. Points behind the near cutoff return null.
      function project(X, Y, Z, minDepth = 70) {
        const u = X - x, v = Y - y, w = Z - z;
        const d = sa * u + ca * w, h = ca * u - sa * w;
        const j = cb * v - sb * d, depth = sb * v + cb * d;
        if (depth < minDepth) return null;
        const s = 1120 / depth;
        return [(h * C - j * S) * s, (h * S + j * C) * s, s, depth];
      }

      if (!scouting) {
        for (const [X, Y, Z, k] of dust) {
          const p = project(X, Y, Z);
          if (!p || Math.abs(p[0]) > 960 || Math.abs(p[1]) > 540) continue;
          c.globalAlpha = fade * (0.3 + 0.65 * k);
          c.fillStyle = "#e1edff";
          const w = Math.min(3.3, 0.7 + k * p[2] * 2);
          c.fillRect(p[0], p[1], w, w);
        }
        if (t < 28.4 && !activeMask) {
          const moteFade = fade * (1 - ease((t - 26.8) / 1.4));
          for (const m of memoryMotes) {
            const mx = m.x + sin(t * 0.35 + m.phase) * m.drift;
            const my = m.y + cos(t * 0.28 + m.phase) * m.drift * 0.7;
            const p = project(mx, my, m.z, 38);
            if (!p || Math.abs(p[0]) > 985 || Math.abs(p[1]) > 565) continue;
            const [u, v, s, d] = p;
            const nearFade = ease((d - 42) / 150);
            const farFade = 1 - ease((d - 4200) / 3600);
            const alpha = moteFade * nearFade * farFade * (0.18 + 0.42 * m.k);
            if (alpha < 0.012) continue;
            const r = Math.min(10.5, 0.8 + m.k * s * 3.1);
            c.globalAlpha = alpha;
            if (r > 2.3) {
              // Soft out-of-focus bokeh glow as motes drift past the lens.
              const glowCol = m.warm ? "rgba(255,228,186,0.52)" : "rgba(206,232,255,0.48)";
              light(u, v, r * 2.2, glowCol);
              c.globalAlpha = alpha * 0.72;
              c.fillStyle = m.warm ? "#fff3de" : "#eaf4ff";
              c.beginPath();
              c.arc(u, v, r * 0.42, 0, T);
              c.fill();
            } else {
              c.fillStyle = m.warm ? "#ffe5be" : "#d4e9ff";
              c.fillRect(u - r * 0.5, v - r * 0.5, r, r);
            }
          }
        }
      }

      function pos(k, a, r = 1, off = 0) {
        const [X, Y, Z, R, m] = worlds[k];
        const u = cos(a) * r * R;
        const v = sin(a) * r * R;
        const b = 0.4 + sin(0.68 * t + k) * 0.46;
        return project(X + u, Y + u * m + v * sin(b) + off, Z + v * cos(b));
      }

      function pieceEase(t, keys) {
        if (t <= keys[0][0]) return keys[0][1];
        for (let i = 0; i < keys.length - 1; i++) {
          const [t0, v0] = keys[i];
          const [t1, v1] = keys[i + 1];
          if (t <= t1) return v0 + (v1 - v0) * ease((t - t0) / (t1 - t0));
        }
        return keys[keys.length - 1][1];
      }

      // Smooth Phase 1 panel opacity curve (dialogue calm + 18s close-up breath).
      const panelMood = pieceEase(t, [
        [5.8, 1.0],
        [6.2, 0.8],
        [10.3, 0.8],
        [10.7, 1.0],
        [14.8, 1.0],
        [15.2, 0.7],
        [17.0, 0.7],
        [17.6, 0.3],
        [18.8, 0.3],
        [19.5, 0.7],
        [19.8, 0.7],
        [20.2, 0.9],
        [21.8, 0.9],
        [22.2, 0.8],
        [26.5, 0.8],
        [27.0, 1.0],
      ]);
      // Subtle orbital ring + dot breath during the 18s close-up (keeps silver thread intact).
      const orbitBreath = pieceEase(t, [
        [17.0, 1.0],
        [17.6, 0.45],
        [18.8, 0.45],
        [19.5, 1.0],
      ]);

      if (!scouting && t < 28 && opts.showThread !== false) {
        for (let k = 0; k < 11; k++) {
          const gain = fade * ease((t + 0.25 - worlds[k][5]) / 0.84) * ease((worlds[k][2] - z + 650) / 720) * orbitBreath;
          if (!gain) continue;
          c.strokeStyle = "#c7deff";
          c.globalAlpha = gain * (k % 2 ? 0.30 : 0.39) * (1 - ease((t - 26) / 2));
          c.lineWidth = 1.5;
          c.beginPath();
          let move = true;
          for (let n = 0; n <= 160; n++) {
            const p = pos(k, (n * T) / 160);
            if (!p) {
              move = true;
              continue;
            }
            if (move) c.moveTo(p[0], p[1]);
            else c.lineTo(p[0], p[1]);
            move = false;
          }
          c.stroke();
          const rd = ringDots[k];
          const lone = rd.count === 1;
          const dense = rd.count >= 7;
          const haloR = lone ? 20 : dense ? 13 : 15;
          const coreR = lone ? 3.2 : dense ? 2.3 : 2.6;
          for (let j = 0; j < rd.offsets.length; j++) {
            const p = pos(k, t * rd.speed + rd.offsets[j]);
            if (!p || Math.abs(p[0]) > 974 || Math.abs(p[1]) > 555) continue;
            const warm = rd.warms[j];
            c.save();
            c.globalAlpha *= 2;
            light(p[0], p[1], haloR, warm ? "#ffd296d8" : "#addaff");
            c.beginPath();
            c.arc(p[0], p[1], coreR, 0, T);
            c.fillStyle = warm ? "#fff5e2" : "#eef7ff";
            c.fill();
            c.restore();
          }
        }
      }

      const items = [];
      for (const b of shards) {
        if (b.phase % 1 < 0.24 || b.k >= 11 || t >= 704 / 24) continue;
        const age = t - b.birth;
        if (age <= 0 || worlds[b.k][2] < z - 2300) continue;
        const orbitAng = b.phase + age * (b.k % 2 ? 0.092 : -0.118);
        const radVar = scouting ? b.radius : b.radius + 0.06 * cos(2 * orbitAng + b.k);
        const dyVar = scouting ? b.dy : b.dy + 65 * sin(2 * orbitAng + b.phase);
        const p = pos(b.k, orbitAng, radVar, dyVar);
        if (!p) continue;
        const [u, v, s, d] = p;
        const w = s * b.sz * (0.22 + 0.78 * ease(age / 0.14));
        if (Math.abs(u) > 992 + w * 0.61 || Math.abs(v) > 570 + w * 0.38) continue;
        const alpha =
          (b.k < 11 ? 1 - ease((t - 28.15) / 1.18) : 1) *
          fade *
          (1 - 0.73 * ease((w - 520) / 560)) *
          (1 - 0.58 * ease((d - 1900) / 2600)) *
          ease(age / 0.085) *
          ease((d - 265) / 435) *
          ease((5400 - d) / 2300);
        if (alpha > 0.01) items.push({ b, u, v, w, d, alpha });
      }
      for (const b of sparks) {
        if (!scouting && !b.duo) continue;
        const age = t - b.birth;
        if (age < 0 || age > b.life) continue;
        const p = project(b.x, b.y, b.z);
        if (!p) continue;
        const u = p[0], v = p[1], d = p[3], w = b.sz * p[2];
        if (Math.abs(u) > 960 + (b.duo ? w / 2 : 0) || Math.abs(v) > 540 + (b.duo ? w * 0.29 : 0)) continue;
        const alpha = fade * (b.duo ? ease(age / 0.47) : ease(age / 0.22) * ease((b.life - age) / 0.38) * ease((d - 300) / 480));
        if (alpha > 0.01) items.push({ b, u, v, w, d, alpha });
      }

      const frame = Math.round(t * 24);
      if (scouting) {
        for (const { b, u, v, w, alpha } of items) {
          if (Math.abs(u) > 963 || Math.abs(v) > 543 || w < 34 || alpha < 0.04) continue;
          const spans = (b.spans ??= []);
          const last = spans.at(-1);
          if (last && last[1] === frame - 1) last[1] = frame;
          else spans.push([frame, frame]);
        }
        return;
      }

      const accents = [];
      // Anchor the filament tip relative to the camera at frame 672. renderLayers exposes its projected
      // position as waypoint23, which app.js passes to overlay.drawConstellation.
      const end23 = worldAt(672, 0, 54, 2750);
      const blend23 = ease((real - 600) / 28);
      const raw = filament.map((q, i) =>
        i <= 1512
          ? project(q[0], q[1], q[2], 12)
          : project(
              q[0] + blend23 * ease((i - 1512) / 216) * (end23[0] - nodes[8][0]),
              q[1] + blend23 * ease((i - 1512) / 216) * (end23[1] - nodes[8][1]),
              q[2] + blend23 * ease((i - 1512) / 216) * (end23[2] - nodes[8][2]),
              12,
            ),
      );
      if (real >= 600) {
        raw.push(
          project(
            nodes[8][0] + blend23 * (end23[0] - nodes[8][0]),
            nodes[8][1] + blend23 * (end23[1] - nodes[8][1]),
            nodes[8][2] + blend23 * (end23[2] - nodes[8][2]),
            12,
          ),
        );
      }

      // Raw C2 cubic spline is now smooth without the legacy screen-space box smoother
      // (which caused the 17.7px snap-jump discontinuity below Beat 7).
      const rail = raw;

      if (real >= 600) {
        const end = raw.at(-1);
        rail[rail.length - 1] = end;
        waypoint23 = end ? end.slice(0, 2) : null;
      } else {
        waypoint23 = null;
      }

      if (opts.showThread !== false) {
        const retractStart = 614;
        const retractEnd = 670;
        const retractRaw = Math.max(0, Math.min(1, (real - retractStart) / (retractEnd - retractStart)));
        const retractT = 0.4 * retractRaw + 0.6 * (retractRaw * retractRaw * (3 - 2 * retractRaw));
        const tailStart = 1460;
        const tailEnd = rail.length - 1;
        const tailFeather = 44;
        const tailCut = tailStart + retractT * (tailEnd + tailFeather - tailStart);
        const reelBoost = 1 + 0.25 * ease((retractRaw - 0.45) / 0.55);

        let last;
        c.save();
        c.lineCap = "round";
        for (let i = 0; i < rail.length; i++) {
          const tailFade = real > retractStart ? ease((i - (tailCut - tailFeather)) / tailFeather) : 1;
          const p = rail[i];
          if (!p || p[3] < 12 || tailFade <= 0.002) {
            last = null;
            continue;
          }
          const [u, v, s, d] = p;
          if (last) {
            const alpha = Math.min(
              1,
              ease(real / 10) *
                ease((d - 20) / 60) *
                (1 - ease((d - 1600) / 2900)) *
                tailFade *
                (1 - ease((real - 669) / 3)) *
                reelBoost,
            );
            const w = Math.min(4, 0.85 + s * 0.85);
            c.beginPath();
            c.moveTo(last[0], last[1]);
            c.lineTo(u, v);
            c.globalAlpha = alpha * 0.13;
            c.strokeStyle = "#a7d5ff";
            c.lineWidth = w * 4;
            c.stroke();
            c.globalAlpha = alpha * 0.52;
            c.strokeStyle = "#e3efff";
            c.lineWidth = w;
            c.stroke();
            if (i % 18 === 0 && i % 216 !== 0) {
              const j = Math.floor(i / 216);
              const k = i / 216 - j;
              const arrival = beats[j] + k * (beats[j + 1] - beats[j]);
              const pulse = Math.exp(-(((real - arrival) / 6) ** 2));
              const r = Math.min(2.6, 1.28 + 1.05 * s) + 0.68 * pulse;
              const gap = 18 * Math.hypot(u - last[0], v - last[1]);
              c.globalAlpha = alpha * (0.61 + 0.35 * pulse) * ease((gap - 11) / 15);
              light(u, v, r * (3.5 + 2.9 * pulse), "#b1dfff98");
              if (pulse > 0.02) light(u, v, 12 * pulse, "#daf4ffaf");
              c.fillStyle = "#dcf2ff";
              c.beginPath();
              c.arc(u, v, r, 0, T);
              c.fill();
            }
          }
          last = p;
        }
        // Keep waypoint dots (i=1..7) pinned on the thread even before/after text fades;
        // each dot gets swept up smoothly when the reel-in tail passes its index.
        for (let i = 1; i <= 7; i++) {
          const idx = i * 216;
          const pt = rail[idx];
          if (!pt || pt[3] < 12) continue;
          const tailFade = real > retractStart ? ease((idx - (tailCut - tailFeather)) / tailFeather) : 1;
          if (tailFade <= 0.002) continue;
          const [u, v, s, d] = pt;
          const dotAlpha = Math.min(
            1,
            ease(real / 10) *
              ease((d - 20) / 60) *
              (1 - ease((d - 1600) / 2900)) *
              tailFade *
              (1 - ease((real - 669) / 3)) *
              reelBoost,
          );
          if (dotAlpha <= 0.008) continue;
          const focus = 1 - ease((Math.abs(real - beats[i]) - 9) / 35);
          const dotScale = Math.min(1.8, s ** 0.92);
          const wpHalo = i === 7 ? "#ffcb7ec8" : i === 6 ? "#c5e8ffc4" : "#93cdffb0";
          const wpInner = i === 7 ? "#ffecd0" : i === 6 ? "#f0faff" : "#ebfbff";
          const wpCore = i === 7 ? "#fff7e6" : i === 6 ? "#fffcf4" : "#fffaf0";
          c.save();
          c.translate(u, v);
          c.globalAlpha = dotAlpha * (0.78 + 0.22 * focus);
          light(0, 0, (24 + 34 * focus) * dotScale, wpHalo);
          light(0, 0, 14 * dotScale, wpInner);
          c.fillStyle = wpCore;
          c.beginPath();
          c.arc(0, 0, Math.max(2.0, (3.6 + 2.2 * focus) * dotScale), 0, T);
          c.fill();
          c.restore();
        }
        if (real > retractStart && real < 672) {
          const tipPos = Math.min(tailEnd, tailCut - tailFeather * 0.85);
          if (tipPos >= 0) {
            const idx0 = Math.floor(tipPos);
            const idx1 = Math.min(tailEnd, idx0 + 1);
            const frac = tipPos - idx0;
            const p0 = rail[idx0];
            const p1 = rail[idx1];
            if (p0 && p1 && p0[3] >= 12 && p1[3] >= 12) {
              const tu = p0[0] + (p1[0] - p0[0]) * frac;
              const tv = p0[1] + (p1[1] - p0[1]) * frac;
              const ts = p0[2] + (p1[2] - p0[2]) * frac;
              const td = p0[3] + (p1[3] - p0[3]) * frac;
              const tipAlpha = ease((real - retractStart) / 10) * ease((td - 20) / 60) * (1 - ease((real - 668) / 3));
              if (tipAlpha > 0.01) {
                const absorbed = ease((tipPos - 1500) / 18);
                const tr = Math.min(5.8, 2.2 + 2.4 * ts) * (1 + 0.22 * absorbed);
                c.globalAlpha = tipAlpha;
                light(tu, tv, tr * 5.2, mixRgba("#addaff", "#ffd08a", absorbed, 0.76));
                light(tu, tv, tr * 2.6, mixRgba("#daf4ff", "#ffecc9", absorbed, 0.88));
                c.fillStyle = mixHex("#fffaf0", "#fff5e0", absorbed);
                c.beginPath();
                c.arc(tu, tv, tr * 0.92, 0, T);
                c.fill();
              }
            }
          }
        }
        c.restore();

        for (let i = 1; i <= 7; i++) {
          const idx = i * 216;
          const pt = rail[idx];
          if (!pt) continue;
          const [u, v, s, d] = pt;
          const start = [0, -1, 78, 168, 264, 358, 448, 534][i];
          const end = [0, 74, 152, 244, 344, 430, 526, 633][i];
          const tailFade = real > retractStart ? ease((idx - (tailCut - tailFeather)) / tailFeather) : 1;
          const alpha = ease((real - start) / (i === 1 ? 9 : 14)) * ease((end - real) / 14) * ease((d - 180) / 160);
          if (alpha > 0) accents.push({ i, u, v, d, s, alpha, start, end, tailFade });
        }
      }

      items.sort((a, b) => b.d - a.d);
      let drawn = 0;
      if (opts.showPanels !== false) {
        for (const { b, u, v, w, d, alpha } of items) {
          let visibility = 1;
          if (!b.duo) {
            if (frame >= 664) continue;
            const span = b.spans.find(([a, z]) => frame >= a && frame <= (z === 673 ? 703 : z));
            if (!span) continue;
            visibility = (1 - ease((frame - 639) / 25)) * ease((frame - span[0] + 1) / 6) * (span[1] === 673 ? 1 : ease((span[1] - frame + 1) / 9));
          }
          const a = b.duo ? loader.getGrid(b.gridId) : loader.getPanel(b.panelId);
          if (!a || !a.naturalWidth) continue;
          c.save();
          c.translate(u, v);
          c.rotate(b.duo ? b.tilt : roll * 0.75 + b.tilt + 0.03 * cos(b.phase + t));
          c.globalAlpha =
            alpha *
            visibility *
            (b.duo ? 1 : panelMood) *
            (1 - (b.duo ? 0.32 : 0.78) * ease((430 - Math.abs(u)) / 270) * ease((320 - Math.abs(v)) / 190));
          const h = (w * 9) / 16;
          c.beginPath();
          c.roundRect(-w / 2, -h / 2, w, h, w * 0.05);
          c.clip();
          paintPanel(a, b, frame, d, w, h);
          c.restore();
          drawn++;
        }
      }
      lastActivePanels = drawn;

      if (opts.showThread !== false) {
        for (const { i, u, v, s, alpha, start, end, tailFade } of accents) {
          const focus = 1 - ease((Math.abs(real - beats[i]) - 9) / 35);
          const visStart = Math.max(0, start);
          const lifeT = Math.max(0, Math.min(1, (real - visStart) / Math.max(1, end - visStart)));
          // Unclamped softer perspective scale (improves distant readability while preserving depth zoom).
          const scale = s ** 0.72 * (1 + 0.14 * lifeT);
          // Subtle Canvas-2D 3D foreshortening/tilt based on off-axis viewing angle.
          const thetaX = Math.atan2(u, 1120);
          const thetaY = Math.atan2(v, 1120);
          const tiltScaleX = Math.max(0.86, cos(thetaX * 1.4));
          const tiltScaleY = Math.max(0.92, cos(thetaY * 0.9));
          const tiltSkewY = Math.max(-0.09, Math.min(0.09, Math.sin(thetaX) * 0.24));
          const parts = copy[i - 1].split("\n");
          c.save();
          c.translate(u, v);
          c.rotate(roll * 0.62);
          c.scale(scale, scale);
          if (tailFade > 0.002) {
            const wpHalo = i === 7 ? "#ffcb7ec8" : i === 6 ? "#c5e8ffc4" : "#93cdffb0";
            const wpInner = i === 7 ? "#ffecd0" : i === 6 ? "#f0faff" : "#ebfbff";
            const wpCore = i === 7 ? "#fff7e6" : i === 6 ? "#fffcf4" : "#fffaf0";
            c.globalAlpha = alpha * tailFade * (0.80 + 0.20 * focus);
            light(0, 0, 32 + 36 * focus, wpHalo);
            light(0, 0, 19, wpInner);
            light(0, 0, 10, "#ffffff");
            c.fillStyle = wpCore;
            c.beginPath();
            c.arc(0, 0, 4 + 2.4 * focus, 0, T);
            c.fill();
          }
          // Apply subtle 3D foreshortening to stem + text anchored at dot origin (0,0).
          c.globalAlpha = alpha * (0.80 + 0.20 * focus);
          c.transform(tiltScaleX, tiltSkewY, 0, tiltScaleY, 0, 0);
          c.beginPath();
          c.moveTo(0, -8);
          c.lineTo(0, -32);
          c.strokeStyle = "#deefffd9";
          c.lineWidth = 2;
          c.stroke();
          const waypointEmphasis = {
            1: [{ phrase: "question.", italic: true, fill: "#cfe8ff", glow: "165,215,255", halo: 0.13 }],
            2: [{ phrase: "another life?", italic: true, fill: "#cfe8ff", glow: "165,215,255", halo: 0.13 }],
            3: [
              { phrase: "worlds.", italic: true, fill: "#cfe8ff", glow: "165,215,255", halo: 0.13 },
              { phrase: "lives.", italic: true, fill: "#cfe8ff", glow: "165,215,255", halo: 0.13 },
            ],
            4: [{ phrase: "coming back", italic: true, fill: "#cfe8ff", glow: "165,215,255", halo: 0.13 }],
            5: [{ phrase: "my doubts.", italic: true, fill: "#b8d4f0", glow: "145,188,230", halo: 0.10 }],
            6: [{ phrase: "the words I needed.", italic: true, fill: "#d8eeff", glow: "190,228,255", halo: 0.19 }],
          };
          const accentBloom = ease((real - (visStart + 10)) / 18);
          const accentGlow = ease((real - (visStart + 8)) / 20) * (1 - 0.35 * ease((real - (end - 22)) / 22));
          const lineLayouts = parts.map((line, j) => {
            const y = parts.length === 2 && !j ? -119 : -62;
            const baseFont = (j ? "bold 45" : "43") + 'px "Baskerville Old Face",Georgia,serif';
            const italicFont = 'italic 43px "Baskerville Old Face",Georgia,serif';
            const baseFill = j ? "#ffdda3" : "#fff9ee";
            const specs = !j ? waypointEmphasis[i] : null;
            const runs = [];
            if (specs) {
              let pos = 0;
              for (const spec of specs) {
                const idx = line.indexOf(spec.phrase, pos);
                if (idx === -1) continue;
                if (idx > pos) runs.push({ text: line.slice(pos, idx), font: baseFont, fill: baseFill, italic: false });
                runs.push({
                  text: spec.phrase,
                  font: spec.italic ? italicFont : baseFont,
                  fill: mixHex(baseFill, spec.fill, accentBloom),
                  italic: !!spec.italic,
                  glow: spec.glow,
                  halo: spec.halo,
                });
                pos = idx + spec.phrase.length;
              }
              if (pos < line.length) runs.push({ text: line.slice(pos), font: baseFont, fill: baseFill, italic: false });
            } else {
              const goldBloom = j ? ease((real - 558) / 24) : 0;
              runs.push({
                text: line,
                font: baseFont,
                fill: j ? mixHex("#fff4df", baseFill, goldBloom) : baseFill,
                italic: false,
                gold: !!j,
              });
            }
            c.letterSpacing = ".5px";
            c.textBaseline = "middle";
            let width = 0;
            runs.forEach((r, ri) => {
              c.font = r.font;
              r.w = c.measureText(r.text).width;
              r.pad = r.italic && ri + 1 < runs.length && !/^[.,?!]/.test(runs[ri + 1].text) ? 1.5 : 0;
              width += r.w + r.pad;
            });
            const fit = Math.min(1, 1650 / width);
            const lineAlpha = alpha * (j ? ease((real - 552) / 18) : 1);
            return { j, y, runs, width, fit, lineAlpha };
          });
          // Pass 1: draw all dark backing ovals and colored bloom halos behind all glyphs
          // so Beat 7b's backing shadow/glow never obscures Beat 7a above it.
          for (const { j, y, runs, width, fit, lineAlpha } of lineLayouts) {
            c.save();
            c.translate(0, y);
            c.scale(fit, 1);
            c.globalAlpha = lineAlpha;
            c.save();
            c.scale((width + 240) / 210, 1);
            gaussianShadow(0, 0, 128, "2,5,17", 0.54);
            c.restore();
            if (!activeMask) {
              if (j) {
                const goldSwell = ease((real - 558) / 24) * (1 - 0.25 * ease((real - 610) / 23));
                if (goldSwell > 0.005) {
                  c.save();
                  c.scale((width + 130) / 140, 1);
                  light(0, 0, 72, `rgba(255,208,130,${(0.28 * goldSwell).toFixed(4)})`);
                  c.restore();
                }
              } else if (accentGlow > 0.005) {
                let hx = -width / 2;
                for (const r of runs) {
                  if (r.halo) {
                    c.save();
                    c.translate(hx + r.w / 2, 0);
                    c.scale(Math.max(1.2, (r.w + 90) / 110), 1);
                    light(0, 0, 56, `rgba(${r.glow},${(r.halo * accentGlow).toFixed(4)})`);
                    c.restore();
                  }
                  hx += r.w + r.pad;
                }
              }
            }
            c.restore();
          }
          // Pass 2: draw all foreground text glyphs cleanly on top.
          for (const { y, runs, width, fit, lineAlpha } of lineLayouts) {
            c.save();
            c.translate(0, y);
            c.scale(fit, 1);
            c.globalAlpha = lineAlpha;
            c.letterSpacing = ".5px";
            c.textBaseline = "middle";
            c.textAlign = "left";
            let cursorX = -width / 2;
            for (const r of runs) {
              c.font = r.font;
              c.fillStyle = r.fill;
              if (!activeMask) {
                c.shadowColor = "rgba(2,5,14,0.72)";
                c.shadowBlur = 13;
                c.fillText(r.text, cursorX, 0);
                c.shadowColor = "rgba(2,5,14,0.92)";
                c.shadowBlur = 5;
                c.fillText(r.text, cursorX, 0);
              }
              cursorX += r.w + r.pad;
            }
            c.restore();
          }
          c.restore();
        }
      }
      c.globalAlpha = 1;
    }

    // Run deterministic visibility preflight (exact same span filtering as master49/travel.js).
    for (let i = 0; i < 674; i++) draw(i / 24);
    for (const b of [...shards, ...sparks]) {
      b.spans = (b.spans || []).filter(([a, z]) => z - a >= 32);
    }
    const active = [...shards, ...sparks].filter((b) => !b.duo && b.spans.length);
    const order = active.sort((a, b) => a.spans[0][0] - b.spans[0][0]);
    const mains = Array.from({ length: 42 }, (_, i) => i + 1).filter((n) => n !== 36);
    const used = new Set();
    const supporting = Array.from({ length: 38 }, (_, j) => 43 + ((j * 17) % 38)).filter((n) => ![55, 63, 69].includes(n));
    for (let j = 0; j < supporting.length; j++) {
      const i = Math.floor(((j + 0.5) * order.length) / supporting.length);
      order[i].id = supporting[j];
      used.add(i);
    }
    let n = 0;
    order.forEach((b, i) => {
      if (!used.has(i)) b.id = mains[((n++ * 17 + 8) % 41)];
    });
    scouting = false;

    const cards = [...shards, ...sparks];
    const duoCards = cards.filter((x) => x.duo);
    // Panel IDs index cards directly. Grid filenames instead select a title, whose index chooses the
    // gallery card and whose frame sets its birth. Renaming a clip can therefore change the edit.
    const titleLookup = new Map(titles.map(([f, name], idx) => [name.toUpperCase(), { idx, frame: f }]));
    const normFilm = (srcPath) =>
      srcPath
        .split("/")
        .pop()
        .replace(/\.[^.]+$/, "")
        .replace(/^(?:[0-9.]+|TWM\d+) - /, "")
        .split(" - ")[0]
        .replace(" [U]", "")
        .trim()
        .toUpperCase();

    // Hide all duo cards by default so slot 38 (INCOMPLETENESS) never leaks before f=839.
    for (const dCard of duoCards) {
      dCard.birth = 999;
    }

    for (const r of sources) {
      if (r.kind === "panel") {
        const b = cards[r.id];
        if (b) {
          b.panelId = r.id;
          b.first = r.start;
          b.width = r.width;
          b.last = r.start + r.count - 1;
        }
      } else if (r.kind === "grid") {
        const match = titleLookup.get(normFilm(r.source));
        if (!match || match.idx >= 38) continue; // INCOMPLETENESS (idx=38) reserved for Phase 2b reveal at f=839.
        const b = duoCards[match.idx];
        if (b) {
          b.birth = match.frame / 24;
          b.gridId = r.id;
          b.first = r.start;
          b.width = r.width;
          b.last = r.start + r.count - 1;
          b.warm = Boolean(titles[match.idx][2]);
        }
      }
    }

    // Both passes sample the same time. Keep motion independent of draw count so the masks align
    // with the color image even when workers start in the middle of the sequence.
    function renderLayers(t, opts = {}) {
      // Pass 1 (if needed): depth mask + beam pass (writes maskCtx & clears/draws overlayCanvas temporarily)
      if (opts.needMasks) {
        maskCtx.clearRect(0, 0, W, H);
        beamCtx.clearRect(0, 0, W, H);
        activeMask = maskCtx;
        activeBeam = beamCtx;
        draw(t, opts);
        beamCtx.drawImage(overlayCanvas, 0, 0);
        activeMask = null;
        activeBeam = null;
      }

      // Pass 2 (always last): clean full color overlay (dark wash + panels + thread + serif text)
      activeMask = null;
      activeBeam = null;
      draw(t, opts);

      return {
        overlayCanvas,
        maskCanvas,
        beamCanvas,
        waypoint23,
        activePanels: lastActivePanels,
      };
    }

    return { renderLayers };
  }

  window.RecapTravel = { create };
})();
