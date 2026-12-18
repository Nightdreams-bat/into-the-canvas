import { createDiorama } from './diorama.js';
import { mountHotspots } from './hotspots.js';
import './ui.css';

const ROOT = '/';
const $ = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};
async function json(url) {
  try { const r = await fetch(url); if (r.ok) return await r.json(); } catch { /* optional build-time analysis */ }
  return null;
}
function verifiedSources(report, history) {
  const diffRows = Array.isArray(report?.differences) ? report.differences : [];
  const diffById = new Map(diffRows.map((d) => [d.id, d]));
  const differences = (history?.differences || []).map((d) => {
    const row = diffById.get(d.id);
    const checkedSources = new Map((row?.sources || []).map((s) => [s.url, s]));
    const sources = (d.sources || []).map((s) => {
      const check = checkedSources.get(s.url);
      return { ...s, ...(check || {}), url: s.url, verified: check?.verified === true };
    });
    const verified = row?.verified === true && sources.some((s) => s.verified);
    return { ...d, verified, sources };
  }).filter((d) => d.verified && d.sources.some((s) => s.verified));
  const sourceCount = differences.reduce((n, d) => n + d.sources.filter((s) => s.verified).length, 0);
  return {
    differences,
    checkedAt: report?.checked_at || history?.checked_at || null,
    kept: report?.kept ?? differences.length,
    dropped: report?.dropped ?? Math.max(0, (history?.differences?.length || 0) - differences.length),
    sourceCount,
  };
}

async function boot() {
  const app = document.querySelector('#app');
  if (!app) throw new Error('Expected #app root in index.html');
  app.replaceChildren();
  const stage = $('main', 'stage');
  const canvas = $('canvas', 'stage-canvas');
  canvas.setAttribute('aria-label', 'Washington Crossing the Delaware diorama');
  const loading = $('div', 'loading', 'Preparing the painting…');
  stage.append(canvas, loading);
  app.append(stage);

  const [meta, scene, history, report] = await Promise.all([
    json(`${ROOT}paintings/11417.json`), json(`${ROOT}data/11417-scene.json`),
    json(`${ROOT}data/11417-history.json`), json(`${ROOT}data/11417-sources-report.json`),
  ]);
  const imageUrl = `${ROOT}paintings/11417${meta?.originalURL ? '-hd' : ''}.jpg`;
  const depthUrl = `${ROOT}paintings/11417-depth.png`;
  const title = meta?.title || 'Washington Crossing the Delaware';
  const credit = meta?.creditLine || 'The Metropolitan Museum of Art · Open Access';
  const titleScreen = $('section', 'title-screen');
  titleScreen.innerHTML = '<div class="title-copy"><p class="eyebrow">A painting, stepped into</p><h1>Into the Canvas</h1><p class="painting-title"></p><button class="button button-primary enter-button" type="button">Step inside</button></div>';
  titleScreen.querySelector('.painting-title').textContent = `${title} · ${meta?.artist || 'Emanuel Leutze'}, ${meta?.date || '1851'}`;
  const enterButton = titleScreen.querySelector('.enter-button');
  stage.append(titleScreen);

  const topbar = $('header', 'topbar');
  const brand = $('div', 'brand', 'INTO THE CANVAS');
  const controls = $('div', 'controls');
  const tourButton = $('button', 'button button-quiet', 'Tour'); tourButton.type = 'button';
  const realityButton = $('button', 'button button-toggle', 'Show Reality'); realityButton.type = 'button';
  realityButton.setAttribute('aria-pressed', 'false');
  realityButton.setAttribute('aria-label', 'Switch to historical reality');
  controls.append(tourButton, realityButton); topbar.append(brand, controls); stage.append(topbar);

  const card = $('aside', 'story-card'); card.hidden = true; card.setAttribute('aria-live', 'polite');
  const realityPanel = $('section', 'reality-panel'); realityPanel.hidden = true;
  const creditLine = $('div', 'credit-line', credit); stage.append(card, realityPanel, creditLine);
  const tourNav = $('div', 'tour-nav'); tourNav.hidden = true;
  const prev = $('button', 'button button-quiet', 'Previous'); prev.type = 'button';
  const next = $('button', 'button button-quiet', 'Next'); next.type = 'button';
  const stopTour = $('button', 'button button-quiet', 'Stop tour'); stopTour.type = 'button';
  tourNav.append(prev, next, stopTour); stage.append(tourNav);

  let reality = false, tourIndex = -1, tourTimer = 0, hotspots, diorama;
  const tourSpots = (scene?.hotspots || []).slice().sort((a, b) => (a.tour_order ?? 999) - (b.tour_order ?? 999));
  tourButton.hidden = tourSpots.length === 0;
  function showStory(spot) {
    diorama.focus(Number(spot.x), Number(spot.y));
    card.replaceChildren();
    const close = $('button', 'icon-button', '×'); close.type = 'button'; close.setAttribute('aria-label', 'Close story'); close.onclick = () => { card.hidden = true; hotspots?.highlight(''); diorama.resetFocus(); };
    card.append(close, $('p', 'eyebrow', 'DETAIL'), $('h2', '', spot.label || 'Painting detail'), $('p', 'who', spot.who_or_what || ''), $('p', 'story-copy', spot.story || 'Explore this detail in the painting.'));
    card.hidden = false; hotspots?.highlight(spot.id);
  }
  function showReality() {
    realityPanel.replaceChildren();
    const checkedDate = verified.checkedAt ? new Date(verified.checkedAt) : null;
    const dateText = checkedDate && !Number.isNaN(checkedDate.valueOf()) ? checkedDate.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }) : 'date unavailable';
    realityPanel.append($('p', 'eyebrow', 'THE HISTORICAL RECORD'), $('p', 'reality-summary', history?.summary || 'Historical analysis is not available yet.'), $('p', 'checked-line', `Sources fetched and checked automatically on ${dateText}. ${verified.kept} kept · ${verified.dropped} dropped.`));
    if (!verified.differences.length) realityPanel.append($('p', 'empty-note', 'Verified history sources are not available yet. The painting and reality lighting can still be explored.'));
    for (const diff of verified.differences) {
      const item = $('article', 'difference-card');
      item.append($('h3', '', diff.topic || 'Difference'), $('p', 'field-label', 'In the painting:'), $('p', '', diff.painting_shows || ''), $('p', 'field-label', 'In history:'), $('p', '', diff.history_says || ''));
      const links = $('p', 'source-links');
      for (const source of diff.sources.filter((s) => s.verified)) {
        const a = $('a', '', source.title || 'Source'); a.href = source.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.dataset.differenceId = diff.id;
        a.dataset.verified = 'true'; links.append(a);
      }
      if (links.childElementCount) item.append(links);
      if (diff.hotspot_id) item.addEventListener('mouseenter', () => hotspots?.highlight(diff.hotspot_id));
      item.addEventListener('mouseleave', () => hotspots?.highlight(''));
      realityPanel.append(item);
    }
  }
  const verified = verifiedSources(report, history);

  try {
    diorama = await createDiorama({ canvas, imageUrl, depthUrl, onFrame: () => hotspots?.update() });
    loading.remove();
    hotspots = mountHotspots({ container: stage, hotspots: tourSpots, diorama, onSelect: showStory });
    function setReality(value) {
      reality = Boolean(value); diorama.setReality(reality);
      stage.classList.toggle('is-reality', reality);
      realityButton.textContent = reality ? 'Show Painting' : 'Show Reality';
      realityButton.setAttribute('aria-pressed', String(reality));
      realityButton.setAttribute('aria-label', reality ? 'Switch to painting' : 'Switch to historical reality');
      realityPanel.hidden = !reality;
      if (reality) showReality(); else hotspots.highlight('');
    }
    enterButton.addEventListener('click', () => { titleScreen.classList.add('is-dismissed'); stage.classList.add('is-entered'); diorama.enter(); });
    realityButton.addEventListener('click', () => setReality(!reality));
    function stop() { clearTimeout(tourTimer); tourTimer = 0; tourIndex = -1; tourNav.hidden = true; }
    function visit(index) {
      if (!tourSpots.length) return stop();
      tourIndex = (index + tourSpots.length) % tourSpots.length;
      const spot = tourSpots[tourIndex]; diorama.focus(Number(spot.x), Number(spot.y)); showStory(spot);
      tourNav.hidden = false; clearTimeout(tourTimer); tourTimer = setTimeout(() => visit(tourIndex + 1), 5000);
    }
    tourButton.addEventListener('click', () => visit(0)); prev.addEventListener('click', () => visit(tourIndex - 1)); next.addEventListener('click', () => visit(tourIndex + 1)); stopTour.addEventListener('click', stop);
    window.addEventListener('keydown', (event) => { if (event.key === 'Escape') { stop(); card.hidden = true; hotspots?.highlight(''); diorama.resetFocus(); } });
    // Missing scene/history analysis is optional: the painting and reality toggle remain usable.
    showReality();
  } catch (error) {
    loading.textContent = 'The painting could not be loaded. Please reload to try again.';
    console.error('Diorama initialization failed', error);
  }
}
boot();
