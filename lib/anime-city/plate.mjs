// Only the two standalone labs default to SACK. Never turn arbitrary
// search parameter values into asset paths or modify the shared 993 entry.
export function plateCandidate(query) {
  if (process.env.NODE_ENV!=='development' || query.get('plate')==='blank') return null
  return {
    drawings:'/graphite-3d-candidates/993-turbo-sack',
    model:'/graphite-city-candidates/993-turbo-sack/',
  }
}

// Explore on Home always drives the SACK-plate 993 (Ben's default car).
export const sackPlate = () => ({
  drawings:'/graphite-3d-candidates/993-turbo-sack',
  model:'/graphite-city-candidates/993-turbo-sack/',
})
