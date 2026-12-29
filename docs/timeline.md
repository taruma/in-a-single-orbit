# Reading the edit by frame

The master is 1920 × 1080 at 24 fps. Frame numbers below are zero-based and ranges include both ends. Times are rounded to hundredths of a second. Divide a frame by 24 for its start time. The last frame starts at 44.92 s and ends at 44.958333 s.

| Frames | Start | Picture and implementation |
| --- | --- | --- |
| 0–176 | 0.00 s | Opening flight. Trace `pose` and the projected panels in [travel.js](../src/travel.js). |
| 177–251 | 7.38 s | The background cut rhythm accelerates. Compare `kind: background` records by `start` in [sources.json](../config/sources.json). |
| 252–371 | 10.50 s | Rapid montage. The camera continues across background changes. |
| 372–502 | 15.50 s | Another movement begins. Compare the second dialogue cue in [audio.json](../config/audio.json). |
| 503–673 | 20.96 s | The flight converges. The first constellation dot appears during the thread movement. |
| 674–838 | 28.08 s | Gallery. The first 38 titles introduce cards and orbital points. See [text.json](../config/text.json). |
| 839–886 | 34.96 s | *Incompleteness* gets the final title slot. The coast remains visible behind the constellation. |
| 887–1078 | 36.96 s | [Atlas](../src/atlas.js) takes over, fades the remaining plate and resolves the ending credit. |

## Inspect the seams

- **600–683** · [Overlay](../src/overlay.js) begins drawing the constellation at 600. The first dot follows `waypoint23` until 672. Its absorption pulse runs from 667 through 683 and peaks at 671.
- **670 / 672 / 674** · Grid loading becomes eligible at 670. Normal travel drawing switches to `galleryOnly` at 672. The first title lands at 674. Moving a cut requires checking all three clocks.
- **838 / 839** · The gallery lift ends and the special final title arrives. Its index is 38. The regular grid assignment explicitly skips that index.
- **886 / 887** · The final overlay orbit becomes the starting geometry of Atlas. The 213 elapsed frames come from 887 minus 674.
- **924 / 925** · Frame 924 is the last available background. Atlas has reached local frame 37, where plate opacity reaches zero. The orbital ending continues without another plate.

For a seek near a cut, compare consecutive integer frames. HTML track start times and the rounded time shown by a player can differ from the frame where `paintFrame` changes branches.
