/**
 * Fast direct Puppeteer + FFmpeg renderer for master50.
 * Zero HyperFrames CLI startup scan, zero SwiftShader auto-fallback, full partial-frame rebuilds.
 *
 * Usage (from master50/):
 *   node scripts/render.mjs                                   # Full 1080p WebGL2 render -> renders/in-a-single-orbit.mp4
 *   node scripts/render.mjs --draft                           # Fast 480p WebGL2 draft -> renders/in-a-single-orbit-draft-480p.mp4
 *   node scripts/render.mjs --draft --lighting off            # Ultra-fast 480p timing draft (no lighting)
 *   node scripts/render.mjs --resolution 360p --draft         # 360p rough timing draft
 *   node scripts/render.mjs --resolution 1080p --crf 14       # 1080p delivery render (after 1080p prepare)
 *   node scripts/render.mjs --frames 674-838 --lighting webgl # Partial rebuild Phase 2 only + re-encode
 *   node scripts/render.mjs --frames 0,100,750,806 --no-encode # Smoke test keyframes into cache
 *   node scripts/render.mjs --encode-only                     # Re-encode existing cache/layer*.jpg
 */
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import os from "node:os";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RENDERS_DIR = path.join(ROOT, "renders");
const style = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "style.json"), "utf8"));

const RES_PRESETS = {
  "360p": [640, 360],
  "480p": [854, 480],
  "720p": [1280, 720],
  "1080p": [1920, 1080],
};

function parseResolution(spec) {
  const key = String(spec).toLowerCase();
  if (RES_PRESETS[key]) return { label: key, width: RES_PRESETS[key][0], height: RES_PRESETS[key][1] };
  const m = /^(\d+)x(\d+)$/i.exec(key);
  if (!m) throw new Error(`Invalid --resolution "${spec}". Use 360p, 480p, 720p, 1080p, or WxH.`);
  const width = Number(m[1]);
  const height = Number(m[2]);
  if (width <= 0 || height <= 0 || width % 2 !== 0 || height % 2 !== 0) {
    throw new Error(`Resolution must use positive even integers: ${width}x${height}`);
  }
  return { label: `${width}x${height}`, width, height };
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".wav": "audio/wav",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
};

function parseArgs(argv) {
  const args = {
    frames: null,
    lighting: style.lightingMode || "webgl",
    crf: null,
    resolution: null,
    draft: false,
    workers: null,
    reuse: false,
    noEncode: false,
    encodeOnly: false,
    noBg: false,
    bgOnly: false,
    debug: false,
    audio: null,
    output: null,
    outputOverride: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--frames") args.frames = parseFrameSpec(argv[++i]);
    else if (a === "--lighting") args.lighting = argv[++i];
    else if (a === "--audio") args.audio = String(argv[++i]).toLowerCase();
    else if (a === "--crf") args.crf = Number(argv[++i]);
    else if (a === "--resolution" || a === "--res") args.resolution = argv[++i];
    else if (a === "--draft") args.draft = true;
    else if (a === "--workers") args.workers = Math.max(1, Number(argv[++i]));
    else if (a === "--reuse") args.reuse = true;
    else if (a === "--no-encode") args.noEncode = true;
    else if (a === "--encode-only") args.encodeOnly = true;
    else if (a === "--no-bg") args.noBg = true;
    else if (a === "--bg-only") args.bgOnly = true;
    else if (a === "--debug") args.debug = true;
    else if (a === "-o" || a === "--output") {
      const p = argv[++i];
      args.output = path.isAbsolute(p) ? p : path.join(ROOT, p);
      args.outputOverride = true;
    } else if (a === "--help" || a === "-h") {
      console.log("Usage: node scripts/render.mjs [--draft] [--resolution 360p|480p|720p|1080p|WxH] [--frames 0-1078|a,b,c] [--lighting webgl|cpu|off] [--audio dialogue|instagram|music|mix|multi|none] [--crf N] [--workers N] [--reuse] [--no-encode] [--encode-only] [--no-bg] [--debug] [-o out.mp4]");
      process.exit(0);
    } else {
      throw new Error(`Unknown flag: ${a}`);
    }
  }
  if (args.audio === null) {
    args.audio = "mix";
  }
  if (!["dialogue", "instagram", "music", "mix", "multi", "none"].includes(args.audio)) {
    throw new Error(`Invalid --audio "${args.audio}". Use dialogue, instagram, music, mix, multi, or none.`);
  }
  const res = parseResolution(args.resolution || (args.draft ? "480p" : `${style.width}x${style.height}`));
  args.width = res.width;
  args.height = res.height;
  args.resLabel = res.label;
  // Keep 720p in assets/cache; isolate other resolutions and --no-bg so drafts never clobber 720p frames.
  const baseCacheName = res.width === 1280 && res.height === 720 ? "cache" : `cache-${res.width}x${res.height}`;
  const cacheSuffix = args.bgOnly ? "-bgonly" : args.noBg ? "-nobg" : "";
  args.cacheDir = path.join(ROOT, "assets", `${baseCacheName}${cacheSuffix}`);
  if (args.workers === null) {
    args.workers = args.draft && res.width === 854 && res.height === 480 ? 4 : 2;
  }
  if (args.crf === null) args.crf = args.draft ? 20 : 14;
  if (args.output === null) {
    const suffix = args.bgOnly ? "-bgonly" : args.noBg ? "-nobg" : "";
    args.output = path.join(
      RENDERS_DIR,
      args.draft ? `in-a-single-orbit-draft-${res.label}${suffix}.mp4` : `in-a-single-orbit${suffix}.mp4`,
    );
  }
  return args;
}

// CLI ranges include both endpoints. A frame list limits capture only. Encoding still needs
// the complete sequence in the selected cache unless --no-encode is set.
function parseFrameSpec(spec) {
  const out = new Set();
  for (const part of spec.split(",")) {
    const s = part.trim();
    if (!s) continue;
    if (s.includes("-")) {
      const [lo, hi] = s.split("-").map(Number);
      for (let f = lo; f <= hi; f++) out.add(f);
    } else {
      out.add(Number(s));
    }
  }
  return [...out].filter((f) => Number.isInteger(f) && f >= 0 && f < style.totalFrames).sort((a, b) => a - b);
}

function findFiles(dir, targetName, maxDepth = 5) {
  const found = [];
  if (!dir || !fs.existsSync(dir)) return found;
  const walk = (d, depth) => {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full, depth + 1);
      else if (e.name.toLowerCase() === targetName.toLowerCase()) found.push(full);
    }
  };
  walk(dir, 0);
  return found;
}

function resolveBrowser() {
  if (process.env.HYPERFRAMES_BROWSER_PATH && fs.existsSync(process.env.HYPERFRAMES_BROWSER_PATH)) {
    return process.env.HYPERFRAMES_BROWSER_PATH;
  }
  const home = os.homedir();
  const candidates = [
    ...findFiles(path.join(home, ".cache", "hyperframes", "chrome"), "chrome-headless-shell.exe"),
    ...findFiles(path.join(home, ".cache", "puppeteer", "chrome-headless-shell"), "chrome-headless-shell.exe"),
  ];
  candidates.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  if (!candidates.length) {
    throw new Error("Chrome headless shell not found. Set HYPERFRAMES_BROWSER_PATH.");
  }
  return candidates[0];
}

function resolvePuppeteer() {
  const candidates = [];
  if (process.env.PUPPETEER_CORE) candidates.push(process.env.PUPPETEER_CORE);
  try {
    return require("puppeteer-core");
  } catch {
    // Fall through to npx cache discovery
  }
  for (const npxRoot of [
    path.join(process.env.LOCALAPPDATA || "", "npm-cache", "_npx"),
    path.join(os.homedir(), ".npm", "_npx"),
  ]) {
    if (!fs.existsSync(npxRoot)) continue;
    for (const d of fs.readdirSync(npxRoot)) {
      const p = path.join(npxRoot, d, "node_modules", "puppeteer-core");
      if (fs.existsSync(path.join(p, "package.json"))) candidates.push(p);
    }
  }
  candidates.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  if (!candidates.length) {
    throw new Error("puppeteer-core not found. Set PUPPETEER_CORE.");
  }
  return require(candidates[0]);
}

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
      const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
      const file = path.resolve(ROOT, rel);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream" });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, port: server.address().port });
    });
  });
}

// The encoder reads numbered JPEGs and selects existing WAV files. Mix processing lives in
// build_audio.py. The music and multi modes use the raw score rather than the processed mix.
function encodeMp4(cacheDir, outputPath, crf, audioMode = "mix", frameCount = style.totalFrames, preset = "veryfast") {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    const dialogueWav = path.join(ROOT, "assets", "audio", "dialogue.wav");
    const musicWav = path.join(ROOT, "assets", "audio", "tail.wav");
    const mixWav = path.join(ROOT, "assets", "audio", "mix_preview.wav");
    const inputArgs = [
      "-framerate", String(style.fps),
      "-start_number", "0",
      "-i", path.join(cacheDir, "layer%d.jpg"),
    ];
    const mapArgs = ["-map", "0:v:0"];
    const metaArgs = [];
    let hasAudio = true;

    if (audioMode === "dialogue") {
      if (!fs.existsSync(dialogueWav)) return reject(new Error(`Missing ${dialogueWav}. Run: python scripts/build_audio.py`));
      inputArgs.push("-i", dialogueWav);
      mapArgs.push("-map", "1:a:0");
      metaArgs.push("-metadata:s:a:0", "title=Dialogue");
    } else if (audioMode === "instagram") {
      inputArgs.push("-i", path.join(ROOT, "assets", "audio", "instagram.wav"));
      mapArgs.push("-map", "1:a:0");
      metaArgs.push("-metadata:s:a:0", "title=Dialogue + ambience + SFX");
    } else if (audioMode === "music") {
      inputArgs.push("-i", musicWav);
      mapArgs.push("-map", "1:a:0");
      metaArgs.push("-metadata:s:a:0", "title=Music");
    } else if (audioMode === "mix") {
      if (!fs.existsSync(mixWav)) return reject(new Error(`Missing ${mixWav}. Run: python scripts/build_audio.py`));
      inputArgs.push("-i", mixWav);
      mapArgs.push("-map", "1:a:0");
      metaArgs.push("-metadata:s:a:0", "title=Mix");
    } else if (audioMode === "multi") {
      const ambientWav = path.join(ROOT, "assets", "audio", "ambient.wav");
      if (!fs.existsSync(dialogueWav)) return reject(new Error(`Missing ${dialogueWav}. Run: python scripts/build_audio.py`));
      if (fs.existsSync(ambientWav)) {
        inputArgs.push("-i", dialogueWav, "-i", ambientWav, "-i", musicWav);
        mapArgs.push("-map", "1:a:0", "-map", "2:a:0", "-map", "3:a:0");
        metaArgs.push(
          "-metadata:s:a:0", "title=Dialogue",
          "-metadata:s:a:1", "title=Ambient",
          "-metadata:s:a:2", "title=Music",
          "-disposition:a:0", "default",
          "-disposition:a:1", "0",
          "-disposition:a:2", "0",
        );
      } else {
        inputArgs.push("-i", dialogueWav, "-i", musicWav);
        mapArgs.push("-map", "1:a:0", "-map", "2:a:0");
        metaArgs.push(
          "-metadata:s:a:0", "title=Dialogue",
          "-metadata:s:a:1", "title=Music",
          "-disposition:a:0", "default",
          "-disposition:a:1", "0",
        );
      }
    } else {
      hasAudio = false;
    }

    const audioCodecArgs = hasAudio ? ["-c:a", "aac", "-b:a", "256k"] : ["-an"];
    const ffArgs = [
      "-loglevel", "error", "-y",
      ...inputArgs,
      ...mapArgs,
      "-frames:v", String(frameCount),
      "-vf", "scale=in_range=pc:out_range=tv,format=yuv420p",
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-color_range", "tv",
      "-preset", preset,
      "-crf", String(crf),
      ...audioCodecArgs,
      ...metaArgs,
      "-movflags", "+faststart",
      outputPath,
    ];
    const t0 = Date.now();
    const proc = spawn("ffmpeg", ffArgs, { stdio: "inherit" });
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg exited with code ${code}`));
      const mb = (fs.statSync(outputPath).size / 1e6).toFixed(1);
      console.log(`Encoded ${path.relative(ROOT, outputPath)} (${mb} MB, CRF ${crf}, audio=${audioMode}) in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      resolve();
    });
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cacheDir = args.cacheDir;
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.mkdirSync(RENDERS_DIR, { recursive: true });

  if (!args.encodeOnly) {
    let frames = args.frames || Array.from({ length: args.bgOnly ? 674 : style.totalFrames }, (_, i) => i);
    // Reuse checks file size and existence. Lighting, text and source changes can leave stale frames
    // at the same resolution. Rebuild affected frames before using --encode-only.
    if (args.reuse) {
      frames = frames.filter((f) => {
        const p = path.join(cacheDir, `layer${f}.jpg`);
        return !(fs.existsSync(p) && fs.statSync(p).size > 0);
      });
    }

    if (frames.length === 0) {
      console.log("All requested frames already cached.");
    } else {
      const pp = resolvePuppeteer();
      const executablePath = resolveBrowser();
      const { server, port } = await startServer();
      const url = `http://127.0.0.1:${port}/index.html?w=${args.width}&h=${args.height}&lighting=${encodeURIComponent(args.lighting)}&bg=${args.noBg ? "0" : "1"}&bgonly=${args.bgOnly ? "1" : "0"}&debug=${args.debug ? "1" : "0"}`;
      console.log(`Rendering ${frames.length} frame(s) | ${args.width}x${args.height} (${args.resLabel}) | lighting=${args.lighting} | bg=${args.noBg ? "off" : "on"} | workers=${args.workers} | cache=${path.relative(ROOT, cacheDir)}`);
      console.log(`Browser: ${executablePath}`);

      const launchArgs = [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--enable-webgl",
        "--enable-gpu-rasterization",
        "--ignore-gpu-blocklist",
        "--use-gl=angle",
        "--use-angle=d3d11",
      ];

      const tStart = Date.now();
      let done = 0;

      try {
        const workerCount = Math.min(args.workers, frames.length);
        const chunkSize = Math.ceil(frames.length / workerCount);
        const workers = Array.from({ length: workerCount }, async (_, wid) => {
          const slice = frames.slice(wid * chunkSize, (wid + 1) * chunkSize);
          if (!slice.length) return;
          // One browser per worker avoids Chromium D3D11 ANGLE GPU-process deadlocks
          // when multiple WebGL2 tabs share a single headless-shell instance on Windows.
          const browser = await pp.launch({ executablePath, headless: "shell", args: launchArgs });
          try {
            const page = await browser.newPage();
            page.on("pageerror", (e) => console.error(`[page ${wid}]`, e.message));
            await page.setViewport({ width: args.width, height: args.height, deviceScaleFactor: 1 });
            await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
            await page.evaluate(() => window.__hf.buildReady["recap-2026"]);
            if (wid === 0) {
              const st = await page.evaluate(() => window.__recapDebug.status());
              console.log(`Active lighting engine: ${st.activeLighting}`);
            }
            // Warm up each worker's first frame + compositor commit to prevent Chromium's
            // cold-worker 1-frame Canvas2D font/italic/layer glitch on slice[0].
            await page.evaluate((frame) => window.__recapRenderFrame(frame), slice[0]);
            await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
            for (const f of slice) {
              await page.evaluate((frame) => window.__recapRenderFrame(frame), f);
              const outPath = path.join(cacheDir, `layer${f}.jpg`);
              await page.screenshot({ path: outPath, type: "jpeg", quality: 96 });
              done++;
              if (done % 100 === 0 || done === frames.length) {
                const elapsed = (Date.now() - tStart) / 1000;
                const fps = done / Math.max(0.001, elapsed);
                console.log(`  [${done}/${frames.length}] ${elapsed.toFixed(1)}s (${fps.toFixed(2)} fps)`);
              }
            }
            await page.close();
          } finally {
            await browser.close();
          }
        });
        await Promise.all(workers);
      } finally {
        server.close();
      }
    }
  }

  if (!args.noEncode) {
    const encFrames = args.bgOnly ? 674 : style.totalFrames;
    for (let f = 0; f < encFrames; f++) {
      const p = path.join(cacheDir, `layer${f}.jpg`);
      if (!fs.existsSync(p)) {
        throw new Error(`Cannot encode: missing cached frame ${p}`);
      }
    }
    await encodeMp4(cacheDir, args.output, args.crf, args.audio, encFrames, args.draft ? "veryfast" : "medium");

    // For normal full renders, also export the synchronized drag-and-drop bundle into renders/:
    //   1) main MP4 (with music & mix)
    //   2) nomusic MP4 (video stream copy + dialogue/ambient/SFX)
    //   3) in-a-single-orbit-dialogue.wav (clean dialogue only, exact full duration)
    //   4) in-a-single-orbit-sfx.wav (SFX only, exact full duration)
    //   5) in-a-single-orbit-ambient.wav (clean ambient only, exact full duration)
    if (!args.bgOnly && !args.noBg && !args.outputOverride) {
      const instaWav = path.join(ROOT, "assets", "audio", "instagram.wav");
      const dlgWav = path.join(ROOT, "assets", "audio", "dialogue.wav");
      const sfxWav = path.join(ROOT, "assets", "audio", "sfx.wav");
      const ambWav = path.join(ROOT, "assets", "audio", "ambient.wav");
      const nomusicOut = path.join(
        RENDERS_DIR,
        args.draft ? `in-a-single-orbit-nomusic-${args.resLabel}.mp4` : "in-a-single-orbit-nomusic.mp4",
      );
      if (fs.existsSync(instaWav)) {
        await new Promise((resolve, reject) => {
          const proc = spawn(
            "ffmpeg",
            [
              "-loglevel", "error", "-y",
              "-i", args.output,
              "-i", instaWav,
              "-map", "0:v:0", "-map", "1:a:0",
              "-c:v", "copy", "-c:a", "aac", "-b:a", "256k",
              "-metadata:s:a:0", "title=No Music (Dialogue + Ambient + SFX)",
              "-movflags", "+faststart",
              nomusicOut,
            ],
            { stdio: "inherit" },
          );
          proc.on("error", reject);
          proc.on("close", (code) => {
            if (code !== 0) return reject(new Error(`ffmpeg nomusic mux exited with code ${code}`));
            const mb = (fs.statSync(nomusicOut).size / 1e6).toFixed(1);
            console.log(`Exported ${path.relative(ROOT, nomusicOut)} (${mb} MB, audio=nomusic)`);
            resolve();
          });
        });
      }
      const dlgOut = path.join(RENDERS_DIR, "in-a-single-orbit-dialogue.wav");
      const sfxOut = path.join(RENDERS_DIR, "in-a-single-orbit-sfx.wav");
      const ambOut = path.join(RENDERS_DIR, "in-a-single-orbit-ambient.wav");
      if (fs.existsSync(dlgWav)) {
        fs.copyFileSync(dlgWav, dlgOut);
        console.log(`Exported ${path.relative(ROOT, dlgOut)} (${(fs.statSync(dlgOut).size / 1e6).toFixed(1)} MB)`);
      }
      if (fs.existsSync(sfxWav)) {
        fs.copyFileSync(sfxWav, sfxOut);
        console.log(`Exported ${path.relative(ROOT, sfxOut)} (${(fs.statSync(sfxOut).size / 1e6).toFixed(1)} MB)`);
      }
      if (fs.existsSync(ambWav)) {
        fs.copyFileSync(ambWav, ambOut);
        console.log(`Exported ${path.relative(ROOT, ambOut)} (${(fs.statSync(ambOut).size / 1e6).toFixed(1)} MB)`);
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
