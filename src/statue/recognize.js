let worker;
let queue = Promise.resolve();

function request(pixels) {
  const job = queue.then(() => new Promise((resolve, reject) => {
    worker ??= new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onerror = event => {
      worker.terminate();
      worker = undefined;
      reject(new Error(event.message || 'Could not start statue recognition.'));
    };
    worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data);
    worker.postMessage(pixels, pixels ? [pixels.data.buffer] : []);
  }));
  queue = job.catch(() => {});
  return job;
}

export function prepareStatue() {
  return request(null);
}

// Keep the caller’s original bitmap for depth estimation.
export async function recognizeStatue(imageBitmap) {
  const start = performance.now();
  const { width, height } = imageBitmap;
  const scale = Math.min(1, 1024 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(imageBitmap, 0, 0, canvas.width, canvas.height);
  const result = await request(ctx.getImageData(0, 0, canvas.width, canvas.height));
  return { ...result, ms: Math.round(performance.now() - start) };
}
