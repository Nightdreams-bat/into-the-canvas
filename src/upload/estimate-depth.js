/** estimateDepth(bitmap, { onProgress? }) returns Promise<{ depthCanvas, ms, device }>.
 * onProgress receives { phase: 'preparing'|'estimating', percent?, bytes? }.
 * The caller retains the bitmap. Calls share a serialized worker and its model. */
let worker;
let queue = Promise.resolve();

function infer(pixels, onProgress) {
  worker ??= new Worker(new URL('./depth-worker.js', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    worker.onerror = event => {
      worker.terminate();
      worker = undefined;
      reject(new Error(event.message || 'The depth worker could not start.'));
    };
    worker.onmessage = ({ data }) => {
      if (data.error) reject(new Error(data.error));
      else if (data.depth || data.ready) resolve(data);
      else onProgress?.(data);
    };
    worker.postMessage({ pixels });
  });
}

export function prepareDepth(onProgress) {
  const job = queue.then(() => infer(null, onProgress));
  queue = job.catch(() => {});
  return job;
}

function smooth(depth, guide) {
  const { width, height, data } = depth;
  const filtered = new Uint8ClampedArray(width * height);
  const histogram = new Uint32Array(256);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      let sum = 0, total = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
          const j = ny * width + nx;
          let distance = 0;
          for (let c = 0; c < 3; c++) distance += (guide[4*i+c] - guide[4*j+c]) ** 2;
          const delta = data[4*i] - data[4*j];
          const weight = Math.exp(-distance / 2400 - delta**2 / 800 - (dx*dx + dy*dy) / 2);
          sum += weight * data[4*j];
          total += weight;
        }
      }
      filtered[i] = sum / total;
      histogram[filtered[i]]++;
    }
  }
  function percentile(p) {
    let count = 0;
    for (let v = 0; v < 256; v++) {
      count += histogram[v];
      if (count >= filtered.length * p) return v;
    }
  }
  const lo = percentile(.02), hi = percentile(.98);
  for (let i = 0; i < filtered.length; i++) {
    const value = hi > lo ? 255 * (filtered[i] - lo) / (hi - lo) : filtered[i];
    data[4*i] = data[4*i+1] = data[4*i+2] = value;
  }
}

export function estimateDepth(bitmap, { onProgress } = {}) {
  const start = performance.now();
  const scale = 518 / Math.max(bitmap.width, bitmap.height);
  const small = document.createElement('canvas');
  // Align to DPT's 14px patches here so no canvas resize is needed in the worker.
  const patchSize = length => 14 * Math.max(1, Math.round(length * scale / 14));
  small.width = patchSize(bitmap.width);
  small.height = patchSize(bitmap.height);
  const ctx = small.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, small.width, small.height);
  const pixels = ctx.getImageData(0, 0, small.width, small.height);
  const width = bitmap.width, height = bitmap.height;
  const job = queue.then(async () => {
    const { depth, device, dtype } = await infer(pixels, onProgress);
    smooth(depth, pixels.data);
    ctx.putImageData(depth, 0, 0);
    const depthCanvas = document.createElement('canvas');
    depthCanvas.width = width;
    depthCanvas.height = height;
    depthCanvas.getContext('2d').drawImage(small, 0, 0, width, height);
    return { depthCanvas, ms: performance.now() - start, device, dtype };
  });
  queue = job.catch(() => {});
  return job;
}
