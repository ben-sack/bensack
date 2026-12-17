// Graphite City: the cars it can drive (pure data; no DOM or three.js). One for now: the 993
// Turbo. The list stays data-driven so more cars can come back (the CC0 930 stand-in's pack is
// kept outside the repo; scripts/graphite-city/export_930_glb.py rebuilds it).
//
// Each entry names its exported pack (`asset`: car.glb + manifest.json, the contract written by
// scripts/graphite-city/export_*_glb.py) and holds only what the manifest does not: the handling
// profile and a few body measurements. Geometry the manifest carries (hubs, wheelbase, tracks,
// tyre radius, extents) always comes from the manifest; `nominal` stands in for it only where no
// manifest is at hand.
//
//   bodyWidth   metres across the body without mirrors: the collision circles and the contact footprint
//   headlamp    the left headlamp's lens centre [x, y, z] and radius in car space (mirrored for the right):
//               the low beams start there, and the lit lens is drawn as a lens over a lit reflector
//   pivot       height of the body's pitch/roll pivot above the ground
//   lampBands   which lamp parts light, in car space: headlamps ahead of headZ and above headY,
//               brake lamps behind brakeZ and outboard of |brakeX| (keeps indicators, fog lamps
//               and reflector strips dark, as on the real car)
//   litLens     the lamp lenses light (when opaque lenses cover the lit buckets)
//   tuning      overrides for vehicleSpec (vehicle.mjs)
//   paints      factory colours: `color` (display-referred sRGB, used when colour shows) and `tone`
//               (its graphite reading: overrides on the body class in graphite.mjs: base tone, gloss
//               and shininess, lift, form darkening toward the silhouette (metallic flop), grain)
//   paint       the default paint (Guards Red, no overrides, is the approved v13 body treatment exactly)

import { vehicleSpec } from './vehicle.mjs'

export const VEHICLES = Object.freeze({
  // 993 Turbo (1995–98): 300 kW twin-turbo flat six, viscous all-wheel drive (5–40 % to the
  // front), ~1500 kg, 2272 mm wheelbase, a wider body over 18-inch wheels, at the City's calm
  // pace (governor). Headlamp lenses x .48–.70, y .54–.73, z 1.66–1.82; the bumper's indicators
  // and fog lamps (y .35–.44), the red centre strip (|x| < .46) and the wing's third lamp
  // (z −.88) stay dark.
  '993-turbo': Object.freeze({
    id: '993-turbo', label: '993 Turbo', asset: '/graphite-city/993-turbo/', root: 'car993',
    bodyWidth: 1.795, headlamp: Object.freeze([.59, .635, 1.74, .105]), pivot: .5,
    lampBands: Object.freeze({ headZ: 1.5, headY: .5, brakeZ: -1.7, brakeX: .45 }), litLens: true,
    // Paints: silver reads lighter with a crisp, tight highlight and a metallic flop toward the
    // silhouette; black dark with strong gloss; white and yellow light and solid.
    paint: 'arctic-silver', // Ben's choice, 2026-12-17 (was Guards Red)
    paints: Object.freeze([
      { id: 'arctic-silver', name: 'Arctic Silver metallic', color: [0.75, 0.76, 0.77], tone: { base: .86, spec: .34, shininess: 90, form: .42, grain: .18 } },
      { id: 'polar-silver', name: 'Polar Silver metallic', color: [0.66, 0.68, 0.71], tone: { base: .78, spec: .3, shininess: 80, form: .46, grain: .18 } },
      { id: 'guards-red', name: 'Guards Red', color: [0.8, 0.07, 0.07], tone: {} },
      { id: 'black', name: 'Black', color: [0.04, 0.04, 0.045], tone: { base: .2, spec: .5, shininess: 110, lift: .3, form: .12, grain: .08 } },
      { id: 'midnight-blue', name: 'Midnight Blue metallic', color: [0.08, 0.1, 0.22], tone: { base: .34, spec: .42, shininess: 95, lift: .32, form: .32, grain: .14 } },
      { id: 'speed-yellow', name: 'Speed Yellow', color: [0.98, 0.8, 0.08], tone: { base: .88, spec: .14, shininess: 45 } },
      { id: 'grand-prix-white', name: 'Grand Prix White', color: [0.94, 0.94, 0.91], tone: { base: .93, spec: .12, shininess: 45, form: .25 } },
    ].map(p => Object.freeze({ ...p, color: Object.freeze(p.color), tone: Object.freeze(p.tone) }))),
    nominal: Object.freeze({ wheelbase: 2.272, tyreRadius: .32, extents: { length: 4.228, width: 1.896, height: 1.302, front: 2.05, rear: 2.178 } }),
    tuning: Object.freeze({
      mass: 1500, yawInertia: 1900, cgHeight: .44,
      corneringFront: 71500, corneringRear: 90000, grip: 1.1,
      power: 300000, maxDrive: 7600, driveFront: .25, brake: 14000,
      dragArea: .4, rolling: 200,
    }),
  }),
})

export const VEHICLE_ORDER = ['993-turbo']
export const DEFAULT_VEHICLE = '993-turbo'

export const vehicleById = id => VEHICLES[id] ?? VEHICLES[DEFAULT_VEHICLE]

// The camera distances in game.mjs were framed on a 4.26 × 1.252 m 911 (scale 1).
const FRAME_REF = { length: 4.26, height: 1.252 }
/** Camera framing scales with the car's extents. */
export function cameraScale(manifest) {
  const e = manifest?.extents ?? FRAME_REF
  return { length: e.length / FRAME_REF.length, height: e.height / FRAME_REF.height }
}

/** Handling spec for a car: the manifest's geometry (or the nominal stand-in) plus its tuning. */
export const specFor = (entry, manifest) => vehicleSpec(manifest ?? entry.nominal, { width: entry.bodyWidth, ...entry.tuning })

/** A car's paint by id (its default when unknown). */
export const paintFor = (entry, id) => entry.paints.find(p => p.id === id) ?? entry.paints.find(p => p.id === entry.paint)
