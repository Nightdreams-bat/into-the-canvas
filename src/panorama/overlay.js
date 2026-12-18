import { notes } from './notes.js';
import './look.css';

export function overlay(THREE, exit) {
  const root = document.createElement('section');
  root.className = 'look-around';
  root.hidden = true;
  root.setAttribute('aria-label', 'Look around Washington’s boat');
  root.innerHTML = `
    <div class="look-mat"></div>
    <nav><button data-motion>Use motion</button><button data-return>← Return to painting</button></nav>
    <footer><small>Drag or use arrows · Scroll to zoom</small>Beyond the frame: imagined from the historical record. Only the front view is Leutze's painting.</footer>
    <article hidden aria-live="polite">
      <button aria-label="Close note">×</button><small></small><h2></h2><p></p><a target="_blank" rel="noopener"></a>
    </article>`;
  document.body.append(root);
  const back = root.querySelector('[data-return]');
  back.onclick = exit;
  const mat = root.querySelector('.look-mat');
  const card = root.querySelector('article');
  const close = card.querySelector('button');
  close.onclick = () => {
    card.hidden = true;
    back.focus();
  };
  const point = new THREE.Vector3();
  const pins = notes.map((note) => {
    const button = document.createElement('button');
    button.className = 'look-pin';
    button.textContent = note.label;
    root.insertBefore(button, card);
    button.onclick = () => {
      card.querySelector('small').textContent = note.status;
      card.querySelector('h2').textContent = note.label;
      card.querySelector('p').textContent = note.text;
      const link = card.querySelector('a');
      link.textContent = note.source;
      link.href = note.url;
      card.hidden = false;
      close.focus();
    };
    const position = new THREE.Vector3(0, 0, -8).applyEuler(
      new THREE.Euler((note.pitch * Math.PI) / 180, (-note.yaw * Math.PI) / 180, 0, 'YXZ'),
    );
    return { button, position };
  });
  function update(camera, ready, width, height) {
    for (const { button, position } of pins) {
      point.copy(position).project(camera);
      button.hidden =
        !ready ||
        !card.hidden ||
        Math.abs(point.z) > 1 ||
        Math.abs(point.x) > 1 - 175 / width ||
        Math.abs(point.y) > 1 - 175 / height;
      if (!button.hidden) {
        button.style.left = 50 + 50 * point.x + '%';
        button.style.top = 50 - 50 * point.y + '%';
      }
    }
  }
  return { root, mat, back, card, update };
}
