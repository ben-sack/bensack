// Lazy, lab-only adapter for Home's forest. Time, drawing and motion all
// belong to the coast view. The car stays on the front sheet for the change.
import { EnvironmentTransition, SCENE_TRANSITION_DURATION, TRANSITION_GROUPS } from '../world/environment-transition.mjs'
import { composeScenery } from '../world/composition.mjs'
import { imageMapRenderer } from '../world/assets.mjs'
import installNature from '../world/vendor/nature.mjs'
import { PX_PER_M } from '../between-worlds/world.mjs'
import { alpineBoulder, alpineX, brakeTime, pickupX } from './coast-home.mjs'
import { between, blend, ease } from './coast-route.mjs'

const lead = .9
export const forestTime = lead+SCENE_TRANSITION_DURATION
const ppm = PX_PER_M*.5
const turn = 2*Math.PI*23*.5 // One complete rotation of the departure wheel in CSS px.

// Integrate one side-on roll. The lens follows the chassis partway, so a
// phone gets the same tyre travel even with little room in front of the car.
export function forestAt(width,take,time) {
  const base = alpineX(width)
  const stop = take?.stop ?? 0
  const anchor = take ? pickupX(width,stop,true) : base
  const parked = anchor+stop
  const landing = Math.min(width*.49,parked)
  const seconds = take ? time-take.start : -1
  const u = Math.max(0,Math.min(1,seconds/forestTime))
  const roll = ease(u)
  const length = turn*Math.ceil((parked-landing+Math.min(width*.38,230))/turn)
  const distance = length*roll/ppm
  const speed = length*6*u*(1-u)/(ppm*forestTime)
  const ax = u>0 && u<1 ? length*6*(1-2*u)/(ppm*forestTime**2) : 0
  const pan = (anchor-base)*between(time,0,brakeTime)+(length+landing-parked)*roll
  return {pan,base:base+pan,landing,x:blend(parked,landing,roll),
    progress:(seconds-lead)/SCENE_TRANSITION_DURATION, distance, speed, ax}
}

export async function loadForest(registry,assets,ambient,art,root) {
  installNature(registry)
  const { NatureRenderer,SCENES } = registry.SpriteNature
  const original = SCENES.alpine, sky = ambient.scenes.alpine
  const manifest = await assets.manifest(root+'nature/manifest.json')
  const urls = Object.fromEntries(Object.values(manifest.assets).map(a=>[a.light,root+'nature/'+a.light]))
  const nature = imageMapRenderer(NatureRenderer,manifest,urls,assets)
  // Like Home, draw at the actual viewport extent, outside the vendor's
  // fixed 900 px bitmap cache. AmbientRenderer owns the wind-driven layers.
  nature.draw = (g,name,theme,layers)=>{
    if (layers.ridge) for (const [asset,...args] of SCENES[name].ridge)
      nature.drawAsset(g,asset,theme,...args)
  }
  art.nature = nature
  await Promise.all([
    nature.ensure(['mountains','hills','rocks','boulder'],'light'),
    art.ensure([...sky.clouds.map(c=>c.name),'pine-tall','pine-short','pine-pair','shrub',
      'grass-mirror','bird-flap','bird-glide'],'light'),
  ])
  assets.live()
  const change = new EnvironmentTransition()
  const start = ambient.snapshot('alpine')
  let lastView, rock
  function paint(g,view,leg,drift,beach) {
    if (view!==lastView) {
      SCENES.alpine = composeScenery(original,'alpine',view)
      rock = alpineBoulder(alpineX(view.width)-view.x,490,view.width>=640 && view.height>=520)
      lastView = view
    }
    for (const [i,c] of sky.clouds.entries()) c.x = drift(start.clouds[i].x,c.rate*ambient.wind,100)-view.x
    for (const [i,b] of sky.birds.entries()) b.x = drift(start.birds[i].x,b.speed*b.direction,40)-view.x
    function layer(ctx,name,group) {
      ctx.save()
      if (name==='coastal') {
        ctx.translate(-view.x,-view.y)
        beach(ctx,group)
      } else {
        const depth = group==='ridge' ? .16 : group==='trees' ? .67 : group==='sky'||group==='birds' ? 0 : 1
        ctx.translate(leg.pan*depth,0)
        if (group==='props') nature.obstacle(ctx,rock,'light')
        else art.draw(ctx,ambient,name,'light',{[group]:true})
      }
      ctx.restore()
    }
    const floor = view.y+490
    const band = (y,h)=>({x:0,w:view.width,y,h})
    function boundsFor(name,group) {
      if (group==='far') return band(floor-205,215)
      if (group==='waves') return band(floor-180,185)
      if (group==='shore') return band(floor-100,150)
      if (group==='sky') return band(view.y+20,135)
      if (group==='birds') return band(view.y+46,134)
      if (group==='props'||group==='ground') return band(floor-90,130)
      if (name==='coastal') return null
      const props = SCENES.alpine[group]
      const top = Math.min(...props.map(a=>a[2]-a[3]))-32
      return band(view.y+top,Math.max(...props.map(a=>a[2]))+32-top)
    }
    g.save()
    g.translate(view.x,view.y)
    change.render(g,{view,from:'alpine',to:'coastal',progress:leg.progress,
      direction:-1,paintGroup:layer,boundsFor,
      paintNative(ctx,name) {
        for (const group of TRANSITION_GROUPS[name]) layer(ctx,name,group)
      }})
    g.restore()
  }
  return {paint,at:forestAt,duration:forestTime,dispose:()=>change.dispose()}
}
