# Master50 production notes

`Master50` names the production revision. `in-a-single-orbit` is the public export filename prefix and `recap-2026` identifies the browser composition. These names refer to the same edit.

## Why the code looks this way

- **Editorial timing lives in multiple places.** The shot list controls media, title frames drive picture and sound, and fixed thresholds control camera and light. The [timeline](timeline.md) identifies where they overlap.
- **The HTML closes over generated data.** Loading a script with the configuration avoids waiting for multiple JSON fetches during timeline registration. The source snapshot omits that generated script.
- **The flight trades storage for seekability.** Tile sheets let a worker request a specific panel frame through a canvas crop. The loader limits how many sheets stay resident.
- **Preview and delivery have different budgets.** The preview starts with lighting off. The exporter can spend longer on each frame and spread capture across browsers. The original worker warm-up addresses a first-frame typography glitch.
- **The ending is planned before playback.** The initial planning draw makes the same route table available whether playback starts at zero or at the last second.

The public copy removes local workstation paths, an earlier cache bootstrap, private metadata and alternate music experiments. Comments mentioning Master49 describe earlier implementations. No Master49 checkout is required to inspect the code.

## Source checks

Run this from the repository root with Python 3. It reads the manifests without importing production scripts or writing files.

```python
import json
from collections import Counter
from pathlib import Path

def config(name):
    return json.loads(Path("config", name + ".json").read_text(encoding="utf-8"))

rows = config("sources")
style = config("style")
assert Counter(r["kind"] for r in rows) == {"background": 96, "panel": 125, "grid": 39}
assert len({r["source"] for r in rows}) == 83
frames = [f for r in rows if r["kind"] == "background"
          for f in range(r["start"], r["start"] + r["count"])]
assert sorted(frames) == list(range(925))
assert sorted(r["id"] for r in rows if r["kind"] == "grid") == list(range(39))
assert len(config("text")["titles"]) == 39
assert style["totalFrames"] * config("audio")["sampleRate"] / style["fps"] == 2158000
print("Original edit structure confirmed")
```

For a JavaScript syntax check, run `node --check scripts/render.mjs` or substitute a browser module path. These checks establish structure and syntax only.

## Limits of the production checks

[verify.py](../scripts/verify.py) checks local files even in assets-only mode. Its full video check expects a 38.537-second audio stream highly correlated with the raw score. A correct 44.958-second full mix will fail that check. The shared-scene report is informational.

[parity.py](../scripts/parity.py) compares selected frames with a local reference. For a new edit, choose reference frames around your own cuts and compare like resolutions, fonts and lighting backends. Avoid treating a cached image as evidence of the current code until you have checked which inputs produced it.
