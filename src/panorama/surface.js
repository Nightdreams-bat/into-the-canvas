// A uniform grid per cube face keeps all six UV charts distinct. Project the
// grid onto a sphere and pin its boundaries to one radius to prevent cracks.
export function surface(THREE, color, depth, reality) {
  return new THREE.ShaderMaterial({
    uniforms: { uPainting: { value: color }, uDepth: { value: depth }, uReality: reality },
    vertexShader: `
      uniform sampler2D uDepth;
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        vUv = uv;
        vec2 edge = min(uv, 1.0 - uv);
        float weight = smoothstep(0., .055, min(edge.x, edge.y));
        vDepth = mix(.45, texture2D(uDepth,uv).r, weight);
        vec3 direction = normalize(vec3(position.xy, -1.));
        vec3 point = direction * (10. - 4.5 * vDepth);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(point,1.);
      }`,
    fragmentShader: `
      uniform sampler2D uPainting;
      uniform float uReality;
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        vec3 color = texture2D(uPainting, vUv).rgb;
        float gray = dot(color, vec3(0.299, 0.587, 0.114));
        vec3 cold = mix(vec3(gray), color, 0.38) * vec3(0.74, 1.08, 1.55);
        cold = 0.25 * cold + vec3(0.008, 0.023, 0.043);
        float fog = (1.0 - smoothstep(0.18, 0.78, vDepth)) * 0.5;
        cold = mix(cold, vec3(0.21, 0.30, 0.40), fog);
        gl_FragColor = vec4(mix(color, cold, uReality), 1.);
      }`,
  });
}
