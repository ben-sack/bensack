// Pixel-identical slices of the SACK packs holding only what the beach turn
// draws, one set per scene (scripts/build-coast-packs.mjs). The city and the
// labs keep `drawings`, the full packs.
const COAST = {
  coastal:'/graphite-coast/coastal/993-turbo-sack',
  alpine:'/graphite-coast/alpine/993-turbo-sack',
}

// Only the two standalone labs default to SACK. Never turn arbitrary
// search parameter values into asset paths or modify the shared 993 entry.
export function plateCandidate(query) {
  if (process.env.NODE_ENV!=='development' || query.get('plate')==='blank') return null
  return {
    drawings:'/graphite-3d/993-turbo-sack',
    coast:COAST,
    model:'/graphite-city/993-turbo-sack/',
  }
}

// Explore on Home always drives the SACK-plate 993 (Ben's default car).
export const sackPlate = () => ({
  drawings:'/graphite-3d/993-turbo-sack',
  coast:COAST,
  model:'/graphite-city/993-turbo-sack/',
})
