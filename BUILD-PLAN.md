# Into the Canvas — 2-hour build plan

**One line:** Step inside a history painting in 3D, then flip it to what really happened — every difference backed by a source.

**Pitch hook:** "The painter made it beautiful. Astra shows you what it was really like."

**Hero painting:** *Washington Crossing the Delaware*, Emanuel Leutze, 1851, The Met, object `11417`, public domain (checked 2026-12-18 via the Met API).

- Image (web-large): `https://images.metmuseum.org/CRDImages/ad/web-large/DP215410.jpg`
- Image (original): `https://images.metmuseum.org/CRDImages/ad/original/DP215410.jpg`

---

## 0. Scope for 2 hours

### Must ship (the demo)
1. The painting as a 3D diorama (2.5D depth): slow cinematic dolly-in, mouse parallax.
2. 6–8 clickable hotspots on people and objects. Each one has a short story card. **Tour** button flies the camera through them.
3. **Painting ↔ Reality** toggle: day becomes night, sleet falls, fog rolls in, and 3–5 "difference cards" appear (painter's version vs historical record), each with a source link.

### Not in 2 hours (say "next step" in the pitch)
- Upload any painting live. (The pipeline supports it; the demo uses cached results.)
- Voice narration, VR, multiple paintings.

### Key architecture decision
**Astra runs at build time, not in the browser.** Node scripts call Astra once and save JSON into `public/data/`. The site is static.
- No API key in the browser.
- The stage demo cannot fail on the network or rate limits.
- Deploy is a static upload.

---

## 1. Architecture

```
scripts/ (Node, runs on your PC, calls the cloud)
  fetch-painting.mjs  Met API -> public/paintings/11417.jpg
  depth.mjs           Depth Anything V2 small (transformers.js, CPU) -> public/paintings/11417-depth.png
  analyze.mjs         Astra vision            -> public/data/11417-scene.json
                      Astra + web_search      -> public/data/11417-history.json

src/ (Vite + vanilla JS + Three.js, runs in the browser)
  main.js       boot, load image + depth + JSON
  diorama.js    displaced plane mesh, camera, parallax, intro dolly
  hotspots.js   3D markers from normalized x,y + depth sample, click -> card, Tour
  reality.js    night/fog/sleet shader uniforms + particles, difference cards
  ui.css        cards, buttons, title
```

Who does what:
| Job | Model | Why |
|---|---|---|
| Writing the code | Codex with **GPT-6.2 Astra** | Astra is the strongest at 3D/frontend |
| Reading the painting (vision) | `gpt-6.2-astra` | image input + spatial understanding |
| History check with sources | `gpt-6.2-astra` + `web_search` tool | needs search + careful reasoning |
| Depth map | Depth Anything V2 small (`onnx-community/depth-anything-v2-small`) | runs on CPU, no GPU, no Blender |

No Blender. No GPU. Your PC only runs Node and a browser.

---

## 2. Prerequisites (check before minute 0)

- [ ] OpenAI API key with Astra access → put in `.env` as `OPENAI_API_KEY=...`
- [ ] Node 24 (you have 24.19.0)
- [ ] Codex open, model set to GPT-6.2 Astra
- [ ] A static host account: Vercel or Netlify (or GitHub Pages)
- [ ] Screen recorder ready (OBS or Windows Game Bar `Win+G`)

**Model ID warning:** the OpenAI models catalog lists `gpt-6.3-astra`; `gpt-6.2-astra` is referenced in the docs but not in the catalog. Use an env var: `MODEL=gpt-6.2-astra`. If the smoke test fails, ask the organizers, and use `gpt-6.3-astra` only if they allow it.

---

## 3. Minute-by-minute plan

| Time | Block | Gate (must be true to move on) |
|---|---|---|
| 0:00–0:10 | Setup + API smoke test + fetch painting | `npm run dev` shows the painting; API returns text |
| 0:10–0:20 | Write and **start** `analyze.mjs` (runs in background) | Script is running |
| 0:20–0:45 | Depth map + 3D diorama | Painting moves in 3D with the mouse |
| 0:45–0:55 | **Human fact check** of `history.json` | Every source link opens and supports its claim |
| 0:55–1:15 | Hotspots + Tour | Click a figure → camera moves → card shows |
| 1:15–1:35 | Painting ↔ Reality toggle | Toggle works both ways; cards show sources |
| 1:35–1:45 | Polish: title screen, intro dolly, loading state | First 5 seconds look like a film |
| 1:45–1:55 | Deploy + record 60-second video | Public URL works in a private window |
| 1:55–2:00 | Submit | Submitted with 5 minutes to spare |

### Cut order if you are late
1. Cut the Tour animation → keep the cards on click.
2. Cut the sleet particles → keep the night lighting and fog.
3. Cut the intro dolly.
4. **Never cut** the Reality toggle with sources. It is the difference from Counterfactual Worlds.

---

## 4. Block details with Codex prompts

Paste each prompt into Codex (GPT-6.2 Astra). Read the diff before you accept it.

### Block 1 — Setup (0:00–0:10)

```powershell
New-Item -ItemType Directory -Force D:\Projects\into-the-canvas
Set-Location D:\Projects\into-the-canvas
npm create vite@latest . -- --template vanilla
npm i three@0.187.0
npm i -D openai @huggingface/transformers@4.3.2 sharp dotenv
git init
```

Add `.env` to `.gitignore` **before** the first commit.

**Codex prompt 1:**
> In this Vite vanilla project, create `scripts/fetch-painting.mjs`. It downloads `https://images.metmuseum.org/CRDImages/ad/web-large/DP215410.jpg` to `public/paintings/11417.jpg` and writes `public/paintings/11417.json` with title, artist, date, credit line and object URL from `https://collectionapi.metmuseum.org/public/collection/v1/objects/11417`. Also create `scripts/smoke.mjs` that loads `.env` with dotenv, calls `client.responses.create({ model: process.env.MODEL ?? 'gpt-6.2-astra', input: 'Say OK' })` with the `openai` package and prints `output_text`. Add npm scripts `fetch` and `smoke`. Replace the Vite starter page with a full-screen black page that shows the painting image centered.

Gate: `npm run smoke` prints OK. `npm run dev` shows the painting.

### Block 2 — Astra analysis (0:10–0:20, then runs in background)

**Codex prompt 2:**
> Create `scripts/analyze.mjs` (Node, `openai` package, Responses API, dotenv). Read `public/paintings/11417.jpg` as base64 and send it as `{ type: 'input_image', image_url: 'data:image/jpeg;base64,...' }` with model `process.env.MODEL ?? 'gpt-6.2-astra'` and `reasoning: { effort: 'high' }`.
>
> Call 1 — scene. Use structured output `text: { format: { type: 'json_schema', name: 'scene', strict: true, schema } }` with `additionalProperties: false` on every object. Schema:
> `{ hotspots: [{ id, label, who_or_what, x, y, depth_hint ('front'|'middle'|'back'), story (max 40 words), tour_order }], mood: { time_of_day, weather, light_direction } }`. `x` and `y` are normalized 0–1 from the top-left of the image and must point at the center of the figure or object. Return 6 to 8 hotspots: George Washington, the flag and its bearer, the rowers, the ice, the other boats, the far shore.
> Save to `public/data/11417-scene.json`.
>
> Call 2 — history. Same image, plus `tools: [{ type: 'web_search' }]`. Prompt: "Compare this 1851 painting with the historical record of the crossing on 25–26 December 1776. List only differences that reliable sources support." Structured output schema:
> `{ differences: [{ id, topic, painting_shows, history_says, visual_change ('night'|'sleet'|'fog'|'boat'|'flag'|'other'), hotspot_id (or empty string), confidence ('high'|'medium'), sources: [{ title, url }] }], summary (max 50 words) }`. Require at least one source URL for each difference. Return 3 to 6 differences.
> Save to `public/data/11417-history.json`. Print token usage for both calls. Add npm script `analyze`.

Run it: `npm run analyze`. Keep building while it runs.

Expected findings (verify them; do not trust this list or the model):
- The crossing happened at night, in a winter storm (sleet/snow). The painting shows light.
- The flag in the painting (Stars and Stripes) was adopted in June 1777, after the crossing.
- The army used larger Durham boats, not the small boat in the painting.
- Standing upright in a small boat on an icy river was unlikely.
- Leutze painted it in Düsseldorf in 1851, 75 years later.

### Block 3 — Depth + 3D diorama (0:20–0:45)

**Codex prompt 3:**
> Create `scripts/depth.mjs`. Use `pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small')` from `@huggingface/transformers` in Node on `public/paintings/11417.jpg`. Save the depth map as a 16-bit or 8-bit grayscale PNG with the same aspect ratio to `public/paintings/11417-depth.png` (use `sharp`). Near = white. Add npm script `depth`.
>
> Then build `src/diorama.js` with Three.js 0.187: a `PlaneGeometry` with the painting's aspect ratio and about 512 x 288 segments. A `ShaderMaterial` samples the depth texture in the vertex shader and moves vertices toward the camera by `depth * uDepthScale` (start at 0.35 of the plane height). Smooth the depth edges in the shader to reduce stretched "rubber" faces. Perspective camera, FOV 35. Mouse parallax: move the camera at most ±0.15 units in x and y, eased. Clamp the camera so it never sees the edges or the back of the plane. Add a slow 6-second intro dolly from far to near. Show the painting colors without tone mapping changes. Handle window resize.

Gate: the painting moves in 3D; figures in front move more than the shore.

Fallback if depth fails or looks bad within 10 minutes: use 4 flat layers (sky, far shore, boats, front ice) at different z. Cut them with simple masks from the depth PNG (threshold bands). This always works.

### Block 4 — Human fact check (0:45–0:55)

Open `public/data/11417-history.json`. For every difference:
- [ ] Open each source URL. Does it really say this?
- [ ] Remove any difference with no working source.
- [ ] Keep 3–5 strong ones. Prefer the Met page, Mount Vernon, the National Park Service, and Library of Congress.

This 10-minute step is the reason a judge can trust the demo. Do not skip it.

### Block 5 — Hotspots + Tour (0:55–1:15)

**Codex prompt 4:**
> Create `src/hotspots.js`. Load `public/data/11417-scene.json`. For each hotspot, convert normalized `x,y` into the plane's local coordinates and read the depth value at that pixel (load the depth PNG into a 2D canvas to sample it) so the marker sits on the displaced surface. Draw each marker as a small glowing ring sprite that faces the camera, with a soft pulse. On hover show the label. On click: ease the camera (1.2 s, ease-in-out) to a point in front of the hotspot, still inside the parallax limits, and show a card on the right with `label`, `who_or_what` and `story`. Add a "Tour" button that visits hotspots in `tour_order`, 5 seconds each, with Next/Prev and Esc to stop. Keyboard accessible: Tab moves between hotspots, Enter opens.

Gate: click Washington → camera moves → card shows.

### Block 6 — Painting ↔ Reality (1:15–1:35)

**Codex prompt 5:**
> Create `src/reality.js`. Add a toggle button "Painting ↔ Reality". The toggle animates a uniform `uReality` from 0 to 1 over 2.5 seconds (and back). In the diorama fragment shader, at `uReality = 1`: darken to night (exposure about 0.25), shift color toward cold blue, add depth-based fog (far parts fade first), and lower saturation. Add a `THREE.Points` sleet system (about 4000 particles, wind from the left, slight diagonal streaks, fades in with `uReality`). Load `public/data/11417-history.json` and show one card per difference: topic, "In the painting:", "In history:", and the sources as links that open in a new tab. When a difference has a `hotspot_id`, highlight that hotspot marker in orange while its card is open. Show the `summary` at the top. Add a small "Sources checked by a human on 2026-12-18" line under the cards.

Gate: toggle works both ways; every card has a working link.

### Block 7 — Polish (1:35–1:45)

**Codex prompt 6:**
> Add a title screen: painting dark, title "Into the Canvas" in a serif font, subtitle "Washington Crossing the Delaware — Emanuel Leutze, 1851", and a "Step inside" button that starts the intro dolly. Add a loading state until the image, depth and JSON are ready. Add the Met credit line from `public/paintings/11417.json` at the bottom left. Respect `prefers-reduced-motion`: no dolly and no particles. Keep the UI minimal: dark glass cards, one accent color.

### Block 8 — Deploy + video (1:45–1:55)

```powershell
npm run build
npx vercel --prod   # or: npx netlify deploy --prod --dir dist
```

- [ ] Open the URL in a private window. Check the toggle and one source link.
- [ ] Record the 60-second video (script in section 6).

### Block 9 — Submit (1:55–2:00)
- [ ] Public URL
- [ ] Repo link (no `.env` in it — check `git ls-files | Select-String env`)
- [ ] Video
- [ ] Description (section 7)

---

## 5. Data shapes (for reference)

`public/data/11417-scene.json`
```json
{
  "hotspots": [
    { "id": "washington", "label": "George Washington", "who_or_what": "Commander of the Continental Army",
      "x": 0.39, "y": 0.42, "depth_hint": "front",
      "story": "...", "tour_order": 1 }
  ],
  "mood": { "time_of_day": "dawn", "weather": "cold, clear", "light_direction": "left" }
}
```

`public/data/11417-history.json`
```json
{
  "differences": [
    { "id": "night", "topic": "Time of day",
      "painting_shows": "Bright dawn light",
      "history_says": "The crossing happened at night in a winter storm",
      "visual_change": "night", "hotspot_id": "", "confidence": "high",
      "sources": [{ "title": "...", "url": "https://..." }] }
  ],
  "summary": "..."
}
```

(Values above are examples. The real values come from Astra and your fact check.)

---

## 6. 60-second demo script

1. (0–10 s) Title screen. "History paintings are how most people picture the past. But painters change things."
2. (10–25 s) Press **Step inside**. The camera dollies into the river. Move the mouse to show depth.
3. (25–40 s) Click Washington, then the flag. Cards show the story.
4. (40–55 s) Press **Painting ↔ Reality**. Light falls to night, sleet starts, fog rolls in. Open the flag card: "This flag did not exist until 1777" — click the source.
5. (55–60 s) "Astra read the painting, built the scene and checked it against history. Every claim has a source."

---

## 7. Submission text (draft)

**Into the Canvas** turns a history painting into a 3D scene you can step inside — then shows what really happened.

- **GPT-6.2 Astra (vision)** reads the painting and finds the people, objects and story.
- **GPT-6.2 Astra + web search** compares the painting with the historical record and returns only differences with sources. A human checked each source.
- A depth model turns the flat painting into a 3D diorama in the browser (Three.js). No 3D software, no GPU.
- **Painting ↔ Reality** relights the scene: the 1851 dawn becomes the stormy night of 25 December 1776.

Built with Codex + GPT-6.2 Astra. Painting: The Met Open Access (public domain).

**Different from Counterfactual Worlds:** the 3D scene comes from the painting itself (no prepared models), and the tool checks the art against history with cited sources.

---

## 8. Risks and fallbacks

| Risk | Sign | Fallback |
|---|---|---|
| `gpt-6.2-astra` ID rejected | smoke test 404/400 | ask organizers; use the allowed ID via `MODEL` |
| Depth model download slow | `depth` > 5 min | use layer fallback (Block 3) |
| Rubber-stretch faces on edges | ugly when the camera moves | lower `uDepthScale`, reduce parallax range |
| Hotspots misplaced | rings not on figures | edit `x,y` by hand in the JSON (2 min) |
| Wrong history claim | source does not support it | delete the card; 3 strong cards beat 6 weak ones |
| Run out of time | past 1:35 with no toggle | follow the cut order in section 3 |

---

## 9. After the hackathon (one slide, "next")
- Upload any public-domain painting → live pipeline (server route that runs `analyze` + `depth`).
- Narration voice and classroom mode.
- More paintings: *The Raft of the Medusa*, *Liberty Leading the People*, *The Death of General Wolfe*.
