// Graphite City: how the chase camera frames the car with speed (pure, tested).
//
// The City's own chase pulls back, rises and widens its view a little with speed, up to 30 m/s. An
// embedding's `drama` (the journey's scripted launch) adds a little more past 30 m/s, capped so the car
// stays a solid presence: at the 993's top speed in the journey (169 km/h) it is still ≥ 70% of its
// size at a 60 km/h cruise (Ben, round 9: the round-8 pull-back left it tiny).
export const CHASE_DRAMA = Object.freeze({ dist: .02, height: .006, fov: .12, fovMax: 3, over: 25 })

/** The chase's distance and height (× the car's framing) and field-of-view additions at `speed` (m/s). */
export function chaseFraming(speed, drama = 0, reducedMotion = false) {
  const over = reducedMotion ? 0 : Math.min(CHASE_DRAMA.over, Math.max(0, speed - 30)) * drama, s = Math.min(speed, 30)
  return {
    dist: s * .045 + over * CHASE_DRAMA.dist,
    height: s * .015 + over * CHASE_DRAMA.height,
    fov: (reducedMotion ? 0 : Math.min(12, speed * .32)) + Math.min(CHASE_DRAMA.fovMax, over * CHASE_DRAMA.fov),
  }
}
