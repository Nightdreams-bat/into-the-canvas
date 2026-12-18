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
  uniform vec4 uLamp;
  uniform float uStrength;
  uniform float uPlane;
  uniform float uWipe;
  uniform float uTime;

  float sleet(vec2 uv) {
    vec2 grid = vec2(uv.x + uv.y * .32, uv.y + uTime * .4) * vec2(420., 56.);
    float seed = fract(sin(dot(floor(grid), vec2(127.1, 311.7))) * 43758.5453);
    return smoothstep(.83, 1., seed) * (1. - smoothstep(.06, .48, length(fract(grid) - .5)));
  }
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
    color = mix(color, cold, uReality);
    if (uStrength > 0.) {
      vec2 local = (vUv - uLamp.xy) / uLamp.zw;
      float radius = length(local);
      float separation = abs(vDepth - uPlane);
      float depthWeight = 1. - smoothstep(.035, .29, separation);
      float pool = 1. - smoothstep(.42, 1.53, radius + .29 * (1. - depthWeight));
      pool *= .63 + .37 * depthWeight;
      float rim = smoothstep(.012, .075, fwidth(vDepth)) * pool;
      vec3 soft = texture2D(uPainting, vUv, 2.15).rgb;
      vec3 shadow = mix(color, soft, .75 * (1. - depthWeight));
      shadow = mix(shadow, vec3(gray), .23) * .17;
      vec3 gold = vec3(1., .84, .58);
      vec3 lit = color * vec3(1.16, 1.08, .95) + gold * (.055 + rim * .13);
      if (uWipe > 0.) {
        float edge = mix(-1.6, 1.6, uWipe) - local.x;
        float record = smoothstep(-.018, .018, edge);
        lit = mix(lit, cold * 1.45 + .28 * sleet(vUv), record);
        lit += gold * (1. - smoothstep(0., .018, abs(edge))) * .8;
      }
      color = mix(color, mix(shadow, lit, pool), uStrength);
    }
    gl_FragColor = vec4(color, texel.a);
  }
`;

function textureFromBitmap(bitmap) {
  // WebGL ignores flipY on ImageBitmap. Copy once so uploads use the same
  // top-left origin as the photograph and the depth estimator.
  const image = document.createElement('canvas');
  image.width = bitmap.width;
  image.height = bitmap.height;
  image.getContext('2d').drawImage(bitmap, 0, 0);
  return new THREE.CanvasTexture(image);
}

async function prepareTextures(source) {
  const loader = new THREE.TextureLoader();
  const image = source.texture?.image ?? source.imageBitmap;
  const [painting, depth] = await Promise.all([
    image ? textureFromBitmap(image) : loader.loadAsync(source.imageUrl),
    source.depthCanvas ? new THREE.CanvasTexture(source.depthCanvas) : loader.loadAsync(source.depthUrl),
  ]);
  // Grade in display space so the unmodified JPEG passes through at full brightness.
  painting.colorSpace = THREE.NoColorSpace;
  depth.minFilter = THREE.LinearFilter;
  depth.generateMipmaps = false;
  depth.colorSpace = THREE.NoColorSpace;
  return { painting, depth };
}

function readDepth(image) {
  const sample = document.createElement('canvas');
  sample.width = image.width;
  sample.height = image.height;
  const context = sample.getContext('2d');
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, sample.width, sample.height).data;
}

export async function createDiorama({ canvas, createGiltFrame, onFrame = () => {}, galleryVisible = () => true, ...source }) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  const height = 2;
  let width, rail, frame, depthPixels;
  let loadId = 0;
  const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 80);
  const slope = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const depthScale = height * 0.35;
  let referenceDistance;
  const gallery = new THREE.Scene();
  const frameCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 20);
  frameCamera.position.z = 5;
  const keyLight = new THREE.DirectionalLight(0xffe6bc, 2.7);
  keyLight.position.set(-2, 4, 5);
  gallery.add(keyLight, new THREE.AmbientLight(0xfff0d7, 1.6));
  const viewport = new THREE.Vector4();
  const size = new THREE.Vector2();

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uPainting: { value: null },
      uDepth: { value: null },
      uDepthTexel: { value: new THREE.Vector2() },
      uDepthScale: { value: depthScale },
      uReferenceDistance: { value: 1 },
      uReality: { value: 0 },
      uStrength: { value: 0 },
      uLamp: { value: new THREE.Vector4(.5, .5, .1, .2) },
      uPlane: { value: 0 },
      uWipe: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader,
    fragmentShader,
  });
  const geometry = new THREE.PlaneGeometry(1, height, 512, 288);
  const mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const reality = createReality({ scene, material, reducedMotion });
  const pointer = new THREE.Vector2();
  const destination = new THREE.Vector2();
  const focusFrom = new THREE.Vector3();
  const focusTo = new THREE.Vector3();
  const framing = new THREE.Vector3();
  const lampFrom = new THREE.Vector4();
  const lampTo = new THREE.Vector4(.5, .5, .1, .2);
  let planeFrom = 0, planeTo = 0;
  let focusAt = 0, chapterAt = 0, push = 0, previousPush = 0;

  function frameSubject() {
    const target = size.y > size.x ? .5 : lampTo.x < .5 ? .32 : .68;
    focusTo.x = (lampTo.x - target) * width;
    focusTo.y = (lampTo.y - .5) * height * .32;
  }
  let entered = false;
  let disposed = false;
  let lastTime = performance.now();
  let raf = 0;
  let sidePanel;
  let reserved = 0;
  let targetReserved = 0;
  let startReserved = 0;
  let panelAt = 0;

  function setPanel(panel) {
    sidePanel = panel;
    startReserved = reserved;
    targetReserved = panel && size.x > size.y ? size.x - panel.offsetLeft + 24 : 0;
    panelAt = performance.now();
  }

  function releasePainting() {
    material.uniforms.uPainting.value?.dispose();
    material.uniforms.uDepth.value?.dispose();
    if (!frame) return;
    gallery.remove(frame);
    frame.traverse(child => {
      child.geometry?.dispose();
      child.material?.bumpMap?.dispose();
      child.material?.dispose();
    });
  }

  async function loadPainting(next) {
    const request = ++loadId;
    const { painting, depth } = await prepareTextures(next);
    if (disposed || request !== loadId) {
      painting.dispose();
      depth.dispose();
      return false;
    }
    const aspect = (next.width ?? painting.image.width) / (next.height ?? painting.image.height);
    if (!Number.isFinite(aspect) || aspect <= 0 || !depth.image.width || !depth.image.height) {
      painting.dispose();
      depth.dispose();
      throw new Error('Invalid image or depth dimensions');
    }
    const samples = next.depthCanvas ? null : readDepth(depth.image);
    releasePainting();
    width = height * aspect;
    mesh.scale.x = width;
    rail = Math.min(width, height) * 0.036;
    frame = createGiltFrame(THREE, width, height, { railWidth: rail });
    gallery.add(frame);
    depthPixels = samples;
    material.uniforms.uPainting.value = painting;
    material.uniforms.uDepth.value = depth;
    material.uniforms.uDepthTexel.value.set(1 / depth.image.width, 1 / depth.image.height);
    reality.setReality(false, true);
    framing.set(0, 0, 0);
    focusTo.z = 0;
    resetFocus();
    sidePanel = null;
    resize();
    return true;
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width || window.innerWidth);
    const h = Math.max(1, rect.height || window.innerHeight);
    renderer.setSize(w, h, false);
    size.set(w, h);
    if (focusTo.z) frameSubject();
    setPanel(sidePanel);
    reserved = startReserved = targetReserved;
    fitFrame();
  }

  function fitFrame() {
    const { x: w, y: h } = size;
    // Clip the moving canvas to the fixed inner lip of the physical frame.
    const portrait = h > w && !!depthPixels;
    const top = Math.min(64, h * 0.13);
    const story = framing.z;
    const bottom = depthPixels ? Math.min(40 + story * 44, h * .11) : w < 760 ? 124 : 80;
    const availableWidth = Math.max(1, w - reserved);
    const scale = Math.min(Math.max(1, availableWidth - 24) / (width + 2 * rail), (h - top - bottom) / (height + 2 * rail));
    const vw = Math.max(1, Math.round(width * scale));
    // A taller aperture on phones crops the sides without stretching the image.
    const extra = portrait ? story * Math.max(0, Math.min(h * .42, h - 444) - height * scale) : 0;
    const vh = Math.max(1, Math.round(height * scale + extra));
    frame.scale.y = vh / (height * scale);
    const offsetY = portrait ? h / 2 - top - vh / 2 - rail * scale * frame.scale.y : (bottom - top) / 2;
    viewport.set(Math.round((availableWidth - vw) / 2), Math.round((h - vh) / 2 + offsetY), vw, vh);
    frameCamera.position.x = reserved / (2 * scale);
    frameCamera.position.y = -offsetY / scale;
    canvas.parentElement.style.setProperty('--painting-bottom', (h - viewport.y + rail * scale * frame.scale.y) + 'px');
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
  await loadPainting(source);
  window.addEventListener('pointermove', onPointerMove);
  document.documentElement.addEventListener('pointerleave', onPointerLeave);
  window.addEventListener('resize', resize);

  function animate(now) {
    if (disposed) return;
    const delta = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    if (reserved !== targetReserved) {
      const progress = reducedMotion ? 1 : THREE.MathUtils.smoothstep(now - panelAt, 0, 850);
      reserved = THREE.MathUtils.lerp(startReserved, targetReserved, progress);
      fitFrame();
    }
    pointer.lerp(destination, 1 - Math.exp(-delta * 3.2));
    const intro = entered && !reducedMotion ? THREE.MathUtils.smoothstep(now - enteredAt, 0, 6000) : 0;
    const focusProgress = reducedMotion ? 1 : THREE.MathUtils.smoothstep(now - focusAt, 0, 1200);
    framing.lerpVectors(focusFrom, focusTo, focusProgress);
    const previousStrength = material.uniforms.uStrength.value;
    if (previousStrength !== framing.z) fitFrame();
    const uniforms = material.uniforms;
    uniforms.uStrength.value = framing.z;
    uniforms.uLamp.value.lerpVectors(lampFrom, lampTo, focusProgress);
    uniforms.uPlane.value = THREE.MathUtils.lerp(planeFrom, planeTo, focusProgress);
    uniforms.uTime.value = reducedMotion ? 0 : now * .001;
    // Ease back from the previous chapter's distance while the light travels.
    const age = now - chapterAt;
    push = reducedMotion ? 0 : previousPush * (1 - THREE.MathUtils.smoothstep(age, 0, 1800))
      + THREE.MathUtils.smoothstep(age, 0, 16500);
    const distance = referenceDistance * (0.973 - 0.058 * intro - (.022 + .066 * push) * framing.z);
    const halfHeight = distance * slope;
    const halfWidth = halfHeight * camera.aspect;
    const pan = entered && !reducedMotion ? Math.min(0.15, width * 0.075) : 0;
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
    if (galleryVisible()) {
      renderer.clear();
      renderer.setViewport(viewport);
      renderer.render(scene, camera);
      renderer.setViewport(0, 0, size.x, size.y);
      renderer.clearDepth();
      renderer.render(gallery, frameCamera);
    }
    onFrame({ renderer, scene, camera, reality: reality.value });
    raf = requestAnimationFrame(animate);
  }
  let enteredAt = 0;
  raf = requestAnimationFrame(animate);

  function enter() { entered = true; enteredAt = performance.now(); }
  function setReality(enabled) { reality.setReality(Boolean(enabled)); }
  function setWipe(value) { material.uniforms.uWipe.value = value; }
  function focus([x, y, rx, ry], detail) {
    const { width: w, height: h } = material.uniforms.uDepth.value.image;
    const index = Math.floor(y * h) * w + Math.floor(x * w);
    const opening = focusTo.z === 0;
    if (!detail) {
      previousPush = opening ? 0 : push;
      chapterAt = performance.now();
    }
    lampTo.set(x, 1 - y, rx, ry);
    planeTo = depthPixels[index * 4] / 255;
    lampFrom.copy(opening ? lampTo : material.uniforms.uLamp.value);
    planeFrom = opening ? planeTo : material.uniforms.uPlane.value;
    focusFrom.copy(framing);
    focusAt = performance.now();
    focusTo.z = 1;
    frameSubject();
  }
  function resetFocus() {
    lampFrom.copy(material.uniforms.uLamp.value);
    planeFrom = material.uniforms.uPlane.value;
    setWipe(0);
    focusFrom.copy(framing);
    focusAt = performance.now();
    focusTo.set(0, 0, 0);
  }
  function project(x, y) {
    const point = new THREE.Vector3((x - 0.5) * width, (0.5 - y) * height, 0);
    if (depthPixels) {
      const depth = material.uniforms.uDepth.value;
      const px = THREE.MathUtils.clamp(Math.floor(x * depth.image.width), 0, depth.image.width - 1);
      const py = THREE.MathUtils.clamp(Math.floor(y * depth.image.height), 0, depth.image.height - 1);
      const d = depthPixels[(py * depth.image.width + px) * 4] / 255;
      point.z = (d - 0.5) * depthScale;
      const scale = 1 - point.z / referenceDistance;
      point.x *= scale;
      point.y *= scale;
    }
    point.project(camera);
    const visible = Math.abs(point.z) <= 1 && Math.abs(point.x) <= 1 - 20 / viewport.z &&
      Math.abs(point.y) <= 1 - 20 / viewport.w;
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
    releasePainting();
    geometry.dispose();
    material.dispose();
    renderer.dispose();
  }

  return { enter, setReality, setPanel, setWipe, focus, resetFocus, project, loadPainting, dispose };
}
