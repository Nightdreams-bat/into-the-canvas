/** createUploadFlow({ container, onReady }) mounts accessible file/drop/paste controls.
 * onReady receives { imageBitmap, depthCanvas, width, height, name, device, ms };
 * it owns the imageBitmap. Call the returned cleanup function when unmounting. */
import { attachImageIntake } from './intake.js';
import { estimateDepth } from './estimate-depth.js';

export function createUploadFlow({ container, onReady, onStart }) {
  const panel = document.createElement('section');
  panel.className = 'folio-paper';
  panel.setAttribute('aria-label', 'Upload a painting');
  panel.innerHTML = `<p>Drop a painting, choose a file, or paste a screenshot (Ctrl+V)</p>
    <div data-picker></div><small>Your image stays on this device.</small>
    <p role="status"></p><progress aria-label="Preparing depth model" max="100" hidden></progress>`;
  container.append(panel);
  const picker = panel.querySelector('[data-picker]');
  const status = panel.querySelector('[role=status]');
  const progress = panel.querySelector('progress');
  let generation = 0;
  // Make the entire panel a drop target, including the privacy note.
  const detach = attachImageIntake(panel, {
    onStart() {
      generation++;
      onStart?.();
      status.textContent = 'Preparing the painting…';
      progress.hidden = false;
      progress.removeAttribute('value');
    },
    onError() { status.textContent = ''; progress.hidden = true; },
    async onImage({ bitmap, width, height, name }) {
      const current = generation;
      const result = await estimateDepth(bitmap, { onProgress(event) {
        if (current !== generation) return;
        progress.hidden = event.phase !== 'preparing';
        if (Number.isFinite(event.percent)) progress.value = event.percent;
        else progress.removeAttribute('value');
        status.textContent = event.phase === 'estimating' ? 'Reading depth…' :
          'Preparing the depth model, first time only' +
          (Number.isFinite(event.percent) ? ' (' + Math.round(event.percent) + '%)' : '');
      } });
      if (current !== generation) { bitmap.close(); return; }
      await onReady({ imageBitmap: bitmap, width, height, name, ...result });
      if (current === generation) { progress.hidden = true; status.textContent = 'Depth ready.'; }
    }
  });
  picker.append(panel.querySelector('input'), panel.querySelector('[role=alert]'));
  function cancel() {
    generation++;
    status.textContent = '';
    panel.querySelector('[role=alert]').textContent = '';
    progress.hidden = true;
  }
  container.addEventListener('cancel', cancel);
  return () => {
    container.removeEventListener('cancel', cancel);
    cancel();
    detach();
    panel.remove();
  };
}
