/**
 * Hybrid orchestration entrypoint for master50:
 *  - Interactive browser play/preview defaults to lightweight lightingMode="off"
 *  - Direct render (`node scripts/render.mjs`) passes ?lighting=webgl with zero ReadPixels copy
 *  - Clean stacked canvases: #travel-gl (WebGL2), #travel-stage (CPU/off), #atlas-stage, #overlay-stage
 *  - URL toggles: ?debug=1&lighting=webgl|cpu|off&panels=0&thread=0&overlay=0&lift=0&bg=0
 */
(function () {
  "use strict";

  const sources = window.RECAP_SOURCES;
  const text = window.RECAP_TEXT;
  const baseStyle = window.RECAP_STYLE;
  const catalog = window.RECAP_CATALOG;

  const qs = new URLSearchParams(window.location.search);
  const reqW = Number(qs.get("w"));
  const reqH = Number(qs.get("h"));
  const W = Number.isInteger(reqW) && reqW > 0 && reqW % 2 === 0 ? reqW : baseStyle.width;
  const H = Number.isInteger(reqH) && reqH > 0 && reqH % 2 === 0 ? reqH : baseStyle.height;
  const style = W === baseStyle.width && H === baseStyle.height ? baseStyle : { ...baseStyle, width: W, height: H };

  const FPS = style.fps;
  const TOTAL = style.totalFrames;
  const TRAVEL_END = style.travelEndFrame;

  const hfVars =
    window.__hyperframes && typeof window.__hyperframes.getVariables === "function"
      ? window.__hyperframes.getVariables() || {}
      : {};

  function resolveBool(key, qsKey, fallback) {
    if (qs.has(qsKey)) return qs.get(qsKey) !== "0" && qs.get(qsKey) !== "false";
    if (typeof hfVars[key] === "boolean") return hfVars[key];
    return fallback;
  }

  const opts = {
    lightingMode: qs.get("lighting") || hfVars.lightingMode || style.previewLightingMode || "off",
    debugHud: resolveBool("debugHud", "debug", Boolean(style.layers.debugHud)),
    showPanels: resolveBool("showPanels", "panels", style.layers.panels !== false),
    showThread: resolveBool("showThread", "thread", style.layers.thread !== false),
    showOverlay: resolveBool("showOverlay", "overlay", style.layers.captions !== false),
    phase2Lift: resolveBool("phase2Lift", "lift", style.layers.phase2Lift !== false),
    showBackground: resolveBool("showBackground", "bg", style.layers.background !== false),
    bgFx: resolveBool("bgFx", "bgfx", true),
    bgOnly: resolveBool("bgOnly", "bgonly", false),
    invitation: hfVars.invitation || text.invitation,
    url: hfVars.url || text.url,
  };

  const rootEl = document.getElementById("root");
  if (rootEl) {
    rootEl.style.width = `${W}px`;
    rootEl.style.height = `${H}px`;
  }

  const travelCanvas = document.getElementById("travel-stage");
  travelCanvas.width = W;
  travelCanvas.height = H;
  const travelCtx = travelCanvas.getContext("2d");
  const travelGlCanvas = document.getElementById("travel-gl");
  travelGlCanvas.width = W;
  travelGlCanvas.height = H;
  const atlasCanvas = document.getElementById("atlas-stage");
  atlasCanvas.width = W;
  atlasCanvas.height = H;
  const atlasCtx = atlasCanvas.getContext("2d");
  const overlayCanvas = document.getElementById("overlay-stage");
  overlayCanvas.width = W;
  overlayCanvas.height = H;
  const overlayCtx = overlayCanvas.getContext("2d");

  const baseCanvas = document.createElement("canvas");
  baseCanvas.width = W;
  baseCanvas.height = H;
  const baseCtx = baseCanvas.getContext("2d", { willReadFrequently: true });

  const loader = window.RecapLoader.create(sources, catalog, { maxBgCache: 64, panelEvictPad: 36 });
  const bgFx = window.RecapBgFx ? window.RecapBgFx.create(sources, style) : null;
  const travel = window.RecapTravel.create(sources, text, style, loader);
  const overlay = window.RecapOverlay.create(sources, text, style);
  const atlas = window.RecapAtlas.create(catalog, text, style, loader);

  let lightingGL = null;
  let lightingCPU = null;
  let activeLighting = opts.lightingMode;

  function ensureLighting(mode) {
    if (mode === "off") return null;
    if (mode === "webgl") {
      if (!lightingGL) {
        try {
          // Bind directly to #travel-gl so zero GPU->CPU ReadPixels copy happens per frame.
          lightingGL = window.RecapLightingGL.create(W, H, travelGlCanvas);
          activeLighting = "webgl";
        } catch (err) {
          console.warn("[master50] WebGL2 init failed, falling back to CPU lighting:", err);
          activeLighting = "cpu";
        }
      }
      if (lightingGL) {
        activeLighting = "webgl";
        return lightingGL;
      }
    }
    activeLighting = "cpu";
    if (!lightingCPU) lightingCPU = window.RecapLightingCPU.create(W, H);
    return lightingCPU;
  }

  let lastFrame = -1;

  // Both preview and export arrive here after loading media. Frame f is absolute and zero-based.
  // Follow the background into baseCanvas, then travel.renderLayers, lighting and the separate text overlay.
  function paintFrame(f, overrides = {}) {
    const cfg = { ...opts, ...overrides };
    const t = f / FPS;

    overlayCtx.setTransform(1, 0, 0, 1, 0, 0);
    overlayCtx.clearRect(0, 0, W, H);

    if (f < TRAVEL_END) {
      atlasCanvas.style.opacity = "0";
      baseCtx.setTransform(1, 0, 0, 1, 0, 0);
      baseCtx.globalAlpha = 1;
      baseCtx.fillStyle = "#000";
      baseCtx.fillRect(0, 0, W, H);

      const bg = loader.getBg(f);
      if (bg && cfg.showBackground !== false) {
        if (f < 839 && cfg.bgFx !== false && bgFx) {
          bgFx.drawBackground(baseCtx, bg, f);
        } else {
          baseCtx.drawImage(bg, 0, 0, W, H);
          if (f < 674) {
            baseCtx.fillStyle = "rgba(3, 8, 22, 0.30)";
            baseCtx.fillRect(0, 0, W, H);
          }
        }
      }

      if (cfg.bgOnly) {
        travelCanvas.style.opacity = "1";
        travelGlCanvas.style.opacity = "0";
        travelCtx.setTransform(1, 0, 0, 1, 0, 0);
        travelCtx.drawImage(baseCanvas, 0, 0, W, H);
        if (cfg.debugHud) {
          overlay.drawDebugHud(overlayCtx, {
            frame: f,
            time: t,
            phase: f < 674 ? "PHASE 1 BG ONLY" : "BLACK",
            bgClip: overlay.captionForFrame(Math.min(f, 673)),
            activePanels: 0,
            lightingMode: "bg-only",
            phase2Lift: false,
            cache: loader.stats(),
          });
        }
        return;
      }

      const mode = cfg.lightingMode;
      const engine = ensureLighting(mode);
      const useLighting = mode !== "off" && engine !== null;
      const res = travel.renderLayers(t, {
        showPanels: cfg.showPanels,
        showThread: cfg.showThread,
        needMasks: useLighting,
      });

      baseCtx.drawImage(res.overlayCanvas, 0, 0, W, H);

      if (useLighting && activeLighting === "webgl") {
        travelGlCanvas.style.opacity = "1";
        travelCanvas.style.opacity = "0";
        engine.apply(null, baseCanvas, res.maskCanvas, res.beamCanvas, f, {
          phase2Lift: cfg.phase2Lift,
          liftConfig: style.phase2Lift,
        });
      } else if (useLighting) {
        travelCanvas.style.opacity = "1";
        travelGlCanvas.style.opacity = "0";
        engine.apply(travelCtx, baseCanvas, res.maskCanvas, res.beamCanvas, f, {
          phase2Lift: cfg.phase2Lift,
          liftConfig: style.phase2Lift,
        });
      } else {
        travelCanvas.style.opacity = "1";
        travelGlCanvas.style.opacity = "0";
        travelCtx.setTransform(1, 0, 0, 1, 0, 0);
        travelCtx.drawImage(baseCanvas, 0, 0, W, H);
      }

      if (cfg.showOverlay !== false) {
        overlay.drawCaptions(overlayCtx, f);
        overlay.drawConstellation(overlayCtx, f, res.waypoint23);
      }

      if (cfg.debugHud) {
        overlay.drawDebugHud(overlayCtx, {
          frame: f,
          time: t,
          phase: f < 674 ? "1 (Flight)" : f < 839 ? "2 (Gallery)" : "2B (Coast)",
          bgClip: overlay.captionForFrame(Math.min(f, 673)),
          activePanels: res.activePanels,
          lightingMode: useLighting ? activeLighting : "off",
          phase2Lift: cfg.phase2Lift && f >= style.phase2Lift.startFrame && f <= style.phase2Lift.endFrame,
          cache: loader.stats(),
        });
      }
    } else {
      travelCanvas.style.opacity = "0";
      travelGlCanvas.style.opacity = "0";
      atlasCanvas.style.opacity = "1";
      // Atlas starts its own clock at global frame 887. The background can still be visible during this handoff.
      atlas.render(atlasCtx, f - TRAVEL_END, {
        showBackground: cfg.showBackground,
        invitation: cfg.invitation,
        url: cfg.url,
      });
      if (cfg.debugHud) {
        overlay.drawDebugHud(overlayCtx, {
          frame: f,
          time: t,
          phase: "3 (Atlas)",
          bgClip: f < 924 ? "INCOMPLETENESS (fade)" : "BLACK",
          activePanels: 0,
          lightingMode: "n/a",
          phase2Lift: false,
          cache: loader.stats(),
        });
      }
    }
    if (cfg.showOverlay !== false && !cfg.bgOnly) {
      overlay.drawDialogueQuotes(overlayCtx, f);
    }
    lastFrame = f;
  }

  // Preview seeks can finish out of order. Only the newest request may paint after the images arrive.
  // Export workers instead await __recapRenderFrame for each integer frame before capture.
  let seekSeq = 0;
  function renderAtTime(timeSec) {
    const f = Math.max(0, Math.min(TOTAL - 1, Math.round(timeSec * FPS)));
    const mySeq = ++seekSeq;
    return loader.ensureFrame(f, opts).then(() => {
      if (mySeq !== seekSeq) return;
      paintFrame(f);
    });
  }

  // Deterministic HyperFrames seek hook (used by `play` / `preview` / `snapshot`).
  window.addEventListener("hf-seek", (e) => {
    const p = renderAtTime(e.detail.time);
    if (e.detail && typeof e.detail.waitUntil === "function") {
      e.detail.waitUntil(p);
    }
  });

  // Startup barrier for both HyperFrames and direct render.mjs.
  window.__hf = window.__hf || {};
  window.__hf.buildReady = window.__hf.buildReady || {};
  window.__hf.buildReady["recap-2026"] = Promise.all([
    document.fonts ? document.fonts.ready : Promise.resolve(),
    loader.ensurePosters(),
    loader.ensureFrame(0, opts),
  ]).then(() => {
    paintFrame(0);
  });

  // Root paused GSAP timeline (required for HyperFrames play/preview).
  window.__timelines = window.__timelines || {};
  const tl = gsap.timeline({ paused: true });
  tl.to({}, { duration: TOTAL / FPS });
  window.__timelines["recap-2026"] = tl;

  // Direct frame-render hook used by scripts/render.mjs and DevTools debugging.
  window.__recapRenderFrame = async (frame, overrides = {}) => {
    await loader.ensureFrame(frame, { ...opts, ...overrides });
    paintFrame(frame, overrides);
    return {
      frame,
      activeLighting,
      cache: loader.stats(),
    };
  };

  window.__recapDebug = {
    status: () => ({
      lastFrame,
      opts,
      activeLighting,
      cache: loader.stats(),
    }),
    renderFrame: window.__recapRenderFrame,
  };
})();
