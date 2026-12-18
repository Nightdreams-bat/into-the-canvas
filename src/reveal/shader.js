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

  // Keep the photographed bronze separate from the distance field. The
  // camera pushes in as the patina thins and the rider comes into focus.
  vec3 awaken(vec2 xy, vec2 uv, vec3 world) {
    float move = smoothstep(.07, .46, uTime);
    float fit = min(.96, 1.08*uAspect/uPhotoAspect);
    vec2 anchor = mix(vec2(.5, .5 + (uHeart.y - .5) * fit), uOrigin, move);
    float breath = sin(8. * uTime);
    float size = mix(fit, 1.42, move);
    vec2 q = (xy-anchor) * vec2(uAspect, 1.) / size;
    vec2 coord = q / vec2(uPhotoAspect, 1.) + uHeart;
    float depth = texture2D(uRelief, vec2(coord.x, 1.-coord.y)).r;
    q *= 1. - .05 * depth * breath;
    q.y += .011 * breath * depth;
    coord = q / vec2(uPhotoAspect, 1.) + uHeart;
    vec2 src = vec2(coord.x, 1.-coord.y);
    vec2 edge = min(src, 1.-src);
    float figure = smoothstep(.32,.54,texture2D(uRelief, src).r)
      * smoothstep(0.,.07,min(edge.x,edge.y)) * smoothstep(0.,.17,src.y);
    vec3 photo = texture2D(uFrom, src).rgb;
    float light = dot(photo, vec3(.213,.715,.072));
    vec2 grain = fbm(q * vec2(.15,.31));
    float dist = length(q) + grain.x*.14;
    float warm = smoothstep(-.17,.23, smoothstep(.02,.47,uTime)*.98 - .17 - dist);
    float patina = smoothstep(.0,.045,abs(grain.y));
    vec3 cold = vec3(.64,.83,.88) * (light*1.1 + .014);
    vec3 bronze = vec3(1.18,.79,.48) * pow(light,.78) + vec3(.016,.009,.006);
    vec3 statue = mix(cold,bronze,warm) * mix(.83,1.,patina);
    // Rack focus from the statue to the distant scene. The blurred plate
    // supplies ambient colour without introducing a second sharp face.
    float blur = 6.5 * (1.-smoothstep(.26,.65,uTime));
    float mist = dot(textureLod(uTo,uv,blur).rgb,vec3(.21,.72,.07));
    vec3 air = mix(vec3(.59,.77,.96),vec3(.95,.83,.71),smoothstep(.06,.51,uTime));
    vec3 backdrop = air * (.006 + mist*.26 + .05*exp(-dot(q,q)*4.));
    vec3 portrait = mix(backdrop,statue,figure*(1.-smoothstep(.31,.52,uTime)));
    // Let the face resolve together, ahead of the rest of the landscape.
    float melt = smoothstep(.23,.49,uTime) * (1.-smoothstep(.055,.34,length(q)));
    float exposure = exp(-pow(abs(uTime-.34)*13.,2.));
    return mix(portrait,world,melt)*(1.+exposure*.31);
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
        old = awaken(xy,uv,paint);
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

      // Broad photographic dissolve, adapted from the film camera. Depth
      // controls exposure timing only. The matte never adds edge light.
      float feather = .08 + .115*smoothstep(.04,.38,t);
      float phase = t + feather*(smoothstep(.75,1.,t) - 1. + smoothstep(0.,.06,t));
      float mask = smoothstep(d-feather,d+feather,phase);
      color = mix(old,paint,mask);
      if (uPortrait && uTime < .84) {
        vec2 drift = vec2(.09,.024)*uTime;
        vec2 vapor = fbm(p*vec2(.032,.077)-drift);
        float smoke = smoothstep(.04,.84,vapor.x+.28*vapor.y+.18*p.y);
        float density = .21*smoothstep(.06,.34,uTime)*(1.-smoothstep(.37,.84,uTime));
        float clear = smoothstep(.07,.32,length((xy-uOrigin)*vec2(uAspect,1.)));
        color = mix(color,vec3(.63,.59,.53),density*smoke*clear);
      }
      if (uDebug) color = vec3(mask);
    }
    if (uPortrait && (any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.))))) {
      color = vec3(.004,.0025,.0015);
    }
    gl_FragColor = vec4(color, 1.);
    #include <colorspace_fragment>
  }
`;
