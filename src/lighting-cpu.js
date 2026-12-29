/**
 * Reference CPU Canvas2D port of master49/lighting.js + finish.py Phase 2 lutyuv lift.
 * Used when lightingMode="cpu" for A/B troubleshooting or when WebGL2 is unavailable.
 */
(function () {
  "use strict";

  function easeAt(idx, a, b) {
    const x = Math.max(0, Math.min(1, (idx - a) / (b - a)));
    return x * x * (3 - 2 * x);
  }

  function create(width, height) {
    const W = width;
    const H = height;
    const scale = W / 1280;

    function makeCanvas() {
      const a = document.createElement("canvas");
      a.width = W;
      a.height = H;
      return a.getContext("2d", { willReadFrequently: true });
    }

    const emit = makeCanvas();
    const panel = makeCanvas();
    const raysBuf = makeCanvas();
    const blurBuf = makeCanvas();
    const out = makeCanvas();

    function blurFrom(srcCanvas, r) {
      blurBuf.clearRect(0, 0, W, H);
      blurBuf.filter = `blur(${r * scale}px)`;
      blurBuf.drawImage(srcCanvas, 0, 0);
      blurBuf.filter = "none";
      return blurBuf.getImageData(0, 0, W, H).data;
    }

    // app.js also selects this path if WebGL initialization fails. The red mask channel comes from
    // paintPanel in travel.js. Keep its depth encoding consistent with the shader in lighting-gl.js.
    function apply(dstCtx, baseCanvas, maskCanvas, beamCanvas, idx, opts = {}) {
      const baseCtx = baseCanvas.getContext("2d", { willReadFrequently: true });
      const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
      const beamCtx = beamCanvas.getContext("2d", { willReadFrequently: true });

      const raw = baseCtx.getImageData(0, 0, W, H).data;
      const depth = maskCtx.getImageData(0, 0, W, H).data;
      const raysData = beamCtx.getImageData(0, 0, W, H);
      for (let i = 0; i < raysData.data.length; i += 4) {
        raysData.data[i + 3] *= raysData.data[i + 2] / 255;
      }
      raysBuf.putImageData(raysData, 0, 0);

      const soft = blurFrom(baseCanvas, 1.55);
      const e = emit.createImageData(W, H);
      const p = panel.createImageData(W, H);
      for (let i = 0; i < raw.length; i += 4) {
        const l = 0.23 * raw[i] + 0.66 * raw[i + 1] + 0.11 * raw[i + 2];
        const k = Math.max(0, (l - 137) / 118);
        const a = depth[i + 3] / 255;
        for (let j = 0; j < 3; j++) {
          e.data[i + j] = raw[i + j] * k;
          p.data[i + j] = a * raw[i + j];
        }
        e.data[i + 3] = p.data[i + 3] = 255;
      }
      emit.putImageData(e, 0, 0);
      panel.putImageData(p, 0, 0);

      const halo = blurFrom(emit.canvas, 13);
      const spill = blurFrom(panel.canvas, 32);
      const broad = blurFrom(emit.canvas, 80);
      const glow = blurFrom(raysBuf.canvas, 5);
      const mist = blurFrom(raysBuf.canvas, 23);

      const cel =
        0.15 * easeAt(idx, 48, 216) +
        0.22 * easeAt(idx, 216, 500) +
        0.21 * easeAt(idx, 500, 665) -
        0.08 * easeAt(idx, 674, 760);
      const blurScale = 1 - easeAt(idx, 674, 690);
      const mix = (a, b) => a + (b - a) * cel;
      const weight = 1 - easeAt(idx, 800, 839);
      const shade = [mix(0, 1), mix(3, 8), mix(5, 21)];
      const warm = [12, mix(5, 3), mix(-4, -5)];
      const haze = [mix(3, 10), mix(4, 20), mix(5, 36)];
      const fog = [mix(6, 11), mix(7, 17), mix(8, 26)];
      const strength =
        0.84 +
        0.06 * easeAt(idx, 48, 120) +
        0.2 * easeAt(idx, 120, 216) -
        0.32 * easeAt(idx, 216, 432) +
        0.25 * easeAt(idx, 432, 600) -
        0.05 * easeAt(idx, 674, 760);

      const liftCfg = opts.liftConfig || { startFrame: 674, endFrame: 838, strength: 10, power: 1.25 };
      const applyLift = opts.phase2Lift !== false && idx >= liftCfg.startFrame && idx <= liftCfg.endFrame;

      const im = out.createImageData(W, H);
      const z = im.data;
      let seed = 481 + idx * 733;
      const halfW = W * 0.5;
      const halfH = H * 0.5;

      for (let i = 0; i < raw.length; i += 4) {
        const px = (i / 4) % W;
        const py = Math.floor(i / 4 / W);
        const x = (px - halfW) / halfW;
        const y = py / halfH - 1;
        const r = x * x + y * y;
        const m = depth[i + 3] / 255;
        const far = depth[i] / 255;
        const def = m * far * mix(0.39, 0.73) * blurScale;
        let n = 0;
        for (let j = 0; j < 3; j++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          n += seed / 4294967296 - 0.5;
        }
        const lum = (raw[i] + raw[i + 1] * 2 + raw[i + 2]) / 4 / 255;
        const shadow = (1 - lum) ** 2;
        const air = Math.exp(-2.8 * (y + 0.18 - 0.36 * x) ** 2 - 1.25 * x * x) * strength;

        let rr = 0, gg = 0, bb = 0;
        for (let j = 0; j < 3; j++) {
          let v = raw[i + j] * (1 - def) + soft[i + j] * def;
          v = (v - 112) * mix(1.055, 1.095) + 112 + shade[j] * shadow + warm[j] * lum * lum;
          v *= 1 - mix(0.092, 0.166) * Math.min(1.5, r * r * 0.58) * (1 - 0.68 * m);
          let b = halo[i + j] * mix(0.225, 0.41) + broad[i + j] * mix(0.09, 0.29);
          b += spill[i + j] * (1 - m) * mix(0.24, 0.48);
          b += (glow[i + 3] * mix(0.19, 0.48) + mist[i + 3] * mix(0.14, 0.51)) * [0.5, 0.78, 1][j];
          b += air * haze[j] * (1 - 0.8 * m);
          b += far * m * fog[j];
          const val = raw[i + j] * (1 - weight) + weight * (v + b * (1 - Math.max(0, v) / 255) * strength + n * mix(3.5, 4.6));
          const clamped = Math.max(0, Math.min(255, val));
          if (j === 0) rr = clamped;
          else if (j === 1) gg = clamped;
          else bb = clamped;
        }

        if (applyLift) {
          const Y = 16 + (65.481 * rr + 128.553 * gg + 24.966 * bb) / 255;
          const yn = Math.max(0, Math.min(1, (Y - 16) / 219));
          const dY = liftCfg.strength * Math.pow(Math.max(0, Math.sin(Math.PI * yn)), liftCfg.power);
          const add = (dY / 219) * 255;
          rr = Math.min(255, rr + add);
          gg = Math.min(255, gg + add);
          bb = Math.min(255, bb + add);
        }

        z[i] = rr;
        z[i + 1] = gg;
        z[i + 2] = bb;
        z[i + 3] = 255;
      }

      out.putImageData(im, 0, 0);
      dstCtx.drawImage(out.canvas, 0, 0);
    }

    return { apply };
  }

  window.RecapLightingCPU = { create };
})();
