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

export function createMatte(depth) {
  const canvas = document.createElement('canvas');
  const w = canvas.width = depth.naturalWidth || depth.width;
  const h = canvas.height = depth.naturalHeight || depth.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(depth, 0, 0);
  const pixels = ctx.getImageData(0, 0, w, h);
  // On 11417 the shore is below 60 and the flag and oar start around 100.
  let mask = Uint8Array.from({ length: w*h }, (_, i) => pixels.data[4*i] >= 78 ? 255 : 0);
  for (const dilate of [false, true, true, false]) mask = morphology(mask, w, h, dilate);
  mask.forEach((value, i) => { pixels.data[4*i+3] = value; });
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
  figures.filter = 'blur(' + 1.25 * devicePixelRatio + 'px)';
  draw(figures, matte);
  figures.filter = 'none';
  figures.globalCompositeOperation = 'source-in';
  figures.drawImage(base.canvas, 0, 0);

  title.font = '400px Gloock, Georgia, serif';
  const word = 'DELAWARE';
  const bounds = title.measureText(word);
  title.translate(width * .035, height * .566);
  title.scale(width * .93 / (bounds.actualBoundingBoxLeft + bounds.actualBoundingBoxRight),
    height * .485 / bounds.actualBoundingBoxAscent);
  title.fillStyle = 'white';
  title.fillText(word, bounds.actualBoundingBoxLeft, 0);
}
