import { createDiorama } from './diorama.js';
import { mountHotspots } from './hotspots.js';
import './ui.css';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(label, className = '') {
  const node = element('button', 'button ' + className, label);
  node.type = 'button';
  return node;
}

async function json(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Unable to load ' + url);
  return response.json();
}

function verifiedDifferences(history, report) {
  const checks = new Map(report.differences.map(row => [row.id, row]));
  return history.differences.flatMap(difference => {
    const row = checks.get(difference.id);
    if (!difference.verified || !row?.verified) return [];
    const passed = new Set(row.sources.filter(source => source.verified).map(source => source.url));
    const sources = difference.sources.filter(source =>
      source.verified !== false && passed.has(source.url) && /^https?:\/\//i.test(source.url)
    );
    return sources.length ? [{ ...difference, sources }] : [];
  });
}

function renderStoryCard(data) {
  const article = element('article', 'story-content');
  article.append(
    element('h2', '', data.label),
    element('p', 'who', data.who_or_what),
    element('p', 'story-copy', data.story),
  );
  return article;
}

function renderDifferenceCard(data) {
  const article = element('article', 'difference-card');
  article.append(
    element('h3', '', data.topic),
    element('p', 'field-label', 'In the painting:'),
    element('p', '', data.painting_shows),
    element('p', 'field-label', 'In history:'),
    element('p', '', data.history_says),
  );
  for (const source of data.sources) {
    const note = element('div', 'source-links');
    if (source.quote) note.append(element('blockquote', '', source.quote));
    const link = element('a', '', source.title);
    link.href = source.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    note.append(link);
    article.append(note);
  }
  return article;
}

async function boot() {
  const stage = element('main', 'stage');
  const canvas = element('canvas', 'stage-canvas');
  canvas.setAttribute('aria-label', 'Washington Crossing the Delaware diorama');
  const loading = element('div', 'loading', 'Preparing the painting…');
  loading.setAttribute('role', 'status');
  stage.append(canvas, loading);
  document.getElementById('app').replaceChildren(stage);

  const [meta, scene, history, report] = await Promise.all([
    json('/paintings/11417.json'), json('/data/11417-scene.json'),
    json('/data/11417-history.json'), json('/data/11417-sources-report.json'),
  ]);
  const spots = [...scene.hotspots].sort((a, b) => a.tour_order - b.tour_order);
  const differences = verifiedDifferences(history, report);
  const titleScreen = element('section', 'title-screen');
  const titleCopy = element('div', 'title-copy');
  const enterButton = button('Step inside', 'button-primary enter-button');
  titleCopy.append(
    element('h1', '', 'Into the Canvas'),
    element('p', 'painting-title', meta.title + ' · ' + meta.artist + ', ' + meta.date),
    enterButton,
  );
  titleScreen.append(titleCopy);
  const topbar = element('header', 'topbar');
  const controls = element('div', 'controls');
  const tourButton = button('Tour', 'button-quiet');
  const realityButton = button('Show Reality', 'button-toggle');
  realityButton.setAttribute('aria-pressed', 'false');
  controls.append(tourButton, realityButton);
  topbar.append(element('div', 'brand', 'Into the Canvas'), controls);
  const card = element('aside', 'story-card');
  card.hidden = true;
  card.setAttribute('aria-live', 'polite');
  const panel = element('section', 'reality-panel');
  panel.hidden = true;
  const credit = element('a', 'credit-line', 'The Metropolitan Museum of Art · ' + meta.creditLine);
  credit.href = meta.objectURL;
  credit.rel = 'noopener noreferrer';
  credit.target = '_blank';
  const tourNav = element('nav', 'tour-nav');
  tourNav.hidden = true;
  const previous = button('Previous');
  const next = button('Next');
  const stop = button('Stop tour');
  tourNav.append(previous, next, stop);
  stage.append(titleScreen, topbar, card, panel, credit, tourNav);

  let markers;
  const diorama = await createDiorama({
    canvas,
    imageUrl: meta.originalURL ? '/paintings/11417-hd.jpg' : '/paintings/11417.jpg',
    depthUrl: '/paintings/11417-depth.png',
    onFrame: () => markers?.update(),
  });
  let reality = false;
  let tourIndex = -1;
  let timer;
  let selected;

  function stopTour() {
    clearTimeout(timer);
    tourIndex = -1;
    tourNav.hidden = true;
  }

  function closeStory() {
    stopTour();
    card.hidden = true;
    markers.highlight('');
    diorama.resetFocus();
  }

  function showStory(spot) {
    selected = spot.id;
    diorama.focus(spot.x, spot.y);
    markers.highlight(spot.id);
    const close = button('×', 'icon-button');
    close.setAttribute('aria-label', 'Close story');
    close.onclick = closeStory;
    card.classList.toggle('on-left', spot.x > 0.6);
    card.replaceChildren(close, renderStoryCard(spot));
    card.hidden = false;
  }

  function visit(index) {
    clearTimeout(timer);
    tourIndex = (index + spots.length) % spots.length;
    showStory(spots[tourIndex]);
    tourNav.hidden = false;
    timer = setTimeout(() => visit(tourIndex + 1), 5000);
  }

  const notes = new Map();
  function highlightDifference(difference) {
    markers.highlight(difference.hotspot_id);
    for (const [id, note] of notes) note.classList.toggle('is-current', difference.id === id);
  }

  function selectSpot(spot) {
    if (!reality) {
      stopTour();
      showStory(spot);
      return;
    }
    const match = differences.find(diff => diff.hotspot_id === spot.id);
    if (match) {
      highlightDifference(match);
      notes.get(match.id).scrollIntoView({ block: 'nearest' });
    }
  }

  markers = mountHotspots({ container: stage, hotspots: spots, diorama, onSelect: selectSpot });
  panel.append(element('h2', '', 'The historical record'));
  if (differences.length) {
    panel.append(element('p', 'reality-summary', history.summary));
    const date = new Date(report.checked_at).toLocaleDateString('en-GB', {
      year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
    });
    panel.append(element('p', 'checked-line', 'Sources fetched and checked automatically on ' + date));
  } else {
    panel.append(element('p', '', 'No historical sources passed verification.'));
  }
  for (const difference of differences) {
    const note = renderDifferenceCard(difference);
    note.dataset.differenceId = difference.id;
    note.addEventListener('pointerenter', () => highlightDifference(difference));
    note.addEventListener('focusin', () => highlightDifference(difference));
    note.addEventListener('click', () => highlightDifference(difference));
    notes.set(difference.id, note);
    panel.append(note);
  }

  function setReality(value) {
    const fromStory = !card.hidden && differences.find(diff => diff.hotspot_id === selected);
    closeStory();
    reality = value;
    diorama.setReality(value);
    stage.classList.toggle('is-reality', value);
    realityButton.textContent = value ? 'Show Painting' : 'Show Reality';
    realityButton.setAttribute('aria-pressed', String(value));
    panel.hidden = !value;
    tourButton.hidden = value;
    markers.setEnabled(value ? differences.map(diff => diff.hotspot_id) : null);
    if (value && differences.length) {
      highlightDifference(fromStory || differences[0]);
      panel.scrollTop = 0;
      if (fromStory) notes.get(fromStory.id).scrollIntoView({ block: 'nearest' });
    }
  }

  enterButton.onclick = () => {
    titleScreen.classList.add('is-dismissed');
    titleScreen.inert = true;
    stage.classList.add('is-entered');
    diorama.enter();
    tourButton.focus({ preventScroll: true });
  };
  tourButton.onclick = () => visit(0);
  previous.onclick = () => visit(tourIndex - 1);
  next.onclick = () => visit(tourIndex + 1);
  stop.onclick = closeStory;
  realityButton.onclick = () => setReality(!reality);
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (reality) setReality(false);
    else closeStory();
  });
  loading.remove();
}

boot().catch(error => {
  document.querySelector('.loading').textContent = 'The painting could not be loaded. Please reload to try again.';
  console.error(error);
});
