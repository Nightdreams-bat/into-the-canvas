import { createGiltFrame } from '../theme/frame.js';
import { createReality } from '../reality.js';
import { surface } from './surface.js';
import { controls } from './controls.js';
import { overlay } from './overlay.js';

const angles = { px: [0, -90], nx: [0, 90], py: [90, 0], ny: [-90, 0], pz: [0, 180], nz: [0, 0] };
const deg = Math.PI / 180;
const ease = (t) => t * t * (3 - 2 * t);
const aspect = 1937 / 1135;

// Default mode owns the RAF while active. In a shared diorama loop use
// manual:true and call render() last in onFrame, after the gallery draw.
export function createLookAround({ THREE, renderer, faces, depths, onExit, manual = false }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.01, 20);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const reality = { value: 0 };
  const geometry = new THREE.PlaneGeometry(2, 2, 80, 80);
  const loader = new THREE.TextureLoader();
  const owned = [];
  const meshes = [];
  const state = {};
  const ui = overlay(THREE, exit);
  const input = controls(ui.root, state, exit, reduced);
  const frame = createGiltFrame(THREE, 2 * aspect, 2, { railWidth: 0.072 });
  const key = new THREE.DirectionalLight(0xffe6bc, 2.7);
  key.position.set(-2, 4, 5);
  scene.add(frame, key, new THREE.AmbientLight(0xfff0d7, 1.6));
  // Share the gallery's exact streak geometry and shaders. Drive its two
  // uniforms directly since the host already supplies interpolated time.
  const storm = new THREE.Scene();
  const weather = createReality({ scene: storm, reducedMotion: reduced });
  const streaks = storm.children[0];
  let active = false,
    disposed = false,
    loading,
    raf,
    last,
    progress,
    leaving,
    focus,
    startFov;
  const viewport = new THREE.Vector4();
  const size = new THREE.Vector2();

  async function texture(set, name, suffix) {
    const src =
      set?.[name] ??
      set?.[Object.keys(angles).indexOf(name)] ??
      '/panorama/11417/' + name + suffix + '.webp';
    if (src.isTexture) return src;
    const map = await loader.loadAsync(src);
    if (disposed) map.dispose();
    else owned.push(map);
    return map;
  }
  async function load() {
    const maps = await Promise.all(
      Object.entries(angles).map(async ([name, [x, y]]) => {
        const [color, depth] = await Promise.all([
          texture(faces, name, ''),
          texture(depths, name, '-depth'),
        ]);
        return { color, depth, x, y };
      }),
    );
    if (disposed) return;
    for (const { color, depth, x, y } of maps) {
      const mesh = new THREE.Mesh(geometry, surface(THREE, color, depth, reality));
      mesh.rotation.set(x * deg, y * deg, 0);
      mesh.frustumCulled = false;
      meshes.push(mesh);
      scene.add(mesh);
    }
  }
  function resize() {
    const { left, top, width, height } = renderer.domElement.getBoundingClientRect();
    Object.assign(ui.root.style, {
      left: left + 'px',
      top: top + 'px',
      width: width + 'px',
      height: height + 'px',
    });
  }
  const observer = new ResizeObserver(resize);
  observer.observe(renderer.domElement);

  async function enter(fromCamera) {
    if (disposed || active) return;
    try {
      await (loading ??= load());
    } catch (error) {
      loading = null;
      throw error;
    }
    if (disposed || active) return;
    active = true;
    leaving = false;
    progress = reduced ? 1 : 0;
    startFov = fromCamera?.fov || 35;
    Object.assign(state, { yaw: 0, pitch: 0, fov: 54, x: 0, y: 0 });
    input.reset();
    focus = document.activeElement;
    ui.root.hidden = false;
    ui.card.hidden = true;
    resize();
    ui.back.focus({ preventScroll: true });
    last = performance.now();
    render();
  }
  function exit() {
    if (!active || leaving) return;
    leaving = true;
    input.reset();
    state.yaw = (((state.yaw % 360) + 540) % 360) - 180;
    ui.card.hidden = true;
    if (reduced) finish();
  }
  function finish() {
    active = false;
    cancelAnimationFrame(raf);
    ui.root.hidden = true;
    focus?.focus({ preventScroll: true });
    onExit?.();
  }
  function render() {
    if (!active) return;
    const now = performance.now();
    const dt = Math.max(0, now - last);
    last = now;
    progress = Math.max(0, Math.min(1, progress + ((leaving ? -1 : 1) * dt) / 1500));
    if (leaving && progress === 0) return finish();
    const { x: w, y: h } = renderer.getSize(size);
    if (!leaving) input.step(Math.min(dt, 60));
    const turn = ease(Math.max(0, (progress - 0.45) / 0.55));
    camera.rotation.set(state.pitch * deg * turn, -state.yaw * deg * turn, 0, 'YXZ');
    camera.position.set(state.x * turn, state.y * turn, 0).applyQuaternion(camera.quaternion);
    camera.aspect = w / h;
    const slope = Math.tan((startFov * deg) / 2);
    const fit = Math.max(1.13, (aspect + 0.1) / camera.aspect);
    const move = ease(Math.min(1, progress / 0.52));
    const open = ease(Math.max(0, (progress - 0.36) / 0.64));
    const entry = (2 * Math.atan(slope * fit * (1 - 0.18 * move))) / deg;
    camera.fov = entry + (state.fov - entry) * open;
    camera.updateProjectionMatrix();
    frame.visible = progress < 0.52;
    ui.mat.hidden = !frame.visible;
    if (frame.visible) {
      frame.position.z = -(1 - move) / slope;
      const height = h / (Math.tan((camera.fov * deg) / 2) * Math.max(0.1, -frame.position.z));
      const width = height * (aspect + 0.072);
      Object.assign(ui.mat.style, { inset: (h - height * 1.072) / 2 + 'px ' + (w - width) / 2 + 'px' });
    }
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.getViewport(viewport);
    renderer.setViewport(0, 0, w, h);
    renderer.clear();
    renderer.render(scene, camera);
    if (streaks && reality.value) {
      const uniforms = streaks.material.uniforms;
      uniforms.uReality.value = reality.value;
      uniforms.uTime.value = now / 1000;
      renderer.render(storm, camera);
    }
    renderer.setViewport(viewport);
    renderer.autoClear = auto;
    ui.update(camera, progress === 1, w, h);
    if (!manual) raf = requestAnimationFrame(render);
  }
  function dispose() {
    disposed = true;
    active = false;
    cancelAnimationFrame(raf);
    observer.disconnect();
    input.dispose();
    ui.root.remove();
    weather.dispose();
    for (const map of owned) map.dispose();
    for (const mesh of meshes) mesh.material.dispose();
    geometry.dispose();
    frame.traverse((m) => {
      m.geometry?.dispose();
      m.material?.bumpMap?.dispose();
      m.material?.dispose();
    });
  }
  return {
    enter,
    exit,
    render,
    dispose,
    setReality(t) {
      reality.value = Math.max(0, Math.min(1, t));
    },
  };
}
