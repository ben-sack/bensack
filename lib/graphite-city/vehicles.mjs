// Graphite City: the cars it can drive (pure data; no DOM or three.js).
//
// Each entry names its exported pack (`asset`: car.glb + manifest.json, the contract written by
// scripts/graphite-city/export_930_glb.py) and holds only what the manifest does not: the
// handling profile and a few body measurements. Geometry the manifest carries (hubs, wheelbase,
// tracks, tyre radius, extents) always comes from the manifest; `nominal` stands in for it only
// where no manifest is at hand (tests before a pack lands).
//
//   bodyWidth   metres across the body without mirrors: the collision circles and the contact footprint
//   headlamp    [forward, height] of the beam origin in car space (metres from the wheelbase centre)
//   pivot       height of the body's pitch/roll pivot above the ground
//   lampBands   which lamp buckets light, in car space: headlamps ahead of headZ and above headY,
//               brake lamps behind brakeZ and outboard of |brakeX| (keeps indicators, fog lamps
//               and reflector strips dark)
//   litLens     the lamp lenses light too (when opaque lenses cover the lit buckets)
//   tuning      overrides for vehicleSpec (vehicle.mjs); empty means the 930 defaults

import { vehicleSpec } from './vehicle.mjs'

export const VEHICLES = Object.freeze({
  '930-turbo': Object.freeze({
    id: '930-turbo', label: '930 Turbo', asset: '/graphite-city/930-turbo/', root: 'car930',
    bodyWidth: 1.78, headlamp: [2.25, .65], pivot: .5,
    lampBands: Object.freeze({ headZ: 1.5, headY: -1e3, brakeZ: -1.7, brakeX: 0 }), litLens: false,
    nominal: Object.freeze({ wheelbase: 2.255, tyreRadius: .3109, extents: { length: 4.26, width: 1.88, height: 1.252, front: 2.039, rear: 2.221 } }),
    tuning: Object.freeze({}),
  }),
  // 993 Turbo (1995–98): 300 kW twin-turbo flat six, viscous all-wheel drive (5–40 % to the
  // front), ~1500 kg, 2272 mm wheelbase, a wider body over 18-inch wheels. Same calm City pace
  // (governor) as the 930; the difference is in how it gets there: stronger, AWD traction out of
  // corners, bigger brakes, a little more grip and inertia for the weight.
  '993-turbo': Object.freeze({
    id: '993-turbo', label: '993 Turbo', asset: '/graphite-city/993-turbo/', root: 'car993',
    bodyWidth: 1.795, headlamp: [2.25, .66], pivot: .5,
    // Headlamps y .54–.73; the bumper's indicators and fog lamps (y .35–.44) stay dark, as do the
    // red centre strip (|x| < .46) and the wing's third lamp (z −.88, not a brake band in the City).
    lampBands: Object.freeze({ headZ: 1.5, headY: .5, brakeZ: -1.7, brakeX: .45 }), litLens: true,
    nominal: Object.freeze({ wheelbase: 2.272, tyreRadius: .32, extents: { length: 4.245, width: 1.9, height: 1.285, front: 2.02, rear: 2.225 } }),
    tuning: Object.freeze({
      mass: 1500, yawInertia: 1900, cgHeight: .44,
      corneringFront: 71500, corneringRear: 90000, grip: 1.1,
      power: 300000, maxDrive: 7600, driveFront: .25, brake: 14000,
      dragArea: .4, rolling: 200,
    }),
  }),
})

export const VEHICLE_ORDER = ['930-turbo', '993-turbo']
/** The car the City starts with until the 993 is approved. */
export const DEFAULT_VEHICLE = '930-turbo'

export const vehicleById = id => VEHICLES[id] ?? VEHICLES[DEFAULT_VEHICLE]

/** Camera framing scales with the car: the 930's extents are the reference (scale 1). */
export function cameraScale(manifest) {
  const ref = VEHICLES['930-turbo'].nominal.extents, e = manifest?.extents ?? ref
  return { length: e.length / ref.length, height: e.height / ref.height }
}

/** Handling spec for a car: the manifest's geometry (or the nominal stand-in) plus its tuning. */
export const specFor = (entry, manifest) => vehicleSpec(manifest ?? entry.nominal, { width: entry.bodyWidth, ...entry.tuning })
