import engine from './vendor/engine.mjs'
import navigation from './vendor/navigation.mjs'
import nature from './vendor/nature.mjs'
import ambient from './vendor/ambient.mjs'
import weather from './vendor/weather.mjs'
import companion from './vendor/companion.mjs'
import relaxation from './vendor/relaxation.mjs'
import graphite from './vendor/graphite.mjs'
import living from './vendor/living.mjs'
import editor from './vendor/scene-editor.mjs'

// The UMD prototypes share this private registry, never window/globalThis.
// A fresh registry also gives each mount its own mutable scenery presets.
export function createModules() {
  const registry = {}
  for (const install of [engine, navigation, nature, ambient, weather, companion, relaxation, graphite, living, editor]) install(registry)
  return registry
}

// Scene Studio's inline patch permits relaxation on solid, seatable boulders.
// Temporarily expose that surface to the original controller; never change its
// collision geometry or the preserved prototype source.
export function seatableRelaxation(activity) {
  for (const method of ['request', 'tick']) {
    const original = activity[method].bind(activity)
    activity[method] = (...args) => {
      const world = args[1]
      const platform = world.platform
      if (!platform?.solid || !platform.seatable) return original(...args)
      world.platform = { ...platform, solid: false }
      try { return original(...args) } finally { world.platform = platform }
    }
  }
  return activity
}
