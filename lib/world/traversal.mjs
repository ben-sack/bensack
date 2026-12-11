// v0.25 pure planner and fixed-step sampler; supplied poses and foot anchors.
// Limits are in atlas units (scale .5 means >6 to <=12 CSS px, width >=17).
export const FOOT = {
  stepStart:[153,211], stepUp1:[132,211], stepUp2:[166,201],
  stepDown1:[132,212], stepDown2:[148,212], stepDown3:[149,212], stepDown4:[143,212], stepEnd:[153,211],
}
export const STEP_LIMITS = Object.freeze({minHeight:12,maxHeight:24,minWidth:34})
const smooth = t => t*t*(3-2*t)

export function classify(height,width,scale=.5,limits=STEP_LIMITS) {
  return height<=limits.minHeight*scale ? 'walk'
    : height<=limits.maxHeight*scale && width>=limits.minWidth*scale ? 'step' : 'hop'
}

export function makePlan(kind,p,dir,scale=.5,ground=490,limits=STEP_LIMITS) {
  if (!['up','down'].includes(kind) || ![-1,1].includes(dir) || classify(ground-p.y,p.w,scale,limits)!=='step') return null
  const edge=kind==='up' ? (dir>0?p.x:p.x+p.w) : (dir>0?p.x+p.w:p.x)
  const plant=kind==='up' ? edge+dir*Math.min(p.w-3,9) : edge+dir*10
  const frames=[]
  const add=(frame,footX,footY,duration,foot)=>{
    const [fx,fy]=FOOT[frame]
    frames.push({frame,x:footX-dir*(fx-144)*scale,y:footY-(fy-210)*scale,duration,contact:{x:footX,y:footY,foot}})
  }
  if (kind==='up') {
    add('stepStart',edge-dir*4,ground,.10,'ground')
    add('stepUp1',edge-dir*12,ground,.20,'rear')
    add('stepUp2',plant,p.y,.21,'lead')
    add('stepDown3',plant,p.y,.20,'lead')
    add('stepEnd',plant,p.y,.13,'top')
  } else {
    add('stepStart',edge-dir*5,p.y,.10,'top')
    add('stepDown1',edge-dir*12,p.y,.20,'rear')
    add('stepDown2',plant,ground,.20,'lead')
    add('stepDown3',plant,ground,.15,'lead')
    add('stepDown4',plant,ground,.14,'lead')
    add('stepEnd',plant,ground,.13,'ground')
  }
  const end=frames.at(-1)
  return {kind,id:p.id,dir,edge,frames,end:{x:end.x,y:kind==='up'?p.y:ground},height:ground-p.y,
    geometry:[p.x,p.y,p.w],duration:frames.reduce((n,f)=>n+f.duration,0)}
}

export class Traversal {
  constructor() {this.active=null;this.status='ready';this.completed=0;this.events=[]}
  log(event) {this.events.push(event);if(this.events.length>18)this.events.shift()}
  begin(plan,x,y) {
    if (!plan || this.active) return false
    this.active={plan,index:0,age:0,from:{x,y},sample:null}
    this.status=(plan.mode==='supported'?'supported ':'step ')+plan.kind;this.log(this.status)
    return true
  }
  tick(dt) {
    const a=this.active
    if (!a) return null
    a.age+=dt
    let frame=a.plan.frames[a.index]
    while (a.age+1e-9>=frame.duration) {
      a.age-=frame.duration;a.from={x:frame.x,y:frame.y};a.index++
      if (a.index===a.plan.frames.length) {
        const result={...a.plan.end,done:true,plan:a.plan}
        this.active=null;this.completed++;this.status='complete';this.log('complete '+a.plan.kind)
        return result
      }
      frame=a.plan.frames[a.index]
    }
    const t=smooth(Math.min(1,a.age/Math.min(.065,frame.duration*.4)))
    return a.sample={x:a.from.x+(frame.x-a.from.x)*t,y:a.from.y+(frame.y-a.from.y)*t,
      frame:frame.frame,contact:frame.contact,settled:t>=1,done:false,plan:a.plan}
  }
  cancel(reason='cancelled') {this.active=null;this.status=reason;this.log(reason)}
}
