// Home uses the approved living policy and traversal by default. Preview review
// modes retain their opt-in policy and reproducible seed controls.
export function worldFeatures(preview=false,search=''){
  const query=new URLSearchParams(search),livingV2=!preview||query.get('autonomy')==='1'
  const homeTraversal=!preview
  return {
    homeTraversal,livingV2,
    livingSeed:preview&&livingV2?Number(query.get('seed')||1):undefined,
    traversal:homeTraversal||livingV2||preview&&['traversal','supported'].some(key=>query.get(key)==='1'),
    supportedTraversal:homeTraversal||livingV2||preview&&query.get('supported')==='1',
  }
}
