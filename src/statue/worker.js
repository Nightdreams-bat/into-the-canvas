import { AutoProcessor, CLIPVisionModelWithProjection, env, RawImage } from '@huggingface/transformers';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import { classify, unit } from './classify.js';

env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.wasmPaths = { wasm: new URL(wasm, location.href).href, mjs: new URL(mjs, location.href).href };
env.allowLocalModels = false;

let runtime;
async function load() {
  const base = import.meta.env.BASE_URL;
  const { model, dtype, classes, calibration } = await (await fetch(base + 'leaders/embeddings.json')).json();
  // Reuse the embedding script's weights in a local Vite workspace.
  if (import.meta.env.DEV) {
    const path = base + '.cache/models/';
    const probe = await fetch(path + model + '/config.json').catch(() => null);
    if (probe?.headers.get('content-type')?.includes('application/json')) {
      env.localModelPath = path;
      env.allowLocalModels = true;
    }
  }
  const [processor, vision] = await Promise.all([
    AutoProcessor.from_pretrained(model),
    CLIPVisionModelWithProjection.from_pretrained(model, { dtype, device: 'wasm' }),
  ]);
  return { processor, vision, classes, calibration };
}

self.onmessage = async ({ data }) => {
  try {
    const { processor, vision, classes, calibration } = runtime ??= await load();
    if (!data) return self.postMessage({ ready: true });
    const input = new RawImage(data.data, data.width, data.height, 4).rgb();
    const { image_embeds } = await vision(await processor(input));
    self.postMessage(classify(unit(image_embeds.data), classes, calibration));
  } catch (e) {
    self.postMessage({ error: e.message || String(e) });
  }
};
