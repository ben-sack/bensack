// Graphite — Between Worlds: provisional route and greybox surroundings for
// the transition lab (Phase 1). Deliberately small: the street the car is
// parked on, one corner, and one street running away from the viewer. Not the
// city; nothing here is a landmark or content anchor.
//
// Units and axes (the boundary contract with the Graphite 3D pack):
//   world units are native sprite pixels (the 2D art's source pixels and the
//   pack's native pixels are the same plane: both put the 993/930 wheelbase at
//   186 px). x = screen-right, y = up, z = toward the viewer. Headings follow
//   the Garage convention: 0 faces +x, 90 faces the viewer (+z), 180 faces
//   screen-left (the approved side view), 270 faces away (-z); a heading h
//   moves along (cos h, sin h) in (x, z).
//   Metres enter once, here, through PX_PER_M: the 993's 2272 mm wheelbase
//   over the sprites' 186 px. Pixels are never silently treated as metres.

export const WHEELBASE_M_993 = 2.272
export const PX_PER_M = 186 / WHEELBASE_M_993 // ≈ 81.87 native px per metre
const M = PX_PER_M
const rad = d => d * Math.PI / 180

// ── Route: the approved straight, the handbrake turn, a street into depth ──
// The director simulates the drive; the route is its path (px, driving order), and
// the street into depth is laid where the drift settles (`laneX`, its lane centre).

export function createRoute(points, { driftX }) {
  const cum = [0]
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]))
  const total = cum[cum.length - 1], laneX = points[points.length - 1][0]
  /** Position and course at path distance s (px). */
  function poseAt(s) {
    let lo = 0, hi = points.length - 1
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m }
    const a = points[lo], b = points[hi], t = Math.max(0, Math.min(1, (s - cum[lo]) / ((cum[hi] - cum[lo]) || 1)))
    return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, heading: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI + 360) % 360 }
  }
  // sB: distance from the parked spot to where the drift begins; R: how far the drift carries the car on.
  return { points, total, poseAt, laneX, sB: -driftX, R: driftX - laneX }
}

// ── Surroundings ─────────────────────────────────────────────────────────────
// Deterministic (seeded) greybox: roads, curbs, centre dashes, sidewalks,
// building masses with floor/bay lines, a few utility poles and wires, and a
// faint far ridge. Each item carries `at`, its reveal start in seconds after
// the junction (the world is drawn in around the departing car), and `d`, its
// distance in metres from the bend, which orders the reveal.

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

export function createWorld(route, o = {}) {
  const r = rng(o.seed ?? 993)
  const lane = 3.3, side = 3.0
  const carX = route.laneX / M, bendX = -route.sB / M, Rm = route.R / M
  // Street A (along x): the car's lane centre z = 0; far curb behind it, the
  // oncoming lane and the near curb toward the viewer.
  const aFar = -1.25, aNear = aFar + 2 * lane + .1, aMid = aFar + lane + .05
  // Street B (along -z): the car's lane centre x = carX; right curb at +x.
  const bRight = carX + 2.0, bLeft = bRight - 2 * lane - .1, bMid = bRight - lane - .05
  const ground = [], marks = [], boxes = [], poles = [], far = []
  const dist = (x, z) => Math.hypot(x - bendX, z + Rm * .5)
  const reveal = (x, z, delay = 0) => ({ d: dist(x, z), at: delay + .25 + Math.min(4.2, Math.pow(dist(x, z), .82) * .085) })

  // Road surfaces (slightly darker than paper) and sidewalks (lighter).
  const W = { west: Math.min(-90, carX - 50), east: 70, south: -o.length || -230 }
  ground.push({ pts: [[W.west, aFar], [W.east, aFar], [W.east, aNear], [W.west, aNear]], tone: 'road', ...reveal(bendX, 1, .1) })
  ground.push({ pts: [[bLeft, aFar + .01], [bRight, aFar + .01], [bRight, W.south], [bLeft, W.south]], tone: 'road', ...reveal(bMid, -12, .1) })
  // The corner the drift sweeps through is wide (a 13 m radius: the slide cuts across it); the far one is ordinary.
  const filletE = o.cornerRadius ?? 13, filletW = 3.2
  // Far sidewalk of street A, east and west of the opening, with rounded corners into street B.
  const cornerE = [], cornerW = []
  for (let i = 0; i <= 12; i++) { const a = rad(90 * i / 12); cornerE.push([bRight + filletE - filletE * Math.sin(a), aFar - filletE + filletE * Math.cos(a)]) }
  for (let i = 0; i <= 8; i++) { const a = rad(90 * i / 8); cornerW.push([bLeft - filletW + filletW * Math.sin(a), aFar - filletW + filletW * Math.cos(a)]) }
  // The road surface inside each rounded corner.
  ground.push({ pts: [[bRight, aFar + .01], ...cornerE], tone: 'road', ...reveal(bRight + 3, -3, .1) })
  ground.push({ pts: [[bLeft, aFar + .01], ...cornerW], tone: 'road', ...reveal(bLeft - 2, -2, .1) })
  /** On the road surface (metres)? Street A, street B, or inside a rounded corner. */
  const onRoadM = (x, z) => {
    if (z >= aFar && z <= aNear) return x >= W.west && x <= W.east
    if (z > aNear || z < W.south) return false
    if (x >= bLeft && x <= bRight) return true
    if (x > bRight && x <= bRight + filletE && z >= aFar - filletE) return Math.hypot(x - bRight - filletE, z - aFar + filletE) >= filletE
    if (x < bLeft && x >= bLeft - filletW && z >= aFar - filletW) return Math.hypot(x - bLeft + filletW, z - aFar + filletW) >= filletW
    return false
  }
  // cornerE runs from (bRight+fillet, aFar) to (bRight, aFar-fillet); cornerW mirrors it on the west side.
  ground.push({ pts: [[W.east, aFar], ...cornerE, [bRight, W.south], [bRight + side, W.south], [bRight + side, aFar - side], [W.east, aFar - side]], tone: 'walk', ...reveal(bRight + 4, -4, .15) })
  ground.push({ pts: [[W.west, aFar], [W.west, aFar - side], [bLeft - side, aFar - side], [bLeft - side, W.south], [bLeft, W.south], ...cornerW.slice().reverse()], tone: 'walk', ...reveal(bLeft - 4, -4, .15) })
  ground.push({ pts: [[W.west, aNear], [W.east, aNear], [W.east, aNear + side], [W.west, aNear + side]], tone: 'walk', ...reveal(bendX, aNear + 1, .2) })

  // Curb lines (the pencil edges of the road).
  const line = (pts, kind, x, z, delay = 0) => marks.push({ pts, kind, ...reveal(x, z, delay) })
  line([[W.east, aFar], ...cornerE, [bRight, W.south]], 'curb', bRight + 3, -3)
  line([[W.west, aFar], ...cornerW, [bLeft, W.south]], 'curb', bLeft - 3, -3)
  line([[W.west, aNear], [W.east, aNear]], 'curb', bendX, aNear, .05)
  line([[W.west, aFar - side], [bLeft - side, aFar - side], [bLeft - side, W.south]], 'edge', bLeft - 5, -5, .3)
  line([[W.east, aFar - side], [bRight + side, aFar - side], [bRight + side, W.south]], 'edge', bRight + 5, -5, .3)
  // Centre dashes: 3 m dash, 6 m gap, both streets (none across the junction).
  for (let x = W.east - 2; x > W.west; x -= 9) if (x < bLeft - 1 || x - 3 > bRight + 1) line([[x, aMid], [x - 3, aMid]], 'dash', x, aMid)
  for (let z = aFar - 6; z > W.south; z -= 9) line([[bMid, z], [bMid, z - 3]], 'dash', bMid, z)
  // A stop line at the mouth of street B (oncoming half).
  line([[bLeft + .2, aFar - 1.2], [bMid - .1, aFar - 1.2]], 'stop', bMid, aFar - 1)

  // Building masses: frontage along each street, plots of varied width/height.
  const frontage = (axis, from, to, front, dir, baseDelay, [hMin, hMax] = [7, 31]) => {
    let p = from
    while ((to - p) * Math.sign(to - from) > 2) {
      const w = 7 + r() * 10, h = hMin + Math.pow(r(), 1.6) * (hMax - hMin), depth = 12 + r() * 9.5, setback = r() < .25 ? .8 : 0
      const a = p, b = p + Math.sign(to - from) * Math.min(w, Math.abs(to - p))
      const lo = Math.min(a, b), hi = Math.max(a, b), f = front + dir * setback, back = f + dir * depth
      const box = axis === 'x'
        ? { x0: lo, x1: hi, z0: Math.min(f, back), z1: Math.max(f, back), h }
        : { x0: Math.min(f, back), x1: Math.max(f, back), z0: lo, z1: hi, h }
      const cx = (box.x0 + box.x1) / 2, cz = (box.z0 + box.z1) / 2
      box.tone = .88 + r() * .1
      box.floor = 3.1 + r() * .5; box.bay = 1.6 + r() * 1.4; box.storefront = r() < .7
      box.front = axis === 'x' ? (dir < 0 ? 'z1' : 'z0') : (dir > 0 ? 'x0' : 'x1')
      if (r() < .22 && h > 12) box.sign = { at: .3 + r() * .5, h: 2.5 + r() * 3 } // a vertical blade sign on the street face
      Object.assign(box, reveal(cx, cz, baseDelay))
      boxes.push(box)
      p = b + Math.sign(to - from) * (r() < .3 ? 1.5 + r() * 2 : 0)
    }
  }
  const bFront = aFar - side - .2
  // Behind the parked car the street stays open (only the sidewalk's back edge): in the flat side
  // view any building or fence at true scale becomes a wall over the approved stage. Density
  // arrives with the turn.
  frontage('x', bLeft - side - .2, W.west, bFront, -1, .4, [3.8, 9])     // street A, west of the corner
  frontage('z', bFront - 23, W.south + 30, bRight + side + .2, 1, .45, [8, 30]) // street B, east side: denser, taller
  frontage('z', bFront - 23, W.south + 30, bLeft - side - .2, -1, .45, [8, 30]) // street B, west side

  // Utility poles along street B's east sidewalk, with sagging wires.
  for (let z = aFar - 9, i = 0; z > W.south + 40; z -= 26 + r() * 6, i++) poles.push({ x: bRight + .6, z, h: 8.5, ...reveal(bRight, z, .6) })

  // A faint far ridge (San Francisco hills), closing the street's vanishing point.
  const ridge = []
  for (let i = 0; i <= 24; i++) { const x = carX - 260 + i * 22; ridge.push([x, 18 + 26 * Math.sin(i * .55 + 1) * Math.sin(i * .21 + .4) + 10 * r()]) }
  far.push({ z: W.south - 120, pts: ridge, ...reveal(carX, W.south, 1.2) })

  const scale = p => p.map(([x, z]) => [x * M, z * M])
  return {
    ground: ground.map(g => ({ ...g, pts: scale(g.pts) })),
    marks: marks.map(m => ({ ...m, pts: scale(m.pts) })),
    boxes: boxes.map(b => ({ ...b, x0: b.x0 * M, x1: b.x1 * M, z0: b.z0 * M, z1: b.z1 * M, h: b.h * M, floor: b.floor * M, bay: b.bay * M, sign: b.sign && { at: b.sign.at, h: b.sign.h * M } })),
    poles: poles.map(p => ({ ...p, x: p.x * M, z: p.z * M, h: p.h * M })),
    far: far.map(f => ({ ...f, z: f.z * M, pts: f.pts.map(([x, y]) => [x * M, y * M]) })),
    streets: { aFar: aFar * M, aNear: aNear * M, bLeft: bLeft * M, bRight: bRight * M },
    onRoad: (x, z) => onRoadM(x / M, z / M),
  }
}
