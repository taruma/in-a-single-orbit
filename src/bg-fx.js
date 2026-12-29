/**
 * Background-only outer-rim effects for Phase 1 (f0..673) + smooth Phase 2 handoff (f674..838).
 * Runs strictly on baseCtx before travel.renderLayers(), keeping panels, orbit rings,
 * memory motes, dots, silver thread, captions, and typography 100% tack-sharp.
 *
 * Guarantees a completely clear center (~70-80% of the frame has ZERO blur and ZERO nebula tint):
 *  1. Base navy scrim (30% in Phase 1, easing down to 16% across Phase 2 -> 0% by f839)
 *  2. Feathered outer-rim edge blur (masked strictly to outer ~10-20% border)
 *  3. Drifting indigo/cyan/violet nebula rim -> amber-gold corona f650-673 -> eases out f674-839
 *     (masked strictly to the exact same outer ~10-20% border)
 */
(function () {
  "use strict";

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function ease(v) {
    v = clamp01(v);
    return v * v * (3 - 2 * v);
  }

  function makeBuf(w, h) {
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(w));
    cv.height = Math.max(1, Math.round(h));
    return { cv, ctx: cv.getContext("2d") };
  }

  function create(_sources, style) {
    const W = style.width;
    const H = style.height;
    const sx = W / 1280;
    const HW = Math.round(W * 0.5);
    const HH = Math.round(H * 0.5);

    const half = makeBuf(HW, HH);
    const edgeBlur = makeBuf(HW, HH);
    const nebula = makeBuf(HW, HH);

    // Tight elliptical outer-rim mask: strictly 0.0 across the inner ~72% of width & height,
    // ramping smoothly to 1.0 only inside the outer ~12-18% frame border (16:9 aware!).
    const edgeMask = makeBuf(HW, HH);
    {
      const g = edgeMask.ctx;
      g.save();
      g.clearRect(0, 0, HW, HH);
      const cx = HW * 0.5;
      const cy = HH * 0.5;
      // Scale unit circle to an ellipse matching the 16:9 frame aspect so top/bottom & left/right
      // edges get the SAME ~14-18% border thickness instead of clipping top/bottom too tightly.
      g.translate(cx, cy);
      g.scale(HW * 0.5, HH * 0.5);
      const grad = g.createRadialGradient(0, 0, 0.72, 0, 0, 1.24);
      grad.addColorStop(0.0, "rgba(255,255,255,0)");
      grad.addColorStop(0.28, "rgba(255,255,255,0.12)");
      grad.addColorStop(0.68, "rgba(255,255,255,0.72)");
      grad.addColorStop(1.0, "rgba(255,255,255,1)");
      g.fillStyle = grad;
      g.fillRect(-1.2, -1.2, 2.4, 2.4);
      g.restore();
    }

    // This pass runs on the background before panels are composited. For a soft panel edge,
    // inspect the lighting mask instead. For a soft edge around the whole frame, inspect edgeMask here.
    function drawBackground(ctx, bgImg, frame) {
      const t = frame / 24;
      // Warm amber-gold corona swells into Robert Khemia (f650-673), then cools/settles across f674-730
      const goldIn = ease((frame - 650) / 22);
      const goldCool = frame >= 674 ? ease((frame - 674) / 56) : 0;
      const goldBurst = goldIn * (1 - 0.72 * goldCool);

      // Phase 2 intensity envelope: 1.0 throughout Phase 1, relaxes cleanly at f674-722, exits gently f800-839
      const p2Ease = frame >= 674 ? ease((frame - 674) / 48) : 0;
      const endFade = frame >= 800 ? 1 - ease((frame - 800) / 39) : 1;
      const fxAmt = (1 - 0.72 * p2Ease) * endFade;
      const scrimAmt = (0.30 - 0.18 * p2Ease) * endFade;

      // 1. Crisp original background frame (center completely untouched)
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      ctx.drawImage(bgImg, 0, 0, W, H);

      // 2. Feathered outer-rim edge blur (strictly outer ~12-18% edges)
      if (fxAmt > 0.01) {
        const hctx = half.ctx;
        hctx.clearRect(0, 0, HW, HH);
        hctx.drawImage(bgImg, 0, 0, HW, HH);

        const eb = edgeBlur.ctx;
        eb.save();
        eb.clearRect(0, 0, HW, HH);
        eb.filter = `blur(${(3.2 * sx * (0.55 + 0.45 * endFade)).toFixed(2)}px)`;
        eb.drawImage(half.cv, 0, 0, HW, HH);
        eb.filter = "none";
        eb.globalCompositeOperation = "destination-in";
        eb.drawImage(edgeMask.cv, 0, 0);
        eb.restore();

        ctx.globalAlpha = Math.min(1, 0.45 + 0.55 * fxAmt) * endFade;
        ctx.drawImage(edgeBlur.cv, 0, 0, W, H);
        ctx.globalAlpha = 1;
      }

      // Base navy scrim (30% Phase 1 -> 16% Phase 2 -> 0% by f839)
      if (scrimAmt > 0.005) {
        ctx.fillStyle = `rgba(3, 8, 22, ${scrimAmt.toFixed(3)})`;
        ctx.fillRect(0, 0, W, H);
      }

      // 3. Drifting indigo/cyan/violet nebula rim -> amber-gold corona f650-673 -> gently cools & fades f674-839
      // Strictly clipped by edgeMask so the inner ~72% of the frame has ZERO nebula bleed!
      if (fxAmt > 0.01) {
        const neb1X = HW * (0.06 + 0.14 * Math.sin(t * 0.45));
        const neb1Y = HH * (0.16 + 0.18 * Math.cos(t * 0.35));
        const neb2X = HW * (0.94 + 0.10 * Math.cos(t * 0.39));
        const neb2Y = HH * (0.84 + 0.14 * Math.sin(t * 0.31));
        const neb3X = HW * (0.82 + 0.12 * Math.sin(t * 0.28 + 1.2));
        const neb3Y = HH * (0.12 + 0.12 * Math.cos(t * 0.41 + 0.7));
        const nebR1 = Math.max(HW, HH) * 0.52;
        const nebR2 = Math.max(HW, HH) * 0.48;
        const nebR3 = Math.max(HW, HH) * 0.40;

        const r1 = Math.round(58 + 197 * goldBurst);
        const g1 = Math.round(92 + 80 * goldBurst);
        const b1 = Math.round(235 - 163 * goldBurst);

        const r2 = Math.round(42 + 213 * goldBurst);
        const g2 = Math.round(196 - 18 * goldBurst);
        const b2 = Math.round(248 - 176 * goldBurst);

        const r3 = Math.round(108 + 147 * goldBurst);
        const g3 = Math.round(78 + 94 * goldBurst);
        const b3 = Math.round(224 - 152 * goldBurst);

        const nc = nebula.ctx;
        nc.save();
        nc.globalCompositeOperation = "source-over";
        nc.clearRect(0, 0, HW, HH);
        nc.globalCompositeOperation = "lighter";

        const gA = nc.createRadialGradient(neb1X, neb1Y, 0, neb1X, neb1Y, nebR1);
        gA.addColorStop(0.0, `rgba(${r1},${g1},${b1},${((0.46 + 0.10 * goldBurst) * fxAmt).toFixed(3)})`);
        gA.addColorStop(0.55, `rgba(${r1},${g1},${b1},${(0.18 * fxAmt).toFixed(3)})`);
        gA.addColorStop(1.0, "rgba(0,0,0,0)");
        nc.fillStyle = gA;
        nc.fillRect(0, 0, HW, HH);

        const gB = nc.createRadialGradient(neb2X, neb2Y, 0, neb2X, neb2Y, nebR2);
        gB.addColorStop(0.0, `rgba(${r2},${g2},${b2},${((0.42 + 0.10 * goldBurst) * fxAmt).toFixed(3)})`);
        gB.addColorStop(0.55, `rgba(${r2},${g2},${b2},${(0.16 * fxAmt).toFixed(3)})`);
        gB.addColorStop(1.0, "rgba(0,0,0,0)");
        nc.fillStyle = gB;
        nc.fillRect(0, 0, HW, HH);

        const gC = nc.createRadialGradient(neb3X, neb3Y, 0, neb3X, neb3Y, nebR3);
        gC.addColorStop(0.0, `rgba(${r3},${g3},${b3},${((0.34 + 0.10 * goldBurst) * fxAmt).toFixed(3)})`);
        gC.addColorStop(0.55, `rgba(${r3},${g3},${b3},${(0.12 * fxAmt).toFixed(3)})`);
        gC.addColorStop(1.0, "rgba(0,0,0,0)");
        nc.fillStyle = gC;
        nc.fillRect(0, 0, HW, HH);

        // Clip STRICTLY to outer 10-20% border so center is 100% pure!
        nc.globalCompositeOperation = "destination-in";
        nc.drawImage(edgeMask.cv, 0, 0);
        nc.restore();

        ctx.save();
        ctx.globalCompositeOperation = "screen";
        ctx.drawImage(nebula.cv, 0, 0, W, H);
        ctx.restore();
      }
      ctx.restore();
    }

    return { drawBackground };
  }

  window.RecapBgFx = { create };
})();
