// Only the two standalone labs opt into this study. Never turn arbitrary
// search parameter values into asset paths or modify the shared 993 entry.
export function plateCandidate(query) {
  if (process.env.NODE_ENV!=='development' || query.get('plate')!=='sack') return null
  return {
    drawings:'/graphite-3d-candidates/993-turbo-sack',
    model:'/graphite-city-candidates/993-turbo-sack/',
  }
}
