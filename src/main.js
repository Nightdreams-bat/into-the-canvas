import { createDiorama } from './diorama.js';
import { mountHotspots } from './hotspots.js';
import { createStoryCard, createDifferenceCard } from './theme/folio-card.js';
import { createTitlePage } from './theme/title-page.js';
import { createGiltFrame } from './theme/frame.js';
import { toRoman } from './theme/ornaments.js';
import { element } from './theme/dom.js';
import { createUploadFlow } from './upload/index.js';
import { prepareDepth } from './upload/estimate-depth.js';
import './theme/renaissance.css';
import './ui.css';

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
    if (difference.verified !== true || row?.verified !== true) return [];
    const passed = new Set(row.sources.filter(source => source.verified && source.quoteFound).map(source => source.url));
    const sources = difference.sources.filter(source =>
      source.verified === true && source.quote && passed.has(source.url) && /^https?:\/\//i.test(source.url)
    );
    return sources.length ? [{ ...difference, sources }] : [];
  });
}

function renderStoryCard(data) {
  return createStoryCard({ ...data, order: data.tour_order });
}

function renderDifferenceCard(data) {
  const article = createDifferenceCard(data);
  for (const link of article.querySelectorAll('a')) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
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
  const creditText = 'The Metropolitan Museum of Art · ' + meta.creditLine;
  const titleScreen = createTitlePage({
    title: 'Into the Canvas',
    subtitle: meta.title + ' · ' + meta.artist + ', ' + meta.date,
    credit: creditText,
    onEnter: enter,
  });
  titleScreen.querySelector('button').setAttribute('aria-label', 'Step inside');
  const topbar = element('header', 'topbar');
  const controls = element('div', 'controls folio-controls');
  const tourButton = button('Tour', 'button-quiet');
  const realityButton = button('Show Reality', 'button-toggle');
  realityButton.setAttribute('aria-pressed', 'false');
  const uploadLabel = 'Bring your own painting';
  const titleUpload = button(uploadLabel, 'title-upload');
  const headerUpload = button(uploadLabel, 'header-upload');
  titleScreen.querySelector('.folio-title-copy').append(titleUpload);
  controls.append(headerUpload, tourButton, realityButton);
  topbar.append(element('div', 'brand', 'Into the Canvas'), controls);
  const card = element('aside', 'story-card');
  card.hidden = true;
  card.setAttribute('aria-live', 'polite');
  const panel = element('section', 'reality-panel folio-paper');
  panel.hidden = true;
  const credit = element('a', 'credit-line', creditText);
  credit.href = meta.objectURL;
  credit.rel = 'noopener noreferrer';
  credit.target = '_blank';
  const tourNav = element('nav', 'tour-nav folio-controls');
  tourNav.setAttribute('aria-label', 'Guided tour');
  tourNav.hidden = true;
  const previous = button('Previous');
  const next = button('Next');
  const stop = button('Stop tour');
  const order = element('span', 'tour-order');
  tourNav.append(previous, order, next, stop);
  const modelStatus = element('small', 'model-status');
  const uploadNote = element('aside', 'upload-note folio-paper');
  const back = button('Back to Washington Crossing the Delaware');
  uploadNote.append(
    element('p', '', 'Your painting. 3D depth made on this device. No history check for uploaded paintings.'),
    back,
  );
  uploadNote.hidden = true;
  const dialog = element('dialog', 'upload-dialog folio-paper');
  dialog.setAttribute('aria-label', uploadLabel);
  const dismiss = button('×', 'icon-button');
  dismiss.setAttribute('aria-label', 'Close upload');
  dialog.append(element('h2', '', uploadLabel), dismiss);
  stage.append(titleScreen, topbar, card, panel, credit, tourNav, uploadNote, modelStatus, dialog);

  const original = {
    imageUrl: meta.originalURL ? '/paintings/11417-hd.jpg' : '/paintings/11417.jpg',
    depthUrl: '/paintings/11417-depth.png',
  };
  let markers;
  let curated = true;
  const diorama = await createDiorama({
    canvas,
    createGiltFrame,
    ...original,
    onFrame: () => { if (curated) markers?.update(); },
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
    diorama.setPanel(null);
  }

  function showStory(spot) {
    selected = spot.id;
    diorama.focus(spot.x, spot.y);
    markers.highlight(spot.id);
    const close = button('×', 'icon-button');
    close.setAttribute('aria-label', 'Close story');
    close.onclick = closeStory;
    card.replaceChildren(close, renderStoryCard(spot));
    card.hidden = false;
    diorama.setPanel(card);
    card.scrollTop = 0;
  }

  function visit(index) {
    clearTimeout(timer);
    tourIndex = (index + spots.length) % spots.length;
    showStory(spots[tourIndex]);
    order.textContent = toRoman(tourIndex + 1) + ' / ' + toRoman(spots.length);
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
      panel.scrollTop = notes.get(match.id).offsetTop;
    }
  }

  markers = mountHotspots({ container: stage, hotspots: spots, diorama, onSelect: selectSpot });
  const index = element('nav', 'detail-index');
  index.setAttribute('aria-label', 'Painting details');
  for (const spot of spots) {
    const item = button(spot.label);
    item.prepend(element('span', '', toRoman(spot.tour_order)));
    item.onclick = () => selectSpot(spot);
    index.append(item);
  }
  stage.append(index);
  panel.append(element('h2', '', 'The historical record'));
  if (differences.length) {
    panel.append(element('p', 'reality-summary', history.summary));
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
  if (differences.length) {
    const date = new Date(report.checked_at).toLocaleDateString('en-GB', {
      year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
    });
    panel.append(element('p', 'checked-line', 'Sources fetched and checked automatically on ' + date));
  }

  function setReality(value) {
    const fromStory = !card.hidden && differences.find(diff => diff.hotspot_id === selected);
    closeStory();
    reality = value;
    document.documentElement.dataset.mode = value ? 'reality' : 'painting';
    diorama.setReality(value);
    stage.classList.toggle('is-reality', value);
    realityButton.textContent = value ? 'Show Painting' : 'Show Reality';
    realityButton.setAttribute('aria-pressed', String(value));
    panel.hidden = !value || !curated;
    diorama.setPanel(panel.hidden ? null : panel);
    tourButton.hidden = value || !curated;
    const active = value ? differences.map(diff => diff.hotspot_id) : null;
    markers.setEnabled(curated ? active : []);
    if (curated && value && differences.length) {
      highlightDifference(fromStory || differences[0]);
      panel.scrollTop = fromStory ? notes.get(fromStory.id).offsetTop : 0;
    }
  }

  function enter() {
    titleScreen.classList.add('is-dismissed');
    titleScreen.inert = true;
    stage.classList.add('is-entered');
    diorama.enter();
    (curated ? tourButton : realityButton).focus({ preventScroll: true });
  }
  async function loadPainting(source = original) {
    if (!await diorama.loadPainting(source)) return;
    curated = source === original;
    stage.classList.toggle('is-upload', !curated);
    index.hidden = !curated;
    credit.hidden = !curated;
    uploadNote.hidden = curated;
    canvas.setAttribute('aria-label', curated ? meta.title : 'Your painting');
    setReality(false);
    enter();
  }
  function openUpload() {
    if (dialog.open) return;
    stopTour();
    dialog.showModal();
  }
  function modelReady({ device, dtype }) {
    modelStatus.textContent = 'Depth model ready';
    modelStatus.dataset.device = device;
    modelStatus.dataset.dtype = dtype;
  }
  titleUpload.onclick = headerUpload.onclick = openUpload;
  dismiss.onclick = () => dialog.requestClose();
  back.onclick = async () => {
    back.disabled = true;
    try { await loadPainting(); }
    finally { back.disabled = false; }
  };
  createUploadFlow({
    container: dialog,
    onStart: openUpload,
    async onReady(result) {
      try {
        await loadPainting(result);
        modelReady(result);
        dialog.close();
        realityButton.focus({ preventScroll: true });
      } finally {
        result.imageBitmap.close();
      }
    },
  });
  tourButton.onclick = () => visit(0);
  previous.onclick = () => visit(tourIndex - 1);
  next.onclick = () => visit(tourIndex + 1);
  stop.onclick = closeStory;
  realityButton.onclick = () => setReality(!reality);
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || dialog.open) return;
    if (reality) setReality(false);
    else closeStory();
  });
  loading.remove();
  function preload() {
    modelStatus.textContent = 'Preparing depth model…';
    prepareDepth().then(modelReady).catch(() => {
      modelStatus.textContent = 'Depth model unavailable';
    });
  }
  if ('requestIdleCallback' in window) window.requestIdleCallback(preload, { timeout: 2000 });
  else setTimeout(preload, 100);
}

boot().catch(error => {
  document.querySelector('.loading').textContent = 'The painting could not be loaded. Please reload to try again.';
  console.error(error);
});
