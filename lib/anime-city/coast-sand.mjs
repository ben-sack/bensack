// Two tyre contact patches, one deterministic spray. Bake only the launch
// interval in world metres. Both renderers project the same grains, even
// when the review clock seeks directly into the landing.
import { Vector3 } from 'three'
import { mulberry32 } from '../graphite-city/rng.mjs'
import { low } from './route.mjs'
import { coastAt, between } from './coast-route.mjs'
import { arrivalAt, brakeScale } from './coast-home.mjs'

function tyre({x,z,yaw},side) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  return { x:x-1.136*s+side*.759*c, z:z-1.136*c-side*.759*s }
}

const hz = 60, last = 204, limit = 20, end = 8.9
const shades = ['#56514b','#898379','#b3aa9d','#ece8df']
const light = ['#555','#858585','#aaa','#f9f9f9']

// The waterline is a flat elevation. Register the two rolling patches
// against the same side drawing and use its stopping distance for the ruts.
export function brakingSand(distance) {
  const rand = mulberry32(911)
  const grains = []
  for (let i=0;i<720;i++) {
    const t = .55+rand()*1.58, p = arrivalAt(distance,t*brakeScale)
    const kick = between(t,.57,1.33)*(1-between(t,1.69,2.16))
    const up = 28+kick*rand()*128
    grains.push({t:t*brakeScale,x:p.gap+(i%3 ? 46 : -46)+rand()*7-3,
      dx:(rand()-.18)*185,up,size:.5+rand()*1.68,tone:i%4,kick})
  }
  return (g,time)=>{
    if (time>=4.2) return
    const {gap} = arrivalAt(distance,time)
    g.save()
    g.strokeStyle = '#817971'
    g.globalAlpha = .42*between(time/brakeScale,.56,1.52)*(1-between(time,2.5,4.2))
    g.lineWidth = .75
    for (const y of [1.3,3.4]) {
      g.beginPath()
      g.moveTo(gap+41,y)
      g.quadraticCurveTo(distance*.24,y+3,distance*.63,y-.5)
      g.stroke()
    }
    for (const p of grains) {
      const a = time-p.t
      if (a<0 || a>p.up/218) continue
      g.globalAlpha = p.kick*.8*(1-a*218/p.up)
      g.fillStyle = light[p.tone]
      g.fillRect(p.x+p.dx*a,a*(218*a-p.up),p.size*1.4,p.size)
    }
    g.restore()
  }
}

export function sandDrawing(lead=0) {
  const rand = mulberry32(993)
  const tracks = [], behind = [], front = []
  for (const side of [-1,1]) {
    const trace = []
    for (let i=0;i<=last;i++) {
      const time = i/hz
      const {car,sand} = coastAt(time,lead)
      const next = coastAt(time+1/hz,lead).car
      const p = tyre(car,side), q = tyre(next,side)
      if (time>.32) trace.push({ ...p,time,jitter:(rand()-.5)*.044 })
      const c = Math.cos(car.yaw), s = Math.sin(car.yaw)
      const cross = ((q.x-p.x)*c-(q.z-p.z)*s)*hz
      const spin = Math.max(0,(next.rearSpin-car.rearSpin)*.3241*hz-car.speed)
      const kick = Math.min(1,.265*spin+.064*Math.abs(cross)+.54*car.slip+.6*sand.impact)
        * (1-between(time,2.95,3.4))
      if (kick<.04) continue
      // The tread throws grains aft, with a lateral impulse opposing the
      // patch's slip. Clods keep their momentum longer than the fine spray.
      const spray = side<0 ? behind : front
      const count = Math.ceil(limit*kick)
      for (let j=0;j<count;j++) {
        const clod = rand()<.034
        const sheet = rand()<.61
        const exit = (.72+kick*5.23)*(.5+rand()*.9)-2.75*sand.impact*rand()
        const sideways = -.56*cross+side*(.15+rand()*1.45)
        const up = (.83+kick*4.91)*(sheet ? .21+.56*rand() : .58+.48*rand())
        const size = clod ? .032+rand()*.035 : .009+rand()*.018
        spray.push({ time:time+rand()/hz,x:p.x+c*(rand()-.5)*.18,z:p.z-s*(rand()-.5)*.18,
          dx:-s*exit+c*sideways,dz:-c*exit-s*sideways,up,clod,tint:rand(),
          drag:clod ? .48 : 1.3+rand()*2, size, tone:clod ? 0 : Math.floor(rand()*4),
          opacity:(.48+.51*rand())*(clod ? 1 : .75), life:2*up/9.81 })
      }
    }
    tracks.push(trace)
  }
  // The last loose grains drop from the tread on the boardwalk. By then
  // both rear tyres face the chase camera. Keep these on the near layer.
  const loose = front.length
  for (let i=last+1;i<8.4*hz;i++) {
    const time = i/hz
    if (rand()<.56*between(time,3.6,8.4)) continue
    const {car} = coastAt(time,lead)
    const side = i%2 ? 1 : -1
    const p = tyre(car,side), up = .36+rand()*1.35
    front.push({time,...p,dx:-car.speed*.33,dz:side*(.3+rand()),up,drag:1.6,
      size:.007+rand()*.009,clod:false,tone:i%4,tint:rand(),life:2*up/9.81,
      opacity:(.28+rand()*.27)*(1-between(time,6.6,8.4))})
  }
  const v = new Vector3()
  function paint(g,camera,shot,w,h,near) {
    const t = shot.drive
    if (t<.18 || t>end || (!near && t>4.65)) return
    const project = (x,z,y=0) => {
      v.set(x,low+y,z).project(camera)
      v.x = (1+v.x)*w/2
      v.y = (1-v.y)*h/2
    }
    g.save()
    g.lineCap = 'round'
    if (!near) {
      // Bridge the change from the departure's ink baseline to the
      // elevated pack's cast shadow at the four tyre contacts.
      const contact = between(t,.24,.46)*(1-between(t,.95,1.4))
      if (contact>0) {
        const {x,z,yaw} = shot.car, c = Math.cos(yaw), s = Math.sin(yaw)
        g.fillStyle = '#555'
        g.globalAlpha = .19*contact
        for (const u of [-.75,.75]) for (const b of [-1.136,1.136]) {
          project(x+c*u+s*b,z-s*u+c*b)
          g.beginPath()
          g.ellipse(v.x,v.y,12,1.55,0,0,2*Math.PI)
          g.fill()
        }
      }
      if (shot.mesh) {
        // Continue the pack's soft footprint until the street shadow
        // takes over. Project its corners in the same lens as the car.
        const {x,z,yaw} = shot.car, c = Math.cos(yaw), s = Math.sin(yaw)
        g.fillStyle = '#464544'
        g.globalAlpha = .057*(1-between(shot.swing,0,.18))
        for (let i=0;i<5;i++) {
          g.beginPath()
          for (const side of [-1,1]) for (const end of [-side,side]) {
            const u = (.78+i*.048)*side, b = (1.76+i*.089)*end-.055
            project(x+c*u+s*b,z-s*u+c*b)
            g.lineTo(v.x,v.y)
          }
          g.fill()
        }
      }
      g.strokeStyle = '#645e57'
      g.globalAlpha = .42*(1-between(t,3.04,4.14))
      // The way out (city edges candidate) keeps only the contact shadows:
      // no spin-out on the way home, so no ruts or spray from it.
      if (!shot.exit) for (const line of tracks) for (let pass=-1;pass<=1;pass++) {
        g.beginPath()
        for (let i=0;i<line.length;i++) {
          const p = line[i]
          if (p.time>t) break
          project(p.x,p.z+.105*pass+p.jitter)
          if (i===0 || (pass && i%13===0)) g.moveTo(v.x,v.y)
          else g.lineTo(v.x,v.y+p.jitter*9)
        }
        g.lineWidth = pass ? .68 : 1.4
        g.stroke()
      }
    }
    const particles = shot.exit ? [] : near ? front : behind
    for (let i=t>4.65 ? loose : 0;i<particles.length;i++) {
      const p = particles[i]
      const a = t-p.time
      if (a<0 || a>=p.life) continue
      const u = a/p.life, travel = a/(1+p.drag*a)
      const x = p.x+p.dx*travel, z = p.z+p.dz*travel
      const rise = a*(p.up-4.905*a)
      project(x,z,rise)
      const px = v.x, py = v.y
      if (px<0 || px>w || py<0 || py>h) continue
      project(x,z,rise+1)
      const size = Math.max(.62,p.size*(py-v.y))
      g.globalAlpha = p.opacity*(1-between(u,.56,1))
      g.fillStyle = shot.colour>p.tint ? shades[p.tone] : light[p.tone]
      if (p.clod) {
        // A dark leading edge and a short broken stroke along the arc.
        const tilt = (.5-u)*size
        g.fillRect(px,py,size,size*.7)
        g.fillRect(px-size*.38,py+tilt,size*.6,size*.54)
        g.globalAlpha *= .38
        g.fillRect(px-size,py+tilt*1.65,size*.39,size*.33)
      } else {
        g.fillRect(px,py,size*(1.75-.8*u),size)
      }
    }
    g.restore()
  }
  function dispose() {
    tracks.length = behind.length = front.length = 0
  }
  return {paint,dispose,end}
}
