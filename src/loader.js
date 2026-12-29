/**
 * Windowed LRU media loader for master50.
 * Keeps peak decoded RGBA RAM bounded (~350-550 MB) across Phase 1, Phase 2, and Atlas
 * so HyperFrames play/preview and --workers 2 renders stay well under memory limits.
 */
(function () {
  "use strict";

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        if (typeof img.decode === "function") {
          img.decode().then(() => resolve(img), () => resolve(img));
        } else {
          resolve(img);
        }
      };
      img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
      img.src = src;
    });
  }

  function create(sources, catalog, opts = {}) {
    const maxBgCache = opts.maxBgCache ?? 64;
    const panelPad = opts.panelEvictPad ?? 36;
    const bgBase = opts.bgBase ?? "assets/media/bg";
    const panelBase = opts.panelBase ?? "assets/media/panels";
    const gridBase = opts.gridBase ?? "assets/media/grids";
    const universeBase = opts.universeBase ?? "assets/universes";

    const panelEntries = sources.filter((r) => r.kind === "panel");
    const gridEntries = sources.filter((r) => r.kind === "grid");

    /** @type {Map<number, {img: HTMLImageElement|null, promise: Promise<HTMLImageElement>|null}>} */
    const bgCache = new Map();
    /** @type {Map<number, {img: HTMLImageElement|null, promise: Promise<HTMLImageElement>|null, entry: object}>} */
    const panelCache = new Map();
    /** @type {Map<number, {img: HTMLImageElement|null, promise: Promise<HTMLImageElement>|null, entry: object}>} */
    const gridCache = new Map();
    /** @type {HTMLImageElement[]} */
    const posters = [];
    let postersPromise = null;

    function touchBg(frame, rec) {
      bgCache.delete(frame);
      bgCache.set(frame, rec);
    }

    function evictBg() {
      while (bgCache.size > maxBgCache) {
        const oldestKey = bgCache.keys().next().value;
        const rec = bgCache.get(oldestKey);
        if (rec && rec.img) rec.img.src = "";
        bgCache.delete(oldestKey);
      }
    }

    function requestBg(frame) {
      if (frame < 0 || frame > 924) return Promise.resolve(null);
      const existing = bgCache.get(frame);
      if (existing) {
        touchBg(frame, existing);
        return existing.img ? Promise.resolve(existing.img) : existing.promise;
      }
      const rec = { img: null, promise: null };
      rec.promise = loadImage(`${bgBase}/bg${frame}.jpg`).then((img) => {
        // Guard against eviction while decode was in flight.
        if (bgCache.get(frame) === rec) {
          rec.img = img;
          rec.promise = null;
        }
        return img;
      });
      bgCache.set(frame, rec);
      evictBg();
      return rec.promise;
    }

    function requestPanel(entry) {
      const existing = panelCache.get(entry.id);
      if (existing) {
        return existing.img ? Promise.resolve(existing.img) : existing.promise;
      }
      const rec = { img: null, promise: null, entry };
      rec.promise = loadImage(`${panelBase}/panel${entry.id}.jpg`).then((img) => {
        if (panelCache.get(entry.id) === rec) {
          rec.img = img;
          rec.promise = null;
        }
        return img;
      });
      panelCache.set(entry.id, rec);
      return rec.promise;
    }

    function requestGrid(entry) {
      const existing = gridCache.get(entry.id);
      if (existing) {
        return existing.img ? Promise.resolve(existing.img) : existing.promise;
      }
      const rec = { img: null, promise: null, entry };
      rec.promise = loadImage(`${gridBase}/grid${entry.id}.jpg`).then((img) => {
        if (gridCache.get(entry.id) === rec) {
          rec.img = img;
          rec.promise = null;
        }
        return img;
      });
      gridCache.set(entry.id, rec);
      return rec.promise;
    }

    function ensurePosters() {
      if (postersPromise) return postersPromise;
      postersPromise = Promise.all(
        catalog.groups.map((g, idx) =>
          loadImage(`${universeBase}/${g.file}`).then((img) => {
            posters[idx] = img;
            return img;
          }),
        ),
      );
      return postersPromise;
    }

    function evictAll(map) {
      for (const [, rec] of map) {
        if (rec.img) rec.img.src = "";
      }
      map.clear();
    }

    // Source ranges include start and exclude start + count. Padding keeps nearby sheets in memory.
    // Grid requests begin at 670, before travel.js switches drawing paths at 672 and the gallery cut at 674.
    async function ensureFrame(frame, opts = {}) {
      const wantPanels = opts.showPanels !== false;
      const waits = [];

      // 1. Exact background frame (0..924); non-blocking lookahead for smooth playback.
      if (frame >= 0 && frame <= 924) {
        waits.push(requestBg(frame));
        for (let k = 1; k <= 8; k++) {
          if (frame + k <= 924 && !bgCache.has(frame + k)) {
            requestBg(frame + k).catch(() => {});
          }
        }
      }

      // 2. Phase 1 moving panels (frames 0..673).
      if (wantPanels && frame < 674) {
        for (const [id, rec] of panelCache) {
          const e = rec.entry;
          if (frame < e.start - panelPad || frame >= e.start + e.count + panelPad) {
            if (rec.img) rec.img.src = "";
            panelCache.delete(id);
          }
        }
        for (const e of panelEntries) {
          if (e.start <= frame && frame < e.start + e.count) {
            waits.push(requestPanel(e));
          }
        }
      } else {
        evictAll(panelCache);
      }

      // 3. Phase 2 distinct multiverse gallery grids (frames 674..838).
      if (wantPanels && frame >= 670 && frame <= 842) {
        for (const e of gridEntries) {
          if (e.start <= frame && frame < e.start + e.count) {
            waits.push(requestGrid(e));
          }
        }
      } else if (frame < 660 || frame >= 850) {
        evictAll(gridCache);
      }

      // 4. Atlas universe posters (preloaded once on demand or at startup).
      if (frame >= 870) {
        waits.push(ensurePosters());
      }

      await Promise.all(waits);
    }

    // These accessors read the cache synchronously. Await ensureFrame before painting a seek.
    function getBg(frame) {
      const rec = bgCache.get(frame);
      return rec && rec.img ? rec.img : null;
    }

    function getPanel(id) {
      const rec = panelCache.get(id);
      return rec && rec.img ? rec.img : null;
    }

    function getGrid(id) {
      const rec = gridCache.get(id);
      return rec && rec.img ? rec.img : null;
    }

    function getPoster(idx) {
      return posters[idx] || null;
    }

    function stats() {
      return {
        bgCached: bgCache.size,
        panelsCached: panelCache.size,
        gridsCached: gridCache.size,
        postersLoaded: posters.filter(Boolean).length,
      };
    }

    return {
      ensureFrame,
      ensurePosters,
      getBg,
      getPanel,
      getGrid,
      getPoster,
      stats,
    };
  }

  window.RecapLoader = { create };
})();
