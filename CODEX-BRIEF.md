Build "Into the Canvas" in 60 minutes: a history painting becomes a 3D scene, then flips to what really happened, with sourced proof

You are the lead. Work in this repo: D:\Projects\into-the-canvas (already a git repo, `.env` is git-ignored). Read `BUILD-PLAN.md` first: it has the full design, data schemas and prompts. This brief overrides its timetable: **hard stop at 60 minutes.** Use your own subagents in parallel (three lanes below). You integrate.

## Goal beyond the goal
A hackathon judge must believe it in 60 seconds: they step into the painting, flip it to reality, click a source, and the source really says it. Beauty gets attention; checked proof wins.

## Fixed decisions (do not reopen)
- Painting: *Washington Crossing the Delaware*, Leutze 1851, The Met object `11417` (public domain). Image: `https://images.metmuseum.org/CRDImages/ad/web-large/DP215410.jpg`. Metadata: `https://collectionapi.metmuseum.org/public/collection/v1/objects/11417`.
- Stack: Vite vanilla JS + `three@0.187.0`. Node 24. Windows / PowerShell.
- Depth: `@huggingface/transformers@4.3.2`, model `onnx-community/depth-anything-v2-small`, run once in Node (CPU). No Blender, no GPU.
- Astra runs at build time only (Node scripts → JSON in `public/data/`). Static site. No API key ever reaches the browser.
- OpenAI Responses API via the `openai` npm package. Model from env `MODEL` (default `gpt-6.2-astra`). Image input `{ type: 'input_image', image_url: 'data:image/jpeg;base64,...' }`. Structured output `text: { format: { type: 'json_schema', name, schema, strict: true } }` with `additionalProperties: false` on every object. Web search `tools: [{ type: 'web_search' }]`. `reasoning: { effort: 'high' }`.
- Every script takes the Met object ID as an argument (default `11417`), so one command ingests any public-domain Met painting: `npm run ingest -- 11417` = fetch → depth → analyze → verify-sources. Build this generality only through the ID argument; do not build an upload UI.

## Lanes (run in parallel with subagents)

**Lane A — Pipeline (Node scripts)**
1. `scripts/fetch-painting.mjs <id>` → `public/paintings/<id>.jpg` + `<id>.json` (title, artist, date, creditLine, objectURL).
2. `scripts/depth.mjs <id>` → `public/paintings/<id>-depth.png` (grayscale, near = white, same aspect; use `sharp`).
3. `scripts/analyze.mjs <id>` → `public/data/<id>-scene.json` (6–8 hotspots, normalized x,y on the figure center, story ≤ 40 words, tour_order, mood) and `public/data/<id>-history.json` (3–6 differences: topic, painting_shows, history_says, visual_change, hotspot_id, confidence, sources[{title,url}] ≥ 1 each, summary). Schemas are in BUILD-PLAN.md §5. Prompt for history: compare with the historical record of the crossing on 25–26 Dec 1776; prefer primary and institutional sources (Washington's papers / Founders Online, National Park Service, Mount Vernon, Library of Congress, The Met); return only differences a source supports. Log token usage.
4. `scripts/verify-sources.mjs <id>` — the outside judge for facts: fetch every source URL; record HTTP status and whether the page text contains the claim's key terms; write `public/data/<id>-sources-report.json`; drop any difference whose sources all fail and mark `verified: true|false` on the rest. The UI shows only `verified: true` differences.
5. `scripts/smoke.mjs` — one call that prints `OK` and the model ID used.

If `OPENAI_API_KEY` is missing from `.env`: do NOT invent scene or history data. Build and test everything else, then run `ask` to your coordinator: "Need OPENAI_API_KEY in D:\Projects\into-the-canvas\.env to run analyze." Continue other lanes while you wait.

**Lane B — 3D diorama + Reality (src/diorama.js, src/reality.js)**
- Plane with the painting's aspect ratio, ~512×288 segments, `ShaderMaterial` displacing vertices by depth (`uDepthScale` ≈ 0.35 × plane height), smoothed depth edges to avoid rubber-stretch. FOV 35. Eased mouse parallax ±0.15. Camera clamped so edges/back are never visible. 6 s intro dolly.
- Camera language from film: slow push-in, slight depth-of-field feel via depth-based fog, never a whip pan.
- Reality toggle: uniform `uReality` 0→1 over 2.5 s and back. At 1: night exposure ≈ 0.25, cold blue shift, lower saturation, depth fog (far first), ~4000 sleet particles (`THREE.Points`, wind from the left).
- Fallback if depth looks bad: 4 flat layers by depth threshold bands.
- `prefers-reduced-motion`: no dolly, no particles.

**Lane C — UI, hotspots, tour, judge (src/hotspots.js, src/main.js, src/ui.css, tests/)**
- Title screen ("Into the Canvas", serif title, painting subtitle, "Step inside" button), loading state, Met credit line.
- Hotspot rings on the displaced surface (sample the depth PNG via a 2D canvas). Hover = label. Click = 1.2 s eased camera move + card (label, who_or_what, story). "Tour" button in tour_order, 5 s each, Next/Prev, Esc. Keyboard: Tab/Enter.
- Difference cards in Reality mode: topic, "In the painting:", "In history:", source links (new tab), highlight the linked hotspot. Summary on top. Line: "Sources fetched and checked automatically on <date>".
- Dark glass cards, one accent color, minimal.
- `tests/judge.mjs` (Playwright, already a common tool; add as devDependency) — the outside judge for the app:
  1. Page loads with no console errors.
  2. Canvas is not blank (pixel variance above a threshold).
  3. Mouse move changes the frame (parallax works).
  4. Reality toggle lowers mean luminance by ≥ 40 % and toggling back restores it within 5 %.
  5. Every rendered source link equals a `verified: true` source.
  6. Median frame time ≤ 20 ms over 3 s at 1280×720 (report the number either way).
  7. Saves `tests/shots/painting.png` and `tests/shots/reality.png`.

## Timeline (60 min)
| Min | Work |
|---|---|
| 0–5 | Scaffold Vite, install deps, smoke test, fetch painting. Commit. |
| 5–35 | Lanes A, B, C in parallel. Each lane commits when its own check passes. |
| 35–45 | Integrate: run `npm run ingest -- 11417`, wire JSON into the UI. Run `verify-sources` and `judge`. |
| 45–55 | Fix what the judges flag. Polish the first 5 seconds. `npm run build` → `dist/`. |
| 55–60 | Final commit and report. |

Cut order if late: tour animation → sleet particles → intro dolly. Never cut the Reality toggle with verified sources.

## Constraints
- Edit only inside D:\Projects\into-the-canvas. Never commit `.env` or any key. Check `git ls-files` before the final commit.
- Do not deploy (needs the user's login). Do not push to any remote.
- No fake data, no invented sources, no placeholder history text shown as real.
- Use short, plain commit messages.

## Deliverable and pass criteria (report these with numbers)
- `npm run dev` runs the full demo; `npm run build` makes `dist/`.
- `npm run ingest -- 11417` works end to end (or the exact blocker).
- `public/data/11417-sources-report.json`: count of differences kept vs dropped, HTTP status per source.
- `tests/judge.mjs` results for all 7 checks, with the frame-time number and the two screenshots.
- A list of anything cut, anything not verified, and the git log.

Placement: this machine (local), set up on this machine.
