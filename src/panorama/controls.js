export function controls(root, state, exit, reduced) {
  const events = new AbortController();
  const listen = (target, type, fn) =>
    target.addEventListener(type, fn, {
      signal: events.signal,
      passive: false,
      capture: type === 'keydown',
    });
  const touches = new Map();
  const zoom = (fov) => (state.fov = Math.max(50, Math.min(90, fov)));
  const span = () => {
    const [a, b] = touches.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const stop = () => (state.vx = state.vy = 0);
  listen(root, 'pointerdown', (e) => {
    if (e.target !== root || e.button !== 0) return;
    root.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, e);
    stop();
  });
  listen(root, 'pointermove', (e) => {
    if (!reduced && e.pointerType === 'mouse') {
      const box = root.getBoundingClientRect();
      state.x = ((e.x - box.left) / box.width - 0.5) * 0.16;
      state.y = (0.5 - (e.y - box.top) / box.height) * 0.16;
    }
    const last = touches.get(e.pointerId);
    if (!last) return;
    if (touches.size === 2) {
      const before = span();
      touches.set(e.pointerId, e);
      zoom(state.fov + (before - span()) * 0.12);
      return;
    }
    const scale = state.fov / root.clientHeight;
    const dx = (last.x - e.x) * scale,
      dy = (e.y - last.y) * scale;
    state.yaw += dx;
    state.pitch += dy;
    const dt = Math.max(8, e.timeStamp - last.timeStamp);
    state.vx = dx / dt;
    state.vy = dy / dt;
    touches.set(e.pointerId, e);
  });
  listen(root, 'lostpointercapture', (e) => {
    if (reduced || e.timeStamp - touches.get(e.pointerId)?.timeStamp > 65) stop();
    touches.delete(e.pointerId);
  });
  listen(root, 'wheel', (e) => {
    if (e.target.closest('article')) return;
    e.preventDefault();
    zoom(state.fov + e.deltaY * (e.deltaMode ? 1 : 0.035));
  });
  listen(window, 'keydown', (e) => {
    if (root.hidden) return;
    switch (e.key) {
      case 'ArrowLeft':
        state.yaw -= 5;
        break;
      case 'ArrowRight':
        state.yaw += 5;
        break;
      case 'ArrowUp':
        state.pitch += 5;
        break;
      case 'ArrowDown':
        state.pitch -= 5;
        break;
      case 'Escape':
        exit();
        break;
      default:
        return;
    }
    stop();
    e.preventDefault();
    e.stopImmediatePropagation();
  });

  const button = root.querySelector('[data-motion]');
  const orientation = window.DeviceOrientationEvent;
  button.hidden = !orientation || !navigator.maxTouchPoints;
  let origin = null;
  function rotate(e) {
    if (e.alpha == null || e.beta == null) return;
    const angle = ((screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI) / 180;
    const tilt = e.beta * Math.cos(angle) - e.gamma * Math.sin(angle);
    if (origin) {
      state.yaw -= ((e.alpha - origin.alpha + 540) % 360) - 180;
      state.pitch += tilt - origin.tilt;
    }
    origin = { alpha: e.alpha, tilt };
  }
  function stopMotion() {
    origin = null;
    window.removeEventListener('deviceorientation', rotate);
    button.textContent = 'Use motion';
    button.setAttribute('aria-pressed', 'false');
  }
  listen(button, 'click', async () => {
    if (button.getAttribute('aria-pressed') === 'true') return stopMotion();
    try {
      if (orientation.requestPermission && (await orientation.requestPermission()) !== 'granted')
        throw Error();
      if (events.signal.aborted || root.hidden) return;
      listen(window, 'deviceorientation', rotate);
      button.textContent = 'Stop motion';
      button.setAttribute('aria-pressed', 'true');
    } catch {
      button.textContent = 'Motion unavailable';
    }
  });
  return {
    step(dt) {
      if (!touches.size && !reduced) {
        const decay = Math.exp(-dt / 145);
        state.yaw += state.vx * 145 * (1 - decay);
        state.pitch += state.vy * 145 * (1 - decay);
        state.vx *= decay;
        state.vy *= decay;
      }
      state.pitch = Math.min(60, Math.max(-60, state.pitch));
    },
    reset() {
      touches.clear();
      stopMotion();
      stop();
    },
    dispose() {
      events.abort();
    },
  };
}
