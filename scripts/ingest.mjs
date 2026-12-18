import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const id = process.argv[2] ?? '11417';
if (!/^\d+$/.test(id)) throw new Error('Met object ID must be numeric');
for (const step of ['fetch-painting.mjs', 'depth.mjs', 'analyze.mjs', 'verify-sources.mjs']) {
  console.log(`\n--- ${step} ${id} ---`);
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, 'scripts', step), id], { cwd: root, stdio: 'inherit', env: process.env });
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(`${step} exited with code ${code}`)));
  });
}
console.log(`Ingest complete for Met object ${id}`);
