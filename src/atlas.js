/**
 * Decoupled port of master49/atlas.js (Multiverse 3D ending, frames 887..1078).
 * Shares orbit constants with overlay.js via config/style.json so the 886->887 seam stays locked.
 */
(function () {
  "use strict";

  const { sin, cos, PI, exp } = Math;
  const T = PI * 2;
  const ICE = "#addaff";
  const GOLD = "#ffc782";
  const WHITE = "#fff5e5";

  function ease(x) {
    x = Math.max(0, Math.min(1, x));
    return x * x * (3 - 2 * x);
  }

  function wrap(x) {
    return Math.atan2(sin(x), cos(x));
  }

  function create(catalog, text, style, loader) {
    const W = style.width;
    const H = style.height;
    const scaleRes = W / 1280;
    const orbit = style.orbit;
    const { groups, frag } = catalog;

    let seed = 1234;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const stars = Array.from({ length: 3400 }, () => [rand() * T, rand() ** 0.7, rand(), rand()]);

    const duration = 3.85;
    const slots = [];
    const routes = new Map();
    const source = (i) => PI / 2 + orbit.angularSpeed * orbit.handoffFrames - (i * T) / orbit.slots;
    const angle = (x, y) => Math.atan2(y / orbit.ry, x / orbit.rx);

    // For each color, preserve circular order and try every rotation of the origin list.
    // Choose the rotation with the smallest sum of squared angular moves after wrapping angles.
    function match() {
      for (const col of [ICE, GOLD]) {
        const targets = slots.filter((s) => s.col === col).sort((a, b) => a.theta - b.theta);
        const origins = targets.map((s) => s.id).sort((a, b) => wrap(source(a)) - wrap(source(b)));
        let best = Infinity;
        for (let k = 0; k < targets.length; k++) {
          const trial = targets.map(({ theta, id }, j) => {
            const i = origins[(j + k) % origins.length];
            const delta = wrap(theta - source(i));
            return { id, i, theta, delta };
          });
          const cost = trial.reduce((s, r) => s + r.delta ** 2, 0);
          if (cost < best) {
            best = cost;
            for (const r of trial) routes.set(r.id, r);
          }
        }
      }
    }

    function draw(g, f, opts = {}, plan = false) {
      const t = Math.min(f / 24, 6);
      const phase = Math.max(0, (t - 3) / 3);
      const tail = 3 * phase ** 3 * (1 - 0.5 * phase) + Math.max(0, f / 24 - 6);
      const cameraTime = 4.5 + 0.65 * (f / 24 - 4.5 - tail);
      const orbitTime = cameraTime + 0.44 * tail;
      const fragmentTime = cameraTime + 0.18 * tail;
      const u = cameraTime / 6.5;
      const a = ease(t / 1.65);
      const pull = 0.5 - 0.5 * cos(PI * Math.min(1, t / 6));
      const D = 1410 + 1840 * pull;
      const az = 0.75 * u;
      const el = 0.24 + 0.51 * pull;
      const fov = 960 + 490 * pull;
      const roll = -0.14 * sin(PI * u);
      const R = 735;

      function halo(x, y, r, color, k, s = 1) {
        g.save();
        g.translate(x, y);
        g.scale(1, s);
        const h = g.createRadialGradient(0, 0, 0, 0, 0, r);
        h.addColorStop(0, color);
        h.addColorStop(0.28, color + "70");
        h.addColorStop(1, color + "00");
        g.fillStyle = h;
        g.globalAlpha *= k;
        g.fillRect(-r, -r, r * 2, r * 2);
        g.restore();
      }

      function ring(x, y, r, s, k, color = ICE, w = 0.8) {
        g.save();
        g.globalAlpha *= k;
        g.beginPath();
        g.ellipse(x, y, r, r * s, 0, 0, T);
        g.strokeStyle = color;
        g.lineWidth = w;
        g.stroke();
        g.restore();
      }

      function dot(x, y, r, color, k, core = 0) {
        g.save();
        g.globalAlpha *= k;
        g.translate(x, y);
        if (core) {
          halo(0, 0, r * 5.5, color, 0.39);
          halo(0, 0, r * 2.65, color, 0.58);
        } else {
          halo(0, 0, r * 3, color, 0.32);
        }
        g.fillStyle = color;
        g.beginPath();
        g.arc(0, 0, r, 0, T);
        g.fill();
        if (core) {
          g.fillStyle = "#fffefa";
          g.beginPath();
          g.arc(0, 0, core, 0, T);
          g.fill();
        }
        g.restore();
      }

      g.setTransform(scaleRes, 0, 0, scaleRes, W / 2, H / 2);
      g.globalAlpha = 1;
      g.fillStyle = "#000";
      g.fillRect(-640, -360, 1280, 720);

      const plate = loader ? loader.getBg(style.travelEndFrame + f) : null;
      if (!plan && plate && opts.showBackground !== false) {
        g.globalAlpha = 1 - ease(f / 37);
        g.drawImage(plate, -640, -360, 1280, 720);
      }

      g.globalAlpha = 1;
      // Keep origin locked at exact screen center (640, 360) so the f886->f887 dot handoff
      // stays aligned and the black hole + constellation sit centered without vertical drift.

      function project(X, Y, Z) {
        const x = X * cos(az) - Z * sin(az);
        const z = Z * cos(az) + X * sin(az);
        const y = z * sin(el) + Y * cos(el);
        const d = D - z * cos(el) + Y * sin(el);
        const p = fov / Math.max(40, d);
        return [(x * cos(roll) - y * sin(roll)) * p, (y * cos(roll) + x * sin(roll)) * p, p, d];
      }

      const presets = [[155,-35,800],[-35,75,760],[18,55,760],[55,-70,740],[-95,35,790],[-145,10,760],[95,-50,770]];
      const scale = (R * 0.95) / 1000;
      const heading = (145 * PI) / 180 - (0.75 * 4.5) / 6.5;
      const world = (r, b, h) => [scale * r * cos(b), -scale * h, scale * r * sin(b)];
      const pos = (r, b, h = 0) => project(r * cos(b), h, r * sin(b));
      // Inclined outer Fragments plane (fades in smoothly with `pull`, so f887 seam is untouched).
      // Keeps all 7 mini-universes 100% circular while breaking concentric bullseye flatness.
      const FRAG_R = 1230;
      const fragTilt = (-9.5 * PI) / 180 * pull;
      const fragYaw = (34 * PI) / 180;
      function fragWorld(r, b, h = 0) {
        const X = r * cos(b), Z = r * sin(b), Y = h;
        const u0 = X * cos(fragYaw) + Z * sin(fragYaw);
        const v0 = -X * sin(fragYaw) + Z * cos(fragYaw);
        const Y1 = v0 * sin(fragTilt) + Y * cos(fragTilt);
        const v1 = v0 * cos(fragTilt) - Y * sin(fragTilt);
        return [u0 * cos(fragYaw) - v1 * sin(fragYaw), Y1, u0 * sin(fragYaw) + v1 * cos(fragYaw)];
      }
      const fragPos = (r, b, h = 0) => {
        const w = fragWorld(r, b, h);
        return project(w[0], w[1], w[2]);
      };

      if (!plan) {
        g.save();
        g.globalAlpha *= a;
        g.globalCompositeOperation = "lighter";
        halo(0, -18, 920, "#182947", 0.72, 0.86);
        g.save();
        g.rotate(roll - 0.17);
        halo(-315, 0, 540, "#315582", 0.44, 0.26);
        halo(370, 0, 490, "#856148", 0.28, 0.21);
        g.restore();

        for (const [b, d, h, l] of stars) {
          const [x, y, p, z] = project(3500 * (d - 0.6), 2150 * (h - 0.5), 3900 * (l - 0.67));
          if (z < 180 || Math.abs(x) > 650 || Math.abs(y) > 370) continue;
          const r = Math.min(0.94, 0.43 + p * 0.42 * h);
          g.globalAlpha = a * (0.13 + 0.3 * l);
          g.fillStyle = h > 0.77 ? GOLD : ICE;
          g.beginPath();
          g.arc(x, y, r, 0, T);
          g.fill();
        }
        g.globalAlpha = a;
        for (let j = 1; j < 3; j++) {
          const r = scale * (j === 1 ? 780 : FRAG_R);
          const segs = 160;
          g.lineWidth = j === 2 ? 0.95 : 0.85;
          for (let n = 0; n < segs; n++) {
            if (j === 2 && n % 2 === 1) continue;
            const a0 = (n * T) / segs;
            const a1 = ((n + 1) * T) / segs;
            const p0 = j === 2 ? fragPos(r, a0) : pos(r, a0);
            const p1 = j === 2 ? fragPos(r, a1) : pos(r, a1);
            const depthNorm = Math.max(0, Math.min(1, 1 - (p0[3] - (D - 950)) / 1900));
            const alpha = j === 2 ? 0.08 + 0.36 * depthNorm : 0.16 + 0.24 * depthNorm;
            const alphaHex = Math.round(255 * alpha)
              .toString(16)
              .padStart(2, "0");
            g.beginPath();
            g.moveTo(p0[0], p0[1]);
            g.lineTo(p1[0], p1[1]);
            g.strokeStyle = (j === 2 ? "#ffc782" : "#addaff") + alphaHex;
            g.stroke();
          }
        }
        for (const [b, d, h, l] of stars) {
          const r = R * (0.31 + d * 1.64);
          const [x, y, p] = pos(r, b + (t * 0.13) / (0.25 + d), R * (l - 0.5) * 0.16 * h);
          g.globalAlpha = a * (0.045 + 0.19 * l);
          g.fillStyle = d > 0.76 ? GOLD : ICE;
          g.beginPath();
          g.arc(x, y, Math.min(0.72, p * h), 0, T);
          g.fill();
        }
        g.restore();

        const lockupDim = ease((t - 4.09) / 0.90);
        const bhFade = 1 - 0.30 * lockupDim;
        g.save();
        g.globalAlpha *= a;
        g.rotate(roll);
        g.scale(fov / D, fov / D);
        halo(0, 0, 370, ICE, 0.47 * bhFade, 0.14);
        halo(0, 0, 236, GOLD, 0.83 * bhFade, 0.045);
        halo(0, 0, 204, ICE, 0.67 * bhFade, 0.8);
        for (let j = 0; j < 33; j++) ring(0, 0, 92 + j, 0.94, 0.25 * exp(-j / 6) * bhFade, j < 5 ? WHITE : ICE, 2);
        g.fillStyle = "#010207";
        g.beginPath();
        g.ellipse(0, 0, 92, 86, 0, 0, T);
        g.fill();
        halo(-99, 0, 62, WHITE, 0.94 * bhFade, 0.21);
        halo(102, 0, 48, GOLD, 0.72 * bhFade, 0.19);
        g.restore();
      }

      function travel(id, x, y, r, col) {
        const theta = angle(x, y);
        if (plan) {
          slots.push({ id, theta, col });
          return;
        }
        const route = routes.get(id);
        const q = source(route.i);
        const m = ease(t / (duration + 0.34 * sin(id * 2.4)));
        const b = q + m * (route.delta + wrap(theta - route.theta)) + 0.1872 * t * (1 - m) ** 2;
        const radius = 1 + m * (Math.hypot(x / orbit.rx, y / orbit.ry) - 1);
        const lgt = ease(t / 3.5);
        dot(
          orbit.rx * radius * cos(b),
          orbit.ry * radius * sin(b),
          (3.15 + 0.42 * sin(q)) * (1 - m) + Math.max(2.85, r * 1.4) * m,
          col,
          0.92 + 0.08 * lgt,
          1.72 + 0.48 * lgt,
        );
      }

      frag.forEach((id, j) => {
        const ang = (j * T) / frag.length + 0.15;
        const [x, y, p] = project(
          ...fragWorld(
            scale * (FRAG_R + (j % 2 ? -35 : 35)),
            heading - ang - 0.16 * (fragmentTime - 4.5),
            -scale * 85 * sin(3 * ang),
          ),
        );
        travel(id, x, y, 2.25 * Math.sqrt(p), GOLD);
      });

      groups
        .map(({ ids }, j) => {
          const [deg, h, r] = presets[j];
          const rad = (deg * PI) / 180;
          const b = heading - rad + 0.091 * (orbitTime - 4.5);
          const C = world(r, b, h);
          return { ids, j, b, rad, C, P: project(...C) };
        })
        .sort((A, B) => B.P[3] - A.P[3])
        .forEach(({ ids, j, b, rad, C, P: [x, y, p] }) => {
          const k = ease((t - 1.24 - 0.055 * j) / 1.38);
          const size = p * (j === 0 ? 1.12 : 1);
          const star = ease((t - 4.23 + 0.24 * cos(b)) / 1.4);
          function satellite(q, height = 26 * sin(2 * q)) {
            const offset = world(ids.length > 4 ? 195 : 155, heading - q, height);
            return project(...C.map((val, i) => val + offset[i]));
          }
          if (!plan) {
            g.save();
            g.translate(x, y);
            g.globalAlpha *= k;
            halo(0, 0, 135 * size, ICE, 0.42);
            g.beginPath();
            for (let n = 0; n <= 96; n++) {
              const [sx, sy] = satellite((n * T) / 96, 0);
              g.lineTo(sx - x, sy - y);
            }
            g.strokeStyle = "#addaff88";
            g.lineWidth = 0.85;
            g.stroke();
            const im = loader ? loader.getPoster(j) : null;
            if (im && im.naturalWidth) {
              const w = 47 * size * (0.72 + 0.28 * k) * (1 - 0.83 * star);
              const h = (w * im.height) / im.width;
              g.save();
              g.globalAlpha *= 1 - star;
              g.beginPath();
              g.roundRect(-w / 2, -h / 2, w, h, 3);
              g.clip();
              g.drawImage(im, -w / 2, -h / 2, w, h);
              g.restore();
            }
            dot(0, 0, 5.2 * Math.sqrt(p), ICE, star);
            halo(0, 0, 73 * size, WHITE, star, 0.055);
            halo(0, 0, 31 * size, ICE, star, 0.13);
            g.restore();
          }
          ids.forEach((id, l) => {
            const q = rad + (T * l) / ids.length + (orbitTime - 4.5) * 0.54;
            const [sx, sy, sp] = satellite(q);
            travel(id, sx, sy, 2.1 * Math.sqrt(sp), ICE);
          });
        });

      if (!plan) {
        const inv = String(opts.invitation ?? text.invitation);
        const url = String(opts.url ?? text.url);
        const parts = inv.split("\n");
        const hasLead = parts.length >= 2 && parts[0].trim().length > 0;
        const leadLine = hasLead ? parts[0].trim() : "";
        const heroLine = hasLead ? parts.slice(1).join(" ").trim() : inv.trim();

        // Staggered baton-pass reveal (Atlas local t = 0 at f887 / 36.96s):
        //  1) 3.64-4.39s (40.60-41.35s): "All this," fades up as Mark's quote dissolves
        //  2) 4.09-4.94s (41.05-41.90s): "in a single orbit." blooms softly in warm gold
        //  3) 4.59-5.19s (41.55-42.15s): 48px hairline rule expands from center
        //  4) 4.79-5.39s (41.75-42.35s): "TARUMA SAKTI · 2026" settles underneath
        // Full lockup holds undisturbed from 42.35s to 44.96s (2.61s still / 4.36s total).
        const eLead = ease((t - 3.64) / 0.75);
        const eHero = ease((t - 4.09) / 0.85);
        const eRule = ease((t - 4.59) / 0.60);
        const eCred = ease((t - 4.79) / 0.60);
        const eHalo = Math.max(eLead, eHero);

        if (eHalo > 0) {
          g.save();
          // Tighter Gaussian backing halo (M4 polish) preserves the black-hole rim glow.
          g.save();
          g.globalAlpha *= eHalo;
          g.translate(0, 6);
          g.scale(1, 86 / 245);
          const sg = g.createRadialGradient(0, 0, 0, 0, 0, 245);
          for (const s of [0.0, 0.18, 0.36, 0.54, 0.72, 0.88, 1.0]) {
            const ha = s === 1.0 ? 0 : 0.48 * Math.exp(-3.8 * s * s) * (1 - s * 0.15);
            sg.addColorStop(s, `rgba(0,0,0,${ha.toFixed(4)})`);
          }
          g.fillStyle = sg;
          g.fillRect(-245, -245, 490, 490);
          g.restore();

          g.textAlign = "center";
          g.textBaseline = "alphabetic";

          if (hasLead && eLead > 0) {
            g.save();
            g.globalAlpha *= eLead;
            g.font = 'italic 22px "Baskerville Old Face", Georgia, serif';
            g.letterSpacing = "0.9px";
            const ly = -32 + (1 - eLead) * 6;
            g.fillStyle = "#d5e4f5";
            g.shadowColor = "rgba(0,0,0,0.75)";
            g.shadowBlur = 11;
            g.fillText(leadLine, 0, ly);
            g.shadowColor = "rgba(0,0,0,0.92)";
            g.shadowBlur = 4;
            g.fillText(leadLine, 0, ly);
            g.restore();
          }

          if (heroLine && eHero > 0) {
            g.save();
            g.globalAlpha *= eHero;
            const hs = 0.985 + 0.015 * eHero;
            const hy = hasLead ? 11 : -6;
            g.translate(0, hy);
            g.scale(hs, hs);
            g.font = `${hasLead ? 43 : 38}px "Baskerville Old Face", Georgia, serif`;
            g.letterSpacing = "0.6px";
            g.fillStyle = "#ffdda3";
            g.shadowColor = "rgba(0,0,0,0.75)";
            g.shadowBlur = 16;
            g.fillText(heroLine, 0, 0);
            g.shadowColor = "rgba(0,0,0,0.92)";
            g.shadowBlur = 6;
            g.fillText(heroLine, 0, 0);
            g.restore();
          }

          if (hasLead && eRule > 0) {
            g.save();
            g.globalAlpha *= eRule;
            const rw = 48 * eRule;
            g.shadowBlur = 0;
            g.fillStyle = "rgba(255,221,163,0.45)";
            g.fillRect(-rw / 2, 25, rw, 1);
            g.restore();
          }

          if (url && eCred > 0) {
            g.save();
            g.globalAlpha *= eCred;
            g.font = '14px "Segoe UI", sans-serif';
            g.letterSpacing = "3.4px";
            const cy = (hasLead ? 49 : 29) + (1 - eCred) * 5;
            g.fillStyle = "rgba(228,238,248,0.92)";
            g.shadowColor = "rgba(0,0,0,0.75)";
            g.shadowBlur = 10;
            g.fillText(url, 0, cy);
            g.shadowColor = "rgba(0,0,0,0.92)";
            g.shadowBlur = 4;
            g.fillText(url, 0, cy);
            g.restore();
          }

          g.restore();
        }
      }
    }

    // Compute exact deterministic 39-dot routing table immediately on init.
    // Planning samples the destination layout once at the end of the 3.85 s move. Each later seek
    // can reconstruct the transition from local time without replaying earlier frames.
    const dummy = document.createElement("canvas").getContext("2d");
    draw(dummy, duration * 24, {}, true);
    match();
    if (routes.size !== 39) {
      throw new Error(`Atlas routing mismatch: expected 39 routes, got ${routes.size}`);
    }

    function render(ctx, localFrame, opts = {}) {
      draw(ctx, localFrame, opts, false);
    }

    return { render };
  }

  window.RecapAtlas = { create };
})();
