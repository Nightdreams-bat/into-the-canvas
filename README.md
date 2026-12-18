# Into the Canvas

Step into Leutze’s *Washington Crossing the Delaware*, follow the light across the boat, and test the painting against the people who made the crossing.

![Leutze’s painting in the gallery](tests/shots/painting.png)
![The darkened river beside its historical sources](tests/shots/reality.png)
![A pasted portrait detail rendered as a depth relief](tests/shots/upload-app.png)

## Run locally

Use Node.js 24 or newer. From the project root run:

~~~sh
npm ci
npm run dev
~~~

Open the local address Vite prints. The curated Delaware experience runs without an API key. Use **Bring your own painting** to paste, drop or choose a PNG, JPEG or WebP. The first upload needs a connection to download the depth model. Image processing then runs in the browser.

## Ingest another Met painting

Choose a Met object with a public-domain primary image. Set `OPENAI_API_KEY` in a local `.env` file for optional scene and history analysis. Replace the placeholder with the numeric object ID:

~~~sh
npm run ingest -- <object-id>
~~~

The pipeline fetches the image and metadata into `public/paintings/`, estimates depth, writes scene and history JSON to `public/data/`, and checks source keywords. Review the proposed claims and coordinates before exhibiting another work. The gallery currently opens object 11417. For that object, `npm run ingest -- 11417` uses the curated records and checks verbatim quotes. Other IDs have yet to be verified end to end.

## Architecture

1. Vite serves a static gallery and its bundled painting, depth map and JSON.
2. The Met ingest script pairs an Open Access photograph with its catalog metadata.
3. Three.js displaces the painted surface with estimated depth to produce parallax.
4. Chapter coordinates steer the camera and focus the light on a figure or detail.
5. The Painting vs Record wipe shifts the scene from painted dawn toward stormy night.
6. The comparison cards pair historical claims with passages checked by `scripts/verify-quotes.mjs`.
7. Look around opens a 360° scene labeled “imagined from the historical record.”
8. A browser worker runs Depth Anything V2 Small through Transformers.js with WebGPU or a WASM fallback.

## Evidence and limits

The research run matched **8 of 8** source entries and **5 of 5** differences. A passage match confirms the text appears in the cited edition. Interpreting who rode in which boat requires judgment. The officer traditionally identified as Monroe carries medium confidence. See the [research notes](research/11417-notes.md) and [browser judge results](tests/judge-results.json).

A single photograph yields approximate relief. Leutze supplies only the forward view of the panorama. The rest is an artistic reconstruction. Uploaded images get local depth, without a historical tour or source review. Download time and depth performance depend on the device.

## Release

Build with `npm run build` and inspect `dist/` locally with `npm run preview`. Vercel and Netlify configuration files are included. Run `npm run deploy` after authenticating with Vercel to publish a production build. For a local video, start the gallery with `npm run dev -- --host 127.0.0.1 --port 5191`, install the browser and encoder with `npx playwright install chromium ffmpeg`, then run `node scripts/record-demo.mjs`. The recorder writes `D:/tmp/canvas-demo/demo.webm` and logs skipped controls. Set `DEMO_DIR` to change the destination.

## Credits

Emanuel Leutze, *Washington Crossing the Delaware*, 1851. The Metropolitan Museum of Art, Gift of John Stewart Kennedy, 1897. The public-domain painting image comes from The Met Open Access. [Collection record](https://www.metmuseum.org/art/collection/search/11417)

Depth estimation uses Depth Anything V2 Small and the ONNX Community conversion. The gallery uses Cinzel, Cormorant Garamond and EB Garamond distributed by Fontsource. The [submission](docs/submission.md) records the Astra model roles and the [pitch](docs/pitch.md) follows the live controls.
