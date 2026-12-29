"""Compare master50 (HyperFrames snapshots or rendered MP4) against a local 1280x720 reference at .local/reference.mp4.

Usage:
  python scripts/parity.py --cache
  python scripts/parity.py --snapshots
  python scripts/parity.py --video renders/in-a-single-orbit.mp4
"""
from __future__ import annotations

import math
import subprocess as sp
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageStat

ROOT = Path(__file__).resolve().parent.parent
REFERENCE = ROOT / ".local" / "reference.mp4"
SCRATCH = ROOT / ".local" / "parity"
KEYFRAMES = [0, 100, 350, 600, 674, 750, 806, 839, 887, 950, 1050]


# Raw RGB carries no dimensions. The reference and compared video must both decode at 1280 x 720.
def decode_frame(video: Path, frame: int) -> Image.Image:
    raw = sp.check_output(
        [
            "ffmpeg", "-loglevel", "error", "-i", str(video),
            "-vf", f"select=eq(n\\,{frame})", "-frames:v", "1",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
        ]
    )
    return Image.frombytes("RGB", (1280, 720), raw)


def mae_psnr(a: Image.Image, b: Image.Image) -> tuple[float, float]:
    diff = ImageChops.difference(a.convert("RGB"), b.convert("RGB"))
    st = ImageStat.Stat(diff)
    mae = sum(st.mean) / 3.0
    mse = sum(x * x for x in st.rms) / 3.0
    psnr = 99.99 if mse == 0 else 10.0 * math.log10((255.0 * 255.0) / mse)
    return mae, psnr


def find_snapshot_for_frame(snap_dir: Path, frame: int) -> Path:
    t = frame / 24.0
    candidates = sorted(snap_dir.glob("*.png"))
    if not candidates:
        raise FileNotFoundError(f"No PNG snapshots found in {snap_dir}")
    # Match by timestamp embedded in filename (e.g. frame-000.png or t_4.167s.png)
    import re
    best = None
    best_dist = 1e9
    for p in candidates:
        nums = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", p.stem)]
        if not nums:
            continue
        # HyperFrames names snapshots like snapshot_0000_0.00s.png or 4.17s.png; try last float as seconds
        cand_t = nums[-1]
        if cand_t > 50:  # likely integer frame index
            cand_t = cand_t / 24.0
        dist = abs(cand_t - t)
        if dist < best_dist:
            best_dist = dist
            best = p
    if best is None or best_dist > 0.15:
        raise FileNotFoundError(f"No snapshot close to frame {frame} ({t:.3f}s) in {snap_dir}; files={[p.name for p in candidates]}")
    return best


def main() -> None:
    use_cache = "--cache" in sys.argv
    use_snapshots = "--snapshots" in sys.argv
    video_path = None
    if "--video" in sys.argv:
        video_path = Path(sys.argv[sys.argv.index("--video") + 1])
        if not video_path.is_absolute():
            video_path = ROOT / video_path

    cache_dir = ROOT / "assets" / "cache"
    snap_dir = ROOT / ".hyperframes" / "artifacts" / "snapshots"
    if use_cache:
        print(f"Using cached frames from: {cache_dir}")
    elif use_snapshots:
        # Pick the most recent snapshot run folder if nested.
        if not list(snap_dir.glob("*.png")):
            subs = sorted([d for d in snap_dir.iterdir() if d.is_dir()], key=lambda d: d.stat().st_mtime, reverse=True)
            if subs:
                snap_dir = subs[0]
        print(f"Using snapshots from: {snap_dir}")
    else:
        assert video_path and video_path.is_file(), f"Video not found: {video_path}"
        print(f"Comparing video: {video_path}")

    SCRATCH.mkdir(parents=True, exist_ok=True)
    tw, th = 426, 240
    sheet = Image.new("RGB", (tw * 2, th * len(KEYFRAMES)), (8, 12, 20))
    draw = ImageDraw.Draw(sheet)

    maes = []
    for idx, f in enumerate(KEYFRAMES):
        reference = decode_frame(REFERENCE, f)
        if use_cache:
            cp = cache_dir / f"layer{f}.jpg"
            assert cp.is_file(), f"Missing cached frame: {cp}"
            im50 = Image.open(cp).convert("RGB")
            label50 = f"V50 cache f{f}"
        elif use_snapshots:
            sp_path = find_snapshot_for_frame(snap_dir, f)
            im50 = Image.open(sp_path).convert("RGB").resize((1280, 720), Image.Resampling.LANCZOS)
            label50 = f"V50 f{f} ({sp_path.name})"
        else:
            im50 = decode_frame(video_path, f)
            label50 = f"V50 f{f}"

        mae, psnr = mae_psnr(reference, im50)
        maes.append((f, mae, psnr))
        print(f"  f={f:>4} ({f/24:>6.2f}s): MAE={mae:5.2f}/255  PSNR={psnr:5.2f} dB")

        y = idx * th
        sheet.paste(reference.resize((tw, th), Image.Resampling.LANCZOS), (0, y))
        sheet.paste(im50.resize((tw, th), Image.Resampling.LANCZOS), (tw, y))
        draw.rectangle((4, y + 4, 210, y + 24), fill=(0, 0, 0))
        draw.text((8, y + 8), f"Ref f{f} ({f/24:.2f}s)", fill=(255, 235, 190))
        draw.rectangle((tw + 4, y + 4, tw + 260, y + 24), fill=(0, 0, 0))
        draw.text((tw + 8, y + 8), f"{label50} MAE={mae:.2f}", fill=(180, 230, 255))

    out = SCRATCH / ("parity_cache.jpg" if use_cache else ("parity_snaps.jpg" if use_snapshots else "parity.jpg"))
    sheet.save(out, quality=92)
    avg_mae = sum(m for _, m, _ in maes) / len(maes)
    max_f, max_mae, _ = max(maes, key=lambda x: x[1])
    print(f"Summary: avg MAE={avg_mae:.2f}/255 | worst f={max_f} MAE={max_mae:.2f}/255")
    print(f"Saved side-by-side sheet: {out}")


if __name__ == "__main__":
    main()
