# Into the Canvas · launch film

The 45-second edit spans 72 beats at 96 bpm. Three.js r187 renders the depth-mapped painting, cube panorama, Trenton painting and the project's world reveal. Canvas adds the spot, title mask, type, grain and light streaks. Both aspect ratios use the same camera pass and separate type layouts. An original stereo score follows the same beat map.

## Local build

Run from the worktree root on the production machine. The build uses the app's Playwright, Chromium, Three.js and Fontsource packages, Python with NumPy and SciPy, ffmpeg and ffprobe. The app stays read-only.

```powershell
node film/stage.mjs --stage
python film/score.py
node film/verify.mjs --claims
node film/render.mjs --render
node film/verify.mjs
```

Staging copies selected assets and extracts two excerpts of the real demo into the output directory. Set these environment variables to override local defaults.

| Variable | Default |
| --- | --- |
| APP | D:/Projects/into-the-canvas |
| REVEAL | C:/Users/darga/orca/workspaces/into-the-canvas/canvas-reveal |
| BATTLES | C:/Users/darga/orca/workspaces/into-the-canvas/canvas-battles-a |
| DEMO | D:/tmp/canvas-demo/demo.webm |
| OUT | D:/tmp/canvas-film |

After staging, run `node film/render.mjs --serve` and visit [the visual timeline](http://127.0.0.1:8337/) or seek to a time such as [9 seconds](http://127.0.0.1:8337/?t=9) or [the portrait cut](http://127.0.0.1:8337/?vertical&t=9). The web preview is silent. The encoder muxes the score into all three MP4s. To sample individual frames without encoding, use `node film/render.mjs 1.8 9 23 37`.

## Release

Both end cards point to [dist-two-lovat-47.vercel.app](https://dist-two-lovat-47.vercel.app), the deployment supplied for submission. Use `into-the-canvas-film-small.mp4` for the form. It shares the 1920 × 1080 master frames and caps the video bitrate at 7.5 Mbps.

## Edit and evidence

| Beats | Image |
| --- | --- |
| 0–5 | Washington in a depth-weighted spotlight |
| 5–11 | Painted dawn wipes to the real night screenshot |
| 11–19 | Title occluded by depth, then a push toward Washington |
| 19–32 | Camera crosses the boat, chapter and slider screenshots |
| 32–42 | Knox quotation, then the judge results |
| 42–53 | Full turn through all six panorama faces |
| 53–62 | Upload dialog and relief, with waiting time shortened |
| 62–67 | Reveal shader on the grey and color screenshots, then an imagined Trenton scene |
| 67–72 | Production credit and final title |

The full-resolution painting comes from `11417-hd.jpg`, the larger version of `11417.jpg`. The app's 599 × 351 depth map displaces the mesh. The panorama and battle image are labeled as imagined. The statue line is a preview of future work. The native UI retains its own typography and copy.

The claim ledger records the evidence for the numbers, quotation, and historical comparison. The judge measured a median interval of 16.7 ms at 1280 × 720, which rounds to 60 fps. The eight checks count rendered links in context, with one URL used twice. No test establishes zero invented facts. The production credit follows the documented completed Astra work in `docs/submission.md`. The GPT-6.3 history run was interrupted.

The final verifier checks the source ledger, frame count, codec, frame rate, resolution and black intervals of all three encodes. It checks the form copy against 50,000,000 bytes and exports nine full-size stills from the landscape master, a contact sheet, a copy of the ledger and `verification.json` into OUT.
