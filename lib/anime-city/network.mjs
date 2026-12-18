// Road centres and half widths in plan metres. The three cross streets meet
// the original profiles on their level landings. The market stays on its own
// gentler grade, without an intersection halfway up the incline.
import { bay, city, high, lane, laneHeight, low, road } from './route.mjs'

export const bluff = -119, steps = -86, plaza = -28, east = 19, rail = 68
export const outer = 3.65, arcade = 2.75
export const westEdge = bluff-outer, eastEdge = east+outer
export const bounds = { x0:westEdge,x1:eastEdge,z0:bay-4.5,z1:rail+4 }
export const avenues = [
  {x:bluff, w:outer, to:rail},
  {x:steps, w:outer, to:rail},
  {x:lane, w:2.42, to:city},
  {x:plaza, w:2.65, to:rail},
  {x:0, w:3.68, to:city},
  {x:east, w:outer, to:rail},
]
export const widthAt = (a,z) => a.x===plaza && z>6 ? 5 : a.w
export const rows = [
  {z:bay, w:4.5, left:bluff, right:east, y:low},
  {z:6, w:arcade, left:bluff, right:steps, y:road(6)},
  {z:6, w:3, left:plaza, right:east, y:road(6)},
  {z:city, w:5, left:bluff, right:east, y:high},
  {z:rail, w:4, left:bluff, right:east, y:high},
]
export const crossings = row => avenues.filter(a=>a.x>=row.left && a.x<=row.right && a.to>=row.z)
export function arms(row) {
  const entries = []
  for (const a of crossings(row)) {
    if (row.z>bay) entries.push([a.x,widthAt(a,row.z),-1])
    if (row.z<a.to) entries.push([a.x,widthAt(a,row.z+1),1])
  }
  return entries
}

// Intersections are the full union, including corner turns. Use the same
// rectangles for the collision complement and for pulling the camera in.
export const roads = rows.map(row=>{
  const list = crossings(row), l = list[0], r = list.at(-1)
  return [l.x-widthAt(l,row.z+1),r.x+r.w,row.z-row.w,row.z+row.w]
})
for (const a of avenues) {
  if (a.x===plaza) {
    roads.push([a.x-a.w,a.x+a.w,bay,6],[a.x-5,a.x+5,6,rail])
  } else roads.push([a.x-a.w,a.x+a.w,bay,a.to])
}

export function ground(x,z) {
  return x> -74 && x< -46 ? laneHeight(z) : road(z)
}
