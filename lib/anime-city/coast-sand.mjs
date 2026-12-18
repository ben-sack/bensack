// Dust and grooves follow the rear contact patches. Sample once, in metres,
// so a replay, a paused frame and a 120 Hz display see the same drawing.
import { Vector3 } from 'three'
import { mulberry32 } from '../graphite-city/rng.mjs'
import { low } from './route.mjs'
import { coastAt, between, swap } from './coast-route.mjs'

function tyre({x,z,yaw},side) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  return { x:x-1.136*s+side*.759*c, z:z-1.136*c-side*.759*s }
}

// Make a small dry-brush stamp from scattered graphite grains. A light
// paper core lifts the dust out of the darker tyre marks in the foreground.
function chalk(random) {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 128
  const g = tile.getContext('2d')
  const haze = g.createRadialGradient(64,64,3,64,64,63)
  haze.addColorStop(0,'#f7f6f4ed')
  haze.addColorStop(.54,'#eae8e5ba')
  haze.addColorStop(.82,'#c2c0bc4f')
  haze.addColorStop(1,'#cbcaca00')
  g.fillStyle = haze
  g.fillRect(0,0,128,128)
  for (let i=0;i<2600;i++) {
    const r = Math.sqrt(random())*63, a = random()*Math.PI*2
    g.globalAlpha = random()*.43*Math.min(1,(64-r)/16)
    g.fillStyle = i%3 ? '#fff' : '#565453'
    g.fillRect(64+Math.cos(a)*r,64+Math.sin(a)*r,random()*2.8,random()*2)
  }
  return tile
}

export function sandDrawing(dust) {
  const rand = mulberry32(993)
  const stamp = chalk(rand)
  const tracks = [], behind = [], front = []
  for (const side of [-1,1]) {
    const trace = []
    for (let i=0;i<=150;i++) {
      const time = .42+i/50
      const car = coastAt(time).car
      const patch = tyre(car,side)
      trace.push({ ...patch,time,jitter:(rand()-.5)*.044 })
      const kick = between(time,.43,1.54)*(1-between(time,2.62,3.24))
      if (!kick) continue
      const spray = side<0 ? behind : front
      for (let j=0;j<3;j++) {
        const life = .15+rand()*.45
        spray.push({ ...patch,time,life,dx:1.1+rand()*5.6,dz:rand()*2.5-1.25,
          up:kick*(.7+rand()*3.9),size:.007+rand()*.026,opacity:kick*(.21+rand()*.48) })
      }
      if (i%3===0) spray.push({ ...patch,time,life:.48+rand()*.62,dx:1+rand()*2.4,
        dz:rand()-.5,up:.4+rand(),puff:true,size:.36+rand()*.64,opacity:kick*(side>0 ? .34 : .76) })
    }
    tracks.push(trace)
  }
  // Identical ordinary wheel spray on both versions. One extra bank of
  // sand rolls across the near side just as the rear steps out.
  if (dust) for (let i=0;i<36;i++) {
    const time = swap-.28+rand()*.29
    const patch = tyre(coastAt(time).car,1)
    front.push({ ...patch,time,life:.41+rand()*.46,dx:-1.6-rand()*7.8,
      dz:rand()*2,up:.9+rand()*3.6,puff:true,size:.65+rand()*1.32,opacity:.92 })
  }
  const v = new Vector3()
  function paint(g,camera,shot,w,h,near) {
    const t = shot.drive
    if (t<.42 || t>4.45) return
    const project = (x,z,y=0) => {
      v.set(x,low+y,z).project(camera)
      v.x = (1+v.x)*w/2
      v.y = (1-v.y)*h/2
    }
    g.save()
    g.lineCap = 'round'
    if (!near) {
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
      for (const line of tracks) for (let pass=-1;pass<=1;pass++) {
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
    g.fillStyle = '#55514b'
    for (const p of near ? front : behind) {
      const a = t-p.time
      if (a<0 || a>=p.life) continue
      const u = a/p.life
      const x = p.x+p.dx*a, z = p.z+p.dz*a
      const rise = p.puff ? a*p.up : Math.max(0,a*(p.up-4.9*a))
      project(x,z,rise)
      const px = v.x, py = v.y
      project(x,z,rise+1)
      const size = p.size*(py-v.y)
      g.globalAlpha = p.opacity*(1-u)*(p.puff ? between(u,0,.18) : 1)
      if (p.puff) {
        const r = size*(.18+u)
        g.drawImage(stamp,px-r,py-r,2*r,2*r)
      } else g.fillRect(px,py,size*1.52,size)
    }
    g.restore()
  }
  return { paint,dispose() { stamp.width = stamp.height = 0 } }
}
