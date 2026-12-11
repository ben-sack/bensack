// Preserve main's approved Home traversal. The new intention policy remains
// opt-in on the preview route, using that same natural-scene traversal path.
export function worldFeatures(preview=false,search=''){
  const query=new URLSearchParams(search),livingV2=preview&&query.get('autonomy')==='1'
  const homeTraversal=!preview
  return {
    homeTraversal,livingV2,
    livingSeed:livingV2?Number(query.get('seed')||1):undefined,
    traversal:homeTraversal||livingV2||preview&&['traversal','supported'].some(key=>query.get(key)==='1'),
    supportedTraversal:homeTraversal||livingV2||preview&&query.get('supported')==='1',
  }
}
