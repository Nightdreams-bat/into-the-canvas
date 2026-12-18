import { readFile, writeFile } from 'node:fs/promises';

const historyFile = new URL('../public/data/11417-history.json', import.meta.url);
const reportFile = new URL('./11417-sources-report.json', historyFile);
const history = JSON.parse(await readFile(historyFile, 'utf8'));
const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const entities = {
  amp: '&', lt: '<', gt: '>', nbsp: ' ', quot: '"', apos: "'",
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—'
};
function decode(match, key) {
  if (!key.startsWith('#')) return entities[key] ?? match;
  const code = key[1].toLowerCase() === 'x'
    ? parseInt(key.slice(2), 16) : Number(key.slice(1));
  return code <= 0x10ffff ? String.fromCodePoint(code) : match;
}
function normalize(text) {
  return text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}
function pageText(html) {
  return normalize(html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|template|head)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, decode));
}

async function check({ url, quote }) {
  let status = 0;
  let quoteFound = false;
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': userAgent },
      redirect: 'follow',
      signal: AbortSignal.timeout(15_000)
    });
    status = response.status;
    const target = normalize(quote);
    quoteFound = target.length > 0 && pageText(await response.text()).includes(target);
  } catch (error) {
    console.warn(url, error.message);
  }
  const verified = status === 200 && quoteFound;
  if (!verified) console.warn('Unverified', url, { status, quoteFound });
  return { url, status, quoteFound, checkedAt: new Date().toISOString(), verified };
}

const differences = [];
let primaryPassed = false;
for (const difference of history.differences) {
  const sources = await Promise.all(difference.sources.map(check));
  sources.forEach(({ verified }, i) => {
    const source = difference.sources[i];
    source.verified = verified;
    if (verified && source.kind === 'primary') primaryPassed = true;
  });
  difference.verified = sources.some(source => source.verified);
  differences.push({ id: difference.id, verified: difference.verified, sources });
}

const checks = differences.flatMap(d => d.sources);
const counts = {
  kept: differences.length,
  verified: differences.filter(d => d.verified).length,
  checked: checks.length,
  passing: checks.filter(s => s.verified).length
};
// Keep failed rows for diagnosis. Never discard historical data on network failure.
const report = { checked_at: new Date().toISOString(), ...counts, dropped: 0, differences };
await writeFile(reportFile, JSON.stringify(report, null, 2) + '\n');
await writeFile(historyFile, JSON.stringify(history, null, 2) + '\n');
console.table([{
  'Differences kept': counts.kept,
  'Verified': counts.verified,
  'Sources checked': counts.checked,
  'Sources passing': counts.passing
}]);
if (counts.verified < 3 || counts.verified !== counts.kept || !primaryPassed) process.exitCode = 1;
