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
      positions[i * 3] = (Math.random() - 0.5) * 8;
      positions[i * 3 + 1] = Math.random() * 5 - 2.5;
      positions[i * 3 + 2] = 0.45 + Math.random() * 0.2;
      velocities[i] = 0.35 + Math.random() * 0.65;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('speed', new THREE.BufferAttribute(velocities, 1));
    const pointsMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uReality: { value: 0 } },
      vertexShader: `attribute float speed; uniform float uReality; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=clamp(2.4*speed*(180.0/-mv.z),1.0,5.0); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform float uReality; void main(){ vec2 p=gl_PointCoord-0.5; float a=1.0-smoothstep(0.05,0.5,abs(p.x)*2.0); a*=1.0-smoothstep(0.25,0.5,abs(p.y)*2.0); gl_FragColor=vec4(0.72,0.84,0.94,a*0.68*uReality); }`,
    });
    particles = new THREE.Points(geometry, pointsMaterial);
    particles.frustumCulled = false;
    particles.userData.velocities = velocities;
    scene.add(particles);
  }

  function setReality(enabled) {
    startValue = value;
    target = enabled ? 1 : 0;
    transitionStart = performance.now();
    transitioning = true;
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
      particles.material.uniforms.uReality.value = value;
      const p = particles.geometry.attributes.position.array;
      const speeds = particles.userData.velocities;
      for (let i = 0; i < speeds.length; i++) {
        const n = i * 3;
        p[n] -= delta * speeds[i] * 0.65;
        p[n + 1] -= delta * speeds[i] * 0.2;
        if (p[n] < -4.2) { p[n] = 4.2; p[n + 1] = Math.random() * 5 - 2.5; }
      }
      particles.geometry.attributes.position.needsUpdate = true;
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
