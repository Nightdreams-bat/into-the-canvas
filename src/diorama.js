import * as THREE from 'three';
import { createReality } from './reality.js';

const vertexShader = `
  uniform sampler2D uDepth;
  uniform float uDepthScale;
  uniform float uReferenceDistance;
  uniform vec2 uDepthTexel;
  varying vec2 vUv;
  varying float vDepth;
  float depthAt(vec2 uv) {
    vec2 px = uDepthTexel;
    float d = texture2D(uDepth, uv).r * 0.4;
    d += texture2D(uDepth, uv + vec2(px.x, 0.0)).r * 0.15;
    d += texture2D(uDepth, uv - vec2(px.x, 0.0)).r * 0.15;
    d += texture2D(uDepth, uv + vec2(0.0, px.y)).r * 0.15;
    d += texture2D(uDepth, uv - vec2(0.0, px.y)).r * 0.15;
    return d;
  }
  void main() {
    vUv = uv;
    vDepth = depthAt(uv);
    vec3 displaced = position;
    displaced.z += (vDepth - 0.5) * uDepthScale;
    // At the opening camera position the original composition must be exact.
    displaced.xy *= 1.0 - displaced.z / uReferenceDistance;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const fragmentShader = `
  uniform sampler2D uPainting;
  uniform float uReality;
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    vec4 texel = texture2D(uPainting, vUv);
    vec3 color = texel.rgb;
    float gray = dot(color, vec3(0.299, 0.587, 0.114));
    vec3 cold = mix(vec3(gray), color, 0.38) * vec3(0.74, 1.08, 1.55);
    cold = 0.25 * cold + vec3(0.008, 0.023, 0.043);
    float fog = (1.0 - smoothstep(0.18, 0.78, vDepth)) * 0.5;
    cold = mix(cold, vec3(0.21, 0.30, 0.40), fog);
    gl_FragColor = vec4(mix(color, cold, uReality), texel.a);
  }
`;

/**
 * Creates a self-contained Three.js scene on the supplied canvas.
 * Image and depth files should have matching dimensions and aspect ratios.
 */
export async function createDiorama({ canvas, imageUrl, depthUrl, createGiltFrame, onFrame = () => {} }) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const [painting, depth] = await Promise.all([
    new THREE.TextureLoader().loadAsync(imageUrl),
    new THREE.TextureLoader().loadAsync(depthUrl),
  ]);
  // Grade in display space so the unmodified JPEG passes through at full brightness.
  painting.colorSpace = THREE.NoColorSpace;
  depth.minFilter = THREE.LinearFilter;
  depth.generateMipmaps = false;
  depth.colorSpace = THREE.NoColorSpace;

  const scene = new THREE.Scene();
  const aspect = painting.image.width / painting.image.height;
  const height = 2;
  const width = height * aspect;
  const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 80);
  const slope = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const depthScale = height * 0.35;
  let referenceDistance;
  const rail = height * 0.036;
  const frame = createGiltFrame(THREE, width, height, { railWidth: rail });
  const gallery = new THREE.Scene();
  const frameCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 20);
  frameCamera.position.z = 5;
  const keyLight = new THREE.DirectionalLight(0xffe6bc, 2.7);
  keyLight.position.set(-2, 4, 5);
  gallery.add(keyLight, new THREE.AmbientLight(0xfff0d7, 1.6));
  gallery.add(frame);
  const viewport = new THREE.Vector4();
  const size = new THREE.Vector2();

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uPainting: { value: painting },
      uDepth: { value: depth },
      uDepthTexel: { value: new THREE.Vector2(1 / depth.image.width, 1 / depth.image.height) },
      uDepthScale: { value: depthScale },
      uReferenceDistance: { value: 1 },
      uReality: { value: 0 },
    },
    vertexShader,
    fragmentShader,
  });
  const geometry = new THREE.PlaneGeometry(width, height, 512, 288);
  const mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const reality = createReality({ scene, material, reducedMotion });
  let depthPixels = null;
  try {
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = depth.image.width;
    sampleCanvas.height = depth.image.height;
    const context = sampleCanvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(depth.image, 0, 0);
    depthPixels = context.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height).data;
  } catch { /* Cross-origin depth textures still render; project falls back to the mid-plane. */ }
  const pointer = new THREE.Vector2();
  const destination = new THREE.Vector2();
  const focusFrom = new THREE.Vector3();
  const focusTo = new THREE.Vector3();
  const framing = new THREE.Vector3();
  let focusAt = 0;
  let entered = false;
  let disposed = false;
  let lastTime = performance.now();
  let raf = 0;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width || window.innerWidth);
    const h = Math.max(1, rect.height || window.innerHeight);
    renderer.setSize(w, h, false);
    size.set(w, h);
    // Clip the moving canvas to the fixed inner lip of the physical frame.
    const portrait = h > w;
    const top = Math.min(64, h * 0.13);
    const bottom = Math.min(40, h * 0.085);
    const scale = Math.min((w - 24) / (width + 2 * rail), (h - top - bottom) / (height + 2 * rail));
    const vw = Math.round(width * scale);
    const vh = Math.round(height * scale);
    const offsetY = portrait ? h / 2 - top - (height / 2 + rail) * scale : (bottom - top) / 2;
    viewport.set(Math.round((w - vw) / 2), Math.round((h - vh) / 2 + offsetY), vw, vh);
    frameCamera.position.y = -offsetY / scale;
    canvas.parentElement.style.setProperty('--painting-bottom', (h - viewport.y + rail * scale) + 'px');
    frameCamera.right = w / (2 * scale);
    frameCamera.left = -frameCamera.right;
    frameCamera.top = h / (2 * scale);
    frameCamera.bottom = -frameCamera.top;
    frameCamera.updateProjectionMatrix();
    camera.aspect = vw / vh;
    camera.updateProjectionMatrix();
    referenceDistance = Math.min(height, width / camera.aspect) / (2 * slope);
    material.uniforms.uReferenceDistance.value = referenceDistance;
  }

  function onPointerMove(event) {
    const rect = canvas.getBoundingClientRect();
    destination.set(
      THREE.MathUtils.clamp(((event.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1),
      THREE.MathUtils.clamp((0.5 - (event.clientY - rect.top) / rect.height) * 2, -1, 1),
    );
  }
  function onPointerLeave() { destination.set(0, 0); }
  window.addEventListener('pointermove', onPointerMove);
  document.documentElement.addEventListener('pointerleave', onPointerLeave);
  window.addEventListener('resize', resize);
  resize();

  function animate(now) {
    if (disposed) return;
    const delta = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    pointer.lerp(destination, 1 - Math.exp(-delta * 3.2));
    const intro = entered && !reducedMotion ? THREE.MathUtils.smoothstep(now - enteredAt, 0, 6000) : 0;
    const focusProgress = reducedMotion ? 1 : THREE.MathUtils.smoothstep(now - focusAt, 0, 1200);
    framing.lerpVectors(focusFrom, focusTo, focusProgress);
    const distance = referenceDistance * (0.973 - 0.058 * intro - 0.15 * framing.z);
    const halfHeight = distance * slope;
    const halfWidth = halfHeight * camera.aspect;
    const pan = entered && !reducedMotion ? Math.min(0.15, referenceDistance * 0.05) : 0;
    const shiftX = pointer.x * pan;
    const shiftY = pointer.y * pan;
    // Keep room for the apparent movement of the closest displaced border.
    const zoom = 1 - distance / referenceDistance;
    const margin = (depthScale / 2) * (pan + zoom * Math.max(width, height) / 2) /
      Math.max(distance - depthScale / 2, 0.1) + 0.014;
    const limitX = Math.max(0, width / 2 - halfWidth - margin);
    const limitY = Math.max(0, height / 2 - halfHeight - margin);
    const centerX = THREE.MathUtils.clamp(framing.x, -limitX, limitX);
    const centerY = THREE.MathUtils.clamp(framing.y, -limitY, limitY);
    camera.position.set(shiftX, shiftY, distance);
    // Off-axis projection pins the mid-plane while the foreground shifts against it.
    camera.projectionMatrix.elements[8] = (centerX - shiftX) / halfWidth;
    camera.projectionMatrix.elements[9] = (centerY - shiftY) / halfHeight;
    reality.update(now, delta);
    renderer.clear();
    renderer.setViewport(viewport);
    renderer.render(scene, camera);
    renderer.setViewport(0, 0, size.x, size.y);
    renderer.clearDepth();
    renderer.render(gallery, frameCamera);
    onFrame({ renderer, scene, camera, reality: reality.value });
    raf = requestAnimationFrame(animate);
  }
  let enteredAt = 0;
  raf = requestAnimationFrame(animate);

  function enter() { entered = true; enteredAt = performance.now(); }
  function setReality(enabled) { reality.setReality(Boolean(enabled)); }
  function focus(x, y) {
    focusFrom.copy(framing);
    focusAt = performance.now();
    focusTo.set((x - 0.5) * width, (0.5 - y) * height, 1);
  }
  function resetFocus() {
    focusFrom.copy(framing);
    focusAt = performance.now();
    focusTo.set(0, 0, 0);
  }
  function project(x, y) {
    const point = new THREE.Vector3((x - 0.5) * width, (0.5 - y) * height, 0);
    if (depthPixels) {
      const px = THREE.MathUtils.clamp(Math.floor(x * depth.image.width), 0, depth.image.width - 1);
      const py = THREE.MathUtils.clamp(Math.floor(y * depth.image.height), 0, depth.image.height - 1);
      const d = depthPixels[(py * depth.image.width + px) * 4] / 255;
      point.z = (d - 0.5) * depthScale;
      const scale = 1 - point.z / referenceDistance;
      point.x *= scale;
      point.y *= scale;
    }
    point.project(camera);
    const visible = point.z >= -1 && point.z <= 1 && Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1;
    return {
      x: (viewport.x + (point.x * 0.5 + 0.5) * viewport.z) / size.x,
      y: 1 - (viewport.y + (point.y * 0.5 + 0.5) * viewport.w) / size.y,
      visible,
    };
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('pointermove', onPointerMove);
    document.documentElement.removeEventListener('pointerleave', onPointerLeave);
    window.removeEventListener('resize', resize);
    reality.dispose();
    frame.traverse(child => {
      child.geometry?.dispose();
      if (child.material) {
        child.material.bumpMap?.dispose();
        child.material.dispose();
      }
    });
    geometry.dispose();
    material.dispose();
    painting.dispose();
    depth.dispose();
    renderer.dispose();
  }

  return { enter, setReality, focus, resetFocus, project, dispose };
}
