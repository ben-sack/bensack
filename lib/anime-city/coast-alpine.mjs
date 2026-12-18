// Lazy, lab-only adapter for Home's forest. Time, drawing and motion all
// belong to the coast view. The car stays on the front sheet for the change.
import { EnvironmentTransition, SCENE_TRANSITION_DURATION, TRANSITION_GROUPS } from '../world/environment-transition.mjs'
import { composeScenery } from '../world/composition.mjs'
import { imageMapRenderer } from '../world/assets.mjs'
import installNature from '../world/vendor/nature.mjs'
import { alpineBoulder, alpineX, brakeTime, pickupX } from './coast-home.mjs'
import { between, blend, coastAt, swap } from './coast-route.mjs'

export const forestTime = .9+SCENE_TRANSITION_DURATION
const edgeDistance = coastAt(0,forestTime).distance
const slideDistance = coastAt(swap,forestTime).distance
const band = 180

// The lens follows only part of the travel. Keep the car crossing the
// frame until the skid, even on a phone. Move the scenery by odometer,
// so a pause or a backwards seek cannot change the alignment.
export function forestAt(width,take,time,distance,live=null) {
  const base = live?.base(width) ?? alpineX(width)
  const stop = take?.stop ?? 0
  const anchor = take ? pickupX(width,stop,true,base) : base
  const pan = (anchor-base)*between(time,0,brakeTime)
  const u = Math.min(1,distance/slideDistance)
  const target = width/2+Math.min(.165*width,Math.max(0,width/2-126))
  const x = blend(anchor-stop,target,u*(1.46-.46*u))
  const remaining = Math.max(0,slideDistance-distance)
  return {pan,base:base+pan,x,target,progress:Math.min(1,distance/edgeDistance),remaining}
}

// Move one strip of Home's graphite coverage across the artwork. The
// original assets outside the feather are drawn at native resolution.
// Bake the texture once, so the pencil grain travels with the tree line.
function makeSeam() {
  const change = new EnvironmentTransition()
  const height = 510
  change.resize({width:band,height})
  change.coverage('ridge',.57,{x:0,y:0,w:band,h:height},true,1)
  const mask = change.mask.getContext('2d')
  function fade(a,b,mode) {
    const gradient = mask.createLinearGradient(a,0,b,0)
    gradient.addColorStop(0,'black')
    gradient.addColorStop(1,'transparent')
    mask.globalCompositeOperation = mode
    mask.fillStyle = gradient
    mask.fillRect(0,0,band,height)
  }
  fade(0,band*.78,'source-over')
  fade(band*.22,band,'destination-in')
  const scratch = change.surface.getContext('2d')
  function paint(g,view,left,incoming,draw) {
    const x = Math.round(left), w = view.width, top = Math.round(view.y+540-height)
    // One uninterrupted draw outside the strip.
    g.save()
    g.beginPath()
    if (incoming) g.rect(x+band,0,w-x-band,view.height)
    else g.rect(0,0,x,view.height)
    g.clip()
    draw(g)
    g.restore()
    scratch.setTransform(1,0,0,1,0,0)
    scratch.clearRect(0,0,band,height)
    scratch.save()
    scratch.translate(-x,-top)
    draw(scratch)
    scratch.restore()
    scratch.globalCompositeOperation = incoming ? 'destination-out' : 'destination-in'
    scratch.drawImage(change.mask,0,0)
    scratch.globalCompositeOperation = 'source-over'
    g.drawImage(change.surface,x,top)
  }
  return {paint,dispose:()=>change.dispose()}
}

// `live`: Home's composed alpine scenery and the hand-over anchor.
export async function loadForest(registry,assets,ambient,art,root,live=null) {
  installNature(registry)
  const { NatureRenderer,SCENES } = registry.SpriteNature
  const original = SCENES.alpine, sky = ambient.scenes.alpine
  const manifest = await assets.manifest(root+'nature/manifest.json')
  const urls = Object.fromEntries(Object.values(manifest.assets).map(a=>[a.light,root+'nature/'+a.light]))
  const nature = imageMapRenderer(NatureRenderer,manifest,urls,assets)
  // Like Home, draw at the actual viewport extent, outside the vendor's
  // fixed 900 px bitmap cache. AmbientRenderer owns the wind-driven layers.
  let scroll = 0
  nature.draw = (g,name,theme,layers)=>{
    if (layers.ridge) for (const [asset,x,...args] of SCENES[name].ridge)
      nature.drawAsset(g,asset,theme,x-scroll*(asset==='mountains' ? .19 : .42),...args)
  }
  art.nature = nature
  await Promise.all([
    nature.ensure(['mountains','hills','rocks','boulder'],'light'),
    art.ensure([...sky.clouds.map(c=>c.name),'pine-tall','pine-short','pine-pair','shrub',
      'grass-mirror','bird-flap','bird-glide'],'light'),
  ])
  assets.live()
  const seam = makeSeam()
  let start = ambient.snapshot('alpine')
  let lastView, rock, trees, sky0 = null
  function paint(g,view,leg,drift,beach) {
    // Home's live sky (filled at the hand-over): the same clouds, already
    // in world coordinates.
    if (live && sky0!==live.clouds) {
      sky0 = live.clouds
      sky.clouds = live.clouds.map(c=>({...c}))
      if (live.birds) sky.birds = live.birds.map(b=>({...b}))
      start = ambient.snapshot('alpine')
    }
    if (view!==lastView) {
      SCENES.alpine = composeScenery(original,'alpine',view)
      if (live) SCENES.alpine.ground = live.ground.map(a=>[...a])
      trees = SCENES.alpine.trees.map(t=>t[1])
      // Home paints each boulder at its own size: 1.8 h wide, h tall.
      rock = live ? live.rocks.filter(r=>r[0]==='boulder').map(([,x,y,h])=>({x:x-.9*h,w:1.8*h,y:y-h,bottom:y})) :
        [alpineBoulder(alpineX(view.width)-view.x,490,view.width>=640 && view.height>=520)]
      lastView = view
    }
    const p = leg.progress, width = view.width
    const travel = (width+band)*p, left = width-travel
    scroll = travel-leg.pan
    // Give the tall pines and foreground the full camera offset. Recessed
    // pines fall behind them. Hills and mountains have their own horizons.
    for (const [i,t] of SCENES.alpine.trees.entries())
      t[1] = trees[i]-scroll*(t[2]===490 ? 1 : .74)
    for (const [i,c] of sky.clouds.entries()) c.x = drift(start.clouds[i].x,c.rate*ambient.wind,100,!!live)-view.x-scroll*.08
    for (const [i,b] of sky.birds.entries()) b.x = drift(start.birds[i].x,b.speed*b.direction,40,!!live)-view.x-scroll*.12
    function forest(ctx) {
      ctx.save()
      ctx.translate(view.x,view.y)
      for (const group of TRANSITION_GROUPS.alpine) {
        if (group==='ground') ctx.translate(-scroll,0)
        if (group==='props') for (const r of rock) nature.obstacle(ctx,r,'light')
        else art.draw(ctx,ambient,'alpine','light',{[group]:true})
      }
      ctx.restore()
    }
    if (!p) { forest(g); return }
    seam.paint(g,view,left,false,forest)
    // Dune grass and the waterline arrive together. Breakers follow
    // through their own trailing edge, catching up before the slide.
    const lag = Math.min(68,width*.12)*4*p*(1-p)
    const incoming = (ctx,group)=>{
      ctx.save()
      const depth = group==='far' ? .27 : group==='waves' ? .5 : group==='shore' ? .84 : 0
      // Ease the far water onto its fixed horizon. Grass and rocks
      // continue streaming past until the lens swings into perspective.
      ctx.translate(width*depth*Math.max(0,left/width)**1.65,0)
      beach(ctx,group)
      ctx.restore()
    }
    seam.paint(g,view,left,true,ctx=>{
      for (const group of TRANSITION_GROUPS.coastal)
        if (group!=='waves' && group!=='trees') incoming(ctx,group)
    })
    seam.paint(g,view,left+lag,true,ctx=>incoming(ctx,'waves'))
  }
  return {paint,at:(...args)=>forestAt(...args,live),duration:forestTime,dispose:seam.dispose}
}
