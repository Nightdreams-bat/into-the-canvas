import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const id = process.argv[2] ?? '11417';
if (!/^\d+$/.test(id)) throw new Error('Met object ID must be numeric');
const steps = ['fetch-painting.mjs', 'depth.mjs'];
if (id === '11417') {
  for (const kind of ['scene', 'history']) {
    const file = path.join(root, 'public', 'data', `${id}-${kind}.json`);
    JSON.parse(await readFile(file, 'utf8'));
  }
  console.log('Using the curated scene and history for Met 11417. No API call is needed.');
} else {
  steps.push('analyze.mjs');
}
steps.push(id === '11417' ? 'verify-quotes.mjs' : 'verify-sources.mjs');
for (const step of steps) {
  console.log(`\n--- ${step} ${id} ---`);
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, 'scripts', step), id], { cwd: root, stdio: 'inherit', env: process.env });
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(`${step} exited with code ${code}`)));
  });
}
console.log(`Ingest complete for Met object ${id}`);
