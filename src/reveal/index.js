import { vertexShader, fragmentShader } from './shader.js';

const center = { x: 0.5, y: 0.5 };

async function image(input) {
  if (typeof input !== 'string') return input;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = input;
  await img.decode();
  return img;
}

async function grid(input) {
  if (!input) return null;
  const source = input.isTexture ? input.image : await image(input);
  if (source.data) return { data: source.data, width: source.width, height: source.height };
  return createImageBitmap(source);
}

// Inputs use top-left coordinates. Grids accept URLs, drawable images, ImageData,
// or {width,height,data} with normalized Float32 or byte samples in red.
export async function computeDistanceField({ depth, seedMask, origin = center, slope = 32, signal }) {
  if (!depth || !Number.isFinite(slope) || slope < 0 ||
      !Number.isFinite(origin.x) || !Number.isFinite(origin.y)) {
    throw new TypeError('Expected a depth map, a nonnegative slope and a finite x/y origin.');
  }
  const [map, mask] = await Promise.all([grid(depth), grid(seedMask)]);
  signal?.throwIfAborted();
  const worker = new Worker(new URL('./distance.worker.js', import.meta.url), { type: 'module' });
  let abort;
  try {
    return await new Promise((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal?.addEventListener('abort', abort, { once: true });
      worker.onmessage = event => resolve(event.data);
      worker.onerror = event => reject(new Error(event.message));
      worker.postMessage({ depth: map, mask, slope, origin },
        [map, mask].filter(source => source instanceof ImageBitmap));
    });
  } finally {
    signal?.removeEventListener('abort', abort);
    worker.terminate();
  }
}

function noiseTexture(THREE) {
  const data = new Uint8Array(128 * 128 * 2);
  let seed = 858;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  const noise = new THREE.DataTexture(data, 128, 128, THREE.RGFormat);
  noise.magFilter = noise.minFilter = THREE.LinearFilter;
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.needsUpdate = true;
  return noise;
}

function cover(scale, source, aspect, flip = false) {
  const ratio = aspect * (source.videoHeight || source.naturalHeight || source.height)
    / (source.videoWidth || source.naturalWidth || source.width);
  scale.set(Math.min(1, ratio), (flip ? -1 : 1) * Math.min(1, 1 / ratio));
}

/**
 * from/to accept URLs, decoded images, canvases, top-down ImageBitmaps or THREE textures.
 * Caller owns renderer and supplied THREE textures (set their colorSpace and orientation).
 * Origin is normalized in the depth image, starting at top left. A white seedMask takes
 * precedence over origin. Each image fills the viewport using a centered cover crop.
 * play() queues while loading. Await ready for worker timings or to catch load errors.
 * setProgress() seeks over the entire timeline and pauses playback.
 * options: stoneToLife, pushIn (true or zoom increment), slope, edgeColor,
 * portrait: { depth: canvas or image, heart: normalized top-left point } aligns
 * a statue with the battle origin. onProgress(t), debugMask.
 */
export function createWorldReveal({ THREE, renderer, from, to, depth, origin, seedMask, options = {} }) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const controller = new AbortController();
  const { signal } = controller;
  const owned = [];
  let frame, loaded = false, generation = 0, progress = 0, duration = 3.5;
  let geometry, material, scene, camera, inputs, field;
  const life = !reduced && seedMask && options.stoneToLife;
  const portrait = options.portrait;
  function texture(input) {
    if (input.isTexture) return input;
    const tex = new THREE.Texture(input);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    owned.push(tex);
    return tex;
  }

  function draw(t) {
    progress = Math.max(0, Math.min(1, t));
    if (!loaded || signal.aborted) return;
    const u = material.uniforms;
    const canvas = renderer.domElement;
    const aspect = canvas.width / canvas.height;
    // WebGL ignores UNPACK_FLIP_Y_WEBGL on ImageBitmap uploads.
    cover(u.uFromScale.value, inputs[0].image, aspect, from instanceof ImageBitmap);
    cover(u.uToScale.value, inputs[1].image, aspect, to instanceof ImageBitmap);
    cover(u.uFieldScale.value, field.sourceSize, aspect);
    u.uAspect.value = aspect;
    if (portrait) {
      u.uPhotoAspect.value = inputs[0].image.width / inputs[0].image.height;
      u.uTime.value = progress;
    }
    const start = life && field.bottom > field.top ? Math.min(0.8 / duration, .95) : 0;
    u.uLife.value = start ? Math.min(progress / start, 1) : -1;
    u.uProgress.value = portrait && !reduced
      ? THREE.MathUtils.smoothstep(progress, .39, 1)
      : Math.max(0, (progress - start) / (1 - start));
    renderer.render(scene, camera);
    options.onProgress?.(progress);
  }

  const ready = Promise.all([
    image(from), image(to),
    reduced ? null : computeDistanceField({ depth, origin, seedMask, slope: options.slope, signal }),
  ]).then(([a, b, result]) => {
    if (signal.aborted) return;
    inputs = [texture(a), texture(b)];
    field = result || { width: 1, height: 1, top: 0, bottom: 1, workerMs: 0, solveMs: 0,
      sourceSize: { width: 1, height: 1 } };
    const dist = result ? new THREE.DataTexture(field.pixels, field.width, field.height) : null;
    const noise = reduced ? null : noiseTexture(THREE);
    if (dist) {
      dist.magFilter = dist.minFilter = THREE.LinearFilter;
      dist.needsUpdate = true;
      owned.push(dist, noise);
    }
    const relief = portrait && !reduced ? texture(portrait.depth) : null;
    if (relief) relief.colorSpace = THREE.NoColorSpace;
    const values = {
      uPortrait: !!portrait, uRelief: relief, uPhotoAspect: 1, uTime: 0,
      uOrigin: new THREE.Vector2(origin?.x ?? .5, origin?.y ?? .5),
      uHeart: new THREE.Vector2(portrait?.heart.x, portrait?.heart.y),
      uFrom: inputs[0], uTo: inputs[1], uDist: dist, uNoise: noise,
      uFromScale: new THREE.Vector2(), uToScale: new THREE.Vector2(), uFieldScale: new THREE.Vector2(),
      uBounds: new THREE.Vector2(field.top, field.bottom),
      uEdgeColor: new THREE.Color(options.edgeColor ?? 0xffb34f),
      uPush: reduced ? 0 : options.pushIn === true ? .045 : Number(options.pushIn || 0),
      uReduced: reduced, uAspect: 1, uProgress: 0, uLife: -1, uDebug: !!options.debugMask,
    };
    const uniforms = Object.fromEntries(Object.entries(values).map(([k, value]) => [k, { value }]));
    material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    camera = new THREE.Camera();
    geometry = new THREE.PlaneGeometry(2, 2);
    scene = new THREE.Scene();
    const quad = new THREE.Mesh(geometry, material);
    quad.frustumCulled = false;
    scene.add(quad);
    loaded = true;
    draw(progress);
    return { workerMs: field.workerMs, solveMs: field.solveMs, width: field.width, height: field.height };
  }).catch(error => {
    if (!signal.aborted) throw error;
  });

  function stop() {
    generation++;
    cancelAnimationFrame(frame);
  }
  function play({ duration: seconds = 3.5, onDone } = {}) {
    stop();
    const id = generation;
    duration = reduced ? .4 : Math.max(.001, seconds);
    return ready.then(() => {
      if (id !== generation || signal.aborted) return;
      let start;
      function tick(time) {
        start ??= time;
        draw((time - start) / (duration * 1000));
        if (id !== generation) return;
        if (progress === 1) onDone?.();
        else frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    });
  }
  return {
    ready, play,
    setProgress(t) { stop(); draw(t); },
    dispose() {
      if (signal.aborted) return;
      stop();
      controller.abort();
      geometry?.dispose();
      material?.dispose();
      for (const resource of owned) resource.dispose();
    },
  };
}
