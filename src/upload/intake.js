/** attachImageIntake(element, { onImage, onError?, onStart? }) returns a cleanup function.
 * onImage receives { bitmap, width, height, name } and takes ownership of the bitmap. */
export function attachImageIntake(element, { onImage, onError, onStart }) {
  const events = new AbortController();
  const options = { signal: events.signal };
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/png,image/jpeg,image/webp';
  input.setAttribute('aria-label', 'Choose a painting');
  const error = document.createElement('p');
  error.setAttribute('role', 'alert');
  element.append(input, error);
  let generation = 0;
  element.closest('dialog')?.addEventListener('cancel', () => { generation++; }, options);

  async function accept(file) {
    const current = ++generation;
    onStart?.();
    error.textContent = '';
    let bitmap;
    try {
      if (!input.accept.split(',').includes(file.type)) {
        throw new Error('Choose a PNG, JPEG, or WebP image.');
      }
      bitmap = await createImageBitmap(file);
      const scale = 2048 / Math.max(bitmap.width, bitmap.height);
      if (scale < 1) {
        const original = bitmap;
        bitmap = await createImageBitmap(original, {
          resizeWidth: Math.max(1, Math.round(original.width * scale)),
          resizeHeight: Math.max(1, Math.round(original.height * scale)),
          resizeQuality: 'high'
        });
        original.close();
      }
      if (current !== generation) return;
      await onImage({ bitmap, width: bitmap.width, height: bitmap.height, name: file.name || 'Pasted painting' });
      bitmap = null;
    } catch (reason) {
      if (current === generation) {
        const message = reason.name === 'InvalidStateError' ? 'This image could not be decoded.' : reason.message;
        error.textContent = message;
        onError?.(message);
      }
    } finally { bitmap?.close(); }
  }

  input.addEventListener('change', () => {
    const file = input.files[0];
    input.value = '';
    if (file) accept(file);
  }, options);
  element.ownerDocument.addEventListener('dragover', e => {
    if (e.dataTransfer.types.includes('Files')) e.preventDefault();
  }, options);
  element.ownerDocument.addEventListener('drop', e => {
    e.preventDefault();
    if (element.closest('#app[hidden]')) return;
    if (document.querySelector('dialog[open]') && !element.closest('dialog[open]')) return;
    if (e.dataTransfer.files.length) accept(e.dataTransfer.files[0]);
  }, options);
  element.ownerDocument.addEventListener('paste', e => {
    if (element.closest('#app[hidden]')) return;
    if (document.querySelector('dialog[open]') && !element.closest('dialog[open]')) return;
    const file = e.clipboardData?.files[0];
    if (file) { e.preventDefault(); accept(file); }
  }, options);
  return () => { generation++; events.abort(); input.remove(); error.remove(); };
}
