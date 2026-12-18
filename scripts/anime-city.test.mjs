import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Box3, InstancedMesh, Matrix4, MeshBasicMaterial, Ray, Triangle, Vector3 } from 'three'
import { surfaceGeometry } from '../lib/graphite-city/graphite.mjs'
import { buildCorner, road, parking } from '../lib/anime-city/corner.mjs'
import { SURFACES, CAR_COLORS, MAT } from '../lib/graphite-city/surfaces.mjs'
import { VEHICLES, paintFor } from '../lib/graphite-city/vehicles.mjs'

import { avenues, crossings, ground, roads, rows } from '../lib/anime-city/network.mjs'
import { boardwalk } from '../lib/anime-city/boardwalk.mjs'
import { forestTime } from '../lib/anime-city/coast-alpine.mjs'
import { coastAt, travelTime } from '../lib/anime-city/coast-route.mjs'
import { batch, details, extensions } from '../lib/anime-city/districts.mjs'
import { localTrain, trainPose } from '../lib/anime-city/rail.mjs'
import { kerbs } from '../lib/anime-city/drive.mjs'
import { installFleet } from '../lib/anime-city/fleet.mjs'
import { coastPanels } from '../lib/anime-city/tour-content.mjs'
import { legs, tourAt, highlightLegs, highlightsAt, trafficTime } from '../lib/anime-city/tour.mjs'
import { buildVehicle, designs, lineup } from '../lib/anime-city/vehicles.mjs'
import { buildLife, bays, movingCars, traffic } from '../lib/anime-city/life.mjs'
import { anchors, buildMap } from '../lib/anime-city/map.mjs'
import { bay, flyView, loopLength, loopPoint, high, low } from '../lib/anime-city/route.mjs'
import { lightingAt, palettes, presets } from '../lib/anime-city/sky.mjs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('the corner stays unlinked from the public exhibit and lazy on a production 404', () => {
  const page = read('pages/craft/playground/anime-city.tsx')
  assert.match(page, /process\.env\.NODE_ENV === 'production' \? \{ notFound: true \}/)
  assert.match(page, /import\('.*anime-city\/view\.mjs'\)/)
  assert.doesNotMatch(read('pages/craft/playground/between-worlds.tsx'), /anime-city/)
})

function verifyBatch(data, limit, lettered = true) {
  const { position, normal, color, surf, index, uv } = data
  const vertices = position.length / 3
  assert.ok(index.length > 0 && index.length / 3 < limit)
  assert.ok(index.every(i => i < vertices))
  assert.ok(position.every(Number.isFinite))
  assert.equal(normal.length, position.length)
  assert.equal(color.length, position.length)
  assert.equal(surf.length, position.length)
  assert.equal(uv.length, vertices * 2)
  assert.ok(uv.every(u => u >= 0 && u <= 1))
  assert.equal(uv.some(u => u > 0), lettered)
  const allowed = new Set(Object.values(SURFACES).map(s =>
    [s.mat, Math.fround(s.tone), ...s.color.map(c => Math.round(c * 255))].join()))
  for (let k = 0; k < position.length; k += 3) {
    const key = [surf[k], surf[k+1], color[k], color[k+1], color[k+2]].join()
    assert.ok(allowed.has(key), 'unknown City surface ' + key)
    assert.ok(Math.abs(Math.hypot(normal[k], normal[k+1], normal[k+2]) - 1) < 1e-5)
  }
}

test('traffic vehicles fit one instanced City mesh each, with both axles grounded', () => {
  for (const [id,c] of Object.entries(designs)) {
    const data = buildVehicle(id)
    verifyBatch(data,4500,false)
    assert.ok(Object.values(data).reduce((n,a)=>n+a.byteLength,0) < 512*1024)
    const contacts = new Set(), finishes = new Set()
    for (let i=0;i<data.position.length;i+=3) {
      const x = data.position[i], y = data.position[i+1], z = data.position[i+2]
      assert.ok(y>=0 && y<c.height+.2 && Math.abs(x)<c.w+.26 && Math.abs(z)<c.end+.13)
      const [radius,axle] = data.hub.subarray(2*i/3,2*i/3+2)
      if (radius) {
        assert.equal(radius,Math.fround(c.tyre))
        assert.equal(Math.abs(axle),Math.fround(c.axle))
        assert.ok(Math.hypot(y-radius,z-axle)<radius+.00001)
      }
      if (y===0) {
        assert.ok(radius>0)
        assert.ok(Math.abs(Math.abs(z)-c.axle)<.0001)
        contacts.add([Math.sign(x),Math.sign(z)].join())
      }
      const effect = data.surf[i+2]
      finishes.add(effect)
      if (effect===-7) assert.ok(z>0 || (id==='taxi' && y>c.height))
      if (effect===-8) assert.ok(z<0)
    }
    assert.equal(contacts.size,4)
    for (const m of [-4,-5,-6,-7,-8,-9]) assert.ok(finishes.has(m))
  }
})

test('one repeatable hill batch with City surfaces and finite geometry for every face', () => {
  const first = buildCorner()
  assert.deepEqual(first, buildCorner())
  verifyBatch(first, 60000)
})

test('the 993 sits on the grade at all four hubs, clear of the kerb and crossing', () => {
  const entry = VEHICLES['993-turbo']
  const car = JSON.parse(read('public' + entry.asset + 'manifest.json'))
  assert.ok(car.materials.every(m => Object.hasOwn(CAR_COLORS, m)))
  assert.equal(paintFor(entry, 'arctic-silver').id, 'arctic-silver')
  const { x, z, pitch } = parking
  const c = Math.cos(pitch), s = Math.sin(pitch)
  for (const [, radius, axle] of Object.values(car.hubs)) {
    const y = road(z) + c * radius - s * axle
    const along = z + s * radius + c * axle
    assert.ok(Math.abs((y - road(along)) * c - radius) < 1e-6)
  }
  assert.ok(x + car.extents.width / 2 < 3.68)
  assert.ok(z + c * car.extents.front - s * car.extents.height < 3)
  assert.equal(road(3), road(9))
  assert.ok(road(-10) < road(0) - 1.5)
})

test('all three light keys are exact, with continuous transitions through dusk', () => {
  for (const [name,t] of Object.entries(presets)) {
    const sample = lightingAt(t)
    for (const k of ['light','shade','mist','bounce','haze','glow','sun','ink','asphalt']) {
      assert.deepEqual(sample[k],palettes[name][k])
    }
  }
  let prev = lightingAt(0)
  for (let i=1;i<=1000;i++) {
    const sample = lightingAt(i/1000)
    assert.ok(Math.abs(sample.weights.reduce((x,y)=>x+y)-1)<1e-9)
    assert.ok(sample.glow>=prev.glow && Math.hypot(...sample.sun)>.5)
    for (const k of Object.keys(sample)) {
      const a = [sample[k]].flat(), b = [prev[k]].flat()
      assert.ok(a.every((v,j)=>Math.abs(v-b[j])<.004), k)
    }
    prev = sample
  }
})

const map = buildMap()
test('bounded city and ambient kit, with a printed panel for every stop', () => {
  const ids = map.map(b=>b.id)
  assert.deepEqual(ids, ['hill','waterfront','lane','downtown','bay'])
  let bytes = 0, triangles = 0
  for (const {id,data} of map) {
    verifyBatch(data,id==='hill' ? 60000 : 110000,id!=='bay')
    bytes += Object.values(data).reduce((sum,a)=>sum+a.byteLength,0)
    triangles += data.index.length/3
    if (id==='bay') continue
    const slots = anchors.filter(a=>a.district===id)
    assert.ok(slots.length)
    for (const slot of slots) {
      assert.ok(slot.width>0 && slot.height>0 && slot.centre.every(Number.isFinite))
      // Check both the enamel backing and printed face at the advertised world transform.
      const [x,y,z] = slot.centre
      let backing = 0, print = 0
      for (let k=0;k<data.position.length;k+=3) {
        const u = data.position[k]-x, v = data.position[k+1]-y, w = data.position[k+2]-z
        if (data.normal[k]*Math.sin(slot.yaw)+data.normal[k+2]*Math.cos(slot.yaw)<.999) continue
        if (Math.abs(Math.abs(v)-slot.height/2) > .0001 || Math.abs(Math.abs(u*Math.cos(slot.yaw)-w*Math.sin(slot.yaw))-slot.width/2) > .0001) continue
        const outward = u*Math.sin(slot.yaw)+w*Math.cos(slot.yaw)
        if (Math.abs(outward-.008)<.0001) {
          assert.equal(data.surf[k],MAT.sign)
          assert.equal(data.uv[k/3*2],0)
          backing++
        }
        if (Math.abs(outward-.019)<.0001) {
          assert.equal(data.surf[k],MAT.sign)
          assert.equal(data.surf[k+2],-1)
          const uv = k/3*2
          const tile = Math.floor(data.uv[uv]*2)+2*Math.floor((1-data.uv[uv+1])*4)
          assert.equal(tile,anchors.indexOf(slot))
          print++
        }
      }
      assert.equal(backing,4,slot.id)
      assert.equal(print,4,slot.id)
    }
  }
  for (const [kind,data] of Object.entries(buildLife())) {
    verifyBatch(data,3000,kind==='cable')
    bytes += Object.values(data).reduce((sum,a)=>sum+a.byteLength,0)
    triangles += data.index.length/3
  }
  for (const kind of Object.keys(designs)) {
    const data = buildVehicle(kind)
    const count = [...bays,...movingCars].filter(s=>s.kind===kind).length
    assert.ok(count>0)
    bytes += Object.values(data).reduce((sum,a)=>sum+a.byteLength,0) + count*80
    triangles += count*data.index.length/3
  }
  assert.ok(bytes < 34*1024*1024 && triangles < 310000, JSON.stringify({bytes,triangles}))
})

function asphalt(batches) {
  // Test the actual triangles, independently of the profile used by the flight.
  const paving = []
  for (const {data:{index,position:p,surf}} of batches) {
    for (let i=0;i<index.length;i+=3) {
      const a = index[i]*3, b = index[i+1]*3, c = index[i+2]*3
      if (surf[a]!==MAT.asphalt) continue
      const dx = p[b]-p[a], dz = p[b+2]-p[a+2], ex = p[c]-p[a], ez = p[c+2]-p[a+2]
      const det = dx*ez-dz*ex
      if (Math.abs(det)<1e-7) continue
      paving.push((x,y,z,margin)=>{
        const u = ((x-p[a])*ez-(z-p[a+2])*ex)/det
        const v = (dx*(z-p[a+2])-dz*(x-p[a]))/det
        if (u<-.00001 || v<-.00001 || u+v>1.00001) return false
        return Math.abs(y-(p[a+1]+u*(p[b+1]-p[a+1])+v*(p[c+1]-p[a+1])))<margin
      })
    }
  }
  return paving
}

test('one closed, paved loop clears the parked car and carries a full 993 through all bends', () => {
  const paving = asphalt(map)
  const { extents } = JSON.parse(read('public/graphite-city/993-turbo/manifest.json'))
  assert.deepEqual(loopPoint(0),loopPoint(loopLength))
  assert.ok(high-low>7.5)
  let steepest = 0
  for (let s=0;s<loopLength;s+=.15) {
    const a = loopPoint(s), b = loopPoint(s+.1), v = flyView(s)
    const dx = (b.x-a.x)*10, dz = (b.z-a.z)*10
    assert.ok(Math.abs(Math.hypot(dx,dz)-1)<.001 && Math.abs(a.y-b.y)<.033)
    steepest = Math.max(steepest,(a.y-b.y)*10)
    assert.ok(paving.some(has=>has(a.x,a.y,a.z,.016)), 'road at '+s)
    for (const along of [-extents.rear,0,extents.front]) for (const side of [-.5,.5]) {
      const x = a.x+along*dx+side*extents.width*dz, z = a.z+along*dz-side*extents.width*dx
      assert.ok(paving.some(has=>has(x,a.y,z,.73)), 'corner off road at '+s)
      assert.ok(Math.abs(z)>extents.rear || Math.abs(x-parking.x)>extents.width*.5)
    }
    assert.ok(v.eye[1]-a.y>2 && Math.hypot(...v.aim.map((q,j)=>q-v.eye[j]))>2.8)
  }
  assert.ok(steepest>.3)
})

const districts = extensions()
test('all districts, late props and train use bounded City geometry and leave the roadway clear', () => {
  assert.ok(details.length<=6)
  const train = localTrain()
  verifyBatch(train,3000)
  for (let i=0;i<60;i++) {
    const p = trainPose(i)
    assert.ok(p.y-high>6 && p.x>=-140 && p.x<=40 && p.z===68)
  }
  let bytes = 0, triangles = 0
  for (const {id,data} of [...districts,...details.map(d=>({id:'prop',data:batch(d.draw)}))]) {
    verifyBatch(data,id==='prop'?6500:30000,data.uv.some(u=>u!==0))
    bytes += Object.values(data).reduce((n,a)=>n+a.byteLength,0)
    triangles += data.index.length/3
    const p = data.position
    for (let i=0;i<p.length;i+=3) {
      const x=p[i], z=p[i+2], h=p[i+1]-ground(x,z)
      if (h<.18 || h>1.7) continue
      assert.ok(!roads.some(([a,b,c,d])=>x>a+.05 && x<b-.05 && z>c+.05 && z<d-.05),
        id+' intrusion at '+x+','+z)
    }
  }
  assert.ok(bytes<19*1024*1024 && triangles<170000,JSON.stringify({bytes,triangles}))
})

// A tall rock can span the whole car without a single vertex at car height.
// Intersect actual scenery triangles with continuous volumes above the road.
// Start above the kerb and track the grade to within 4 cm on the steepest hill.
function corridor(x0,x1,z0,z1,y) {
  return new Box3(new Vector3(x0,y+.18,z0),new Vector3(x1,y+2,z1))
}

function assertClear(batches, paths) {
  const regions = paths.map(slabs=>({ slabs, bounds:slabs.reduce((b,s)=>b.union(s),new Box3()) }))
  const tri = new Triangle(), box = new Box3()
  for (const {id,data:{position:p,index}} of batches) {
    for (let i=0;i<index.length;i+=3) {
      tri.a.fromArray(p,3*index[i])
      tri.b.fromArray(p,3*index[i+1])
      tri.c.fromArray(p,3*index[i+2])
      box.makeEmpty().expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c)
      for (const {slabs,bounds} of regions) {
        if (!bounds.intersectsBox(box)) continue
        if (slabs.some(s=>s.intersectsBox(box) && s.intersectsTriangle(tri)))
          assert.fail(id+' crosses asphalt at '+box.min.toArray()+' to '+box.max.toArray())
      }
    }
  }
}

test('the coast entry, tour and free-drive asphalt clear static scenery', () => {
  // Exclude only the shared edge itself (1 mm for float32 rounding).
  const inset = .001, half = rows[0].w-inset
  const network = roads.map(([x0,x1,z0,z1])=>{
    const slabs = []
    for (let z=z0;z<z1;z+=.25) {
      const end = Math.min(z+.25,z1)
      slabs.push(corridor(x0+inset,x1-inset,z,end,ground((x0+x1)/2,(z+end)/2)))
    }
    return slabs
  })
  const late = details.map(d=>({id:'prop',data:batch(d.draw)}))
  assertClear([...map,...districts,...late],network)

  // The opening extends past the free-drive boundary. Sweep the entire
  // boardwalk road plus the car's footprint as it skids across the sand.
  const city = [...buildMap(true),...extensions(true),...late]
  for (const lead of [0,forestTime]) {
    const entry = [], coast = [...city,boardwalk(lead>0)]
    const paving = asphalt(coast)
    for (let i=-Math.round(lead*60);i<=Math.ceil(travelTime*60);i++) {
      const {car:{x,y,z}} = coastAt(i/60,lead)
      assert.ok(paving.some(has=>has(x,y,z,.016)),'missing asphalt at '+x+','+z)
      entry.push(corridor(x-2.5,x+2.5,Math.min(bay-half,z-2.5),Math.max(bay+half,z+2.5),y))
    }
    assertClear(coast,[entry,...network])
  }
})

test('every link is drivable in both directions, with one connected grid and no dead ends', () => {
  const world = kerbs(), paving = asphalt([...map,...districts])
  const nodes = rows.flatMap(row=>crossings(row).map(a=>({x:a.x,z:row.z,row,links:[]})))
  let length = 0, edges = 0
  function connect(list) {
    for (let i=1;i<list.length;i++) {
      const a = list[i-1], b = list[i]
      a.links.push(b)
      b.links.push(a)
      const dx = b.x-a.x, dz = b.z-a.z, dist = Math.hypot(dx,dz)
      edges++
      length += dist
      // Check a 2.2 m driving corridor against the actual asphalt faces
      // and the collision system, including the former end walls.
      for (let j=0;j<=Math.ceil(dist*4);j++) {
        const t = j/Math.ceil(dist*4), x = a.x+t*dx, z = a.z+t*dz
        assert.equal(world.contact({x,z,r:1.1}),null,'blocked at '+x+','+z)
        for (const d of [-1.1,0,1.1]) {
          const u = x-d*dz/dist, v = z+d*dx/dist
          assert.ok(paving.some(has=>has(u,ground(u,v),v,.016)),'missing asphalt at '+u+','+v)
        }
      }
    }
  }
  for (const row of rows) connect(nodes.filter(n=>n.row===row))
  for (const a of avenues) connect(nodes.filter(n=>n.x===a.x))
  const visited = new Set([nodes[0]])
  for (const n of visited) for (const next of n.links) visited.add(next)
  assert.equal(visited.size,nodes.length)
  assert.deepEqual(nodes.filter(n=>n.links.length<2),[])
  assert.ok(edges-nodes.length+1>=11 && length>=990)
})

test('five instanced vehicle meshes share paint, motion and review state without moving parked wheels', () => {
  const meshes = []
  const update = installFleet((data,n)=>{
    const mesh = new InstancedMesh(surfaceGeometry(data),new MeshBasicMaterial(),n)
    meshes.push(mesh)
    return mesh
  },lineup('front'))
  assert.equal(meshes.length,5)
  update(()=>7,false,true)
  assert.equal(meshes.reduce((n,m)=>n+m.count,0),bays.length+movingCars.length)
  const baseline = meshes.map(m=>[m.instanceMatrix.array.slice(),m.instanceColor.array.slice()])
  for (const {path,kind} of movingCars) {
    const mesh = meshes.find(m=>m.name===kind), p = traffic[path](7)
    const m = new Matrix4()
    mesh.getMatrixAt(0,m)
    assert.ok(new Vector3().setFromMatrixPosition(m).distanceTo(new Vector3(p.x,p.y,p.z))<.00001)
    const angle = mesh.geometry.getAttribute('spin')
    assert.ok(Math.abs(angle.getX(0)-p.distance/designs[kind].tyre%(2*Math.PI))<.00001)
    assert.ok(angle.array.slice(1).every(v=>v===0))
  }
  update(()=>8,true,false)
  assert.ok(meshes.every(m=>m.count===1 && m.geometry.getAttribute('spin').getX(0)===0))
  update(()=>7,false,false)
  for (const [i,m] of meshes.entries()) {
    assert.deepEqual([m.instanceMatrix.array,m.instanceColor.array],baseline[i])
    assert.ok(m.frustumCulled)
    m.geometry.dispose()
    m.material.dispose()
    m.dispose()
  }
})

test('traffic clears every held tour panel, including cuts with ambient motion frozen', () => {
  // Test a conservative silhouette including mirrors, bumpers and roof racks.
  function bounds(kind,{x,y,z,yaw}) {
    const c = designs[kind], u = Math.abs(Math.sin(yaw)), v = Math.abs(Math.cos(yaw))
    const dx = (c.w+.24)*v+(c.end+.13)*u, dz = (c.w+.24)*u+(c.end+.13)*v
    return new Box3(new Vector3(x-dx,y,z-dz),new Vector3(x+dx,y+c.height+.2,z+dz))
  }
  const stationary = bays.map(s=>bounds(s.kind,s))
  // The coast uses different holds and offsets the traffic clocks.
  const featured = anchors.filter((_,i)=>coastPanels[i].highlight)
  const shots = [
    ...anchors.map((a,i)=>({a,leg:legs[i],sample:tourAt,clock:(_,t)=>t})),
    ...featured.map((a,i)=>({a,leg:highlightLegs[i],sample:highlightsAt,clock:trafficTime})),
  ]
  for (const {a,leg:{arrive,leave},sample,clock} of shots) {
    const eye = new Vector3(...sample(arrive).rig.eye)
    const rays = []
    for (const u of [-.5,0,.5]) for (const v of [-.5,0,.5]) {
      const p = new Vector3(...a.centre).add(new Vector3(
        u*a.width*Math.cos(a.yaw),v*a.height,-u*a.width*Math.sin(a.yaw)))
      rays.push([new Ray(eye,p.clone().sub(eye).normalize()),eye.distanceTo(p)])
    }
    function clear(box) {
      for (const [ray,distance] of rays) {
        const hit = ray.intersectBox(box,new Vector3())
        assert.ok(!hit || eye.distanceTo(hit)>distance,a.id+' obscured')
      }
    }
    stationary.forEach(clear)
    for (const {kind,path} of movingCars) {
      clear(bounds(kind,traffic[path](clock(path,0))))
      for (let t=arrive;t<=leave;t+=1/30) clear(bounds(kind,traffic[path](clock(path,t))))
    }
  }
})
