// Distances are plan metres. Both the meshes and the future driving line use these
// same height profiles. A linear change of grade gives a parabolic vertical curve.
export const grade = .32
export const parking = { x: 2.15, z: 0, pitch: -Math.atan(grade) }
const ramp = (z, start, end) => z < start ? 0 : z > end ? z - (start+end)/2 : .5 * (z-start)**2 / (end-start)
export function road(z) {
  const slope = Math.min(z,3), crest = Math.min(z,22)
  return grade * (ramp(slope,-19.5,-15.5) - 17.5 - ramp(slope,1.3,3))
    + .16 * (ramp(crest,9,11) - ramp(crest,18,22))
}
export const bay = -26.5, city = 37, lane = -60, radius = 7
export const low = road(bay), high = road(city)
export const laneHeight = z => z >= 22 ? high : low + (high-low) * (ramp(z,-19.5,-15.5) - ramp(z,18,22)) / 37.5

const bottom = bay + radius, top = city - radius, left = lane + radius, right = -radius
const quarter = radius * Math.PI / 2, width = right-left, length = top-bottom
export const loopLength = (width+length)*2 + 4*quarter
export const lapSeconds = 48
const arc = (x, z, i, s) => {
  const a = i * Math.PI / 2 + s / radius
  return { x: x + radius * Math.cos(a), y: i < 2 ? low : high, z: z - radius * Math.sin(a) }
}

/** A continuous centreline from the hill crossing, downhill to the quay, up
 * the market lane and home via the downtown crossing. Wraps in either direction. */
export function loopPoint(distance) {
  let s = ((distance + top-6) % loopLength + loopLength) % loopLength
  if (s < length) return { x: 0, y: road(top-s), z: top-s }
  if ((s -= length) < quarter) return arc(right, bottom, 0, s)
  if ((s -= quarter) < width) return { x: right-s, y: low, z: bay }
  if ((s -= width) < quarter) return arc(left, bottom, 1, s)
  if ((s -= quarter) < length) return { x: lane, y: laneHeight(bottom+s), z: bottom+s }
  if ((s -= length) < quarter) return arc(left, top, 2, s)
  if ((s -= quarter) < width) return { x: left+s, y: high, z: city }
  return arc(right, top, 3, s-width)
}

export const views = {
  hill: { eye: [-1.86, 3.02, 6.67], aim: [.18, 2.26, -1.6], fov: 59 },
  chase: { eye: [2.12, .86, -6.52], aim: [1.92, 2.37, 2.3], fov: 55 },
  close: { eye: [-1.47, 1.52, 3.91], aim: [2.13, .66, 0], fov: 32 },
  lane: { eye: [lane-.39, laneHeight(-12.15)+1.7,-12.15], aim: [lane+.41,laneHeight(-1.2)+2.085,-1.2], fov: 62 },
  waterfront: { eye: [-17,low+1.982,-24.37], aim: [1,low+4.41,-43], fov: 59 },
  downtown: { eye: [-43,high+1.79,city+1.48], aim: [-27,high+4.85,city-.74], fov: 65 },
}

export function flyView(distance) {
  const a = loopPoint(distance), b = loopPoint(distance + 4.6)
  // Ease the look across the water before the west turn. The eye stays on the loop.
  const smooth = x => x<=0 ? 0 : x>=1 ? 1 : x*x*(3-2*x)
  const across = smooth((-a.z-14)/12) * smooth((a.x+35)/22)
  const rise = 2.46 + across*.91
  const pan = .76*across
  return {
    eye: [a.x, a.y+rise, a.z],
    aim: [b.x+(a.x-b.x+.47)*pan, b.y+rise+.28, b.z+(a.z-b.z-4.6)*pan],
    fov: 63,
  }
}
