// Review gate for the first-visit Home sequence (scene → Andy → dock welcome).
// Development Home runs it for review; production keeps the approved dock
// welcome until the choreography is visually approved and this flag is set.
export const HOME_WELCOME_PRODUCTION=false
export const homeWelcomeEnabled=(env=process.env.NODE_ENV,production=HOME_WELCOME_PRODUCTION)=>env!=='production'||production
// Home uses the approved living policy and traversal by default. Preview review
// modes retain their opt-in policy and reproducible seed controls.
export function worldFeatures(preview=false,search=''){
  const query=new URLSearchParams(search),previewStudio=process.env.NODE_ENV!=='production'&&preview,dockWelcome=!preview||previewStudio,livingV2=!preview||previewStudio||query.get('autonomy')==='1'
  const homeTraversal=!preview
  return {
    homeTraversal,livingV2,dockWelcome,previewStudio,
    homeWelcome:!preview&&homeWelcomeEnabled(),
    welcomeAutoplay:!preview||previewStudio&&query.get('entrance')==='1',
    previewAutonomy:query.get('autonomy')==='1'||query.get('entrance')==='1',
    livingSeed:preview&&livingV2?Number(query.get('seed')||1):undefined,
    traversal:homeTraversal||livingV2||preview&&['traversal','supported'].some(key=>query.get(key)==='1'),
    supportedTraversal:homeTraversal||livingV2||preview&&query.get('supported')==='1',
  }
}
