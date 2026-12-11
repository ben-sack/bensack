import {atlasRenderer} from './assets.mjs'
import {ReadingCadence} from './reading-cadence.mjs'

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
export function createQuietActivities({assets,Renderer,activity,world,dog,dark=()=>false,eligible=()=>true,seated=()=>false,lightOnly=true,random=Math.random}){
  let renderer=null,loading=null,pending=null,revision=0,reader=null
  async function ensure(){
    if(!loading)loading=readingRenderer({assets,Renderer,dark:dark(),lightOnly}).then(r=>{
      renderer=r;Object.assign(activity.m.animations,r.m.animations)
      const selection=r.selection?.bind(r)
      r.selection=(w,a)=>a.name==='read'&&reader?{name:'read',id:reader.frame,frame:r.m.frames[reader.frame],index:0,offsetY:0}:selection?.(w,a)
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
      if(['read','sketch'].includes(kind)){
        // These approved frames have dangling legs and a seat anchor. They
        // require elevated support, rather than putting feet below the ground.
        if(!world.platform?.seatable||!seated())return false
        reader=kind==='read'?new ReadingCadence({random}):null
        activity.play([kind])
      }else activity.play([kind])
      return true
      })()
      return pending
    },
    settled:()=>pending,
    cancel(){revision++;reader=null},
    tick(dt){if(activity.name==='read')reader?.tick(dt)},
    snapshot(){return activity.name==='read'?reader?.snapshot():null},
    putAway({stand=false}={}){
      reader=null
      if(!world.platform?.seatable)return false
      return putAwayStudy(activity,{stand})
    },
    draw(ctx,theme){return !!renderer&&Object.hasOwn(renderer.m.animations,activity.name)&&renderer.draw(ctx,world,activity,theme)},
  }
}
