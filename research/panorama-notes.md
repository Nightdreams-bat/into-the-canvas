# Standing in the boat

The eye stands at an imagined man's height aboard Washington's boat. Straight ahead (yaw 0°, −Z) we retain the composition of [Leutze’s 1851 painting](https://www.metmuseum.org/art/collection/search/11417), including its view of Washington from outside. This impossible sightline is artistic. A step into the picture joins two perspectives. No record establishes the viewer's station, exact vessel, crew assignments or compass bearing. Every extension is an imagined oil painting.

| View | Evidence and interpretation |
| --- | --- |
| Front | Documented in the canvas, Washington, flag, ice and distant ridge. Artistic, the glow and flag at this date (see the night and flag cards in 11417-history.json). Plausible, imagining the ridge as the destination in New Jersey. |
| Left (−90°, −X) | Documented, John Glover's Marblehead men worked the boats ([Washington Crossing Historic Park](https://www.washingtoncrossingpark.org/winter-weather-challenge/)). Plausible, a crew passing close by. Artistic, their faces, coats and strokes. |
| Back (180°, +Z) | Documented, the Pennsylvania side and McConkey’s Ferry ([park](https://www.washingtoncrossingpark.org/winter-weather-challenge/), [Army museum](https://www.thenmusa.org/articles/crossing-the-delaware/)). Plausible, waiting men at the landing. Artistic, the shore profile, trees, buildings and distance. |
| Right (+90°, +X) | Documented, 40–60 foot Durham cargo boats for troops and ferries for horses and guns ([Battlefield Trust](https://www.battlefields.org/learn/revolutionary-war/battles/trenton), verified boats card). Plausible, seeing a ferry from here. Artistic, load arrangement and spacing. |
| Up (+Y) | Documented, a storm at night ([Knox](https://hamilton.gilderlehrman.org/supporting-document/henry-knoxs-report-attack-trenton-1776), Army museum). Artistic, the cloud break, dawn colours and the density of sleet in Reality. |
| Down (−Y) | Documented, obstructive ice ([Washington, Dec 27](https://oll-resources.s3.us-east-2.amazonaws.com/oll3/store/titles/2403/Washington_1450-05.html#lf1450-05_head_051)). Plausible, wet timber underfoot and water beside the boat. Artistic, fittings and ice shapes. |

Keep the cold olive, slate and ochre palette of the Düsseldorf painting. Light falls from the right when looking left at the crew. In the actual front canvas the brightest break is left of Washington, consistent with the sky marker and light_direction in 11417-scene.json. Preserve this even though the brief describes the front light as on the right. Reality uses the existing night interpretation throughout the cube.

[The park’s account of the crossing point](https://www.washingtoncrossingpark.org/where-did-washington-cross/) places the departure near McConkey’s Ferry Inn and cautions that the precise spot remains unknown.

## Integration on Night/canvas-panorama

Open `/panorama-demo.html` under the project’s Vite server. Import `createLookAround` from `src/panorama/index.js`. For the gallery's shared renderer use the following pattern in its existing frame callback.

```js
viewer ??= createLookAround({ THREE, renderer, manual: true, onExit })
viewer.setReality(reality)
viewer.render()
```

Call `await viewer.enter(camera)` from the Look around button. The promise resolves when the textures are ready and entry begins. Keep drawing until `onExit` fires, including during `viewer.exit()`. Hide overlapping gallery controls while active. Call `viewer.dispose()` at teardown. For a renderer without a host loop, omit manual and render. Optional faces and depths accept URL or untagged Three texture maps keyed by px, nx, py, ny, pz, nz, or arrays in that order. The viewer disposes the textures it loads. Caller-supplied textures remain caller-owned.

## Making the six faces

The built-in image_gen editor received grey visual masks from `scripts/panorama/mask.mjs`, beginning with the central painting, then nx, pz and px, then both poles. The editor has no separate mask input. Each adjacent strip provided 256 pixels per 1024 pixels of new face. The right view used both neighbours and the poles used all four. Output framing varied, so the selected crops in `scripts/panorama/sources` preserve the inputs for deterministic rebuilding. Generated crops are 1024 or 1254 pixels square, upsampled to 2048. The original photograph replaces the central 35° inset after grading. The short-edge transition covers the photographed canvas border. Brightness differences extend out into the new canvas. A 64-pixel reflected overlap blends each shared edge.

From the project root run `node scripts/panorama/stitch.mjs`, then `node scripts/panorama/depth.mjs`. Depth Anything V2 small runs locally on CPU through Transformers.js and needs the public model download on first run. No OpenAI key is used. The six display faces total 2,864,492 bytes, depth maps 22,764 bytes, and previews 357,696 bytes. The build inputs add 2,419,634 bytes outside public.

## Local judge

`node tests/panorama.mjs` writes seven local screenshots under `tests/shots/panorama-{0,90,180,270,up,down,reality}.png`. At 1280 × 720, median frame time during rotation with sleet was 16.7 ms. The browser reported no errors. Both Documented links passed, and the portrait reduced-motion drag and immediate exit passed. Real phone sensors and iOS permission prompts were not tested. Host integration belongs to the builder.

The front inset scored 0.9260 mean local SSIM. Estimated skyline rows from the onset of tree texture along the sides were 955 front, 917 right, 912 rear and 944 left. Their spread was 43 of 2048 rows (2.10%). A brightness-only detector picked up dark water below snow on the left and rear, so the judge uses lateral texture changes. The test estimates a skyline, not a geographical horizon.

| Pair | Mean ΔE2000 over 4 pixels |
| --- | ---: |
| nz right / px left | 1.425 |
| px right / pz left | 1.408 |
| pz right / nx left | 1.418 |
| nx right / nz left | 1.439 |
| nz top / py bottom | 1.055 |
| px top / py right | 1.075 |
| pz top / py top | 1.333 |
| nx top / py left | 0.921 |
| nz bottom / ny top | 1.610 |
| px bottom / ny right | 1.297 |
| pz bottom / ny bottom | 1.263 |
| nx bottom / ny left | 1.547 |
