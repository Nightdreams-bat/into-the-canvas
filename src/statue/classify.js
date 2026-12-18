export const names = {
  washington: 'George Washington',
  napoleon: 'Napoleon Bonaparte',
  'joan-of-arc': 'Joan of Arc',
  'prince-eugene': 'Prince Eugene of Savoy',
  unknown: 'Unknown statue',
};

export function unit(vector) {
  const size = Math.hypot(...vector);
  return Array.from(vector, v => v / size);
}

function dot(a, b) {
  return a.reduce((sum, value, i) => sum + value * b[i], 0);
}

export function evidence(vector, classes, omit) {
  return Object.entries(classes).map(([id, { photos, text }]) => {
    const similarities = photos.filter(p => p !== omit)
      .map(p => Math.max(...p.map(view => dot(vector, view)))).sort((a,b) => b-a);
    const visual = 0.8 * similarities[0] + 0.2 * similarities[1];
    return { id, visual, language: dot(vector, text) };
  });
}


// A partial correction for tightly clustered classes. Estimate similarity
// within each leader without ever comparing two views of the same photo.
export function calibrate(classes) {
  const mean = values => values.reduce((a,b) => a+b, 0) / values.length;
  const leaders = Object.keys(classes).filter(id => id !== 'unknown');
  const cohesion = leaders.map(id => mean(classes[id].photos.map(photo =>
    evidence(photo[0], classes, photo).find(row => row.id === id).visual)));
  const offsets = Object.fromEntries(leaders.map((id,i) => [id, 0.4 * (cohesion[i] - mean(cohesion))]));

  // Pick the smallest cutoff rejecting 80% of leave-one-out negatives.
  const negatives = classes.unknown.photos.map(photo => {
    const rows = evidence(photo[0], classes, photo);
    const scores = rank(rows, offsets, 0);
    return scores.find(r => r.id !== 'unknown').score - scores.find(r => r.id === 'unknown').score;
  }).sort((a,b) => a-b);
  const cutoff = negatives[Math.ceil(0.8 * negatives.length) - 1];
  return { offsets, threshold: Math.ceil(cutoff * 1000) / 1000 };
}

function rank(rows, offsets, threshold) {
  const other = rows.find(row => row.id === 'unknown');
  return rows.map(({ id, visual, language }) => ({
    id, score: id === 'unknown' ? threshold + 0.3 * visual : visual + language - other.language - offsets[id],
  })).sort((a,b) => b.score - a.score);
}

export function classify(vector, classes, { offsets, threshold }) {
  const ranked = rank(evidence(vector, classes), offsets, threshold);
  const { id, score } = ranked[0];
  // Relative softmax confidence, not an empirical probability of correctness.
  const confidence = 1 / ranked.reduce((s, row) => s + Math.exp((row.score - score) / 0.025), 0);
  return { id, name: names[id], confidence, ranked };
}
