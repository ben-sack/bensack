import { FIDELITY } from '../graphite-sound/model.mjs'
import { clamp } from './tour.mjs'

// Same frame shape for live playback and the offline review. Derive perspective
// from the rig so captures need neither screen readback nor a second renderer.
export function animeAudio(f,s,rig,aspect,ms,playing,reduced) {
  const { eye,aim,fov } = rig
  const dx = aim[0]-eye[0], dy = aim[1]-eye[1], dz = aim[2]-eye[2]
  const x = s.x-eye[0], y = s.y+.6-eye[1], z = s.z-eye[2]
  const depth = Math.max(.1,(dx*x+dy*y+dz*z)/Math.hypot(dx,dy,dz))
  const half = depth*Math.tan(fov*Math.PI/360)*Math.max(1.63,aspect)
  f.pan = Math.max(-1,Math.min(1,(z*dx-x*dz)/Math.hypot(dx,dz)/half))
  f.near = 4.3/(2*half)
  f.t = ms; f.playing = playing; f.reduced = reduced
  f.fidelity = FIDELITY.anime; f.ignition = Infinity
  f.speed = s.speed; f.vx = s.vx ?? s.speed; f.vy = s.vy ?? 0; f.ax = s.ax ?? 0
  f.throttle = s.throttle; f.slip = s.slip; f.contact = s.contact ?? 0
  f.brake = s.brake ?? 0; f.handbrake = s.handbrake ?? 0
  f.reversing = s.reversing ?? false
  // Original synthetic air. Modulate the existing wind voice with long swells
  // on the open quay, sheltered in the narrow lane. No new source or nodes.
  const coast = clamp((-s.z-8)/15), lane = clamp(1-Math.abs(s.x+60)/8)
  f.air = .009-.004*lane+coast*(.017+.006*Math.sin(.00127*ms)+.003*Math.sin(.00216*ms))
  return f
}
