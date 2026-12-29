"""Verify master50 self-containment, asset integrity, and rendered MP4 specs/audio sync.

Usage:
  python scripts/verify.py                              # Verify assets + renders/in-a-single-orbit.mp4
  python scripts/verify.py --assets-only                # Verify config & assets only
  python scripts/verify.py --video path/to/video.mp4    # Verify specific render
"""
from __future__ import annotations

import csv
import json
import os
import re
import subprocess as sp
import sys
from array import array
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW_ASSETS = (ROOT.parent / "assets").resolve()


def load_scenes(rel_mp4: str) -> list[tuple[int, float, float]]:
    """Load PySceneDetect *-Scenes.csv next to a raw MP4, if present."""
    mp4 = ROOT.parent / rel_mp4
    csv_path = mp4.with_name(mp4.stem + "-Scenes.csv")
    if not csv_path.is_file():
        return []
    lines = csv_path.read_text(encoding="utf-8").splitlines()
    start_idx = next((i for i, ln in enumerate(lines) if ln.startswith("Scene Number")), None)
    if start_idx is None:
        return []
    return [
        (int(r["Scene Number"]), float(r["Start Time (seconds)"]), float(r["End Time (seconds)"]))
        for r in csv.DictReader(lines[start_idx:])
    ]


def canonical_film(src_path: str) -> str:
    """Group alternate versions by title regardless of their parent directory."""
    return Path(src_path).stem.strip().upper()


def pcm_mono_2k(file: Path) -> array:
    return array(
        "h",
        sp.check_output(
            ["ffmpeg", "-loglevel", "error", "-i", str(file), "-vn", "-ac", "1", "-ar", "2000", "-f", "s16le", "-"]
        ),
    )


def correlation(a: array, b: array) -> float:
    n = min(len(a), len(b))
    ax, bx = a[:n], b[:n]
    dot = sum(x * y for x, y in zip(ax, bx))
    na = sum(x * x for x in ax) ** 0.5
    nb = sum(y * y for y in bx) ** 0.5
    return round(dot / (na * nb), 5) if na and nb else 0.0


# These checks require the original media library and prepared files, which the source release omits.
def verify_assets() -> None:
    plan = json.loads((ROOT / "config" / "sources.json").read_text(encoding="utf-8"))
    style = json.loads((ROOT / "config" / "style.json").read_text(encoding="utf-8"))
    text = json.loads((ROOT / "config" / "text.json").read_text(encoding="utf-8"))

    # 1. Source references must resolve strictly inside ../assets/
    for r in plan:
        src = (ROOT.parent / r["source"]).resolve()
        assert src.is_file(), f"Missing raw asset: {src}"
        assert src.is_relative_to(RAW_ASSETS), f"Source escapes ../assets/: {src}"

    # 2. Structural timeline invariants
    bg_frames = sorted(f for r in plan if r["kind"] == "background" for f in range(r["start"], r["start"] + r["count"]))
    assert bg_frames == list(range(925)), f"Background frame coverage mismatch: {len(bg_frames)}"
    grids = [r for r in plan if r["kind"] == "grid"]
    panels = [r for r in plan if r["kind"] == "panel"]
    assert len(grids) == 39 and len({r["source"] for r in grids}) == 39, "Expected 39 unique grid sources"
    assert len(text["titles"]) == 39

    # 2b. Phase 1 panel collision & invariant checks (prevents simultaneous duplicate clips & seek reuse)
    for p in panels:
        assert "INCOMPLETENESS" not in p["source"].upper(), f"Forbidden INCOMPLETENESS in Phase 1 panel p{p['id']}"
    for i in range(len(panels)):
        for j in range(i + 1, len(panels)):
            a, b = panels[i], panels[j]
            if canonical_film(a["source"]) == canonical_film(b["source"]):
                lo = max(a["start"], b["start"])
                hi = min(a["start"] + a["count"] - 1, b["start"] + b["count"] - 1)
                assert lo > hi, (
                    f"Simultaneous Phase 1 duplicate: p{a['id']} & p{b['id']} overlap f{lo}-{hi} ({canonical_film(a['source'])})"
                )
                a_end = a["seek"] + a["count"] / 24.0
                b_end = b["seek"] + b["count"] / 24.0
                assert not (a["seek"] < b_end and b["seek"] < a_end), (
                    f"Phase 1 seek overlap: p{a['id']} ({a['seek']:.2f}-{a_end:.2f}s) vs "
                    f"p{b['id']} ({b['seek']:.2f}-{b_end:.2f}s) ({canonical_film(a['source'])})"
                )

    # 2c. Informational PySceneDetect shared-scene report (continuous single-shot films naturally share scene #1)
    scene_cache: dict[str, list[tuple[int, float, float]]] = {}
    shared_scenes: list[str] = []
    for i in range(len(panels)):
        for j in range(i + 1, len(panels)):
            a, b = panels[i], panels[j]
            if a["source"] != b["source"]:
                continue
            sc = scene_cache.setdefault(a["source"], load_scenes(a["source"]))
            if not sc:
                continue
            sa = {s[0] for s in sc if s[2] > a["seek"] and s[1] < a["seek"] + a["count"] / 24.0}
            sb = {s[0] for s in sc if s[2] > b["seek"] and s[1] < b["seek"] + b["count"] / 24.0}
            common = sorted(sa & sb)
            if common:
                shared_scenes.append(f"p{a['id']}&p{b['id']}:{os.path.basename(a['source'])}{common}")
    if shared_scenes:
        print(f"Note: {len(shared_scenes)} non-simultaneous pair(s) share a PySceneDetect scene # (long-take/single-shot clips):")
        for item in shared_scenes:
            print(f"  - {item}")

    # 3. Generated media existence & orphan check
    expected_bg = {f"bg{f}.jpg" for f in range(925)}
    actual_bg = {p.name for p in (ROOT / "assets" / "media" / "bg").glob("*.jpg")}
    assert expected_bg == actual_bg, f"BG mismatch: missing={len(expected_bg-actual_bg)}, extra={len(actual_bg-expected_bg)}"

    expected_panels = {f"panel{r['id']}.jpg" for r in panels}
    actual_panels = {p.name for p in (ROOT / "assets" / "media" / "panels").glob("*.jpg")}
    assert expected_panels == actual_panels, (
        f"Panels mismatch: missing={len(expected_panels-actual_panels)}, extra={len(actual_panels-expected_panels)}"
    )

    expected_grids = {f"grid{r['id']}.jpg" for r in grids}
    actual_grids = {p.name for p in (ROOT / "assets" / "media" / "grids").glob("*.jpg")}
    assert expected_grids == actual_grids, (
        f"Grids mismatch: missing={len(expected_grids-actual_grids)}, extra={len(actual_grids-expected_grids)}"
    )

    # 4. Static self-contained dependencies
    for rel in [
        "assets/audio/tail.wav",
        "assets/vendor/gsap.min.js",
        "assets/fonts/BASKVILL.TTF",
        "assets/fonts/segoeui.ttf",
        "assets/universes/map.js",
        "config/bundle.js",
    ]:
        assert (ROOT / rel).is_file(), f"Missing self-contained asset: {rel}"

    # 5. Ensure no code references legacy sibling folders (strip comments first)
    for rel in [
        "index.html",
        "src/loader.js",
        "src/travel.js",
        "src/lighting-gl.js",
        "src/lighting-cpu.js",
        "src/overlay.js",
        "src/atlas.js",
        "src/app.js",
    ]:
        txt = (ROOT / rel).read_text(encoding="utf-8")
        txt = re.sub(r"/\*.*?\*/", "", txt, flags=re.S)
        txt = re.sub(r"<!--.*?-->", "", txt, flags=re.S)
        txt = re.sub(r"(?m)^\s*//.*$", "", txt)
        for bad in ("master49", "prototype/", "review/", "Spatial-V"):
            assert bad not in txt, f"Forbidden legacy reference {bad!r} in {rel}"

    print(
        f"Assets OK: {len(plan)} selections from {len({r['source'] for r in plan})} raw assets | "
        f"925 bg, {len(panels)} panels, {len(grids)} grids | zero orphans | self-contained"
    )
    print(f"Target spec: {style['width']}x{style['height']} @ {style['fps']}fps, {style['totalFrames']} frames")


# Legacy score-only check. The duration and correlation assertions assume the 38.537 s raw score.
# They reject the published edit's 44.958 s full mix even when the video stream matches.
def verify_video(video_path: Path, expect_size: tuple[int, int] | None = None) -> None:
    style = json.loads((ROOT / "config" / "style.json").read_text(encoding="utf-8"))
    assert video_path.is_file() and video_path.stat().st_size > 0, f"Missing or empty video: {video_path}"

    info = json.loads(sp.check_output(["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(video_path)]))
    v_stream = next(s for s in info["streams"] if s["codec_type"] == "video")
    a_stream = next(s for s in info["streams"] if s["codec_type"] == "audio")

    ew, eh = expect_size if expect_size else (style["width"], style["height"])
    got = (v_stream["nb_frames"], v_stream["r_frame_rate"], v_stream["width"], v_stream["height"])
    exp = (str(style["totalFrames"]), f"{style['fps']}/1", ew, eh)
    assert got == exp, f"Video stream mismatch: got {got}, expected {exp}"
    assert abs(float(a_stream["duration"]) - 38.537) < 0.08, f"Unexpected audio duration: {a_stream['duration']}"

    corr = correlation(pcm_mono_2k(ROOT / "assets" / "audio" / "tail.wav"), pcm_mono_2k(video_path))
    assert corr > 0.99, f"Audio correlation too low: {corr}"
    print(f"Video OK: {video_path.name} ({video_path.stat().st_size / 1e6:.1f} MB) | {got} | Audio corr {corr}")


def main() -> None:
    verify_assets()
    if "--assets-only" in sys.argv:
        return
    if "--video" in sys.argv:
        idx = sys.argv.index("--video")
        video = Path(sys.argv[idx + 1])
    else:
        video = ROOT / "renders" / "in-a-single-orbit.mp4"
    expect_size = None
    if "--expect-size" in sys.argv:
        raw_sz = sys.argv[sys.argv.index("--expect-size") + 1]
        pw, ph = raw_sz.lower().split("x")
        expect_size = (int(pw), int(ph))
    verify_video(video, expect_size)
    print("All checks passed")


if __name__ == "__main__":
    main()
