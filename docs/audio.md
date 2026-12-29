# From picture frames to audio samples

The original timeline uses stereo audio at 48,000 Hz and picture at 24 fps. Each frame spans exactly 2,000 samples per channel. A full-length WAV therefore holds 2,158,000 samples per channel. The score ends earlier than the picture.

## Follow a gallery cue

The first entry in [text.json](../config/text.json) lands at frame 674. [build_audio.py](../scripts/build_audio.py) loops over the first 38 titles and starts a short flutter at `frame - 1`. For the first card, `cue` converts frame 673 to seconds and `cue_sec` rounds that time to sample 1,346,000. The script varies source offset, rate and gain across cards.

Editing a title frame affects the card, the orbit and this cue. Regenerate both the browser configuration and the audio when retiming titles.

## Follow the signal

1. [audio.json](../config/audio.json) defines four dialogue clips, a coastal ambience cue and the music settings. The builder creates individual clips and aligns them on full-length tracks.
2. Effects use separate inputs. `close_pass` interpolates interleaved stereo samples to bend playback speed and pan a passing sound. Other cues use FFmpeg filters for pitch, tone, timing and balance.
3. The dialogue and atmosphere combine in `dialogue_ambient.wav`. Mixing in `sfx.wav` and limiting the result creates `instagram.wav`, the music-free master.
4. The score branch trims 50 ms from the head, pads the score, applies timed EQ and ducks the music around dialogue. The final mix is `mix_preview.wav`. The script skips building it when the score is missing.

## What the encoder selects

| `--audio` | Input to [encodeMp4](../scripts/render.mjs) |
| --- | --- |
| `mix` | Processed `mix_preview.wav`, the default |
| `instagram` | Music-free mix with effects |
| `dialogue` | Dialogue stem |
| `music` | Raw `tail.wav` |
| `multi` | Separate dialogue, optional ambient and raw score tracks. No separate SFX stream |
| `none` | No audio stream |

[The HTML preview](../index.html) schedules individual clips and the raw score. Its balance and score alignment can differ from the final mix. When checking synchronization, compare the selected export against the corresponding WAV. The legacy [video verifier](../scripts/verify.py) uses the raw score as its reference.
