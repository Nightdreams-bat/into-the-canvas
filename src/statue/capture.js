import './capture.css';
import { prepareStatue } from './recognize.js';

// The consumer owns the ImageBitmap delivered to onPhoto, including its disposal.
export function createStatueCapture({ container, onPhoto, preload = true }) {
  const panel = document.createElement('section');
  panel.className = 'statue-capture';
  panel.setAttribute('aria-label', 'Photograph a statue');
  panel.innerHTML = `
    <div class="sc-view">
      <video playsinline muted hidden></video>
      <div class="sc-intro">
        <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M7 17h13l5-7h14l5 7h13q4 0 4 4v29q0 4-4 4H7q-4 0-4-4V21q0-4 4-4Z"/>
          <circle cx="32" cy="35" r="13"/><path d="M49 24h6"/>
        </svg>
        <h2>Find a statue</h2>
        <p>Center the figure in the frame.<br>Include the horse if there is one.</p>
      </div>
    </div>
    <div class="sc-actions">
      <button type="button" class="sc-open">Take a photo</button>
      <button type="button" class="sc-shutter" aria-label="Capture photo" hidden disabled></button>
      <button type="button" class="sc-stop" hidden>Cancel</button>
      <button type="button" class="sc-upload">Upload photo</button>
      <input type="file" accept="image/*" hidden>
    </div>
    <p role="status">You can also paste an image. Photos stay on this device.</p>`;
  container.append(panel);
  const find = s => panel.querySelector(s);
  const video = find('video'), input = find('input'), status = find('[role=status]');
  const open = find('.sc-open'), shutter = find('.sc-shutter'), cancel = find('.sc-stop');
  const hint = status.textContent;
  let generation = 0;
  let disposed = false;

  function stop() {
    generation++;
    video.srcObject?.getTracks().forEach(t => t.stop());
    video.srcObject = null;
    video.hidden = shutter.hidden = cancel.hidden = shutter.disabled = true;
    find('.sc-intro').hidden = open.hidden = open.disabled = false;
    status.textContent = hint;
  }

  open.onclick = async () => {
    const current = ++generation;
    open.disabled = true;
    cancel.hidden = false;
    status.textContent = 'Waiting for camera access…';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 } }, audio: false,
      });
      if (current !== generation) return stream.getTracks().forEach(t => t.stop());
      video.srcObject = stream;
      video.hidden = false;
      find('.sc-intro').hidden = open.hidden = true;
      await video.play();
      if (current !== generation) return;
      shutter.hidden = shutter.disabled = false;
      status.textContent = 'Center the statue and press the shutter.';
      shutter.focus();
    } catch {
      if (current !== generation) return;
      stop();
      status.textContent = 'Camera unavailable. Allow camera access or upload a photo.';
    }
  };

  async function deliver(source) {
    const current = ++generation;
    let bitmap;
    try {
      bitmap = await createImageBitmap(source);
    } catch {
      if (current === generation) {
        stop();
        status.textContent = 'Could not read the image. Try a JPEG or PNG.';
      }
      return;
    }
    if (current !== generation) return bitmap.close();
    stop();
    try { await onPhoto(bitmap); }
    catch (error) {
      if (!disposed && generation === current + 1) status.textContent = error.message || 'Please try another photo.';
    }
  }
  shutter.onclick = () => deliver(video);
  cancel.onclick = stop;
  find('.sc-upload').onclick = () => input.click();
  input.onchange = () => {
    if (input.files[0]) deliver(input.files[0]);
    input.value = '';
  };
  function paste(event) {
    if (!panel.getClientRects().length || event.target.closest?.('input, textarea, [contenteditable]')) return;
    const file = Array.from(event.clipboardData?.files ?? []).find(f => f.type.startsWith('image/'));
    if (file) {
      event.preventDefault();
      deliver(file);
    }
  }
  document.addEventListener('paste', paste);
  window.addEventListener('pagehide', stop);
  if (preload) prepareStatue().catch(() => {}); // Retry on first photo.
  return {
    stop,
    destroy() {
      disposed = true;
      stop();
      window.removeEventListener('pagehide', stop);
      document.removeEventListener('paste', paste);
      panel.remove();
    },
  };
}
