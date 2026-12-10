import { createCoreModules } from './core.mjs'
import navigation from './vendor/navigation.mjs'
import nature from './vendor/nature.mjs'
import ambient from './vendor/ambient.mjs'
import weather from './vendor/weather.mjs'
import companion from './vendor/companion.mjs'
import living from './vendor/living.mjs'
import editor from './vendor/scene-editor.mjs'

// The UMD prototypes share this private registry, never window/globalThis.
// A fresh registry also gives each mount its own mutable scenery presets.
export function createModules() {
  const registry = createCoreModules()
  for (const install of [navigation, nature, ambient, weather, companion, living, editor]) install(registry)
  return registry
}

// Scene Studio's inline patch permits relaxation on solid, seatable boulders.
// Present a stable, non-solid activity view without mutating live colliders.
// The vendor controller remains frozen; only activity eligibility is adapted.
export function seatableRelaxation(activity) {
  const views=new WeakMap()
  for (const method of ['request', 'tick']) {
    const original = activity[method].bind(activity)
    activity[method] = (...args) => {
      const world = args[1]
      const platform = world.platform
      if (!platform?.solid || !platform.seatable) return original(...args)
      let entry=views.get(world)
      if(!entry||entry.platform!==platform){
        const view=Object.create(world)
        Object.defineProperty(view,'platform',{value:{...platform,solid:false}})
        Object.defineProperty(view,'facing',{get:()=>world.facing,set:value=>{world.facing=value}})
        entry={platform,view};views.set(world,entry)
      }
      args[1]=entry.view
      return original(...args)
    }
  }
  return activity
}
