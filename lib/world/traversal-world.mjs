import { classify, makePlan, Traversal, STEP_LIMITS } from './traversal.mjs'
import { supportedPlan, supportedEligible } from './supported-traversal.mjs'

// One simulation owner, called through the same step boundary as seating/physics.
// The reference lab's world.tick monkey patch and independent demo loop are absent.
export function createTraversal(world, {enabled=false, supported=false, automaticSupported=true, ascentRate=1, contactFit=()=>false, allowed=()=>true, ignore=()=>false, limits=STEP_LIMITS, onChange=()=>{}}={}) {
  const clip = new Traversal()
  const supportedAscentRate=Number.isFinite(ascentRate)&&ascentRate>0?ascentRate:1
  const playbackRate=plan=>plan.mode==='supported'&&plan.kind==='up'?supportedAscentRate:1
  let art = null, supportedArt=null, sample = null
  const ground = () => world.platforms.find(p => p.id === 'ground')
  function planFor(kind,p,dir) {
    const floor=ground();if(!floor)return null
    if(supported&&supportedArt&&supportedEligible(p,world.scale,floor.y)) {
      const plan=supportedPlan(kind,p,dir,world.scale,floor.y,supportedArt[kind])
      return plan&&contactFit(p,plan)?plan:null
    }
    return makePlan(kind,p,dir,world.scale,floor.y,limits)
  }
  function clear(plan) {
    if(!plan)return false
    const floor = ground()
    if (!floor) return false
    const xs = [world.x,...plan.frames.map(f=>f.x),plan.end.x]
    const lo = Math.min(...xs,plan.body?.left??Infinity)-6, hi = Math.max(...xs,plan.body?.right??-Infinity)+6
    return lo >= floor.x && hi <= floor.x+floor.w && !world.obstacles.some(o =>
      o.id !== plan.id && !ignore(o) && o.x < hi && o.x+o.w > lo && o.bottom > (plan.body?.top??Math.min(floor.y,world.y))-2)
  }
  function eligible(platform) {
    const floor = ground()
    return !!(enabled && art && platform?.seatable && !ignore(platform) && floor && allowed() &&
      (classify(floor.y-platform.y,platform.w,world.scale,limits) === 'step'||
        supported&&supportedArt&&supportedEligible(platform,world.scale,floor.y)))
  }
  function canStep(platform) {
    if(!eligible(platform))return false
    const kind=world.platform?.id===platform.id?'down':'up'
    const dir=kind==='up'?(world.x<platform.x+platform.w/2?1:-1):world.facing
    return clear(planFor(kind,platform,dir))
  }
  function entryX(kind,p,dir){const plan=eligible(p)&&planFor(kind,p,dir);return plan?.mode==='supported'&&clear(plan)?plan.start.x:undefined}
  function begin(kind, platform, dir) {
    if (clip.active || !eligible(platform)) return false
    const floor = ground(), support = world.platform
    if (kind === 'up' ? support?.id !== 'ground' : support?.id !== platform.id) return false
    const plan = planFor(kind,platform,dir)
    if (!plan || !clear(plan)) return false
    if(plan.mode==='supported'&&(Math.abs(world.x-plan.start.x)>.9||Math.abs(world.y-plan.start.y)>.6))return false
    world.vx=world.vy=0;world.facing=dir;world.setState('idle')
    clip.begin(plan,world.x,world.y)
    sample=clip.tick(0);world.platform=null;onChange()
    return true
  }
  function cancel(reason='cancelled') {
    if (!clip.active) return
    clip.cancel(reason);sample=null
    // Resolve an interrupted kinematic root outside any solid at this height.
    // Never let a below-top proxy fall through a moved/removed support's face.
    const floor=ground(),blocked=x=>world.obstacles.some(p=>world.y>p.y+.01&&world.y<=p.bottom&&x>p.x-6+.001&&x<p.x+p.w+6-.001)
    if(floor&&blocked(world.x)) {
      const free=world.obstacles.flatMap(p=>[p.x-6,p.x+p.w+6]).filter(x=>x>=floor.x+6&&x<=floor.x+floor.w-6&&!blocked(x))
      if(free.length)world.x=free.sort((a,b)=>Math.abs(a-world.x)-Math.abs(b-world.x))[0]
    }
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
          const entry=entryX('up',p,dir)
          if(entry!==undefined)return automaticSupported&&Math.abs(entry-world.x)<=.9
          const gap=dir>0?p.x-world.x:world.x-p.x-p.w
          return gap>=5 && gap<=9.5
        })
        if (target) begin('up',target,dir)
      } else if (eligible(world.platform)) {
        const p=world.platform,gap=dir>0?p.x+p.w-world.x:world.x-p.x
        const entry=entryX('down',p,dir)
        if (entry!==undefined?automaticSupported&&Math.abs(entry-world.x)<=.9:gap>=0 && gap<=9.5) begin('down',p,dir)
      }
    }
    if (!clip.active) return false
    const plan=clip.active.plan, platform=world.platforms.find(p=>p.id===plan.id)
    const shape=platform&&[platform.x,platform.y,platform.w,platform.bottom,platform.art?.[5]??0,platform.kind,platform.art?.[3]]
    if (!platform || !plan.geometry.every((v,i)=>v===shape[i]) ||
      (plan.mode==='supported'&&(world.scale!==plan.scale||ground()?.y!==plan.ground))||
      !allowed() || !clear(plan) || input.jump || input.run || (dir && dir!==plan.dir)) {
      cancel('interrupted');return false
    }
    const value=clip.tick(dt*playbackRate(plan))
    world.time+=dt;world.elapsed+=dt;world.x=value.x;world.y=value.y
    world.vx=world.vy=0;world.facing=plan.dir;world.setState('idle')
    if (value.done) {
      world.platform=plan.kind==='up'?platform:ground();sample=null;onChange()
    } else {world.platform=null;sample=value}
    return true
  }
  return {
    canStep,begin,step,cancel,entryX,
    owns(platform,kind){return !!clip.active&&clip.active.plan.id===platform?.id&&(!kind||clip.active.plan.kind===kind)},
    setArt(value){art=value},
    setSupportedArt(value){supportedArt=value},
    inspectSupport(p,dir){return Object.fromEntries(['up','down'].map(kind=>{
      const plan=p&&supportedArt&&ground()&&supportedPlan(kind,p,dir,world.scale,ground().y,supportedArt[kind])
      if(!plan)return [kind,{eligible:false}]
      const contactValid=contactFit(p,plan)
      return [kind,{eligible:contactValid&&clear(plan),calibration:plan.calibration,origin:plan.origin,start:plan.start,end:plan.end}]
    }))},
    get active(){return !!clip.active},
    snapshot(){return {active:!!clip.active,kind:clip.active?.plan.kind,mode:clip.active?.plan.mode,rate:clip.active?playbackRate(clip.active.plan):1,origin:clip.active?.plan.origin,calibration:clip.active?.plan.calibration,frame:sample?.frame,contact:sample?.contact,
      completed:clip.completed,status:clip.status}},
    draw(ctx,dark=false){
      if (!sample || !art) return false
      const plan=sample.plan,renderArt=plan.mode==='supported'?supportedArt[plan.kind]:art
      const f=renderArt.manifest.frames[sample.frame],origin=plan.origin??world
      ctx.save();ctx.translate(origin.x,origin.y);ctx.scale(world.facing*world.scale,world.scale)
      ctx.drawImage(renderArt.images[dark?1:0],f.x,f.y,f.w,f.h,-f.anchor.x,-f.anchor.y,f.w,f.h);ctx.restore()
      return true
    },
  }
}

export async function traversalAssets(root,assets,pack='traversal',dark=false) {
  const manifest=await assets.manifest(root+pack+'/manifest.json'),images=[null,null]
  const art=assets.own({manifest,images,async ensureTheme(value){
    const index=value?1:0,image=await assets.image(root+pack+'/'+(value?'atlas-dark.png':'atlas.png'))
    assets.live();art.images[index]=image
  }})
  try{await art.ensureTheme(dark);return art}catch(error){assets.release(art);throw error}
}
