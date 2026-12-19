import { coastalScene, coastalObjects, coastalClouds, logGeometry } from './coastal.mjs'

// Keep the retired scene in v1 data so existing custom layouts are not lost.
export const SCENES = ['meadow','alpine','coastal']
export const ACTIVE_SCENES = ['alpine','coastal']
export const DEFAULT_SCENE = 'coastal'
// The highest saved cloud bottom (world units): any viewport's top is clamped at runtime.
export const SKY_TOP = -1200
export const COASTAL_DEFAULT_KEY = 'sack.world-preview.coastal-default.v1'
export function needsCoastalDefault(storage) {
  try { return storage?.getItem(COASTAL_DEFAULT_KEY) !== '1' } catch { return true }
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const number=(v,a,b)=>{
  if(typeof v!=='number'||!Number.isFinite(v))throw Error('Invalid number')
  return clamp(v,a,b)
}

// Extend the existing v1 format at the adapter boundary. The approved v0.12
// module remains unchanged; old two-environment saves still pass validation.
export function createSceneEditor(base, coastalManifest) {
  const names={...base.names,ground:[...base.names.ground,'coast-grass'],rocks:[...base.names.rocks,'driftwood']}
  function validate(data) {
    if(!data||data.version!==1||!data.scenes)throw Error('Unsupported scene format')
    const out={version:1,scenes:{},settings:{}}
    for(const scene of SCENES){
      const s=data.scenes[scene]||(scene==='coastal'?{
        ...base.clone(coastalScene),rocks:base.clone(coastalObjects),
        clouds:coastalClouds.map(([name,x,y,h])=>({name,x,y,h,weather:{type:'none',intensity:.55}})),
        birds:[{x:340,y:91,direction:1},{x:735,y:135,direction:-1}],
      }:null)
      if(!s)throw Error('Missing '+scene)
      const dest={}
      for(const [layer,allowed] of Object.entries(names)){
        if(!Array.isArray(s[layer])||s[layer].length>30)throw Error('Invalid '+layer)
        dest[layer]=s[layer].map(a=>{
          if(!Array.isArray(a)||!allowed.includes(a[0]))throw Error('Unknown asset')
          const rock=layer==='rocks', y=number(a[2],60,490)
          return [a[0],number(a[1],rock?65:0,rock?835:900),
            rock&&a[0]==='boulder'?490:y,
            number(a[3],rock?18:8,rock?55:260),number(a[4],.1,1),a[5]?1:0]
        })
      }
      // Reuse the original bounds and weather validation for sky actors/settings.
      const surrogate={...dest,ground:[],rocks:[],clouds:s.clouds,birds:s.birds}
      const checked=base.validate({version:1,scenes:{meadow:surrogate,alpine:surrogate},settings:data.settings})
      // World play may keep a cloud above the world's top (behind the Home
      // copy). The v0.12 check clamps that to the cloud's height; keep the
      // visitor's placement within the full-viewport sky instead.
      dest.clouds=checked.scenes.meadow.clouds.map((c,index)=>{
        const y=s.clouds[index]?.y,high=typeof y==='number'&&Number.isFinite(y)&&y<c.y?{y:Math.max(SKY_TOP,y)}:null
        return {...c,...high,...(s.clouds[index]?.mirror?{mirror:true}:{})}
      })
      dest.birds=checked.scenes.meadow.birds
      out.scenes[scene]=dest;out.settings=checked.settings
    }
    out.settings.scene=ACTIVE_SCENES.includes(data.settings?.scene)?data.settings.scene:data.settings?.scene==='meadow'?'alpine':DEFAULT_SCENE
    return out
  }
  return {...base,names,validate,rockGeometry:rocks=>rocks.map((a,i)=>{
    if(a[0]==='driftwood')return logGeometry(a,i,coastalManifest.driftwood)
    const geometry=base.rockGeometry([a])[0]
    return {...geometry,id:'natural-rock-'+i,kind:'boulder',art:a,
      ...(a[5]?{seatX:geometry.x+geometry.w*.44}:{})}
  })}
}
