export const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

export const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uFrom, uTo, uDist, uNoise;
  uniform vec3 uEdgeColor;
  uniform vec2 uFromScale, uToScale, uFieldScale, uBounds;
  uniform float uProgress, uLife, uAspect, uPush;
  uniform bool uReduced, uDebug;

  // Ease the interpolation between neighboring texel centers to avoid
  // straight creases when the low-frequency warp is magnified.
  vec2 noiseAt(vec2 p) {
    vec2 grid = 128. * p - .5;
    vec2 f = fract(grid);
    vec2 eased = f * f * (3. - 2. * f);
    return texture2D(uNoise, p + (eased - f) / 128.).rg;
  }

  vec2 fbm(vec2 p) {
    mat2 turn = mat2(1.62, 1.21, -1.21, 1.62);
    vec2 f = noiseAt(p) * .53;
    p = turn * p;
    f += noiseAt(p) * .27;
    p = turn * p;
    f += noiseAt(p) * .14;
    f += noiseAt(turn * p) * .06;
    return f * 2. - 1.;
  }

  void main() {
    float t = uProgress;
    vec2 screen = (vUv - .5) / (1. + uPush * smoothstep(0., 1., t));
    vec2 uv = screen * uToScale + .5;
    vec3 old = texture2D(uFrom, screen * uFromScale + .5).rgb;
    vec3 paint = texture2D(uTo, uv).rgb;
    vec3 color = mix(old, paint, t);
    if (!uReduced) {
      vec2 map = vec2(screen.x, -screen.y) * uFieldScale + .5;
      vec3 field = texture2D(uDist, map).rgb;
      float d = dot(field.rg, vec2(256., 1.) / 257.);
      vec2 p = screen * vec2(uAspect, 1.);
      if (uLife >= 0. && field.b > 0.) {
        float grain = texture2D(uNoise, p * 5.).r - .5;
        float stone = dot(paint, vec3(.2126,.7152,.0722));
        vec3 marble = vec3(.97,.95,.9) * (stone * (1. + .24 * grain) + .018);
        float height = 1. - smoothstep(uBounds.x, uBounds.y, map.y);
        float lift = smoothstep(.91 * height, .91 * height + .09, uLife + grain * .04 * sin(3.14159 * uLife));
        old = mix(old, mix(marble, paint, lift), field.b);
      }

      // Rotate between a pair of warped fields. Noise speed is bounded so
      // the front always advances, including while seeking between frames.
      float offset = 0.;
      vec2 flow = vec2(0.);
      if (abs(t - d) < .16) {
        vec2 warp = fbm(p * .032);
        flow = fbm(p * .087 + .018 * warp);
        float phase = t * 9.;
        offset = .034 * dot(flow, vec2(cos(phase), sin(phase))) + .022 * warp.x;
      }
      float taper = min(1., min(d * 10., (1. - d) * 10.));
      float arrival = d * .976 + taper * offset;
      float delta = arrival - t;
      float mask = 1. - smoothstep(t - .024, t, arrival);
      float rim = abs(delta + .012);
      float fade = smoothstep(0., .025, min(t, 1. - t));
      float halo = exp(-rim * 75.) * fade;
      float line = (1. - smoothstep(.001, .0045, rim)) * fade;
      if (halo > .002) paint = texture2D(uTo, uv + flow * .012 * halo).rgb;
      float bleed = .32 * (1. - smoothstep(0., .045, delta)) * fade;
      color = mix(old, paint, mix(bleed, 1., mask));
      color += uEdgeColor * (.86 * line + .28 * halo);
      if (uDebug) color = vec3(mask);
    }
    gl_FragColor = vec4(color, 1.);
    #include <colorspace_fragment>
  }
`;
