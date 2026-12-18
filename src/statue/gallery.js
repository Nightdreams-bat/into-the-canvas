import * as THREE from 'three';
import { element } from '../theme/dom.js';
import { createReader } from '../chapters.js';
import { createWorldReveal } from '../reveal/index.js';
import { estimateDepth } from '../upload/estimate-depth.js';
import { createStatueCapture, recognizeStatue } from './index.js';
import { names, classify } from './classify.js';
import './gallery.css';

// Full-frame CLIP descriptors are already in the reference bank. Each sample
// also has a cached Depth Anything map, so neither model blocks the demo.
const samples = [
  ['washington', '187938308', .41, .22],
  ['napoleon', '9593925', .54, .29],
  ['joan-of-arc', '6204270', .41, .22],
  ['prince-eugene', '137816436', .66, .18],
];
const base = id => '/leaders/' + id + '/';
async function json(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Unable to load gallery data.');
  return response.json();
}
async function image(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}
function link(text, url) {
  const a = element('a', '', text);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

function readBattle(stage, leader, painting) {
  const { battle, chapters, legacy } = leader;
  const pages = [...chapters, { title: 'Legacy' }];
  const bar = element('div', 'battle-heading');
  const date = /^\d{4}-/.test(battle.date)
    ? new Date(battle.date).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' })
    : battle.date;
  bar.append(element('strong', '', leader.name), element('span', '', battle.name + ' · ' + date));
  painting.className = 'battle-art';
  painting.alt = leader.imagery_note;
  painting.draggable = false;
  const { x, y } = battle.origin;
  const views = [
    [x, y, 1], [.38, .43, 1.3], [.58, .48, 1.65], [.72, .56, 1.95],
    [.52, .62, 1.5], [x, y, 1.6],
  ];
  const viewFor = i => i === chapters.length ? [x, y, 1.24] : views[i] || views[0];
  const ratio = painting.naturalWidth / painting.naturalHeight;
  painting.style.width = 'max(100vw, ' + ratio*100 + 'dvh)';
  // Align a point in the painting with the light, clamping the translation
  // so dragging to either edge never exposes the background.
  function frame(u, v, zoom, targetX = x, targetY = y) {
    const width = Math.max(innerWidth, innerHeight*ratio) * zoom;
    const height = width / ratio;
    const pan = (size, screen, point, target) =>
      Math.min(0, Math.max(screen - size, screen*target - size*point));
    const dx = pan(width, innerWidth, u, targetX);
    const dy = pan(height, innerHeight, v, targetY);
    painting.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + zoom + ')';
  }
  stage.style.setProperty('--origin', x*100 + '% ' + y*100 + '%');
  stage.append(painting, element('div', 'battle-light'), bar);
  const reader = createReader(stage, pages.map(p => p.title), visit, explore);
  const { prose, stop, next, previous } = reader;
  const resume = element('button', 'resume', 'Return to chapters');
  stage.append(resume);
  let current = 0;
  function visit(i) {
    current = i;
    const page = pages[i];
    const last = i === chapters.length;
    stage.classList.remove('exploring');
    frame(...viewFor(i));
    resume.hidden = true;
    stop.textContent = 'Look around';
    reader.show(i, page.title, page.data_source || leader.id + '#legacy', false,
      last ? 'Look around →' : 'Next →', last ? explore : () => visit(i+1));
    prose.replaceChildren();
    if (last) {
      for (const fact of legacy.filter(f => f.verified)) {
        const p = element('p', '', fact.text);
        for (const [j, source] of fact.sources.entries()) {
          const note = link(' [' + (j+1) + ']', source.url);
          note.title = source.title + ' — ' + source.quote;
          note.setAttribute('aria-label', source.title);
          p.append(note);
        }
        prose.append(p);
      }
    } else {
      for (const line of [page.hook, ...page.beats]) prose.append(element('p', '', line));
      prose.append(link('Historical source ↗', page.data_source));
      if (page.quote) {
        prose.append(element('blockquote', '', '“' + page.quote.text + '”'),
          link(page.quote.source, page.quote.url));
      }
    }
  }
  function explore() {
    stage.classList.remove('in-story');
    stage.classList.add('exploring');
    frame(.5, .5, 1.3, .5, .5);
    reader.chapter.hidden = true;
    resume.hidden = false;
    resume.focus();
  }
  resume.onclick = () => visit(current);
  painting.onpointerdown = e => painting.setPointerCapture(e.pointerId);
  painting.onpointermove = e => {
    if (!stage.classList.contains('exploring') || (e.pointerType !== 'mouse' && !e.buttons)) return;
    frame(e.clientX/innerWidth, e.clientY/innerHeight, 1.3, .5, .5);
  };
  stage.parentElement.onkeydown = e => {
    if (resume.hidden) {
      if (e.key === 'ArrowRight') next.click();
      if (e.key === 'ArrowLeft') previous.click();
    }
  };
  visit(0);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const fit = Math.min(innerWidth, innerHeight*ratio);
    const dx = (innerWidth-fit)/2, dy = (innerHeight-fit/ratio)/2;
    painting.animate([
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + fit/painting.offsetWidth + ')' },
      { transform: painting.style.transform },
    ], { duration: 1200, easing: 'ease-in-out' });
  }
  const resize = () => {
    if (!resume.hidden) frame(.5, .5, 1.3, .5, .5);
    else frame(...viewFor(current));
  };
  window.addEventListener('resize', resize);
  return () => window.removeEventListener('resize', resize);
}

export function openStatues() {
  const dialog = element('dialog', 'statues');
  dialog.setAttribute('aria-label', 'Bring a statue to life');
  dialog.innerHTML = `
    <div class="statue-bar">
      <button class="leave">← Back to the gallery</button>
      <button class="again" hidden>Try another statue</button>
      <button class="credits">Credits</button>
    </div>
    <section class="selection">
      <h2>Bring a statue to life</h2>
      <p role="status"></p>
      <div class="samples"></div>
      <div class="camera"></div>
    </section>
    <div class="identifying" role="status" hidden></div>
    <section class="battle" hidden></section>
    <dialog class="attribution" aria-label="Image credits">
      <button>Close ×</button>
      <h2>Image credits</h2>
      <p>Statue photographs via Wikimedia Commons. Cropped, depth-mapped and recolored for the animation. Adaptations retain the listed licenses.</p>
    </dialog>`;
  document.body.append(dialog);
  const find = s => dialog.querySelector(s);
  const selection = find('.selection'), busy = find('.identifying'), stage = find('.battle');
  const again = find('.again'), credits = find('.attribution');
  const capture = createStatueCapture({ container: find('.camera'), onPhoto: bitmap => begin(bitmap), preload: false });
  let generation = 0, reveal, renderer, timer, stopReading;
  function reset(message = '') {
    generation++;
    clearTimeout(timer);
    stopReading?.();
    stopReading = null;
    capture.stop();
    reveal?.dispose();
    reveal = null;
    dialog.onkeydown = null;
    dialog.classList.remove('playing');
    stage.className = 'battle';
    stage.replaceChildren();
    busy.replaceChildren();
    stage.hidden = busy.hidden = again.hidden = true;
    selection.hidden = false;
    find('.selection [role=status]').textContent = message;
    dialog.scrollTop = 0;
    find('.samples button')?.focus({ preventScroll: true });
  }
  find('.leave').onclick = () => dialog.close();
  again.onclick = () => reset();
  find('.credits').onclick = () => credits.showModal();
  find('.attribution button').onclick = () => credits.close();
  dialog.onclose = () => {
    reset();
    capture.destroy();
    renderer?.dispose();
    renderer?.forceContextLoss();
    dialog.remove();
  };

  let bank;
  for (const [id, number, x, y] of samples) {
    const file = 'reference-' + number + '.jpg';
    const button = element('button');
    const photo = new Image();
    photo.alt = '';
    photo.src = base(id) + 'refs/' + file;
    button.append(photo, element('span', '', names[id]));
    find('.samples').append(button);
    const credit = element('p');
    credits.append(credit);
    const licenses = json(base(id) + 'refs/LICENSES.json').then(rows => {
      const row = rows.find(r => r.file === file);
      credit.append(link(names[id], row.source), ' · ' + row.author + ' · ', link(row.license, row.licenseUrl));
      return rows.filter(r => r.split === 'reference').indexOf(row);
    }).catch(() => {
      credit.append(link(names[id] + ' credits', base(id) + 'refs/LICENSES.json'));
      return -1;
    });
    button.onclick = () => begin(photo, { id, licenses, heart: { x, y } });
  }
  credits.append(element('p', '', 'Battle scenes are imagined from the historical record.'));
  dialog.showModal();

  async function begin(input, sample) {
    capture.stop();
    const run = ++generation;
    selection.hidden = true;
    again.hidden = busy.hidden = false;
    const status = element('p', '', sample ? 'Reading the stone…' :
      'Identifying the statue on this device. The first model download may take a moment.');
    busy.replaceChildren(status);
    dialog.scrollTop = 0;
    try {
      const photo = element('canvas');
      if (sample) await input.decode();
      if (run !== generation) return;
      const width = input.naturalWidth || input.width, height = input.naturalHeight || input.height;
      const scale = Math.min(1, 1600 / Math.max(width, height));
      photo.width = Math.max(1, Math.round(width*scale));
      photo.height = Math.max(1, Math.round(height*scale));
      photo.getContext('2d').drawImage(input, 0, 0, photo.width, photo.height);
      busy.prepend(photo);
      let result;
      if (sample) {
        bank ??= json('/leaders/embeddings.json').catch(error => { bank = null; throw error; });
        const [{ classes, calibration }, index] = await Promise.all([bank, sample.licenses]);
        result = index < 0 ? await recognizeStatue(photo)
          : classify(classes[sample.id].photos[index][0], classes, calibration);
      } else {
        result = await recognizeStatue(input);
      }
      if (run !== generation) return;
      if (result.id === 'unknown') return reset('We couldn’t identify this statue. Try a closer view or choose a portrait below.');
      status.textContent = result.name;
      const path = base(result.id);
      const [leader, depth] = await Promise.all([
        json(path + 'leader.json'),
        sample ? image(base(sample.id) + 'sample-depth.webp') : estimateDepth(photo).then(r => r.depthCanvas),
      ]);
      if (run !== generation) return;
      const { battle } = leader;
      const painting = await image(path + battle.image);
      if (run !== generation) return;
      renderer ??= new THREE.WebGLRenderer({ antialias: false, depth: false });
      renderer.setSize(innerWidth, innerHeight, false);
      const canvas = renderer.domElement;
      canvas.dataset.leader = result.id;
      stage.append(canvas);
      reveal = createWorldReveal({
        THREE, renderer, from: photo, to: painting, depth: path + battle.depth, origin: battle.origin,
        options: {
          portrait: { depth, heart: sample?.heart || { x: .5, y: .32 } },
          onProgress: t => { canvas.dataset.progress = t.toFixed(5); },
        },
      });
      await reveal.ready;
      if (run !== generation) return;
      busy.hidden = true;
      busy.replaceChildren();
      stage.hidden = false;
      dialog.classList.add('playing');
      await reveal.play({ duration: 5.4, onDone() {
        timer = setTimeout(() => {
          dialog.classList.remove('playing');
          reveal.dispose();
          canvas.remove();
          stopReading = readBattle(stage, leader, painting);
        }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 550);
      }});
    } catch {
      if (run === generation) reset('Couldn’t load the scene. Check your connection or try a sample.');
    } finally {
      input.close?.();
    }
  }
}
