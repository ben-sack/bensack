// Dev-only 15 s studies. The view owns the clock, GL targets and the sound.
// The three treatments share the same distance curve and wheel poses.
import { Vector2, Vector3 } from 'three'
import { clamp, entranceDistance, anchors, tourPose, tourAt, entrance } from './tour.mjs'
import { road } from './route.mjs'
import { inkFunctions } from './ink.mjs'

const duration = 15
const smooth = t => { const x = clamp(t); return x*x*(3-2*x) }
const mix = (a,b,t) => a+(b-a)*t

// Roll off the crest, accelerate through the colour change and catch the
// brake at the wall. Integrate the speed ramps to keep the tyres planted.
const distance = anchors[0].distance-entranceDistance
const slow = 1.16, fast = (distance-6*slow)/7.2
function ramp(t,start,length) {
  const u = clamp((t-start)/length)
  return length*u*u*u*(1-u*.5)+Math.max(0,t-start-length)
}
const travel = t => slow*t+(fast-slow)*ramp(t,4,4)-fast*ramp(t,12.2,2)
const pace = t => slow+(fast-slow)*smooth((t-4)/4)-fast*smooth((t-12.2)/2)
const stop = tourAt(entrance.arrive,false,true).rig

function descend(t,pull) {
  const car = tourPose(entranceDistance+travel(t),true)
  car.speed = pace(t)
  car.ax = (pace(t+.01)-pace(t-.01))*50
  car.throttle = car.speed<.01 || car.ax<0 ? 0 : .17+.61*clamp(car.ax)
  car.brake = clamp(-car.ax/3)
  const catchBrake = smooth((t-12.45)/.73)*(1-smooth((t-13.18)/1.02))
  car.yaw -= .19*catchBrake
  car.steer = -.18*catchBrake
  car.slip = .27*catchBrake
  car.handbrake = .69*catchBrake
  car.roll = -.031*catchBrake
  car.pitch = -.009*car.ax
  const run = smooth((t-4.2)/4.1)*(1-smooth((t-11.4)/1.8))
  const dolly = 1-smooth(t/3.5)
  const back = 5.92+.47*run+.82*pull
  const eye = [car.x-1.21*dolly-.19*run, road(car.z+back)+2.09+.56*pull+.27*run, car.z+back]
  const aim = [car.x+.06,car.y+1.025+.28*run,car.z-2.68]
  const fov = 48+8*run+2*pull
  // Settle into the actual stop-one composition.
  const k = smooth((t-12.24)/2.4)
  const rig = { eye,aim,fov:mix(fov,stop.fov,k)+12*k*(1-k) }
  for (const key of ['eye','aim']) {
    for (let i=0;i<3;i++) rig[key][i] = mix(rig[key][i],stop[key][i],k)
  }
  const r = mix(back,Math.hypot(stop.eye[0]-car.x,stop.eye[2]-car.z),k)
  const scale = r/Math.hypot(eye[0]-car.x,eye[2]-car.z)
  for (const [i,pos] of [[0,car.x],[2,car.z]]) eye[i] = pos+(eye[i]-pos)*scale
  return { car, rig }
}

// One exposure per change. A advances in metres. B registers the acetate
// sheets in time. C turns the pages in progressively shorter bursts.
const beats = {
  a: [[1.25,3.55],[4.1,6.9],[7.05,9.08],[9.35,11.48]],
  b: [[2.48,3.74],[4.37,5.69],[6.21,7.47],[7.95,9.31]],
  c: [[2.42,3.09],[4.58,5.16],[6.38,6.88],[7.95,8.38]],
}
const uniform = value => ({value})

export function createPrototype(choice) {
  const origin = new Vector3(), horizon = new Vector3()
  const uniforms = {
    focusPoint:uniform(new Vector2()), vanish:uniform(new Vector2()),
    eyeWorld:uniform(new Vector3()), method:uniform(0),
    stage:uniform(0), progress:uniform(0), pull:uniform(0),
  }
  function sample(time) {
    const t = Math.min(duration,Math.max(0,time))
    const ranges = beats[choice]
    const index = ranges.findIndex(([,end])=>t<end)
    const [start,end] = ranges[index] ?? [0,1]
    const s = clamp((t-start)/(end-start))
    const p = choice==='a' ? clamp((travel(t)-travel(start))/(travel(end)-travel(start))) : s
    const pull = choice==='b' ? smooth((t-1.86)/1.1)*(1-smooth((t-9.13)/1.06)) : 0
    uniforms.pull.value = pull
    uniforms.stage.value = index<0 ? 3 : index
    uniforms.method.value = {a:0,b:1,c:2}[choice]
    uniforms.progress.value = p
    const fidelity = [0,.22,.48,.72,1]
    const i = uniforms.stage.value
    // The tram and gulls hold their poses until the drawing comes to life.
    // Meet the same passing tram before the camera arcs into stop one.
    return { ...descend(t,pull), time:t, index:0, done:t>=duration,
      life:Math.max(t,ranges[3][1])-11.14, fidelity:mix(fidelity[i],fidelity[i+1],smooth(p)) }
  }
  function project(camera,car) {
    origin.set(car.x,car.y+.62,car.z)
    horizon.copy(origin)
    horizon.z -= 1000
    origin.project(camera)
    horizon.project(camera)
    uniforms.focusPoint.value.set(origin.x*.5+.5,origin.y*.5+.5)
    uniforms.vanish.value.set(horizon.x*.5+.5,horizon.y*.5+.5)
    uniforms.eyeWorld.value.copy(camera.position)
  }
  return { uniforms, shader, sample, project,
    select(key) { if (Object.hasOwn(beats,key)) choice = key },
  }
}

const shader = /* glsl */ `
  ${inkFunctions}
  uniform sampler2D fills;
  uniform vec2 focusPoint, vanish;
  uniform vec3 eyeWorld;
  uniform int method, stage;
  uniform float progress, pull;
  const vec3 paper = vec3(.976,.954,.898);
  const vec3 lead = vec3(.235,.221,.217);
  const vec3 blue = vec3(.124,.505,.665);
  const vec3 red = vec3(.827,.24,.136);

  float hash(vec2 p) {
    vec3 a = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    a += dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  float band(float d,float width) {
    return 1.-smoothstep(width-.00075,width+.00075,abs(d));
  }
  float ruled(float x) {
    float w = max(.0001,fwidth(x));
    return (1.-smoothstep(.12,1.,abs(fract(x+.5)-.5)/w))*(1.-smoothstep(.12,.45,w));
  }
  vec2 ratio() { return vec2(pixel.y/pixel.x,1.); }
  float rectangle(vec2 p,vec2 r) {
    vec2 q = abs(p)-r;
    return max(q.x,q.y);
  }
  // World-space ruling on the walls and street, extended to a vanishing
  // point with non-photo blue lines and red guides around the hero car.
  vec3 construction(vec2 q, vec3 base) {
    float d = z(q);
    vec3 ray = cameraBasis * vec3((q*2.-1.)*lens,-1.);
    vec3 w = eyeWorld+ray*(.1/(1.-d*(1.-.1/175.)));
    vec3 N = abs(n(q));
    float horizontal = ruled(w.y/1.5)*(1.-N.y);
    float vertical = max(ruled(w.x/1.5)*(1.-N.x),ruled(w.z/1.5)*(1.-N.z));
    float grid = max(horizontal,vertical)*float(d<1. && texture2D(fills,q).a<.8);
    vec2 v = (q-vanish)*ratio();
    float rays = ruled(v.y/max(.001,abs(v.x))*5.)*smoothstep(.09,.19,abs(v.x));
    float crosshair = max(band(v.x,.00068),band(v.y,.0008));
    vec2 f = (q-focusPoint)*ratio();
    float frame = band(abs(f.x)-.258,.0006)+band(abs(f.y)-.174,.0006);
    float ticks = max(band(length(v)-.026,.0013),band(length(v)-.016,.0007));
    float centre = band(f.x,.00083)*step(.49,fract(q.y*54.));
    vec3 c = mix(base,vec3(.839,.92,.921),.48);
    c = mix(c,blue,min(.8,grid*.46+rays*.43+crosshair*.75));
    return mix(c,red,min(.91,frame*.62+ticks*.92+centre*.72));
  }

  // Front propagation in road and cross-street directions. Narrow filaments
  // race along the tracks, then wide loaded strokes climb either facade.
  float brush(vec2 q,float u) {
    vec2 p = (q-focusPoint)*ratio();
    float side = sign(p.x);
    float seed = float(stage)*17.31;
    float y = p.y+.085*sin(p.x*4.+seed)*min(1.,abs(p.x)*3.);
    float bend = .056*sin(11.*y+seed)+.033*sin(26.*p.x+4.*p.y);
    float x = abs(p.x+bend);
    float leadX = (vanish.x-focusPoint.x)*clamp(y/max(.08,vanish.y-focusPoint.y),0.,1.);
    float road = abs(p.x-leadX)*(2.+max(y,0.)*3.) + abs(y)*.66;
    float stroke = y - x*(.31+.15*side)+.062*sin(x*4.+seed);
    float swath = noise(vec2(stroke*14.+seed,side));
    float filaments = noise(vec2(stroke*344.,seed+side));
    float across = .54*x + .56*abs(stroke) + .1*swath + .044*filaments;
    float field = min(road,across);
    field += .13*(noise(q*vec2(9.,13.)+seed)-.5)+.057*(noise(q*vec2(57.,102.))-.5);
    field += .014*(hash(floor(q*vec2(730.,460.)))-.5);
    // Splatter just ahead of the wet edge.
    vec2 drop = q*ratio()*52.;
    float spot = hash(floor(drop));
    field -= .10*step(.87,spot)*(1.-smoothstep(.03,.19*spot+.04,length(fract(drop)-.5)));
    return field-mix(-.145,1.13,u)-.57*smoothstep(.86,1.,u);
  }

  vec2 rotatePoint(vec2 p,float a) {
    float c = cos(a), s = sin(a);
    return vec2(c*p.x-s*p.y,s*p.x+c*p.y);
  }
  // Registration holes and crop marks live in the clear margin of each cel.
  float marks(vec2 pos,vec2 r) {
    vec2 p = abs(pos)-r-.019;
    return max(band(p.x,.00082)*step(abs(p.y),.014),band(p.y,.00082)*step(abs(p.x),.014));
  }
  float holes(vec2 pos) {
    vec2 p = vec2(abs(pos.x),pos.y-.55);
    return min(length(p)-.011,rectangle(vec2(abs(p.x-.19),p.y),vec2(.027,.007)));
  }

  void main() {
    // Hold on the original finished ink pass once the last sheet lands.
    if (stage==3 && progress>=1. && pull==0.) {
      float d = z(st);
      vec3 finalArt = d>=1. ? skyAt(st) : mix(texture2D(art,st).rgb,ink,outlineAt(st,d)*.96);
      gl_FragColor = vec4(finalArt,1.);
      return;
    }
    vec2 ar = ratio(), r = ar*.5;
    vec2 p = (st-.5)*ar/(1.-.247*pull)+vec2(0.,.024*pull);
    vec2 q = p/ar+.5;
    vec2 layer = p;
    float weight = progress, edge = 1., fold = 0., curl = 0., shade = 0., leaves = 0.;
    float grain = hash(floor(st/pixel));
    if (method==0) {
      edge = progress>0. ? brush(q,progress) : 1.;
      weight = 1.-smoothstep(-.006,.008,edge);
    } else if (method==1) {
      // Incoming sheet rotates around a corner, taps the pegs and settles.
      vec2 slide = stage==0 ? vec2(-.33,1.33) : stage==1 ? vec2(2.2,.12)
        : stage==2 ? vec2(-.36,1.38) : vec2(-1.84,-.85);
      float a = smoothstep(0.,.82,progress);
      float tap = sin((progress-.82)*34.)*(1.-smoothstep(.82,1.,progress))*step(.82,progress);
      float theta = (.19*(1.-a)+.004*tap)*(stage%2==0 ? -1. : 1.);
      layer = rotatePoint(p-slide*(1.-a+.006*tap),theta);
      weight = 1.-smoothstep(-.001,.001,rectangle(layer,r));
    } else {
      // A quick run through the paper stack. The leaf curls back from the
      // right, with a pale reversed drawing on its underside.
      float u = floor(progress*18.)/18.;
      float turn = smoothstep(0.,1.,u);
      float flick = sin(3.14159*u);
      q += flick*vec2(.004*sin(69.*u),.004*cos(54.*u));
      vec2 axis = normalize(vec2(1.,.47-.28*u));
      float span = dot(r,axis)+.21;
      float s = dot(p,axis)-mix(span,-span,turn)+.06*flick*sin(3.*p.y);
      float width = .139*flick;
      weight = step(0.,s);
      shade = .27*exp(-abs(s)*23.)*flick;
      // The next two leaves trail the lifted edge by a few drawings.
      float lag = s+(.36+.045*p.y)*flick;
      leaves = flick*(band(lag,.017)+band(lag+.093*flick,.009));
      fold = step(0.,s)*step(s,width);
      curl = clamp(s/max(.0001,width),0.,1.);
      if (fold>.5) q -= axis*(s+.17*asin(curl))/ar;
    }
    vec2 uv = method==1 ? layer/ar+.5 : q;
    float d = z(q);
    vec4 paperFill = texture2D(fills,q);
    bool bay = d>=1. || paperFill.a<.2;
    vec3 drawn = d>=1. ? skyAt(q) : texture2D(art,q).rgb;
    float line = d>=1. ? 0. : outlineAt(q,d);
    vec2 drift = vec2(noise(q*41.),noise(q*39.+3.3))-.5;
    vec2 tip = q+pixel*(drift*2.4+vec2(.74,-.66));
    float trace = z(tip)>=1. ? 0. : outlineAt(tip,z(tip));
    float pencil = clamp(max(line*(.94+.17*grain),.57*trace)+.19*trace,0.,1.);
    vec3 sheet = paper+((grain-.5)*.047+.024*(noise(q*vec2(216.,185.))-.5));
    vec3 sketch = mix(sheet,lead,pencil*.93);
    vec3 color;
    if (stage==0) {
      vec3 guides = construction(uv,sketch);
      color = mix(sketch,guides,weight);
    } else if (stage==1) {
      // Colour keys are under the line sheet. The ink stays registered as
      // the fills slide in and the construction lines retreat.
      vec4 f = texture2D(fills,uv);
      vec3 fill = z(uv)>=1. || f.a<.2 ? sheet : mix(f.rgb,sheet,.12);
      vec3 flats = mix(fill,lead,pencil*.86);
      color = mix(construction(q,sketch),flats,weight);
    } else {
      vec3 fill = bay ? sheet : mix(paperFill.rgb,sheet,.12);
      if (stage==2) {
        vec3 bg = z(uv)>=1. ? skyAt(uv) : texture2D(art,uv).rgb;
        if (method==1 && texture2D(fills,uv).a>.2) bg = skyAt(uv);
        if (bay) fill = mix(fill,bg,weight);
        color = mix(fill,lead,pencil*.86);
      } else {
        if (bay) fill = drawn;
        vec3 flatArt = mix(fill,lead,pencil*.86);
        vec3 finish = mix(drawn,ink,line*.96);
        if (method==1 && progress<.82) {
          float cut = z(uv)>=1. ? 0. : outlineAt(uv,z(uv));
          // The last clear cel carries the shadows and the deep ink.
          vec3 delta = texture2D(art,uv).rgb-texture2D(fills,uv).rgb;
          vec3 overlay = mix(fill+min(delta,vec3(0.))*.72,ink,cut*.96);
          finish = mix(overlay,finish,smoothstep(.55,.82,progress));
        }
        color = mix(flatArt,finish,weight);
      }
    }

    if (method==0) {
      float rim = 1.-smoothstep(.0,.029,abs(edge));
      vec3 pigment = stage==0 ? blue : stage==1 ? vec3(.98,.63,.14) :
        stage==2 ? vec3(.16,.74,.75) : vec3(.96,.79,.46);
      color = mix(color,pigment,rim*(.31+.46*grain));
    } else if (method==1 && pull>0.) {
      float paperEdge = rectangle(p,r+vec2(.052,.081));
      float clearEdge = rectangle(layer,r+vec2(.052,.081));
      float outside = rectangle(p,r);
      float offsetBox = rectangle(p+vec2(-.016,.032),r+vec2(.052,.081));
      vec3 table = vec3(.279,.335,.353)+.045*grain+.095*(1.-length(st-.5));
      table += .032*max(ruled(p.x*12.),ruled(p.y*12.));
      table *= .74+.26*smoothstep(-.013,.047,offsetBox);
      if (outside>0.) color = paperEdge>0. || holes(p)<0. ? table : sheet;
      vec3 key = stage==0 ? blue : stage==1 ? red : stage==2 ? vec3(.12,.57,.56) : ink;
      if (outside>0. && paperEdge<0.) {
        color = mix(color,lead,marks(p,r)*.82);
        if (band(p.y+.549,.013)>.1 && abs(p.x+.73)<.144) {
          int cell = int(floor((p.x+.874)/.072));
          if (fract((p.x+.874)/.072)<.85) color = cell<=stage ? key : vec3(.82);
        }
      }
      float lifted = sin(3.14159*min(1.,progress/.82));
      float castCel = rectangle(layer+vec2(-.012,.039)*lifted,r+vec2(.052,.081));
      color *= 1.-lifted*.25*(1.-smoothstep(-.015,.018,castCel))*step(0.,clearEdge);
      if (clearEdge<0. && holes(layer)>0.) {
        if (outside>0. && weight>.5) color = mix(color,texture2D(fills,uv).rgb,lifted*.68*float(stage==1));
        color = mix(color,vec3(.84,.97,.99),.12*lifted);
        color = mix(color,key,marks(layer,r)*.93);
        color += .34*band(clearEdge,.0018)*lifted;
        color += .08*lifted*band(layer.x-.46*layer.y,.018);
      }
      color = mix(color,ink,band(outside,.0012)*pull);
    } else if (method==2) {
      color = mix(color,sheet,.6*leaves)*(1.-shade);
      vec3 back = mix(sheet,lead,pencil*.36)*(.80+.22*sin(curl*3.14159));
      color = mix(color,back,fold);
    }
    gl_FragColor = vec4(color,1.);
  }
`
