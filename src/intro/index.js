import '@fontsource/gloock/latin-400.css';
import '@fontsource/cinzel/latin-500.css';
import '@fontsource/eb-garamond/latin-400-italic.css';
import { createMatte, renderLayers } from './layers.js';
import { river } from './sound.js';
import './intro.css';

async function image(source) {
  if (typeof source !== 'string') {
    await source.decode?.();
    return source;
  }
  const img = new Image();
  img.src = source;
  await img.decode();
  return img;
}

export function createIntro({
  container, painting = '/paintings/11417.jpg', depth = '/paintings/11417-depth.png',
  onBegin, onUpload, onLookAround, onGallery
}) {
  const root = document.createElement('section');
  root.className = 'intro';
  root.setAttribute('aria-label', 'Into the Canvas');
  root.innerHTML = `
    <div class="intro-air"><img alt=""></div>
    <div class="intro-panel" role="img" aria-label="Delaware — Washington Crossing the Delaware">
      <canvas></canvas><canvas class="intro-title"></canvas><canvas class="intro-figures"></canvas>
    </div>
    <header>
      <h1><svg aria-hidden="true" viewBox="0 0 42 36" fill="none" stroke="currentColor">
        <path d="M1 24h40M6 28h30M13 32h16M11 24a10 10 0 0 1 20 0"/>
        ${Array.from({length: 13}, (_, i) => '<path transform="rotate(' + (i*13-78) + ' 21 24)" d="M21 11V' + (i%2 ? 3 : 7) + '"/>').join('')}
      </svg>Into the Canvas</h1>
      <button type="button" class="intro-gallery">Gallery</button>
      <button type="button" class="intro-upload">Bring your own painting</button>
      <button type="button" class="intro-look">Look around</button>
      <button type="button" class="intro-sound" aria-pressed="false">
        <svg aria-hidden="true" viewBox="0 0 21 20" stroke="currentColor"><path d="M1 8v4m4-8v12m5-15v18m5-14v10m5-7v4"/></svg>
        Sound <span>off</span>
      </button>
    </header>
    <footer>
      <button type="button" class="intro-begin">Begin
        <svg aria-hidden="true" viewBox="0 0 38 12" fill="none" stroke="currentColor"><path d="M0 6h37L30 1m7 5-7 5"/></svg>
      </button>
      <cite>Emanuel Leutze, 1851 · The Metropolitan Museum of Art</cite>
    </footer>`;
  const find = name => root.querySelector('.intro-' + name);
  const panel = find('panel');
  const air = find('air');
  air.firstElementChild.src = typeof painting === 'string' ? painting : painting.src || painting.toDataURL?.() || '';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let stopSound, observer, destroyed = false;
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    window.removeEventListener('hashchange', pause);
    observer?.disconnect();
    stopSound?.();
    root.remove();
  }
  root.onpointermove = event => {
    if (reduced.matches || event.pointerType !== 'mouse') return;
    air.style.transform = 'translate(' + (0.5 - event.clientX / innerWidth)*26 + 'px,' +
      (0.5 - event.clientY / innerHeight)*18 + 'px)';
  };
  find('upload').disabled = !onUpload;
  find('gallery').hidden = !onGallery;
  find('gallery').onclick = onGallery;
  find('upload').onclick = () => onUpload?.();
  const look = find('look');
  if (onLookAround) look.onclick = () => onLookAround();
  else look.hidden = true;
  const sound = find('sound');
  function pause() {
    if (location.hash !== '#painting' && stopSound) sound.click();
  }
  window.addEventListener('hashchange', pause);
  sound.onclick = () => {
    if (stopSound) {
      stopSound();
      stopSound = null;
    } else stopSound = river();
    sound.setAttribute('aria-pressed', String(!!stopSound));
    sound.querySelector('span').textContent = stopSound ? 'on' : 'off';
  };
  const begin = find('begin');
  begin.disabled = true;
  begin.onclick = async () => {
    root.inert = true;
    if (!reduced.matches) {
      const zoom = Math.max(root.clientWidth / panel.clientWidth, root.clientHeight / panel.clientHeight);
      root.classList.add('intro-leaving');
      const animation = panel.animate([{ transform: 'scale(1)' }, { transform: 'scale(' + zoom + ')' }],
        { duration: 1250, fill: 'forwards', easing: 'cubic-bezier(.58,0,.2,1)' });
      await animation.finished.catch(() => {});
    }
    if (!destroyed) {
      destroy();
      onBegin?.();
    }
  };
  container.append(root);
  Promise.all([image(painting), image(depth), document.fonts.load('400px Gloock').catch(() => {})])
    .then(([art, map]) => {
      if (destroyed) return;
      const matte = createMatte(map, art);
      observer = new ResizeObserver(() => {
        renderLayers(panel, art, matte);
        root.classList.add('intro-ready');
        begin.disabled = false;
      });
      observer.observe(panel);
    }).catch(error => {
      console.error('Unable to prepare intro layers', error);
      begin.disabled = false;
    });
  return { destroy };
}
