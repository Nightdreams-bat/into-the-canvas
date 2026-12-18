// Top-left origin throughout. Pixels are heap entries, with at most one entry per pixel.
function distances(depth, width, height, origin, mask, slope) {
  const size = width * height;
  const cost = new Float64Array(size).fill(Infinity);
  const heap = new Int32Array(size);
  const position = new Int32Array(size).fill(-1);
  let count = 0;
  function put(i, node) {
    heap[i] = node;
    position[node] = i;
  }
  function decrease(node, value) {
    cost[node] = value;
    let i = position[node];
    if (i < 0) i = count++;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (cost[heap[parent]] <= value) break;
      put(i, heap[parent]);
      i = parent;
    }
    put(i, node);
  }
  function pop() {
    const first = heap[0];
    const last = heap[--count];
    let i = 0;
    while (2 * i + 1 < count) {
      let child = 2 * i + 1;
      if (child + 1 < count && cost[heap[child + 1]] < cost[heap[child]]) child++;
      if (cost[last] <= cost[heap[child]]) break;
      put(i, heap[child]);
      i = child;
    }
    if (count) put(i, last);
    return first;
  }

  let top = height, bottom = -1;
  if (mask) {
    for (let i = 0; i < size; i++) {
      if (mask[i] < 0.5) continue;
      decrease(i, 0);
      const y = Math.floor(i / width);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (!count) {
    const pixel = (v, n) => Math.min(n - 1, Math.max(0, Math.floor(v * n)));
    decrease(pixel(origin.y, height) * width + pixel(origin.x, width), 0);
  }
  let max = 0;
  while (count) {
    const i = pop();
    max = cost[i];
    const x = i % width;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const j = i + dx + dy * width;
        if (x + dx < 0 || x + dx >= width || j < 0 || j >= size || cost[j] <= max) continue;
        const step = dx && dy ? Math.SQRT2 : 1;
        const next = max + step * (1 + slope * Math.abs(depth[i] - depth[j]));
        if (next < cost[j]) decrease(j, next);
      }
    }
  }
  // Two bytes preserve sub-pixel precision under hardware linear interpolation.
  const pixels = new Uint8Array(size * 4);
  for (let i = 0; i < size; i++) {
    const d = Math.round(65535 * cost[i] / (max || 1));
    pixels[4 * i] = d >> 8;
    pixels[4 * i + 1] = d & 255;
    pixels[4 * i + 2] = mask ? Math.round(mask[i] * 255) : 0;
    pixels[4 * i + 3] = 255;
  }
  return { pixels, width, height, top: top / height, bottom: (bottom + 1) / height };
}

function sample(source, width, height) {
  if (!source) return null;
  let data;
  if (source.data) {
    data = source.data;
  } else {
    const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, width, height);
    source.close();
    data = ctx.getImageData(0, 0, width, height).data;
  }
  const w = source.data ? source.width : width;
  const h = source.data ? source.height : height;
  const channels = data.length / (w * h);
  const scale = data instanceof Float32Array ? 1 : 1 / 255;
  const samples = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const row = Math.floor((y + 0.5) * h / height) * w;
    for (let x = 0; x < width; x++) {
      const i = channels * (row + Math.floor((x + 0.5) * w / width));
      samples[y * width + x] = data[i] * scale * (channels === 4 ? data[i + 3] * scale : 1);
    }
  }
  return samples;
}

self.onmessage = ({ data: { depth, origin, mask, slope } }) => {
  const start = performance.now();
  const sourceSize = { width: depth.width, height: depth.height };
  const scale = Math.min(1, 256 / Math.max(depth.width, depth.height));
  const width = Math.max(1, Math.round(depth.width * scale));
  const height = Math.max(1, Math.round(depth.height * scale));
  const heights = sample(depth, width, height);
  const seeds = sample(mask, width, height);
  const solve = performance.now();
  const result = distances(heights, width, height, origin, seeds, slope);
  const end = performance.now();
  self.postMessage({ ...result, sourceSize, solveMs: end - solve, workerMs: end - start }, [result.pixels.buffer]);
};
