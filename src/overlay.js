/**
 * Canvas2D port of master49/finish.py overlays:
 *  - Upper-left film captions (frames 0..673)
 *  - 39 two-color constellation dots (frames 600..886)
 *  - Optional troubleshooting Debug HUD (layers.debugHud)
 */
(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const BLUE = [173, 218, 255];
  const WARM = [255, 199, 130];
  const CORE = [255, 250, 239];
  const RINGS = [
    [5, 0.025],
    [3.5, 0.065],
    [2.4, 0.14],
    [1.6, 0.26],
    [1, 1],
    [0.56, 1],
  ];

  function ease(v) {
    v = Math.max(0, Math.min(1, v));
    return v * v * (3 - 2 * v);
  }

  // Phase 1 captions come from background filenames. Gallery matching uses a parallel rule in travel.js.
  function extractCaption(sourcePath) {
    const file = sourcePath.split("/").pop();
    const stem = file.replace(/\.[^.]+$/, "");
    return stem
      .replace(/^(?:[0-9.]+|TWM\d+) - /, "")
      .split(" - ")[0]
      .replace(" [U]", "")
      .toUpperCase();
  }

  function create(sources, text, style) {
    const W = style.width;
    const H = style.height;
    const sx = W / 1280;
    const sy = H / 720;
    const orbit = style.orbit;

    // Build sorted background caption cue list matching finish.py.
    const bgCues = sources
      .filter((r) => r.kind === "background" && r.start < 674)
      .sort((a, b) => a.start - b.start)
      .map((r) => ({ start: r.start, text: extractCaption(r.source) }));

    const titles = text.titles.map(([f, , warm]) => ({ start: f, warm: Boolean(warm) }));

    /** @type {Map<string, HTMLCanvasElement>} */
    const captionCache = new Map();

    // 2x supersampled dot overlay canvas (matches finish.py 680x360 box placed at 300,180)
    const ss = 2;
    const dotCanvas = document.createElement("canvas");
    dotCanvas.width = 680 * ss;
    dotCanvas.height = 360 * ss;
    const dotCtx = dotCanvas.getContext("2d");

    function renderCaptionBitmap(txt) {
      const cached = captionCache.get(txt);
      if (cached) return cached;

      const cw = 900;
      const ch = 130;
      const fg = document.createElement("canvas");
      fg.width = cw;
      fg.height = ch;
      const fctx = fg.getContext("2d");
      fctx.font = '28px "Segoe UI", sans-serif';
      fctx.textBaseline = "top";
      fctx.fillStyle = "rgba(255, 251, 242, 0.886)";
      let x = 46;
      for (const chStr of txt) {
        fctx.fillText(chStr, x, 44);
        x += fctx.measureText(chStr).width + 3;
      }

      // Soft dark backing glow matching PIL GaussianBlur(5) * 3 shadow alpha.
      const out = document.createElement("canvas");
      out.width = cw / 2;
      out.height = ch / 2;
      const octx = out.getContext("2d");
      octx.save();
      octx.scale(0.5, 0.5);
      octx.shadowColor = "rgba(0, 0, 0, 0.92)";
      octx.shadowBlur = 10;
      octx.drawImage(fg, 0, 0);
      octx.shadowBlur = 5;
      octx.drawImage(fg, 0, 0);
      octx.restore();

      captionCache.set(txt, out);
      return out;
    }

    function captionForFrame(frame) {
      let current = "";
      for (const cue of bgCues) {
        if (cue.start <= frame) current = cue.text;
        else break;
      }
      return current;
    }

    function drawCaptions(ctx, frame) {
      if (frame >= 674) return;
      const txt = captionForFrame(frame);
      if (!txt) return;
      const bmp = renderCaptionBitmap(txt);
      ctx.drawImage(bmp, 31 * sx, 18 * sy, bmp.width * sx, bmp.height * sy);
    }

    // The first dot follows the projected filament tip before frame 672. Later dots enter in title order.
    // The source function in atlas.js continues this orbit at frame 887 using the same slot count, speed and elapsed frames.
    function drawConstellation(ctx, frame, waypoint23) {
      if (frame < 600 || frame >= 887) return;
      dotCtx.clearRect(0, 0, dotCanvas.width, dotCanvas.height);

      const stamps = [];
      let dot0Cx = null;
      let dot0Cy = null;
      let absorb = 0;
      if (frame >= 667 && frame <= 683) {
        const at = (frame - 667) / 16;
        absorb = ease(at / 0.25) * (1 - ease((at - 0.25) / 0.75));
      }
      for (let i = 0; i < titles.length; i++) {
        const { start, warm } = titles[i];
        if (i > 0 && frame < start) break;
        const age = Math.max(0, frame - start);
        const t = Math.PI / 2 + orbit.angularSpeed * Math.max(0, frame - orbit.startFrame) - (i * TAU) / orbit.slots;
        const z = Math.sin(t);
        const u = ease((frame - orbit.startFrame) / 22);
        let x = 340 + orbit.rx * Math.cos(t) * u;
        let y = 216 + (orbit.ry * z - 36) * u;
        const pulse = 1 - ease(age / 12);

        if (frame < 672 && waypoint23) {
          x = 340 + (waypoint23[0] * 2) / 3;
          y = 180 + (waypoint23[1] * 2) / 3;
        }

        const arrival = ease((frame - 600) / 72);
        const r = (0.39 + 0.61 * arrival) * (3.15 + 0.42 * z + 1.55 * pulse) + (i === 0 ? 2.2 * absorb : 0);
        const k = ease((frame - 600) / 19) * (0.94 + 0.06 * z) * (1 - ease((frame - 969) / 27));
        const col = warm ? WARM : BLUE;

        const cx = Math.round(x * ss);
        const cy = Math.round(y * ss);
        if (i === 0) {
          dot0Cx = cx;
          dot0Cy = cy;
        }
        const boost = i === 0 ? 1 + 0.45 * absorb : 1;
        for (const [m, b] of RINGS) {
          const sr = r * m * ss;
          const rgb = m > 0.5 ? col : CORE;
          stamps.push([m, cx, cy, sr, rgb, Math.max(0, Math.min(1, k * b * boost))]);
        }
      }

      stamps.sort((a, b) => b[0] - a[0]);
      for (const [, cx, cy, sr, rgb, alpha] of stamps) {
        dotCtx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(4)})`;
        dotCtx.beginPath();
        dotCtx.arc(cx, cy, sr, 0, TAU);
        dotCtx.fill();
      }

      if (frame >= 669 && frame <= 693 && dot0Cx != null) {
        const rp = (frame - 669) / 24;
        const rpOut = 1 - Math.pow(1 - rp, 3);
        const rippleR = (5 + 49 * rpOut) * ss;
        const rippleA = ease(rp / 0.14) * Math.pow(1 - ease(rp), 1.3);
        dotCtx.save();
        dotCtx.beginPath();
        dotCtx.arc(dot0Cx, dot0Cy, rippleR, 0, TAU);
        dotCtx.strokeStyle = `rgba(159, 212, 255, ${(rippleA * 0.14).toFixed(4)})`;
        dotCtx.lineWidth = 3.2 * ss;
        dotCtx.stroke();
        dotCtx.strokeStyle = `rgba(223, 242, 255, ${(rippleA * 0.36).toFixed(4)})`;
        dotCtx.lineWidth = 1.15 * ss;
        dotCtx.stroke();
        dotCtx.restore();
      }

      ctx.drawImage(dotCanvas, 300 * sx, 180 * sy, 680 * sx, 360 * sy);
    }

    // Hybrid editorial dialogue pull-quotes synced to config/audio.json (v5 cues):
    //  - Lines 1-3 (Phase 1): quiet cool-mist overheard voices (bottom-left, Segoe UI sans)
    //    so they converse with — never compete against — the centered Baskerville waypoints.
    //  - Line 4 (Atlas finale): full warm-gold Baskerville centerpiece (bottom-center).
    const DIALOGUE_QUOTES = [
      {
        start: 6.25,
        end: 12.10,
        align: "left",
        warm: false,
        size: 21.5,
        speaker: "DAVE",
        scene: "The Expansion",
        lines: [
          [{ t: "\u201cWe aren\u2019t just objects, Frank." }],
          [{ t: "We\u2019re " }, { t: "markers.", em: true }, { t: " " }, { t: "Coordinate points.", em: true }, { t: "\u201d", close: true }],
        ],
      },
      {
        start: 15.50,
        end: 21.70,
        align: "left",
        warm: false,
        size: 21.5,
        speaker: "MARK",
        scene: "Incompleteness",
        lines: [
          [{ t: "\u201cWithout a formula, I can\u2019t tell" }],
          [{ t: "if it\u2019s " }, { t: "honest\u2026", em: true }, { t: " or just " }, { t: "noise.", em: true }, { t: "\u201d", close: true }],
        ],
      },
      {
        start: 22.50,
        end: 27.85,
        align: "left",
        warm: false,
        size: 21.5,
        speaker: "ROBERT",
        scene: "Frequency Over Force",
        lines: [
          [{ t: "\u201cYou don\u2019t force agreement, Mark." }],
          [{ t: "You just " }, { t: "hold the frequency.", em: true }, { t: "\u201d", close: true }],
        ],
      },
      {
        start: 36.35,
        end: 41.00,
        align: "center",
        warm: true,
        size: 25.0,
        speaker: "MARK",
        scene: "The Unresolved Variable",
        lines: [
          [{ t: "\u201cSometimes you need the " }, { t: "noise of the dirt", em: true }],
          [{ t: "to hear the " }, { t: "signal of the universe.", em: true }, { t: "\u201d", close: true }],
        ],
      },
    ];

    function drawGaussianHalo(ctx, x, y, rx, ry, rgb, peak) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(rx / ry, 1);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ry);
      for (const s of [0.0, 0.18, 0.36, 0.54, 0.72, 0.88, 1.0]) {
        const a = s === 1.0 ? 0 : peak * Math.exp(-3.8 * s * s) * (1 - s * 0.15);
        g.addColorStop(s, `rgba(${rgb},${a.toFixed(4)})`);
      }
      ctx.fillStyle = g;
      ctx.fillRect(-ry, -ry, ry * 2, ry * 2);
      ctx.restore();
    }

    function drawDialogueQuotes(ctx, frame) {
      const t = frame / style.fps;
      let q = null;
      for (let i = 0; i < DIALOGUE_QUOTES.length; i++) {
        const item = DIALOGUE_QUOTES[i];
        if (t >= item.start && t <= item.end) {
          q = item;
          break;
        }
      }
      if (!q) return;

      const isCenter = q.align === "center";
      const fadeIn = ease((t - q.start) / 0.38);
      const fadeOut = 1 - ease((t - (q.end - 0.58)) / 0.58);
      const alpha = fadeIn * fadeOut;
      if (alpha < 0.01) return;

      // Subtle upward settle on entry
      const liftY = (1 - fadeIn) * 8 * sy;
      const anchorX = isCenter ? W * 0.5 : 54 * sx;
      const attrBaseY = (isCenter ? 660 : 676) * sy + liftY;
      const ruleY = attrBaseY - (isCenter ? 24 : 22) * sy;
      const line2Y = ruleY - (isCenter ? 16 : 15) * sy;
      const lineGap = (isCenter ? 33 : 28) * sy;
      const line1Y = line2Y - lineGap;

      // Distinct voice styling:
      //  - Phase 1 overheard voices: quiet cool-mist Segoe UI sans (~76% opacity, gentle glow)
      //  - Atlas finale: warm-ivory & gold Baskerville Old Face serif (full centerpiece)
      const baseFill = isCenter ? "rgba(244, 246, 250, 0.90)" : "rgba(202, 220, 240, 0.76)";
      const emFill = isCenter ? "#ffdda3" : "#e8f3ff";
      const closeFill = isCenter ? "rgba(244, 246, 250, 0.78)" : "rgba(202, 220, 240, 0.62)";
      const accentRgb = isCenter ? "255,214,142" : "186,220,255";
      const glowAlpha = isCenter ? 0.42 : 0.22;
      const ruleFill = isCenter ? "rgba(255,216,148,0.52)" : "rgba(186,216,246,0.38)";

      const quoteSize = q.size * sy;
      const family = isCenter ? '"Baskerville Old Face", Georgia, serif' : '"Segoe UI", sans-serif';
      const lineNormal = `${quoteSize.toFixed(1)}px ${family}`;
      const lineEm = `italic ${quoteSize.toFixed(1)}px ${family}`;

      const closePad = (isCenter ? 2.0 : 1.5) * sx;
      const lineLayouts = q.lines.map((segs, li) => {
        let total = 0;
        const measured = segs.map((s) => {
          ctx.font = s.em ? lineEm : lineNormal;
          const w = ctx.measureText(s.t).width + (s.close ? closePad : 0);
          total += w;
          return { text: s.t, em: Boolean(s.em), close: Boolean(s.close), w };
        });
        return { measured, width: total, y: li === 0 ? line1Y : line2Y };
      });
      const maxLineW = Math.max(...lineLayouts.map((l) => l.width));

      ctx.save();
      ctx.globalAlpha = alpha;

      // Smooth Gaussian readability cushion anchored behind the quote block
      drawGaussianHalo(
        ctx,
        isCenter ? anchorX : anchorX + maxLineW * 0.48,
        (line1Y + attrBaseY) * 0.5 - 4 * sy,
        maxLineW * 0.68 + (isCenter ? 86 : 78) * sx,
        (isCenter ? 108 : 96) * sy,
        "2,5,17",
        isCenter ? 0.60 : 0.54,
      );

      // Quote lines (matching inline curly quotes, smooth dual-pass shadow)
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      for (const ll of lineLayouts) {
        let x = isCenter ? anchorX - ll.width * 0.5 : anchorX;
        for (const seg of ll.measured) {
          ctx.font = seg.em ? lineEm : lineNormal;
          ctx.fillStyle = seg.close ? closeFill : seg.em ? emFill : baseFill;
          const drawX = seg.close ? x + closePad : x;
          ctx.shadowColor = "rgba(2,5,14,0.68)";
          ctx.shadowBlur = (isCenter ? 11 : 9) * sx;
          ctx.fillText(seg.text, drawX, ll.y);
          ctx.shadowColor = "rgba(2,5,14,0.90)";
          ctx.shadowBlur = 4 * sx;
          ctx.fillText(seg.text, drawX, ll.y);
          if (seg.em) {
            ctx.save();
            ctx.shadowColor = `rgba(${accentRgb},${glowAlpha})`;
            ctx.shadowBlur = (isCenter ? 10 : 8) * sx;
            ctx.fillText(seg.text, drawX, ll.y);
            ctx.restore();
          }
          x += seg.w;
        }
      }

      // Editorial hairline rule (grows from center on Atlas, from left on Phase 1)
      const ruleEase = ease((t - (q.start + 0.08)) / 0.48);
      const ruleW = (isCenter ? 54 : 46) * sx * ruleEase;
      ctx.shadowBlur = 0;
      ctx.fillStyle = ruleFill;
      ctx.fillRect(isCenter ? anchorX - ruleW * 0.5 : anchorX, ruleY, ruleW, Math.max(1, sy));

      // Attribution: UPPERCASE TRACKED SPEAKER  ·  Italic Scene Title
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "left";
      const spkFont = `${((isCenter ? 12.5 : 11.5) * sy).toFixed(1)}px "Segoe UI", sans-serif`;
      const sepFont = `${((isCenter ? 13 : 12) * sy).toFixed(1)}px "Segoe UI", sans-serif`;
      const scnFont = `italic ${((isCenter ? 14.5 : 13.2) * sy).toFixed(1)}px "Baskerville Old Face", Georgia, serif`;
      const spkTrack = (isCenter ? 2.7 : 2.4) * sx;
      const sepStr = "  \u00b7  ";

      ctx.font = spkFont;
      let spkW = 0;
      for (const chStr of q.speaker) spkW += ctx.measureText(chStr).width + spkTrack;
      spkW = Math.max(0, spkW - spkTrack);

      ctx.font = sepFont;
      const sepW = ctx.measureText(sepStr).width;

      ctx.font = scnFont;
      const scnW = ctx.measureText(q.scene).width;

      let ax = isCenter ? anchorX - (spkW + sepW + scnW) * 0.5 : anchorX;
      ctx.shadowColor = "rgba(2,5,14,0.88)";
      ctx.shadowBlur = 6 * sx;

      ctx.font = spkFont;
      ctx.fillStyle = isCenter ? "rgba(238, 244, 255, 0.92)" : "rgba(218, 232, 248, 0.78)";
      for (const chStr of q.speaker) {
        ctx.fillText(chStr, ax, attrBaseY);
        ax += ctx.measureText(chStr).width + spkTrack;
      }
      ax -= spkTrack;

      ctx.font = sepFont;
      ctx.fillStyle = isCenter ? "rgba(255,216,148,0.62)" : "rgba(186,216,246,0.52)";
      ctx.fillText(sepStr, ax, attrBaseY);
      ax += sepW;

      ctx.font = scnFont;
      ctx.fillStyle = isCenter ? "rgba(218, 228, 244, 0.80)" : "rgba(196, 212, 232, 0.68)";
      ctx.fillText(q.scene, ax, attrBaseY);

      ctx.restore();
    }

    function drawDebugHud(ctx, info) {
      const lines = [
        `FRAME ${info.frame} / ${style.totalFrames - 1}  (${info.time.toFixed(3)}s @ ${style.fps}fps)`,
        `PHASE ${info.phase}  |  BG: ${info.bgClip || "none"}`,
        `PANELS ${info.activePanels}  |  LIGHTING: ${info.lightingMode}  |  LIFT: ${info.phase2Lift ? "ON" : "OFF"}`,
        `CACHE bg:${info.cache.bgCached} p:${info.cache.panelsCached} g:${info.cache.gridsCached}`,
      ];
      ctx.save();
      ctx.fillStyle = "rgba(3, 8, 22, 0.78)";
      ctx.strokeStyle = "rgba(173, 218, 255, 0.35)";
      ctx.lineWidth = 1;
      const bw = 460 * sx;
      const bh = 86 * sy;
      ctx.fillRect(16 * sx, 16 * sy, bw, bh);
      ctx.strokeRect(16 * sx, 16 * sy, bw, bh);
      ctx.font = `${Math.round(13 * sy)}px monospace`;
      ctx.fillStyle = "#e6f2ff";
      ctx.textBaseline = "top";
      lines.forEach((line, i) => {
        ctx.fillText(line, 26 * sx, (25 + i * 18) * sy);
      });
      ctx.restore();
    }

    return {
      captionForFrame,
      drawCaptions,
      drawConstellation,
      drawDialogueQuotes,
      drawDebugHud,
    };
  }

  window.RecapOverlay = { create };
})();
