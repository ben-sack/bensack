// The vehicle steers left at positive lock. Ease horizontal travel near
// centre, and feed the vertical axis straight to the ordinary gearbox.
export function thumbInput(input,holds) {
  for (const hold of holds.values()) {
    if (typeof hold !== 'object') continue
    const {x,y} = hold
    input.steer = -Math.sign(x)*Math.abs(x)**1.3
    input.throttle = Math.max(input.throttle,y)
    input.brake = Math.max(input.brake,-y)
  }
  return input
}
