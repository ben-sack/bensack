import engine from './vendor/engine.mjs'
import relaxation from './vendor/relaxation.mjs'
import graphite from './vendor/graphite.mjs'

// No environment, editor, companion or policy installation in a document world.
export function createCoreModules() {
  const registry={}
  for(const install of [engine,relaxation,graphite])install(registry)
  return registry
}
