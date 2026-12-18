import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const id = process.argv[2] ?? '11417';
if (!/^\d+$/.test(id)) throw new Error('Met object ID must be numeric');
const apiUrl = `https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`;
const response = await fetch(apiUrl);
if (!response.ok) throw new Error(`Met API returned HTTP ${response.status}`);
const item = await response.json();
if (!item.isPublicDomain || !item.primaryImage) throw new Error(`Met object ${id} has no public-domain primary image`);

const dir = path.join(root, 'public', 'paintings');
await mkdir(dir, { recursive: true });
const imageUrl = id === '11417'
  ? 'https://images.metmuseum.org/CRDImages/ad/web-large/DP215410.jpg'
  : item.primaryImage;
const imageResponse = await fetch(imageUrl);
if (!imageResponse.ok) throw new Error(`Image fetch returned HTTP ${imageResponse.status}`);
await writeFile(path.join(dir, `${id}.jpg`), Buffer.from(await imageResponse.arrayBuffer()));
const metadata = {
  title: item.title,
  artist: item.artistDisplayName,
  date: item.objectDate,
  creditLine: item.creditLine,
  objectURL: item.objectURL,
  imageURL: imageUrl
};
// The Met's web-large JPEG is 599 pixels wide. Use the same photograph at its
// original resolution for the full-screen texture when available.
if (id === '11417') {
  const original = imageUrl.replace('/web-large/', '/original/');
  try {
    const highRes = await fetch(original, { signal: AbortSignal.timeout(15000) });
    if (!highRes.ok) throw new Error(`HTTP ${highRes.status}`);
    await writeFile(path.join(dir, `${id}-hd.jpg`), Buffer.from(await highRes.arrayBuffer()));
    metadata.originalURL = original;
  } catch (error) {
    console.warn(`Using the web-large texture: ${error.message}`);
  }
}
await writeFile(path.join(dir, `${id}.json`), `${JSON.stringify(metadata, null, 2)}\n`);
console.log(`Fetched ${metadata.title} (${id})`);
