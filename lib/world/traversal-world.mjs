import { classify, makePlan, Traversal, STEP_LIMITS } from './traversal.mjs'

// One simulation owner, called through the same step boundary as seating/physics.
// The reference lab's world.tick monkey patch and independent demo loop are absent.
export function createTraversal(world, {enabled=false, allowed=()=>true, limits=STEP_LIMITS, onChange=()=>{}}={}) {
  const clip = new Traversal()
  let art = null, sample = null
  const ground = () => world.platforms.find(p => p.id === 'ground')
  function clear(plan) {
    const floor = ground()
    if (!floor) return false
    const xs = [world.x,...plan.frames.map(f=>f.x),plan.end.x]
    const lo = Math.min(...xs)-6, hi = Math.max(...xs)+6
    return lo >= floor.x && hi <= floor.x+floor.w && !world.obstacles.some(o =>
      o.id !== plan.id && o.x < hi && o.x+o.w > lo && o.bottom > Math.min(floor.y,world.y)-2)
  }
  function eligible(platform) {
    const floor = ground()
    return !!(enabled && art && platform?.seatable && floor && allowed() &&
      classify(floor.y-platform.y,platform.w,world.scale,limits) === 'step')
  }
  function canStep(platform) {
    if(!eligible(platform))return false
    const kind=world.platform?.id===platform.id?'down':'up'
    const dir=kind==='up'?(world.x<platform.x+platform.w/2?1:-1):world.facing
    return clear(makePlan(kind,platform,dir,world.scale,ground().y,limits))
  }
  function begin(kind, platform, dir) {
    if (clip.active || !eligible(platform)) return false
    const floor = ground(), support = world.platform
    if (kind === 'up' ? support?.id !== 'ground' : support?.id !== platform.id) return false
    const plan = makePlan(kind,platform,dir,world.scale,floor.y,limits)
    if (!plan || !clear(plan)) return false
    world.vx=world.vy=0;world.facing=dir;world.setState('idle')
    clip.begin(plan,world.x,world.y)
    sample=clip.tick(0);world.platform=null;onChange()
    return true
  }
  function cancel(reason='cancelled') {
    if (!clip.active) return
    clip.cancel(reason);sample=null
    const support=world.platforms.filter(p => world.x>=p.x && world.x<=p.x+p.w && p.y>=world.y-1)
      .sort((a,b)=>a.y-b.y)[0]
    world.vx=world.vy=0
    if (support && Math.abs(support.y-world.y)<=1) {
      world.platform=support;world.y=support.y;world.setState('idle')
    } else {world.platform=null;world.fallOrigin='edge';world.setState('fall')}
    onChange()
  }
  function step(dt,input={}) {
    const dir=(input.right?1:0)-(input.left?1:0)
    if (!clip.active && dir && !input.jump && !input.run && ['idle','walk'].includes(world.state)) {
      if (world.platform?.id === 'ground') {
        const target=world.platforms.filter(p=>canStep(p)).find(p=>{
          const gap=dir>0?p.x-world.x:world.x-p.x-p.w
          return gap>=5 && gap<=9.5
        })
        if (target) begin('up',target,dir)
      } else if (eligible(world.platform)) {
        const p=world.platform,gap=dir>0?p.x+p.w-world.x:world.x-p.x
        if (gap>=0 && gap<=9.5) begin('down',p,dir)
      }
    }
    if (!clip.active) return false
    const plan=clip.active.plan, platform=world.platforms.find(p=>p.id===plan.id)
    if (!platform || ![platform.x,platform.y,platform.w].every((v,i)=>v===plan.geometry[i]) ||
      !allowed() || !clear(plan) || input.jump || input.run || (dir && dir!==plan.dir)) {
      cancel('interrupted');return false
    }
    const value=clip.tick(dt)
    world.time+=dt;world.elapsed+=dt;world.x=value.x;world.y=value.y
    world.vx=world.vy=0;world.facing=plan.dir;world.setState('idle')
    if (value.done) {
      world.platform=plan.kind==='up'?platform:ground();sample=null;onChange()
    } else {world.platform=null;sample=value}
    return true
  }
  return {
    canStep,begin,step,cancel,
    setArt(value){art=value},
    get active(){return !!clip.active},
    snapshot(){return {active:!!clip.active,kind:clip.active?.plan.kind,frame:sample?.frame,contact:sample?.contact,
      completed:clip.completed,status:clip.status}},
    draw(ctx,dark=false){
      if (!sample || !art) return false
      const f=art.manifest.frames[sample.frame]
      ctx.save();ctx.translate(world.x,world.y);ctx.scale(world.facing*world.scale,world.scale)
      ctx.drawImage(art.images[dark?1:0],f.x,f.y,f.w,f.h,-f.anchor.x,-f.anchor.y,f.w,f.h);ctx.restore()
      return true
    },
  }
}

export async function traversalAssets(root,signal) {
  const response=await fetch(root+'traversal/manifest.json',{signal})
  if (!response.ok) throw Error('Unable to load stepping artwork')
  const manifest=await response.json()
  const images=['atlas.png','atlas-dark.png'].map(file=>{const image=new Image();image.src=root+'traversal/'+file;return image})
  await Promise.all(images.map(image=>image.decode()))
  return {manifest,images}
}
