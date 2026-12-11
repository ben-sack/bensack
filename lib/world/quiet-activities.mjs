import {atlasRenderer} from './assets.mjs'
import {ReadingCadence} from './reading-cadence.mjs'
import {SketchCadence} from './sketch-cadence.mjs'

// Shared with document-world: the approved seated clips and renderer are the
// same in both environments. Callers retain geometry and cancellation policy.
export function readingAnimations(manifest){return {
  read:{frames:manifest.clips.read,fps:2,loop:true},
  sketch:{frames:manifest.clips.sketch,fps:1.5,loop:true},
  // Keep the prop lowered, then show the approved empty-handed seated pose.
  // Never use the standing pocket clip while the actor is still seated.
  readPutAway:{frames:['read5','seat0','seat0','seat0'],fps:4,loop:false},
  sketchPutAway:{frames:['sketch5','seat0','seat0','seat0'],fps:4,loop:false},
}}
export async function readingRenderer({assets,Renderer,root='/sprite-world/',dark=false,lightOnly=false}){
  const m=await assets.manifest(root+'traversal/manifest.json')
  const animations={...readingAnimations(m),
    look:{frames:m.clips.look,fps:2,loop:false},lean:{frames:m.clips.lean,fps:2,loop:true}}
  const renderer=atlasRenderer(Renderer,{frames:m.frames,animations},[root+'traversal/atlas.png',root+'traversal/'+(lightOnly?'atlas.png':'atlas-dark.png')],assets,dark)
  await renderer.ready
  return renderer
}
export function putAwayStudy(activity,{stand=false}={}){
  const next=stand?'ledgeStandUp':'ledgeDangle'
  if(['readPutAway','sketchPutAway'].includes(activity.name)){
    if(stand)activity.queue=[next]
    return true
  }
  if(!['read','sketch'].includes(activity.name))return false
  activity.play([activity.name+'PutAway',next]);return true
}
const CADENCES={read:ReadingCadence,sketch:SketchCadence}
export function createQuietActivities({assets,Renderer,activity,world,dog,dark=()=>false,eligible=()=>true,seated=()=>false,lightOnly=true,random=Math.random}){
  // At most one seated cadence exists. It only drives frames while its own
  // activity owns playback, so a stale controller can never select for another.
  let renderer=null,loading=null,pending=null,revision=0,cadence=null
  const owning=()=>cadence&&activity.name===cadence.kind?cadence.controller:null
  async function ensure(){
    if(!loading)loading=readingRenderer({assets,Renderer,dark:dark(),lightOnly}).then(r=>{
      renderer=r;Object.assign(activity.m.animations,r.m.animations)
      const selection=r.selection?.bind(r)
      r.selection=(w,a)=>{
        const c=a===activity?owning():null
        return c?{name:a.name,id:c.frame,frame:r.m.frames[c.frame],index:0,offsetY:0}:selection?.(w,a)
      }
      return r
    }).catch(e=>{loading=null;throw e})
    return loading
  }
  return {
    start(kind,valid=()=>true){
      const ticket=++revision
      pending=(async()=>{
      try{await ensure();await renderer.ensureTheme(dark())}catch{return false}
      if(ticket!==revision||!valid()||!eligible())return false
      if(Object.hasOwn(CADENCES,kind)){
        // These approved frames have dangling legs and a seat anchor. They
        // require elevated support, rather than putting feet below the ground.
        if(!world.platform?.seatable||!seated())return false
        // An in-place change to the same study keeps its running cadence.
        if(owning()&&cadence.kind===kind)return true
        cadence={kind,controller:new CADENCES[kind]({random})}
        activity.play([kind])
      }else{cadence=null;activity.play([kind])}
      return true
      })()
      return pending
    },
    settled:()=>pending,
    cancel(){revision++;cadence=null},
    // Only the world step calls this. Once another activity has taken playback,
    // the controller is discarded instead of resuming later.
    tick(dt){if(cadence&&activity.name!==cadence.kind)cadence=null;else cadence?.controller.tick(dt)},
    // Existing consumers read `snapshot()` as the reading cadence only.
    snapshot(){return cadence?.kind==='read'?owning()?.snapshot()??null:null},
    sketchSnapshot(){return cadence?.kind==='sketch'?owning()?.snapshot()??null:null},
    inspect(){return owning()?.snapshot()??null},
    putAway({stand=false}={}){
      cadence=null
      if(!world.platform?.seatable)return false
      return putAwayStudy(activity,{stand})
    },
    draw(ctx,theme){return !!renderer&&Object.hasOwn(renderer.m.animations,activity.name)&&renderer.draw(ctx,world,activity,theme)},
  }
}
