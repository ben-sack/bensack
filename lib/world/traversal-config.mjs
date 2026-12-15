// Production switch for the first-visit Home sequence (scene → Andy → dock
// welcome), approved 2026-12-12. Set false to roll back to the dock welcome alone.
export const HOME_WELCOME_PRODUCTION=true
export const homeWelcomeEnabled=(env=process.env.NODE_ENV,production=HOME_WELCOME_PRODUCTION)=>env!=='production'||production
// The public world sandbox admits Home's approved living policy and traversal,
// without any first-visit choreography: the dock welcome mode is kept (it never
// needs a perch element) but never autoplays, so no session claim is read or
// consumed. No review capabilities (previewStudio) are admitted. Persistence is
// supplied separately by the sandbox host (`sceneStorage`), not by a flag here.
export function sandboxFeatures(){
  return {
    homeTraversal:true,livingV2:true,dockWelcome:true,previewStudio:false,
    homeWelcome:false,welcomeAutoplay:false,previewAutonomy:false,
    traversal:true,supportedTraversal:true,
  }
}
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
