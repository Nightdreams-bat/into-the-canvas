import * as THREE from 'three';

/** Adds the weather layer and drives the shared painting shader's reality uniform. */
export function createReality({ scene, material, reducedMotion = false }) {
  const count = reducedMotion ? 0 : 4000;
  let particles = null;
  let target = 0;
  let value = 0;
  let startValue = 0;
  let transitionStart = 0;
  let transitioning = false;

  if (count) {
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = Math.random();
      positions[i * 3 + 1] = Math.random();
      positions[i * 3 + 2] = Math.random();
      velocities[i] = 0.35 + Math.random() * 0.65;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('speed', new THREE.BufferAttribute(velocities, 1));
    const pointsMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uReality: { value: 0 }, uTime: { value: 0 } },
      vertexShader: `
        attribute float speed;
        uniform float uTime;
        varying float vOpacity;
        void main() {
          float drift = 0.16 + 0.025 * sin(uTime * 0.75 + position.z);
          vec2 offset = speed * vec2(uTime * 0.19 + drift, -uTime * 0.48);
          vec2 uv = fract(position.xy + offset);
          gl_Position = vec4((uv - 0.5) * 2.03, -0.5, 1.0);
          gl_PointSize = 2.0 + 5.0 * speed * speed;
          vOpacity = 0.12 + 0.42 * position.z;
        }`,
      fragmentShader: `
        uniform float uReality;
        varying float vOpacity;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float streak = length(vec2((p.x - 0.62 * p.y) * 4.0, p.y));
          float alpha = (1.0 - smoothstep(0.04, 0.49, streak)) * uReality * vOpacity;
          gl_FragColor = vec4(0.78, 0.86, 0.93, alpha);
        }`,
    });
    particles = new THREE.Points(geometry, pointsMaterial);
    particles.frustumCulled = false;
    scene.add(particles);
  }

  function setReality(enabled, immediate = false) {
    startValue = value;
    target = enabled ? 1 : 0;
    transitionStart = performance.now();
    transitioning = !immediate && target !== value;
    if (immediate) value = target;
  }

  function update(now, delta) {
    if (transitioning) {
      const t = Math.min(1, (now - transitionStart) / 2500);
      const eased = t * t * (3 - 2 * t);
      value = startValue + (target - startValue) * eased;
      if (t >= 1) transitioning = false;
    }
    material.uniforms.uReality.value = value;
    if (particles) {
      particles.visible = value > 0;
      particles.material.uniforms.uReality.value = value;
      particles.material.uniforms.uTime.value += delta;
    }
  }

  function dispose() {
    if (!particles) return;
    scene.remove(particles);
    particles.geometry.dispose();
    particles.material.dispose();
  }

  return { setReality, update, dispose, get value() { return value; } };
}
