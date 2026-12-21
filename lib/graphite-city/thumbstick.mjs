// Screen right is negative steering in the vehicle frame. Capture the camera's
// bearing at the start of each push so the target does not turn with the car.
// Crossing the centre or lifting lets the next push use the new view.
const clamp = n => Math.min(1,Math.max(-1,n))
export function holdDrive(holds,action,id,value,cameraYaw) {
  if (action==='pedal') return holds.set(id,{pedal:value.y})
  if (action!=='stick') return holds.set(id,action)
  const {x,y,mode} = value
  const reach = Math.min(1,Math.hypot(x,y))
  if (mode==='a' && reach>0) {
    const basis = holds.get(id)?.basis ?? cameraYaw
    // Sideways still turns forward. Pull into the lower sector to brake,
    // then aim the tail instead of trying to spin the nose through 180°.
    const backing = y < -.35*reach
    const heading = basis+Math.atan2(-x,y)+(backing ? Math.PI : 0)
    holds.set(id,{basis,heading,pedal:backing ? -reach : reach})
  } else {
    const steer = -Math.sign(x)*Math.abs(x)**1.3
    holds.set(id,{steer,pedal:mode==='b' ? y : 0,auto:mode==='d'})
  }
}

// Feed the ordinary speed-sensitive steering rack, tyres and gearbox. No
// direct yaw or velocity changes. The yaw-rate term damps overshoot.
export function thumbInput(input,holds,car) {
  for (const hold of holds.values()) {
    if (typeof hold!=='object') continue
    if (hold.heading!=null) {
      const delta = hold.heading-car.yaw
      const error = Math.atan2(Math.sin(delta),Math.cos(delta))
      input.steer = clamp((error-car.r*.23)/.72)*(hold.pedal<0 ? -1 : 1)
    } else if (hold.steer!=null) input.steer = hold.steer
    if (hold.pedal<0) input.brake = Math.max(input.brake,-hold.pedal)
    if (hold.pedal>0) input.throttle = Math.max(input.throttle,hold.pedal)
    if (hold.auto && !input.brake && !input.handbrake) {
      input.throttle = Math.max(input.throttle,.78*Math.max(0,clamp((15-car.vx)/5)))
    }
  }
  return input
}
