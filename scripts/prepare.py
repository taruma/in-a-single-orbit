"""Prepare disposable media cache for master50 from ../assets/.

Outputs:
  assets/media/bg/bg{frame}.jpg         (configured-size JPEG frames 0..924)
  assets/media/panels/panel{id}.jpg     (12-col sprite sheets, Phase 1)
  assets/media/grids/grid{id}.jpg       (12-col 24fps sprite sheets, Phase 2)

Usage:
  python scripts/prepare.py                       # Full extract from ../assets/
  python scripts/prepare.py --resume              # Skip already valid outputs
"""
from __future__ import annotations

import concurrent.futures as cf
import json
import math
import subprocess as sp
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAW_ASSETS = (ROOT.parent / "assets").resolve()
MEDIA = ROOT / "assets" / "media"
BG_DIR = MEDIA / "bg"
PANEL_DIR = MEDIA / "panels"
GRID_DIR = MEDIA / "grids"
SOURCES_PATH = ROOT / "config" / "sources.json"


def ensure_dirs() -> None:
    for d in (BG_DIR, PANEL_DIR, GRID_DIR):
        d.mkdir(parents=True, exist_ok=True)


def run_sync_config() -> None:
    sp.run([sys.executable, str(ROOT / "scripts" / "sync_config.py")], check=True)


# Raw source paths resolve from the parent of this repository. Generated sheets stay under assets/media.
# The source seek is in seconds, while start indexes the output timeline in frames.
def extract_entry(a: dict, resume: bool, style_w: int, style_h: int) -> None:
    kind, i, x, n, w = a["kind"], a["id"], a["start"], a["count"], a["width"]
    rel = Path(a["source"])
    # Resolve against 2026-recap/ root so entries stay "assets/..."
    src_path = (ROOT.parent / rel).resolve()
    assert src_path.is_relative_to(RAW_ASSETS), f"Source outside ../assets/: {src_path}"
    assert src_path.is_file(), f"Missing source file: {src_path}"

    vf = ["settb=1/24,setpts=N" if a["sampling"] == "consecutive" else "fps=24"]
    if a.get("crop"):
        vf.append(a["crop"])

    if kind == "background":
        tw, th = style_w, style_h
        vf += [f"scale={tw}:{th}:force_original_aspect_ratio=increase", f"crop={tw}:{th}", "setsar=1"]
        paths = [BG_DIR / f"bg{t}.jpg" for t in range(x, x + n)]
        args = ["-start_number", str(x), "-frames:v", str(n), "-q:v", "2", str(BG_DIR / "bg%d.jpg")]
    else:
        tw, th = w, w * 9 // 16
        # Keep this layout in sync with the tile lookup in src/travel.js (paintPanel).
        cols = 12
        vf += [
            f"scale={tw}:{th}:force_original_aspect_ratio=increase",
            f"crop={tw}:{th}",
            "setsar=1",
            "format=yuvj444p",
            f"tile={cols}x{math.ceil(n / cols)}:nb_frames={n}",
        ]
        out_dir = GRID_DIR if kind == "grid" else PANEL_DIR
        paths = [out_dir / f"{kind}{i}.jpg"]
        args = ["-frames:v", "1", "-q:v", "3", str(paths[0])]

    if resume and all(f.exists() and f.stat().st_size > 0 for f in paths):
        return

    sp.run(
        [
            "ffmpeg", "-v", "error", "-y",
            "-ss", str(a["seek"]),
            "-threads", "2",
            "-i", str(src_path),
            "-an",
            "-filter_threads", "1",
            "-vf", ",".join(vf),
            "-threads", "2",
            *args,
        ],
        check=True,
    )
    for f in paths:
        if not f.exists():
            raise ValueError(f"Missing expected output {f} for {a}")
        with Image.open(f) as im:
            im.verify()


def main() -> None:
    ensure_dirs()
    plan = json.loads(SOURCES_PATH.read_text(encoding="utf-8"))
    style = json.loads((ROOT / "config" / "style.json").read_text(encoding="utf-8"))

    resume = "--resume" in sys.argv
    w, h = int(style["width"]), int(style["height"])
    with cf.ThreadPoolExecutor(3) as pool:
        futs = [pool.submit(extract_entry, a, resume, w, h) for a in plan]
        for j, fut in enumerate(futs):
            fut.result()
            if j % 50 == 0:
                print(j, flush=True)
    print("Prepared", len(plan), flush=True)

    run_sync_config()


if __name__ == "__main__":
    main()
