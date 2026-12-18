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
  uniform bool uPortrait;
  uniform sampler2D uRelief;
  uniform vec2 uOrigin, uHeart;
  uniform float uPhotoAspect, uTime;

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

  // Use the photograph's depth for the cutout, keeping the terrain distance
  // field independent so its advancing front follows the painted landscape.
  vec3 awaken(vec2 xy, vec3 world) {
    float move = smoothstep(.16, .55, uTime);
    float fit = min(.96, 1.08*uAspect/uPhotoAspect);
    vec2 anchor = mix(vec2(.5, .5 + (uHeart.y - .5) * fit), uOrigin, move);
    float breath = sin(8. * uTime);
    float size = mix(fit, .68, move);
    vec2 q = (xy-anchor) * vec2(uAspect, 1.) / size;
    vec2 coord = q / vec2(uPhotoAspect, 1.) + uHeart;
    float depth = texture2D(uRelief, vec2(coord.x, 1.-coord.y)).r;
    q *= 1. - .05 * depth * breath;
    q.y += .011 * breath * depth;
    coord = q / vec2(uPhotoAspect, 1.) + uHeart;
    vec2 src = vec2(coord.x, 1.-coord.y);
    vec2 edge = min(src, 1.-src);
    float figure = smoothstep(.19,.42,texture2D(uRelief, src).r)
      * smoothstep(0.,.04,min(edge.x,edge.y)) * smoothstep(0.,.13,src.y);
    vec3 photo = texture2D(uFrom, src).rgb;
    float light = dot(photo, vec3(.213,.715,.072));
    vec2 grain = fbm(q * vec2(.15,.31));
    float dist = length(q) + grain.x*.097;
    float wave = smoothstep(.025,.485,uTime)*1.06 - .12 - dist;
    float hot = smoothstep(-.032,.04,wave);
    float rim = exp(-abs(wave)*56.);
    float cracks = exp(-abs(grain.y)*41.) * exp(-abs(wave)*6.) * smoothstep(.02,.12,uTime);
    vec3 stone = vec3(.78,.89,1.) * (light*1.35+.026);
    // Glaze the highlights with ochre over deep umber shadows.
    float value = pow(light,.65) * (1. + grain.y*.28);
    vec3 oil = vec3(.07,.016,.005) + value * vec3(1.48,.67,.24)
      + smoothstep(.42,.91,value)*vec3(.50,.63,.64);
    float coat = 1.-smoothstep(.06,.17,length(q*vec2(1.25, .75)+grain*.022));
    oil = mix(oil,vec3(.008,.015,.04)+vec3(.47,.79,1.14)*value,coat);
    vec3 statue = mix(stone,oil,hot) + uEdgeColor*(rim*1.35 + cracks*1.25);
    float mist = dot(world,vec3(.21,.72,.07));
    vec3 air = mix(vec3(.58,.73,.96),vec3(1.,.51,.19),smoothstep(-.26,.24,wave));
    vec3 backdrop = air * (.008 + mist*.085 + .12*exp(-dot(q,q)*4.));
    vec3 portrait = mix(backdrop,statue,figure*(1.-smoothstep(.415,.62,uTime)));
    float melt = smoothstep(.36,.55,uTime) * (1.-smoothstep(.04,.31,length(q)));
    return mix(portrait,world,melt);
  }

  void main() {
    float t = uProgress;
    vec2 screen = (vUv - .5) / (1. + uPush * smoothstep(0., 1., t));
    vec2 uv = screen * uToScale + .5;
    vec2 xy = vec2(vUv.x, 1.-vUv.y);
    if (uPortrait) {
      uv += (vec2(uOrigin.x,1.-uOrigin.y)-.5)*(1.-uToScale);
      // Pull back from the rider until even an ultrawide canvas fits.
      float pull = uReduced ? 0. : smoothstep(.59,.96,uTime);
      uv = mix(uv, screen * uToScale / min(uToScale.x,uToScale.y) + .5, pull);
    }
    vec3 old = texture2D(uFrom, screen * uFromScale + .5).rgb;
    vec3 paint = texture2D(uTo, uv).rgb;
    vec3 color = mix(old, paint, t);
    if (!uReduced) {
      vec2 map = vec2(screen.x, -screen.y) * uFieldScale + .5;
      if (uPortrait) {
        map = vec2(uv.x,1.-uv.y);
        old = awaken(xy,paint);
      }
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
    if (uPortrait && (any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.))))) {
      color = vec3(.004,.0025,.0015);
    }
    gl_FragColor = vec4(color, 1.);
    #include <colorspace_fragment>
  }
`;
