import { SURFACES as S } from '../graphite-city/surfaces.mjs'
import { sides } from './kit.mjs'

// One painted steel span out in the bay. The hills and water are on the sky dome.
export function span(f) {
  const { box, pipe } = f
  box(S.bridge, 0, -1.9, 0, 210, .55, 2.9)
  box(S.bridge, 0, -1.46, 0, 210, .088, 2.86)
  for (const x of [-98,-82,-66,-50,-34,54,70,86,102]) {
    box(S.ridge,x,-7.7,0,1.36,11.24,3.19)
    box(S.bridge,x,-2.51,0,3.82,.872,3.12)
  }
  for (const x of [-1.8, 20]) {
    box(S.ridge, x, -10, 0, 2, 11, 5.8)
    for (const d of sides) {
      const tower = x + .81 * d
      box(S.bridge, tower, 2.42, 0, .39, 13.98, .91)
      box(S.bridge, tower, 9.59, 0, .29, .41, .69)
    }
    for (const y of [-3, .1, 2.84, 5.56, 8.22]) box(S.bridge, x, y, 0, 1.94, .38, .78)
  }
  for (const [a,b] of [[-29,-1.8],[-1.8,20],[20,47]]) {
    const y = t => 9.41 - (a === -1.8 ? 10.35 * 4 * t * (1 - t) : 11 * (1 - (a < -1.8 ? t : 1 - t) ** 2))
    for (let i = 0; i < 24; i++) {
      const x = a + i * (b - a) / 24, h = y(i / 24)
      pipe(S.bridge, [x,h,1.44], [x + (b-a)/24,y((i+1)/24),1.44], .103)
      if (h > -1.4) pipe(S.bridge, [x,-1.47,1.44], [x,h,1.44], .034, 4)
    }
  }
}
