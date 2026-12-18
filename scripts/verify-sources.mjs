import 'dotenv/config';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const id = process.argv[2] ?? '11417';
if (!/^\d+$/.test(id)) throw new Error('Met object ID must be numeric');
const dataDir = path.join(root, 'public', 'data');
const historyPath = path.join(dataDir, `${id}-history.json`);
const history = JSON.parse(await readFile(historyPath, 'utf8'));
if (id === '11417' && history.differences.some(d => d.sources.some(source => source.quote))) {
  await import('./verify-quotes.mjs');
  process.exit(process.exitCode ?? 0);
}
const cacheDir = path.join(root, '.cache', 'source-checks');
await mkdir(cacheDir, { recursive: true });
await writeFile(path.join(cacheDir, `${id}-history-original.json`), `${JSON.stringify(history, null, 2)}\n`);
const strip = html => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&(?:nbsp|#160);/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/\s+/g, ' ').toLowerCase();
const words = text => [...new Set(text.toLowerCase().match(/[a-z0-9]{5,}/g) ?? [])].filter(w => !new Set(['which', 'where', 'their', 'there', 'these', 'those', 'about', 'would', 'could', 'should', 'during', 'after', 'before', 'history', 'painting', 'crossing', 'river', 'delaware', 'washington']).has(w));
const sourcesReport = [];
const reviewed = [];
for (const difference of history.differences) {
  const terms = words(difference.history_says).slice(0, 8);
  const sources = [];
  for (const source of difference.sources) {
    let status = 0;
    let verified = false;
    let matchedTerms = [];
    try {
      const response = await fetch(source.url, { headers: { 'User-Agent': 'IntoTheCanvasSourceChecker/1.0' }, signal: AbortSignal.timeout(15000), redirect: 'follow' });
      status = response.status;
      const body = strip(await response.text());
      matchedTerms = terms.filter(term => body.includes(term));
      verified = response.ok && terms.length > 0 && matchedTerms.length >= Math.min(2, terms.length);
    } catch (error) {
      console.warn(`Could not fetch ${source.url}: ${error.message}`);
    }
    sources.push({ title: source.title, url: source.url, status, matched_terms: matchedTerms, verified });
  }
  const verified = sources.some(source => source.verified);
  sourcesReport.push({ id: difference.id, verified, sources });
  if (verified) reviewed.push({ ...difference, sources: difference.sources.map(source => {
    const checked = sources.find(item => item.url === source.url);
    return { ...source, verified: Boolean(checked?.verified) };
  }), verified });
  else console.warn(`Dropped unsupported difference ${difference.id}: no source passed the page-text check`);
}
const report = {
  checked_at: new Date().toISOString(),
  kept: reviewed.length,
  dropped: history.differences.length - reviewed.length,
  kept_count: reviewed.length,
  dropped_count: history.differences.length - reviewed.length,
  differences: sourcesReport
};
await mkdir(dataDir, { recursive: true });
await writeFile(path.join(dataDir, `${id}-history.json`), `${JSON.stringify({ ...history, differences: reviewed }, null, 2)}\n`);
await writeFile(path.join(dataDir, `${id}-sources-report.json`), `${JSON.stringify(report, null, 2)}\n`);
console.log(`Source check: kept ${report.kept}, dropped ${report.dropped}`);
