"""Build Ascent Pass stems and exports with FFmpeg and ffprobe.

Local audio inputs are omitted. Only mix_preview.wav includes
the score. Use instagram.wav for the music-free publishing mix.
"""
from array import array
import json
import subprocess as sp
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CFG = json.loads((ROOT / "config" / "audio.json").read_text(encoding="utf-8"))


def run(cmd):
    sp.run(cmd, check=True)


# This effect processes interleaved stereo samples at 48 kHz. Changing the output settings alone
# will not retime the sample offsets in this function.
def close_pass(path, tempo):
    """Lower the air and bend it past the listener, keeping the crest at 0.37 / tempo."""
    raw = sp.check_output([
        "ffmpeg", "-v", "error", "-i", str(path), "-af",
        f"rubberband=tempo={tempo / .75}:transients=smooth", "-ac", "2", "-ar", "48000",
        "-f", "f32le", "-"])
    source = array("f", raw)
    output = array("f")
    for n in range(2 * 48000):
        t = n / 48000
        dt = t - .37 / tempo
        # Continuous source position. Its slope falls from .83 to .67 through the pass.
        distance = (dt * dt + .105 ** 2) ** .5
        pos = 48000 * (.75 * t - .08 * (distance - .105))
        if pos < 0 or int(pos) * 2 + 3 >= len(source):
            output.extend((0, 0))
            continue
        frac = pos - int(pos)
        pan = .29 * dt / distance
        for channel, level in enumerate((1-pan, 1+pan)):
            i = 2 * int(pos) + channel
            output.append(level * (source[i] + frac * (source[i+2] - source[i])))
    return output.tobytes()


def main():
    sr = str(CFG["sampleRate"])
    ch = str(CFG["channels"])
    dur = float(CFG["duration"])
    clip_dir = ROOT / CFG["outputs"]["clipDir"]
    clip_dir.mkdir(parents=True, exist_ok=True)

    clip_paths = []
    for line in CFG["lines"]:
        src = (ROOT / line["source"]).resolve()
        if not src.is_file():
            raise FileNotFoundError(f"Missing voice stem: {src}")
        out = clip_dir / f"{line['id']}.wav"
        td = float(line["trimDuration"])
        fi = float(line["fadeIn"])
        fo = float(line["fadeOut"])
        gain = float(line["gain"])
        breath_dip = (
            ",volume='min(1,0.63+max(0,t-0.18)/0.14*0.37)':eval=frame"
            if line["id"] == "02_mark_formula"
            else ""
        )
        af = (
            f"highpass=f=90,equalizer=f=190:t=q:w=1.2:g=-2.5{breath_dip},"
            f"afade=t=in:st=0:d={fi:.3f},"
            f"afade=t=out:st={max(0.0, td - fo):.3f}:d={fo:.3f},"
            f"volume={gain:.3f}"
        )
        run([
            "ffmpeg", "-y", "-v", "error",
            "-ss", f"{float(line['trimStart']):.3f}",
            "-t", f"{td:.3f}",
            "-i", str(src),
            "-af", af,
            "-ar", sr, "-ac", ch, "-c:a", "pcm_s16le",
            str(out),
        ])
        clip_paths.append((line, out))
        print(f"Stem: {out.relative_to(ROOT)}  (@ {line['at']:.2f}s - {line['at'] + td:.2f}s, gain {gain:.2f})")

    # Full-timeline dialogue-only track (zero music)
    dialogue_out = ROOT / CFG["outputs"]["dialogueTrack"]
    dlg_inputs = []
    dlg_parts = []
    dlg_labels = []
    for i, (line, p) in enumerate(clip_paths):
        delay_ms = int(round(float(line["at"]) * 1000))
        dlg_inputs += ["-i", str(p)]
        dlg_parts.append(f"[{i}:a]adelay={delay_ms}|{delay_ms},apad=whole_dur={dur:.6f}[d{i}]")
        dlg_labels.append(f"[d{i}]")
    # Non-overlapping lines are already level-matched. Keep their exact gain and timing.
    dlg_filter = ";".join(dlg_parts) + f";{''.join(dlg_labels)}amix=inputs={len(clip_paths)}:duration=longest:normalize=0[out]"
    run([
        "ffmpeg", "-y", "-v", "error",
        *dlg_inputs,
        "-filter_complex", dlg_filter,
        "-map", "[out]",
        "-t", f"{dur:.6f}",
        "-ar", sr, "-ac", ch, "-c:a", "pcm_s16le",
        str(dialogue_out),
    ])
    print(f"Track (dialogue only): {dialogue_out.relative_to(ROOT)}  ({dur:.3f}s)")

    # Full-timeline ambient SFX track (separated from dialogue.wav & tail.wav)
    ambient_out = None
    amb_cfgs = CFG.get("ambient", [])
    if amb_cfgs:
        amb_dir = ROOT / CFG["outputs"]["ambientDir"]
        amb_dir.mkdir(parents=True, exist_ok=True)
        amb_paths = []
        for amb in amb_cfgs:
            src = (ROOT / amb["source"]).resolve()
            if not src.is_file():
                raise FileNotFoundError(f"Missing ambient stem: {src}")
            out = amb_dir / f"{amb['id']}.wav"
            td = float(amb["trimDuration"])
            fi = float(amb["fadeIn"])
            fo = float(amb["fadeOut"])
            gain = float(amb["gain"])
            af = (
                f"highpass=f=90,"
                f"afade=t=in:st=0:d={fi:.3f}:curve=qsin,"
                f"afade=t=out:st={max(0.0, td - fo):.3f}:d={fo:.3f}:curve=log,"
                f"volume={gain:.3f}"
            )
            run([
                "ffmpeg", "-y", "-v", "error",
                "-ss", f"{float(amb['trimStart']):.3f}",
                "-t", f"{td:.3f}",
                "-i", str(src),
                "-af", af,
                "-ar", sr, "-ac", ch, "-c:a", "pcm_s16le",
                str(out),
            ])
            amb_paths.append((amb, out))
            print(f"Ambient stem: {out.relative_to(ROOT)}  (@ {amb['at']:.2f}s - {amb['at'] + td:.2f}s, gain {gain:.2f})")

        ambient_out = ROOT / CFG["outputs"]["ambientTrack"]
        amb_inputs, amb_parts, amb_labels = [], [], []
        for i, (amb, p) in enumerate(amb_paths):
            delay_ms = int(round(float(amb["at"]) * 1000))
            amb_inputs += ["-i", str(p)]
            amb_parts.append(f"[{i}:a]adelay={delay_ms}|{delay_ms},apad=whole_dur={dur:.6f}[a{i}]")
            amb_labels.append(f"[a{i}]")
        amb_filter = ";".join(amb_parts) + f";{''.join(amb_labels)}amix=inputs={len(amb_paths)}:duration=longest:normalize=0,alimiter=limit=0.95[out]"
        run([
            "ffmpeg", "-y", "-v", "error",
            *amb_inputs,
            "-filter_complex", amb_filter,
            "-map", "[out]",
            "-t", f"{dur:.6f}",
            "-ar", sr, "-ac", ch, "-c:a", "pcm_s16le",
            str(ambient_out),
        ])
        print(f"Track (ambient only): {ambient_out.relative_to(ROOT)}  ({dur:.3f}s)")

    audio = ROOT / "assets/audio"
    es = audio / "es"
    fx = audio / "sfx.wav"
    flutter = audio / "flutter.wav"
    light = audio / "light.wav"
    chime = audio / "chime.wav"
    air = audio / "air.wav"
    drone_airy = es / "drone_airy.wav"
    drone_low = es / "drone_low.wav"
    whoosh_soft = es / "whoosh_soft.wav"
    whoosh_tonal = es / "whoosh_tonal.wav"
    whoosh_dark = es / "whoosh_dark.wav"
    whoosh_wind = es / "whoosh_wind.wav"
    riser_sub = es / "riser_sub.wav"
    bloom_warm = es / "bloom_warm.wav"

    # Helper for stereo balance panning (-1.0 left .. +1.0 right) without collapsing stereo width.
    def pan_filter(pan: float) -> str:
        l_gain = min(1.0, 1.0 - pan * 0.48)
        r_gain = min(1.0, 1.0 + pan * 0.48)
        return f"pan=stereo|c0={l_gain:.3f}*c0|c1={r_gain:.3f}*c1"

    layers = []
    sr_i = int(sr)

    def cue_sec(src, start_sec, filters):
        start = max(0, round(start_sec * sr_i))
        layers.append(f"[{src}:a]{filters},aresample={sr},adelay={start}S:all=1[c{len(layers)}]")

    # Frame cues share the 24 fps picture edit. cue_sec takes seconds instead.
    def cue(src, frame, filters):
        cue_sec(src, frame / 24.0, filters)

    # --- PHASE 1 + TRANSITION + ATLAS: Sculpted Epidemic Sound cinema bed & foley ---
    # Indices: 0=flutter, 1=light, 2=chime, 3=air(unused), 4=drone_airy, 5=drone_low,
    #          6=whoosh_soft, 7=whoosh_tonal, 8=whoosh_dark, 9=whoosh_wind, 10=riser_sub, 11=bloom_warm

    # 1. Clean warm space bed (0.0 -> 34.8s; HP 58Hz / LP 165Hz avoids muddying the score or ocean)
    cue_sec(5, 0.0,
        "atrim=start=6.0:duration=35.0,asetpts=PTS-STARTPTS,"
        "highpass=f=58,lowpass=f=165,volume=-16.5dB,"
        "volume='1-0.42*(between(t,6.1,10.5)+between(t,15.3,20.2)+between(t,22.1,26.5))':eval=frame,"
        "afade=t=in:st=0:d=1.2:curve=qsin,afade=t=out:st=32.0:d=3.0:curve=log")

    # 2. Living airy upper atmosphere bed (0.0 -> 34.8s, fills vacuum in music-free mix without harshness)
    cue_sec(4, 0.0,
        "atrim=start=4.0:duration=34.8,asetpts=PTS-STARTPTS,"
        "highpass=f=180,lowpass=f=3200,volume=-14.5dB,"
        "volume='(0.75+0.35*min(1,t/24))*(1-0.45*(between(t,6.1,10.5)+between(t,15.3,20.2)+between(t,22.1,26.5)))':eval=frame,"
        "afade=t=in:st=0:d=1.4:curve=qsin,afade=t=out:st=31.6:d=3.2:curve=log")

    # 3. Subtle Atlas gravity bloom (36.6 -> 41.2s ONLY, clears completely before the open ocean tail)
    cue_sec(5, 36.6,
        "atrim=start=24.0:duration=4.8,asetpts=PTS-STARTPTS,"
        "highpass=f=55,lowpass=f=150,volume=-22.5dB,"
        "afade=t=in:st=0:d=1.2:curve=qsin,afade=t=out:st=2.0:d=2.8:curve=log")

    # 4. Seven varied, sculpted silky whooshes aligned by measured RMS crest to waypoint exits.
    #    Beat 2 pulled down to clear Dave's entrance at 6.35s; wider stereo sweeps & distinct EQ.
    whoosh_plan = [
        # (src_idx, end_frame, crest_s, dur_s, rate, hp, lp, gain_db, pan)
        (6,  74, 0.72, 2.20, 48000,  75, 3400,  -4.0, -0.42),  # Beat 1: soft intimate air open (left)
        (9, 152, 0.44, 2.00, 45600, 120, 2900, -19.0,  0.40),  # Beat 2: gentle wind tucked behind Dave
        (8, 244, 1.14, 2.60, 50400,  68, 2100, -16.5, -0.32),  # Beat 3: tighter dark pass (left)
        (7, 344, 1.50, 2.90, 46000, 130, 4000, -15.5,  0.38),  # Beat 4: silky tonal lift (right)
        (6, 430, 0.72, 2.40, 41500,  80, 2500,  -6.5, -0.36),  # Beat 5: reflective slowed breath
        (9, 526, 0.44, 2.25, 43200,  95, 2400, -15.5,  0.38),  # Beat 6: grounded wind toward Robert
        (8, 633, 1.14, 3.20, 42200,  58, 2200, -14.5,  0.00),  # Beat 7: deep centered sweep into reel-in
    ]
    for src_idx, end_f, crest_s, clip_dur, rate, hp, lp, gain_db, pan in whoosh_plan:
        tempo = rate / 48000.0
        eff_crest = crest_s / tempo
        eff_dur = clip_dur / tempo
        start_s = max(0.0, (end_f - 3) / 24.0 - eff_crest)
        cue_sec(src_idx, start_s,
            f"aresample={sr},atrim=start=0:duration={clip_dur:.3f},asetpts=PTS-STARTPTS,"
            f"asetrate={rate},highpass=f={hp},lowpass=f={lp},"
            f"{pan_filter(pan)},volume={gain_db:.1f}dB,"
            f"afade=t=in:st=0:d=0.22:curve=qsin,afade=t=out:st={max(0.25, eff_dur - 0.85):.3f}:d=0.85:curve=qsin")

    # 5. Restrained harmonic anchor pings on beats 1, 4, 6 only (breaks the 7x repetitive shimmer loop)
    for frame, offset, semitones, gain, pan in [
        (10, .44, -5, -1, -0.15),
        (274, .44, -2, -2, 0.18),
        (458, .44, 0, -2, -0.14),
    ]:
        pitch = 2 ** (semitones / 12)
        cue(1, frame - 6,
            f"atrim=start={offset}:duration=1.95,asetpts=PTS-STARTPTS,"
            f"asetrate={round(48000*pitch)},highpass=f=720,lowpass=f=7800,"
            f"{pan_filter(pan)},volume={gain}dB,"
            "afade=t=in:d=0.35:curve=qsin,afade=t=out:st=0.48:d=1.20:curve=qsin")

    # 6. Beat 7 ("I found pieces of myself.") — warm low-passed golden bloom instead of tinkly chime
    cue(11, 540,
        "atrim=start=0.25:duration=4.60,asetpts=PTS-STARTPTS,"
        "highpass=f=180,lowpass=f=2400,volume=-11.5dB,"
        "afade=t=in:st=0:d=0.75:curve=qsin,afade=t=out:st=2.20:d=2.40:curve=qsin")

    # 7. Grounded silver-thread reel-in riser (measured crest 2.74s lands dead-on f671 -> Phase 2 entry!)
    cue_sec(10, 671 / 24.0 - 2.74,
        "atrim=start=0:duration=4.80,asetpts=PTS-STARTPTS,"
        "highpass=f=38,lowpass=f=1500,volume=-9.5dB,"
        "afade=t=in:st=0:d=0.45:curve=qsin,afade=t=out:st=3.10:d=1.70:curve=qsin")

    # --- PHASE 2 (f674..839): Kept 100% intact (ascending ceramic chimes + flutter + bloom) ---
    # Use different fragments of the flutter so the cluster blends into a single texture.
    titles = json.loads((ROOT / "config/text.json").read_text(encoding="utf8"))["titles"]
    for i, (frame, *_) in enumerate(titles[:38]):
        rate = [48500, 55500, 51800, 59200, 54000][i % 5]
        offset = [.54, .75, .88, .66][i % 4]
        gain = 3 if i < 7 or i > 31 else 0
        cue(0, frame-1, f"atrim=start={offset}:duration=0.29,asetpts=PTS-STARTPTS,"
            f"asetrate={rate},highpass=f=950,lowpass=f=9200,volume={gain}dB,"
            "afade=t=in:d=0.05,afade=t=out:st=0.10:d=0.13")
    cue(1, 687, "atrim=start=1.42,asetpts=PTS-STARTPTS,asetrate=43500,highpass=f=580,"
        "lowpass=f=11500,volume=9dB,afade=t=in:d=1.18,afade=t=out:st=3.1:d=2.3")
    # Each start in overlay.js triggers a dot pulse. Raise the same soft ceramic
    # strike by seven semitones across the whole orbit, shortening crowded tails.
    for i, (frame, *_) in enumerate(titles):
        progress = i / (len(titles) - 1)
        rate = round(48000 * 0.76 * 2 ** (7 * progress / 12))
        gap = (titles[i+1][0] - frame) / 24 if i+1 < len(titles) else 0.48
        tail = min(.62, .13 + gap * 1.3)
        gain = (4.0 if gap >= .16 else 1.5) + 2.4 * progress
        if i == len(titles) - 1:
            gain = -2.0
        cue(2, frame, "atrim=start=0.085:duration=1,asetpts=PTS-STARTPTS,"
            f"asetrate={rate},lowpass=f=5400,equalizer=f=3600:t=q:w=1.3:g=3.2,volume={gain:.1f}dB,"
            f"afade=t=in:d=0.006,afade=t=out:st=0.05:d={tail:.4f}")

    labels = "".join(f"[c{i}]" for i in range(len(layers)))
    # Carve 140Hz low-mid mud on the SFX bus so impacts & beds stay punchy under the score.
    layers.append(f"{labels}amix=inputs={len(layers)}:normalize=0,apad=whole_dur={dur:.6f},"
                  "highpass=f=52,equalizer=f=145:t=q:w=1.0:g=-3.5,asplit=2[dry][room]")
    layers.append("[room]highpass=f=420,lowpass=f=6900,"
                  "aecho=0.08:0.8:47|83|139|213|321|467|603:0.22|0.18|0.15|0.13|0.09|0.06|0.035,"
                  "adelay=0|17[wet]")
    layers.append(f"[dry][wet]amix=inputs=2:normalize=0:duration=first,atrim=duration={dur:.6f},"
                  "alimiter=limit=0.79:level=false:latency=true[out]")
    sp.run([
        "ffmpeg", "-v", "error", "-y",
        "-i", str(flutter), "-i", str(light), "-i", str(chime),
        "-f", "f32le", "-ar", "48000", "-ac", "2", "-i", "pipe:0",
        "-i", str(drone_airy), "-i", str(drone_low),
        "-i", str(whoosh_soft), "-i", str(whoosh_tonal),
        "-i", str(whoosh_dark), "-i", str(whoosh_wind),
        "-i", str(riser_sub), "-i", str(bloom_warm),
        "-filter_complex", ";".join(layers), "-map", "[out]", "-c:a", "pcm_s24le", str(fx),
    ], input=close_pass(air, 0.54), check=True)
    frames = int(sp.check_output(['ffprobe', '-v', 'error', '-show_entries', 'stream=duration_ts',
                                  '-of', 'csv=p=0', str(fx)]))
    if abs(frames - round(dur * sr_i)) > 1:
        raise RuntimeError('Incomplete SFX stem')

    # Combined voice (with tiny dark memory-space early reflections for cohesion) + ending coast ambient
    dialogue_amb_out = audio / "dialogue_ambient.wav"
    if ambient_out:
        run([
            "ffmpeg", "-y", "-v", "error",
            "-i", str(dialogue_out), "-i", str(ambient_out),
            "-filter_complex",
            "[0:a]asplit=2[vd][vr];"
            "[vr]highpass=f=360,lowpass=f=3400,aecho=0.8:0.65:29|57|97:0.19|0.12|0.07,volume=0.14[vw];"
            "[vd][vw][1:a]amix=inputs=3:duration=first:normalize=0,alimiter=limit=0.95:level=false:latency=true",
            "-t", f"{dur:.6f}", "-ar", sr, "-ac", ch, "-c:a", "pcm_s24le",
            str(dialogue_amb_out),
        ])
    else:
        run(["ffmpeg", "-y", "-v", "error", "-i", str(dialogue_out), "-c:a", "pcm_s24le", str(dialogue_amb_out)])
    print(f"Track (dialogue + ambient): {dialogue_amb_out.relative_to(ROOT)}  ({dur:.3f}s)")

    social = audio / "instagram.wav"
    stems = [dialogue_amb_out, fx]
    inputs = [arg for path in stems for arg in ("-i", str(path))]
    run(["ffmpeg", "-y", "-v", "error", *inputs, "-filter_complex",
         f"amix=inputs={len(stems)}:normalize=0,alimiter=limit=0.81:level=false:latency=true",
         "-c:a", "pcm_s24le", str(social)])

    # Optional ducked music + dialogue + ambient audition mix (leaves tail.wav untouched)
    # The music-free mix is already complete here. Score trimming, EQ and ducking below affect
    # mix_preview.wav only. The browser preview in index.html references the raw score.
    music_cfg = CFG["music"]
    music_path = ROOT / music_cfg["path"]
    if not music_path.is_file():
        print(f"Skipping mix_preview.wav (missing {music_path})")
        return

    mix_out = ROOT / CFG["outputs"]["mixPreview"]
    depth = float(music_cfg["duckDepth"])
    trim_start = float(music_cfg.get("trimStart", 0.0))
    trim_af = f"atrim=start={trim_start:.4f},asetpts=PTS-STARTPTS," if trim_start > 0 else ""
    terms = [
        f"between(t,{w['start']:.2f},{w['end']:.2f})*min(1,(t-{w['start']:.2f})/{w['attack']:.2f})*min(1,({w['end']:.2f}-t)/{w['release']:.2f})"
        for w in music_cfg["duckWindows"]
    ]
    duck_expr = f"1-{depth:.2f}*({'+'.join(terms)})"
    mix_inputs = ["-i", str(music_path), "-i", str(social)]
    mix_filter = (
        f"[0:a]{trim_af}apad=whole_dur={dur:.6f},"
        "equalizer=f=1850:t=q:w=0.85:g=-3.0:enable='between(t,6.15,10.45)+between(t,15.40,20.20)+between(t,22.15,26.45)',"
        "equalizer=f=3600:t=q:w=1.1:g=-3.8:enable='between(t,28.0,34.8)',"
        "equalizer=f=4600:t=q:w=1.2:g=-2.2:enable='between(t,31.4,34.8)',"
        f"volume='0.76*({duck_expr})':eval=frame[bg];"
        "[bg][1:a]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.81:level=false:latency=true[out]"
    )
    label = "ducked music + dialogue + ambient + SFX"
    run([
        "ffmpeg", "-y", "-v", "error",
        *mix_inputs,
        "-filter_complex", mix_filter,
        "-map", "[out]",
        "-t", f"{dur:.6f}",
        "-ar", sr, "-ac", ch, "-c:a", "pcm_s16le",
        str(mix_out),
    ])
    print(f"Preview mix ({label}): {mix_out.relative_to(ROOT)}  ({dur:.3f}s)")


if __name__ == "__main__":
    main()
