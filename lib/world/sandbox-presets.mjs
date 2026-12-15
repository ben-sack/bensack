// Restrained variants of the approved coastal composition. Native sizes,
// layering and contacts stay unchanged; no additional obstacle combinations.
export const SANDBOX_PRESETS = Object.freeze([
  { id: 'open-coast', label: 'open coast', scene: 'coastal', rocks: [] },
  { id: 'driftwood-coast', label: 'driftwood coast', scene: 'coastal', rocks: [['driftwood',390,490,39,.92,0]] },
])
export const SANDBOX_HINT_KEY = 'sack.playground.world.hint.v1'
