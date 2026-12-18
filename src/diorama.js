import * as THREE from 'three';
import { createReality } from './reality.js';

const vertexShader = `
  uniform sampler2D uDepth;
  uniform float uDepthScale;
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
    vec3 cold = mix(vec3(gray), color, 0.58) * vec3(0.72, 0.84, 1.12);
    cold *= 0.25;
    float fog = (1.0 - smoothstep(0.18, 0.78, vDepth)) * 0.5;
    cold = mix(cold, vec3(0.36, 0.46, 0.58), fog);
    gl_FragColor = vec4(mix(color, cold, uReality), texel.a);
  }
`;

/**
 * Creates a self-contained Three.js scene on the supplied canvas.
 * Image and depth files should have matching dimensions and aspect ratios.
 */
export async function createDiorama({ canvas, imageUrl, depthUrl, onFrame = () => {} }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const [painting, depth] = await Promise.all([
    new THREE.TextureLoader().loadAsync(imageUrl),
    new THREE.TextureLoader().loadAsync(depthUrl),
  ]);
  painting.colorSpace = THREE.SRGBColorSpace;
  painting.minFilter = depth.minFilter = THREE.LinearFilter;
  painting.magFilter = depth.magFilter = THREE.LinearFilter;
  painting.generateMipmaps = depth.generateMipmaps = false;
  depth.colorSpace = THREE.NoColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050608);
  const aspect = painting.image.width / painting.image.height;
  const height = 2;
  const width = height * aspect;
  const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 80);
  const baseDistance = ((height / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.12;
  const farDistance = baseDistance * 1.68;
  camera.position.set(0, 0, farDistance);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uPainting: { value: painting },
      uDepth: { value: depth },
      uDepthTexel: { value: new THREE.Vector2(1 / depth.image.width, 1 / depth.image.height) },
      uDepthScale: { value: height * 0.35 },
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
  let focusPoint = null;
  let entered = false;
  let disposed = false;
  let lastTime = performance.now();
  let raf = 0;
  const clock = new THREE.Clock();

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width || window.innerWidth);
    const h = Math.max(1, rect.height || window.innerHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function onPointerMove(event) {
    const rect = canvas.getBoundingClientRect();
    destination.set(
      THREE.MathUtils.clamp(((event.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1),
      THREE.MathUtils.clamp((0.5 - (event.clientY - rect.top) / rect.height) * 2, -1, 1),
    );
  }
  function onPointerLeave() { destination.set(0, 0); }
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  window.addEventListener('resize', resize);
  resize();

  function animate(now) {
    if (disposed) return;
    const delta = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    pointer.lerp(destination, 1 - Math.exp(-delta * 3.2));
    const intro = entered && !reducedMotion ? Math.min(1, (now - enteredAt) / 6000) : 1;
    const easedIntro = intro * intro * (3 - 2 * intro);
    const desiredDistance = farDistance + (baseDistance - farDistance) * easedIntro;
    const targetX = focusPoint ? focusPoint.x : pointer.x * 0.15;
    const targetY = focusPoint ? focusPoint.y : pointer.y * 0.15;
    const visibleHalfH = Math.max(0.01, desiredDistance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    const visibleHalfW = visibleHalfH * camera.aspect;
    camera.position.x = THREE.MathUtils.clamp(targetX, -Math.max(0, width / 2 - visibleHalfW * 0.12), Math.max(0, width / 2 - visibleHalfW * 0.12));
    camera.position.y = THREE.MathUtils.clamp(targetY, -Math.max(0, height / 2 - visibleHalfH * 0.12), Math.max(0, height / 2 - visibleHalfH * 0.12));
    camera.position.z += (desiredDistance - camera.position.z) * (1 - Math.exp(-delta * 1.2));
    camera.lookAt(camera.position.x, camera.position.y, 0);
    reality.update(now, delta);
    renderer.render(scene, camera);
    onFrame({ renderer, scene, camera, reality: reality.value });
    raf = requestAnimationFrame(animate);
  }
  let enteredAt = 0;
  raf = requestAnimationFrame(animate);

  function enter() { entered = true; enteredAt = performance.now(); }
  function setReality(enabled) { reality.setReality(Boolean(enabled)); }
  function focus(x, y) {
    // Coordinates are normalized image coordinates with origin at the top-left.
    focusPoint = new THREE.Vector2((x - 0.5) * width, (0.5 - y) * height);
  }
  function resetFocus() { focusPoint = null; }
  function project(x, y) {
    const point = new THREE.Vector3((x - 0.5) * width, (0.5 - y) * height, 0);
    if (depthPixels) {
      const px = THREE.MathUtils.clamp(Math.floor(x * depth.image.width), 0, depth.image.width - 1);
      const py = THREE.MathUtils.clamp(Math.floor(y * depth.image.height), 0, depth.image.height - 1);
      const d = depthPixels[(py * depth.image.width + px) * 4] / 255;
      point.z = (d - 0.5) * height * 0.35;
    }
    point.project(camera);
    const visible = point.z >= -1 && point.z <= 1 && Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1;
    return { x: point.x * 0.5 + 0.5, y: 0.5 - point.y * 0.5, visible };
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    window.removeEventListener('resize', resize);
    reality.dispose();
    geometry.dispose();
    material.dispose();
    painting.dispose();
    depth.dispose();
    renderer.dispose();
  }

  return { enter, setReality, focus, resetFocus, project, dispose };
}
