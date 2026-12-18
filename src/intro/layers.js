// Work at depth-map resolution so the cleanup radius is independent of the screen.
function morphology(input, w, h, dilate) {
  const output = input.slice();
  const pick = dilate ? Math.max : Math.min;
  for (let y = 1; y < h - 1; y++) {
    for (let i = y * w + 1; i < (y + 1) * w - 1; i++) {
      output[i] = pick(input[i], input[i-1], input[i+1], input[i-w], input[i+w]);
    }
  }
  return output;
}

// Separable running box mean with truncated windows along the scan boundary.
function mean(input, width, height, radius) {
  function pass(src, count, length, rowStep, step) {
    const dst = new Float32Array(src.length);
    for (let row = 0; row < count; row++) {
      const start = row * rowStep;
      let sum = 0;
      for (let x = -radius; x < length; x++) {
        if (x + radius < length) sum += src[start + (x + radius) * step];
        if (x > radius) sum -= src[start + (x - radius - 1) * step];
        if (x >= 0) dst[start + x * step] = sum /
          (Math.min(length, x + radius + 1) - Math.max(0, x - radius));
      }
    }
    return dst;
  }
  return pass(pass(input, height, width, width, 1), width, height, 1, width);
}

// Guided image filter. Fit alpha = a*luminance + b in each local window,
// then average the overlapping fits to follow the painted contours.
function guidedAlpha(painting, mask, w, h) {
  const box = data => mean(data, w, h, 3);
  const guide = Float32Array.from(mask, (_, i) =>
    (.213*painting[4*i] + .715*painting[4*i+1] + .072*painting[4*i+2]) / 255);
  const light = box(guide);
  const alpha = box(mask);
  const squared = box(guide.map(v => v*v));
  const product = box(guide.map((v, i) => v*mask[i]));
  const a = product.map((v, i) => (v - light[i]*alpha[i]) /
    (squared[i] - light[i]**2 + .01));
  const slope = box(a);
  const intercept = box(alpha.map((v, i) => v - a[i]*light[i]));
  return guide.map((v, i) => slope[i]*v + intercept[i]);
}

export function createMatte(depth, painting) {
  const canvas = document.createElement('canvas');
  const w = canvas.width = depth.naturalWidth || depth.width;
  const h = canvas.height = depth.naturalHeight || depth.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(depth, 0, 0);
  const pixels = ctx.getImageData(0, 0, w, h);
  // On 11417 the shore is below 60 and the flag and oar start around 100.
  let mask = Uint8Array.from({ length: w*h }, (_, i) => pixels.data[4*i] >= 78 ? 255 : 0);
  for (const dilate of [false, true, true, false]) mask = morphology(mask, w, h, dilate);
  ctx.drawImage(painting, 0, 0, w, h);
  const guide = ctx.getImageData(0, 0, w, h);
  const refined = guidedAlpha(guide.data, mask, w, h);
  // Restore a crisp silhouette before feathering in display space.
  refined.forEach((value, i) => { pixels.data[4*i+3] = (value - 96) * 4; });
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

export function renderLayers(panel, painting, matte) {
  const width = Math.round(panel.clientWidth * devicePixelRatio);
  const height = Math.round(panel.clientHeight * devicePixelRatio);
  if (!width || !height) return;
  const [base, title, figures] = Array.from(panel.querySelectorAll('canvas'), canvas => {
    canvas.width = width;
    canvas.height = height;
    return canvas.getContext('2d');
  });
  // Trim the black scan border on all sides of the original.
  function draw(ctx, source) {
    const w = source.naturalWidth || source.width;
    const h = source.naturalHeight || source.height;
    ctx.drawImage(source, w*5/599, h*5/351, w*589/599, h*341/351, 0, 0, width, height);
  }
  draw(base, painting);
  figures.filter = 'blur(' + 1.5 * devicePixelRatio + 'px)';
  draw(figures, matte);
  figures.filter = 'none';
  figures.globalCompositeOperation = 'source-in';
  figures.drawImage(base.canvas, 0, 0);

  title.font = '400px Gloock, Georgia, serif';
  // Optical spacing in original scan coordinates. Leave the flag's finial
  // between the W and A and the raised oar to the right of the L stem.
  const layout = [
    ['D', 18, 91], ['E', 94, 146], ['L', 149, 192], ['A', 195, 262],
    ['W', 231, 354], ['A', 368, 442], ['R', 445, 509], ['E', 512, 581]
  ];
  title.fillStyle = 'white';
  const scaleY = height * .486 / title.measureText('A').actualBoundingBoxAscent;
  for (const [letter, left, right] of layout) {
    const bounds = title.measureText(letter);
    const scaleX = width * (right-left) / 589 / (bounds.actualBoundingBoxLeft + bounds.actualBoundingBoxRight);
    title.setTransform(scaleX, 0, 0, scaleY, width * (left-5) / 589, height * .505);
    title.fillText(letter, bounds.actualBoundingBoxLeft, 0);
  }
}
