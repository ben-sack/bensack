// One geometry pass writes colour and normals together. The second draws the sky and
// inks silhouettes and creases. Display-space output throughout, like the City palettes.
import { MAT } from '../graphite-city/surfaces.mjs'
import { bay } from './route.mjs'

export const vertex = /* glsl */ `
  attribute vec3 aSurf;
  #ifdef USE_INSTANCING_COLOR
    attribute vec2 hub;
    attribute float spin;
  #endif
  attribute vec3 color;
  uniform vec3 carColor;
  uniform int part;
  varying vec3 albedo, world, n;
  varying vec2 st;
  varying float mat, effect;
  uniform float clock;
  void main() {
    vec3 point = position, facing = normal;
    mat4 transform = modelMatrix;
    #ifdef USE_INSTANCING
      transform *= instanceMatrix;
    #endif
    #ifdef USE_INSTANCING_COLOR
      if (hub.x > 0. && spin != 0.) {
        float c = cos(spin), s = sin(spin);
        mat2 rot = mat2(c,s,-s,c);
        point.yz = hub + rot * (point.yz - hub);
        facing.yz = rot * facing.yz;
      }
    #endif
    vec4 p = transform * vec4(point, 1.);
    effect = aSurf.z;
    if (part == 0 && effect > 16.) {
      float hem = clamp(effect-32.-p.y,0.,2.4);
      float gust = sin(clock*2.2+p.z*.73+p.x*.27);
      p.xz += vec2(.072,.054)*hem*(gust+.32*sin(clock*4.6+p.z));
    }
    if (part == 0 && effect == -3.) p.y += abs(position.x)*.46*sin(clock*5.+p.z);
    world = p.xyz;
    n = mat3(transform) * facing;
    albedo = part == 0 ? color : carColor;
    #ifdef USE_INSTANCING_COLOR
      if (effect == -4.) albedo = instanceColor;
    #endif
    mat = aSurf.x;
    st = uv;
    gl_Position = projectionMatrix * viewMatrix * p;
  }
`

export const flatWater = /* glsl */ `
  vec3 flatWater(vec3 world, vec3 V, float clock, float glow) {
    vec2 uv = world.xz * vec2(.56,4.8) + vec2(.35,.54)*clock;
    float streak = step(.87,fract(sin(dot(floor(uv),vec2(4.3,17.2)))*217.6));
    float sunPath = smoothstep(.96,1.,dot(normalize(-V.xz),normalize(vec2(.14,-1.))));
    vec3 color = mix(vec3(.179,.607,.657),vec3(.16,.138,.46),glow);
    color += streak * (.084 + sunPath*.51) * vec3(1.,.93,.69);
    return color;
  }
`

export const fragment = /* glsl */ `
  varying vec3 albedo, world, n;
  varying vec2 st;
  varying float mat, effect;
  uniform float clock;
  uniform vec3 light, shade, bounce, asphalt, mist, sun;
  uniform float glow, haze;
  uniform int part;
  uniform sampler2D letters, panels;
  uniform sampler2DShadow shadows;
  uniform mat4 sunVP, toCar;
  layout(location=1) out vec4 normals;
  #ifdef PROTOTYPE
    layout(location=2) out vec4 fills;
  #endif
  #ifdef COAST
    // City edges candidate: nothing of the city stands past the paper.
    uniform vec3 edgeLine;
    uniform float edgeCut;
    // The same ragged front as the coast's paper (coast.mjs), so the
    // geometry goes exactly where its sketch has thinned to nothing.
    float edgeGrain(vec2 xy) {
      vec3 a = fract(vec3(xy.xyx)*vec3(.1031,.1030,.0973));
      a += dot(a,a.yzx+33.33);
      return fract((a.x+a.y)*a.z)-.5;
    }
    float edgeRagged(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
      return mix(mix(edgeGrain(i),edgeGrain(i+vec2(1.,0.)),f.x),mix(edgeGrain(i+vec2(0.,1.)),edgeGrain(i+1.),f.x),f.y);
    }
  #endif

  ${flatWater}
  float exposure(vec3 N) {
    vec3 q = (sunVP * vec4(world + N * (effect <= -4. ? .041 : .023), 1.)).xyz * .5 + .5;
    if (any(greaterThan(abs(q.xy - .5), vec2(.5)))) return 1.;
    q.z -= .00026;
    return texture(shadows, q);
  }
  vec3 motor(int part, vec3 p, vec3 N, vec3 V, vec3 R, float lit) {
    // Metal flake as hard reflection bands: street, reflected skyline, sun and rim.
    float edge = 1. - clamp(dot(N,V), 0., 1.);
    float sky = step(.16 + .07*sin(R.x*13.), R.y);
    float shine = smoothstep(.91,.925,dot(R,sun));
    float streak = step(.43, R.y) - step(.48, R.y);
    vec3 cool = mix(vec3(.4,.51,.64), mist, .28);
    if (part == 1 || part == 3) {
      float band = .57 + .26*step(-.11, R.y) + .21*sky;
      vec3 base = mix(albedo * band, cool, .46 * (1.-sky));
      base *= mix(mix(shade, light, .19), light * vec3(.98,1.,1.1), lit);
      base += .085 * step(.55,N.y) + .07 * smoothstep(-.2,.4,N.y);
      base += (.21 * streak + .49 * shine + .19 * step(.72, edge)) * vec3(1.,1.,.96);
      if (part == 3) base *= .45 + .91 * sky;
      return base;
    }
    if (part == 2) {
      float slash = step(.73, sin(R.x * 8. + R.y * 3.1));
      float skyline = step(.39 + floor(sin(R.x * 13.) * 3.)*.054, R.y);
      return albedo * vec3(.32,.43,.62) + (cool + .06) * (sky*.21 + slash*sky*.23 + edge*edge*.25 + streak*.29 + skyline*.16);
    }
    if (part == 4) {
      vec3 lens = p.z < 0. ? vec3(.82,.055,.12) : p.y < .5 && abs(p.x) > .55 ? vec3(1.,.52,.11) : albedo;
      float beam = step(.5,p.y) * step(1.5,p.z);
      vec2 bulb = vec2(abs(p.x)-.59, (p.y-.635)*1.19);
      float ring = smoothstep(.078,.088,length(bulb));
      float glint = 1. - smoothstep(.026,.034,length(bulb-vec2(.026,.027)));
      vec3 reflector = mix(vec3(.43,.56,.64),vec3(.89,.91,.88),step(-.022,bulb.y));
      return mix(lens * (.66 + .3*sky) + .34*streak + .13 * step(.3, N.y),
        reflector * (1.-.34 * ring) + glint, beam);
    }
    if (part == 7) return albedo * (.9 + .1*lit);
    if (part == 5) return albedo * (.53 + .51*lit) + .27 * sky + .22 * step(.28,N.y);
    return albedo * (.59 + .53 * lit) + vec3(.028,.039,.064) * (1. + edge);
  }
  void main() {
    #ifdef COAST
      // South of the quay's far side, past the east line, is the way home:
      // the entrance road, the shore and the bay are kept whole.
      float pastEdge = edgeLine.x*world.x+edgeLine.y*world.z-edgeLine.z;
      if (edgeLine.x>.5 && world.z<${bay+9}) pastEdge -= 1e3;
      if (part == 0 && edgeCut < 1e4 && pastEdge+5.*edgeRagged(world.xz/7.)+1.5*edgeRagged(world.xz/2.+9.) > edgeCut) discard;
    #endif
    vec3 N = normalize(n) * (gl_FrontFacing ? 1. : -1.);
    // The printed faces keep the source colours through lighting and fog.
    // Reserve .25 in the coast material channel to bypass the pencil wash.
    if (part == 0 && effect == -1.) {
      gl_FragColor = vec4(texture2D(panels,st).rgb,1.);
      normals = vec4(N*.5+.5,.25);
      #ifdef PROTOTYPE
        fills = vec4(gl_FragColor.rgb,.5);
      #endif
      return;
    }
    vec3 V = normalize(cameraPosition - world);
    vec3 R = reflect(-V, N);
    float d = dot(N,sun);
    float lit = smoothstep(.025,.09,d) * exposure(N);
    vec3 p = (toCar * vec4(world, 1.)).xyz;
    vec3 color = albedo;
    if (part > 0 || effect <= -4.) {
      if (part == 0) {
        bool enamel = effect == -4. || effect == -11.;
        int finish = enamel ? 1 : effect == -5. ? 2 : effect == -9. ? 5 : 3;
        color = motor(finish, p, N, V, R, lit);
        if (effect == -10.) color = vec3(.068,.079,.113) * (.71 + .29*lit);
        if (effect == -5.) {
          float cut = R.x + .63 * R.y - .18 * R.z;
          float stripe = step(-.74,cut) - step(-.57,cut) + step(.39,cut) - step(.53,cut);
          color = albedo * vec3(.38,.49,.72) + mix(mist, vec3(.61,.79,.92), .7)
            * (.096 + .216*step(.223,R.y) + .116*step(-.16,cut) + .227*stripe);
        }
        if (enamel) color += .12 * albedo * (1.-glow);
        if (effect == -7. || effect == -8.) {
          vec3 bulb = effect == -7. ? vec3(1.,.96,.73) : vec3(1.,.105,.06);
          color = mix(albedo * (.56+.37*lit) + .21*step(.16,R.y), bulb, glow);
        }
      } else color = motor(part, p, N, V, R, lit);
      #ifdef PROTOTYPE
        fills = vec4(part==4 && p.z<0. ? vec3(.87,.11,.09) : albedo, 1.);
      #endif
    } else {
      if (mat == ${MAT.asphalt}.) color = asphalt;
      if (mat == ${MAT.marking}.) color.b *= .93;
      if (mat == ${MAT.sign}. || mat == ${MAT.fabric}.) color = mix(color, max(vec3(.0), 1.36*color-.1), .85);
      if (st.x > .0) {
        vec4 printInk = texture2D(letters,st);
        if (mat == ${MAT.curtain}. && printInk.a < .5) discard;
        color = mix(color, printInk.rgb, printInk.a);
      }
      #ifdef PROTOTYPE
        // Keep the bay and the painted sky on the same background layer.
        bool background = mat==${MAT.water}. || mat==${MAT.far}.;
        fills = vec4(color, background ? 0. : .5);
      #endif
      color = color * mix(shade, light * (.91 + .09 * smoothstep(.51,.59,d)), lit) + bounce * (1.-lit);
      if (mat == ${MAT.glass}.) {
        float edge = R.y + R.x * .36 + R.z * .18;
        float stripe = step(.14,edge) - step(.24,edge);
        color = albedo * (.59 + .33*step(.03,edge)) + mist * (.12 * stripe);
        float room = fract(dot(floor(world.xz*.53),vec2(.41,.37)) + floor(world.y/3.)*.48);
        float lamp = smoothstep(.24,.85,glow + .72*room - .43);
        color = mix(color,vec3(1.,.74,.43),lamp*.86);
      }
      if (mat == ${MAT.sign}. || mat == ${MAT.lamp}.) {
        color = mix(color, color / max(shade + bounce, vec3(.5)), glow * .73);
      }
      if (mat == ${MAT.water}.) {
        color = flatWater(world,V,clock,glow);
      }
      // Warm spill from the corner cafe on the pavement and the vending machine.
      vec2 shop = (world.xz-vec2(4.78,.23)) * vec2(.46,.32);
      color += glow * max(0.,1.-dot(shop,shop)) * vec3(.26,.088,.041);
      float lane = abs(world.x + 60.);
      float lamps = 1.-smoothstep(0.,2.3,abs(mod(world.z+3.,6.)-3.));
      color += glow * lamps * (1.-smoothstep(.45,2.1,abs(lane-3.76))) * vec3(.24,.091,.045);
      // A small contact pool under the local wheelbase, supplementing the cast shadow.
      vec2 q = abs(p.xz) - vec2(.69, 1.54);
      color *= .58 + .42*smoothstep(.03, .32, length(max(q,0.)) + abs(p.y));
      if (effect == -2.) {
        float phase = clock*3.2 + world.z*.69 + world.x;
        color += glow*(.23+.053*sin(phase)+.032*sin(phase*1.93))*vec3(1.,.72,.28);
      }
      if (mat == ${MAT.far}.) color = albedo * light;
    }
    float dist = distance(world,cameraPosition);
    float fade = 1. - exp(-haze * max(dist-7.,0.));
    gl_FragColor = vec4(mix(color, mist, fade), 1.);
    #ifdef COAST
      // Carry the car materials through to the graphite post pass.
      normals = vec4(N*.5+.5, part>0 ? 1.-float(part)/32. : mat==${MAT.water}. ? .5 : 0.);
    #else
      normals = vec4(N*.5+.5, 1.);
    #endif
  }
`

export const screen = /* glsl */ `
  varying vec2 st;
  void main() {
    st = uv;
    gl_Position = vec4(position.xy,0.,1.);
  }
`
export const inkFunctions = /* glsl */ `
  varying vec2 st;
  uniform sampler2D art, depth, normals, daySky, duskSky, nightSky;
  uniform vec3 weights;
  uniform float timeOfDay;
  uniform vec2 pixel, lens, lensShift;
  uniform mat3 cameraBasis;
  uniform vec3 ink;
  uniform float haze;
  float z(vec2 p) { return texture2D(depth,p).r; }
  vec3 n(vec2 p) { return texture2D(normals,p).xyz * 2. - 1.; }
  vec3 skyAt(vec2 point) {
    vec3 ray = normalize(cameraBasis * vec3((point*2.-1.+lensShift)*lens,-1.));
    vec2 uv = vec2(.5 + atan(ray.x,-ray.z)/6.283185, .5 + asin(ray.y)/1.570796);
    vec3 sky = weights.x * texture2D(daySky,uv).rgb +
               weights.y * texture2D(duskSky,uv).rgb + weights.z * texture2D(nightSky,uv).rgb;
    // Keep a single sharp disc as its colour, elevation and apparent size change.
    vec2 p = (uv - vec2(.51636,.683 - .115*weights.y)) * vec2(4.,1.);
    float radius = mix(.027,.044,weights.y + weights.z);
    float moon = smoothstep(.56,.91,timeOfDay);
    float r = length(p);
    vec3 disc = mix(vec3(1.,.982,.82),vec3(.98,1.,.875),moon);
    disc -= moon * .063 * smoothstep(.018,.036,length(p-vec2(-.012,.003)));
    sky += .11*weights.y * (1.-smoothstep(radius,.133,r));
    return mix(sky,disc,1.-smoothstep(radius-.001,radius+.001,r));
  }
  float outlineAt(vec2 point, float d) {
    vec2 dx = vec2(pixel.x,0.), dy = vec2(0.,pixel.y);
    // Second differences of hardware depth vanish on planes. Keep the near side
    // of a step, and suppress crease lines in small or distant details.
    float l = z(point-dx), r = z(point+dx), b = z(point-dy), t = z(point+dy);
    float scale = 1. / max(1.-d,.00001);
    float jump = max((l-d)+(r-d), (t-d)+(b-d)) * scale;
    float silhouette = smoothstep(.003,.023,jump);
    vec3 N = n(point);
    float bend = 1. - min(dot(N,n(point+dx)), dot(N,n(point+dy)));
    float back = 1. - min(dot(N,n(point-dx)),dot(N,n(point-dy)));
    float crease = max(.91*smoothstep(.24,.65,bend),.52*smoothstep(.28,.7,back));
    float reverse = max((d-l)+(d-r), (d-t)+(d-b)) * scale;
    silhouette = max(silhouette, .69*smoothstep(.009,.049,reverse));
    return max(silhouette, crease) * exp(-haze * max(0., .106 * scale - 5.));
  }
`

export const outline = /* glsl */ `
  ${inkFunctions}
  void main() {
    float d = z(st);
    vec3 color = d>=1. ? skyAt(st) : mix(texture2D(art,st).rgb,ink,outlineAt(st,d)*.96);
    gl_FragColor = vec4(color,1.);
  }
`
