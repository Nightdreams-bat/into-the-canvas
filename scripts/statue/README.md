# On-device statue recognition

Open /statue-demo.html with the Vite dev server. The camera requires localhost or HTTPS. The capture component starts loading the model when mounted. It requests camera access only on a click. Call destroy() on unmount. The onPhoto callback owns its ImageBitmap and can pass it to both recognizeStatue and depth estimation before closing it.

The worker uses Xenova/clip-vit-base-patch32 with Q4 vision weights and ONNX Runtime Web. The first run downloads public weights from Hugging Face when the Vite workspace has no local model cache. The browser never needs the text model or reference photos for inference. Nothing sends user images or features over the network.

Run `node scripts/statue/embed.mjs` to populate .cache/models and regenerate public/leaders/embeddings.json from the reference split. The script averages normalized prompt embeddings and stores several crops per reference. Each reference contributes only its best view. The weighted top two cosine similarities are combined with a text score relative to generic statue prompts. Leave-one-out similarities estimate class cohesion and the rejection threshold. Confidence is a relative softmax score.

Run `node tests/statue.mjs` to exercise the browser worker and capture controls. The first timing includes worker startup and weights loading, which can use the local cache. The screen test is synthetic. The 17 hold-outs are separate Commons photos, including other angles of monuments in the references. The reference selection and scoring method were refined after checking early results on this set. Treat this as a small regression suite. Generalization to unfamiliar monuments, cameras and lighting needs separate evaluation.

Each refs/LICENSES.json credits the Commons photographer and links to the original page, license and downloaded Wikimedia thumbnail. The JPEGs are those thumbnails without further edits. The unknown directory contains other subjects for threshold calibration and testing.
