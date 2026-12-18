import sharp from "sharp";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const path = relative => fileURLToPath(new URL("../" + relative, import.meta.url));
const input = path("public/paintings/11417.jpg");
const output = path("research/11417-grid.jpg");
await mkdir(path("research/"), { recursive: true });

// Enlarge the small web image for legible labels without changing its aspect ratio.
const { data, info: { width, height } } = await sharp(input).resize(1800).png().toBuffer({ resolveWithObject: true });
const marks = [];
for (let i = 0; i <= 20; i++) {
  const x = width * i / 20;
  const y = height * i / 20;
  marks.push(`<path d="M${x} 0v${height} M0 ${y}h${width}" stroke="${i % 5 ? "#00dfff" : "#ff4380"}" opacity=".8" />`);
  const label = (a, b) => `<text x="${a}" y="${b}" text-anchor="middle">${i * 5}</text>`;
  const inset = (pos, size) => Math.max(19, Math.min(pos, size - 19));
  marks.push(label(inset(x, width), 18), label(inset(x, width), height - 5));
  if (i && i < 20) marks.push(label(16, y + 6), label(width - 16, y + 6));
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <g font-family="Arial" font-weight="bold" font-size="17" fill="white" stroke="black" stroke-width="1">${marks.join("")}</g>
</svg>`;
await sharp(data).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 95 }).toFile(output);
console.log("Grid in percent from top left", output);
