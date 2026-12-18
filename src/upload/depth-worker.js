/** Worker protocol: receive { pixels: ImageData }; emit { phase, percent? },
 * then { depth: ImageData, device } (white is near) or { error }. One job at a time. */
import { pipeline, env, RawImage } from '@huggingface/transformers';

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;
let model;
let device;
let dtype;

async function prepare(nextDevice) {
  self.postMessage({ phase: 'preparing' });
  dtype = nextDevice === 'webgpu' ? 'fp16' : 'q8';
  const result = await pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small', {
    device: nextDevice, dtype,
    progress_callback(event) {
      if (event.status === 'progress' && event.file.endsWith('.onnx')) {
        self.postMessage({ phase: 'preparing', percent: event.progress, bytes: event.total });
      }
    }
  });
  // WebKit can expose a worker without OffscreenCanvas. The main thread
  // already supplies patch-aligned ImageData, including on the first upload.
  if (typeof self.OffscreenCanvas !== 'function') {
    const processor = result.processor.image_processor ?? result.processor;
    processor.do_resize = false;
  }
  device = nextDevice;
  return result;
}

self.onmessage = async ({ data: { pixels } }) => {
  try {
    if (!model) {
      const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
      if (adapter?.features.has('shader-f16')) {
        try { model = await prepare('webgpu'); } catch { /* Retry with CPU kernels. */ }
      }
      model ??= await prepare('wasm');
    }
    if (!pixels) {
      self.postMessage({ ready: true, device, dtype });
      return;
    }
    const image = new RawImage(pixels.data, pixels.width, pixels.height, 4).rgb();
    self.postMessage({ phase: 'estimating' });
    let result;
    try { result = await model(image); }
    catch (error) {
      if (device !== 'webgpu') throw error;
      await model.dispose();
      model = null;
      model = await prepare('wasm');
      self.postMessage({ phase: 'estimating' });
      result = await model(image);
    }
    const { depth } = result;
    const rgba = new ImageData(depth.width, depth.height);
    for (let i = 0; i < depth.width * depth.height; i++) {
      const d = depth.data[i * depth.channels];
      rgba.data[i*4] = rgba.data[i*4+1] = rgba.data[i*4+2] = d;
      rgba.data[i*4+3] = 255;
    }
    self.postMessage({ depth: rgba, device, dtype }, [rgba.data.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message || String(error) });
  }
};
