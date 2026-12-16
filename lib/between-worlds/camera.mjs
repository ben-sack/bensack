// Graphite — Between Worlds: one camera model for the whole transition.
//
// A pinhole camera aimed at a ground target T, `dist` away along a view
// direction with Garage-convention yaw (270 looks away from the viewer, -z) and
// `pitch` degrees down. `scale` is screen px per world px at T, so the focal
// length is scale·dist: at a very large distance the projection is
// orthographic for practical purposes (the approved 2D stage), and pulling the
// camera in while holding `scale` reveals perspective without a focal-length
// pop. T projects to (cx, cy) on screen (a lens shift: the frame can place the
// car low without tilting the camera away from the pack's 10° elevation).

const rad = d => d * Math.PI / 180

export function createCamera({ tx, ty = 0, tz, yaw = 270, pitch = 10, dist, scale, cx, cy, near = 24 }) {
  const cp = Math.cos(rad(pitch)), sp = Math.sin(rad(pitch)), cyw = Math.cos(rad(yaw)), syw = Math.sin(rad(yaw))
  const f = [cyw * cp, -sp, syw * cp] // forward
  const r = [-f[2], 0, f[0]]; const rl = Math.hypot(r[0], r[2]); r[0] /= rl; r[2] /= rl // right = f × up
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]] // up = r × f
  const C = [tx - f[0] * dist, ty - f[1] * dist, tz - f[2] * dist]
  const F = scale * dist
  /** Camera-space coordinates of a world point: [right, up, depth]. */
  function view(x, y, z) {
    const vx = x - C[0], vy = y - C[1], vz = z - C[2]
    return [vx * r[0] + vy * r[1] + vz * r[2], vx * u[0] + vy * u[1] + vz * u[2], vx * f[0] + vy * f[1] + vz * f[2]]
  }
  const toScreen = ([a, b, d]) => [cx + F * a / d, cy - F * b / d]
  /** Screen point, depth and local scale (screen px per world px) of a world point; null behind the near plane. */
  function project(x, y, z) {
    const v = view(x, y, z)
    if (v[2] < near) return null
    const [sx, sy] = toScreen(v)
    return { x: sx, y: sy, depth: v[2], k: F / v[2] }
  }
  /** Project a polygon (world points) clipped to the near plane; returns screen points or null. */
  function polygon(points) {
    const vs = points.map(([x, y, z]) => view(x, y, z)), out = []
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i], b = vs[(i + 1) % vs.length], ain = a[2] >= near, bin = b[2] >= near
      if (ain) out.push(a)
      if (ain !== bin) { const t = (near - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]) }
    }
    return out.length >= 3 ? out.map(toScreen) : null
  }
  /** Project a polyline clipped to the near plane; returns a list of screen runs. */
  function polyline(points) {
    const vs = points.map(([x, y, z]) => view(x, y, z)), runs = []
    let run = []
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i]
      if (a[2] >= near) {
        if (i > 0 && vs[i - 1][2] < near) { const p = vs[i - 1], t = (near - p[2]) / (a[2] - p[2]); run.push(toScreen([p[0] + (a[0] - p[0]) * t, p[1] + (a[1] - p[1]) * t, near])) }
        run.push(toScreen(a))
      } else if (run.length) {
        const p = vs[i - 1], t = (near - p[2]) / (a[2] - p[2]); run.push(toScreen([p[0] + (a[0] - p[0]) * t, p[1] + (a[1] - p[1]) * t, near]))
        runs.push(run); run = []
      }
    }
    if (run.length > 1) runs.push(run)
    return runs
  }
  /** Screen y of the horizon (ground points at infinity along the view yaw). */
  const horizon = () => cy - F * Math.tan(rad(pitch))
  /** Garage heading of the ray from the camera to a ground point (for picking a pre-rendered view). */
  const rayHeading = (x, z) => (Math.atan2(z - C[2], x - C[0]) * 180 / Math.PI + 360) % 360
  return { project, polygon, polyline, horizon, rayHeading, view, position: C, forward: f, focal: F, yaw, pitch }
}

/** The pack view to paint: the car's heading relative to the ray that sees it, in the pack's camera frame (looking along 270). */
export const relativeHeading = (carHeading, rayHeading) => ((carHeading - rayHeading + 270) % 360 + 360) % 360
