import * as THREE from 'three';
import { createLookAround } from './panorama/index.js';
import { createDiorama } from './diorama.js';
import { mountHotspots } from './hotspots.js';
import { createChapters } from './chapters.js';
import { createDifferenceCard } from './theme/folio-card.js';
import { createIntro } from './intro/index.js';
import { createGiltFrame } from './theme/frame.js';
import { toRoman } from './theme/ornaments.js';
import { element } from './theme/dom.js';
import { createUploadFlow } from './upload/index.js';
import { prepareDepth } from './upload/estimate-depth.js';
import './theme/renaissance.css';
import './ui.css';
import { mountEntrance } from './entrance.js';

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
  const loading = element('div', 'loading', 'Preparing the painting.');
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
  const topbar = element('header', 'topbar');
  const controls = element('div', 'controls folio-controls');
  const tourButton = button('Start tour', 'button-quiet');
  const lookButton = button('Look around', 'look-button');
  const realityButton = button('Show Reality', 'button-toggle');
  realityButton.setAttribute('aria-pressed', 'false');
  const uploadLabel = 'Bring your own painting';
  const headerUpload = button(uploadLabel, 'header-upload');
  controls.append(headerUpload, tourButton, lookButton, realityButton);
  topbar.append(element('div', 'brand', 'Into the Canvas'), controls);
  const panel = element('section', 'reality-panel folio-paper');
  panel.hidden = true;
  const credit = element('a', 'credit-line', creditText);
  credit.href = meta.objectURL;
  credit.rel = 'noopener noreferrer';
  credit.target = '_blank';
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
  const dismiss = button('x', 'icon-button');
  dismiss.setAttribute('aria-label', 'Close upload');
  dialog.append(element('h2', '', uploadLabel), dismiss);
  stage.append(topbar, panel, credit, uploadNote, modelStatus, dialog);

  const original = {
    imageUrl: meta.originalURL ? '/paintings/11417-hd.jpg' : '/paintings/11417.jpg',
    depthUrl: '/paintings/11417-depth.png',
  };
  let markers, panorama, galleryCamera;
  let looking = false;
  let curated = true;
  const diorama = await createDiorama({
    canvas,
    createGiltFrame,
    ...original,
    galleryVisible: () => !stage.parentElement.hidden && stage.classList.contains('is-entered') && !stage.classList.contains('is-looking'),
    onFrame: ({ renderer, camera, reality }) => {
      if (curated && !looking) markers?.update();
      galleryCamera = camera;
      panorama ??= createLookAround({ THREE, renderer, manual: true, onExit: returnToGallery });
      panorama.setReality(reality);
      panorama.render();
    },
  });
  let reality = false;
  function returnToGallery() {
    looking = false;
    stage.inert = false;
    stage.classList.remove('is-looking');
    if (curated) lookButton.focus({ preventScroll: true });
  }
  async function lookAround() {
    if (!curated || looking) return;
    if (!stage.classList.contains('is-entered')) enter();
    chapters.close();
    looking = true;
    stage.inert = true;
    try {
      await panorama.enter(galleryCamera);
      stage.classList.add('is-looking');
    } catch {
      returnToGallery();
      modelStatus.textContent = 'Could not load the surrounding view. Try Look around again.';
    }
  }
  lookButton.onclick = lookAround;
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    panorama?.dispose();
    diorama.dispose();
  });

  function closeStory() {
    chapters.close();
    if (curated && !reality) tourButton.focus({ preventScroll: true });
  }
  function startStory() {
    if (!stage.classList.contains('is-entered')) enter();
    chapters.visit(0);
  }

  const notes = new Map();
  function highlightDifference(difference) {
    markers.highlight(difference.hotspot_id);
    for (const [id, note] of notes) note.classList.toggle('is-current', difference.id === id);
  }

  function selectSpot(spot) {
    if (!reality) {
      chapters.visit(spots.indexOf(spot));
      return;
    }
    const match = differences.find(diff => diff.hotspot_id === spot.id);
    if (match) {
      highlightDifference(match);
      panel.scrollTop = notes.get(match.id).offsetTop;
    }
  }

  markers = mountHotspots({ container: stage, hotspots: spots, diorama, onSelect: selectSpot });
  const chapters = createChapters({ stage, spots, diorama, differences, markers, onClose: closeStory, lookAround });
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
    for (const fact of note.querySelectorAll('p, blockquote, a')) fact.dataset.source = '11417-history.json#' + difference.id;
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
    chapters.close();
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
      highlightDifference(differences[0]);
      panel.scrollTop = 0;
    }
  }

  function enter() {
    intro.destroy();
    stage.classList.add('is-entered');
    diorama.enter();
    (curated ? tourButton : realityButton).focus({ preventScroll: true });
  }
  async function loadPainting(source = original) {
    if (!await diorama.loadPainting(source)) return;
    curated = source === original;
    stage.classList.toggle('is-upload', !curated);
    index.hidden = lookButton.hidden = !curated;
    credit.hidden = !curated;
    uploadNote.hidden = curated;
    canvas.setAttribute('aria-label', curated ? meta.title : 'Your painting');
    setReality(false);
    enter();
  }
  function openUpload() {
    if (dialog.open) return;
    if (looking) panorama.exit();
    dialog.showModal();
  }
  function modelReady({ device, dtype }) {
    modelStatus.textContent = 'Depth model ready';
    modelStatus.dataset.device = device;
    modelStatus.dataset.dtype = dtype;
  }
  headerUpload.onclick = openUpload;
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
  tourButton.onclick = startStory;
  realityButton.onclick = () => setReality(!reality);
  window.addEventListener('keydown', event => {
    if (stage.parentElement.hidden || event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    if (reality) setReality(false);
    else closeStory();
  });
  window.addEventListener('hashchange', () => {
    if (location.hash === '#painting') return;
    if (looking) panorama.exit();
    dialog.close();
  });
  const intro = createIntro({
    container: stage, painting: original.imageUrl, depth: original.depthUrl,
    onBegin: startStory, onUpload: openUpload, onLookAround: lookAround,
    onGallery: () => { location.hash = ''; },
  });
  loading.remove();
  function preload() {
    modelStatus.textContent = 'Preparing depth model.';
    prepareDepth().then(modelReady).catch(() => {
      modelStatus.textContent = 'Depth model unavailable';
    });
  }
  if ('requestIdleCallback' in window) window.requestIdleCallback(preload, { timeout: 2000 });
  else setTimeout(preload, 100);
}

mountEntrance(() => boot().catch(error => {
  document.querySelector('.loading').textContent = 'The painting could not be loaded. Please reload to try again.';
  console.error(error);
}));
