import sharp from 'sharp';

async function lab(image) {
  const b = await image.toColourspace('lab').raw({ depth: 'float' }).toBuffer();
  return new Float32Array(b.buffer, b.byteOffset, b.length / 4);
}

function stats(data) {
  return [0, 1, 2].map((channel) => {
    let sum = 0,
      squares = 0;
    for (let i = channel; i < data.length; i += 3) {
      sum += data[i];
      squares += data[i] ** 2;
    }
    const mean = (sum * 3) / data.length;
    return { mean, std: Math.sqrt((squares * 3) / data.length - mean ** 2) };
  });
}

export const painting = 'public/paintings/11417-hd.jpg';
const reference = stats(await lab(sharp(painting)));
const inverse = (t) => (t > 6 / 29 ? t ** 3 : ((t - 4 / 29) * 108) / 841);
const encode = (t) =>
  Math.max(
    0,
    Math.min(255, Math.round(255 * (t <= 0.0031308 ? 12.92 * t : 1.055 * t ** (1 / 2.4) - 0.055))),
  );

// Transfer channel moments in D65 Lab, then return to display sRGB.
export async function grade(image) {
  const data = await lab(image),
    input = stats(data);
  const out = Buffer.alloc(data.length);
  const gain = input.map((s, i) => reference[i].std / s.std);
  const bias = input.map((s, i) => reference[i].mean - s.mean * gain[i]);
  for (let i = 0; i < data.length; i += 3) {
    const l = (data[i] * gain[0] + bias[0] + 16) / 116;
    const x = 0.95047 * inverse(l + (data[i + 1] * gain[1] + bias[1]) / 500);
    const y = inverse(l);
    const z = 1.08883 * inverse(l - (data[i + 2] * gain[2] + bias[2]) / 200);
    out[i] = encode(3.24045 * x - 1.53714 * y - 0.49853 * z);
    out[i + 1] = encode(-0.96927 * x + 1.87601 * y + 0.04156 * z);
    out[i + 2] = encode(0.05564 * x - 0.20403 * y + 1.05723 * z);
  }
  return out;
}
