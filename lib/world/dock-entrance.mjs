import { behaviorModules } from './behavior-world.mjs'

// Production petReach meets Andy's front chest at 28 CSS px. The lab's
// 36px spacing was calibrated to different illustrative pet artwork.
export const DOCK_WELCOME = Object.freeze({speed:48,foregroundScale:1.15,reach:1.7,contact:28,readinessTimeout:4,stableTime:.25})
export const DOCK_CLIMB = Object.freeze([
  ['gripReveal','grip0',.25],['grip','grip0',.22],['peek','climbA',.55],
  ['pull','climbB',.24],['hoist','climbC',.26],['recover','climbD',.32],
  ['climbEndpoint','climbStand',.28],['dockSettle','stand',.45],
])
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y
export const clearGround=(x,world,view,pad=8)=>Number.isFinite(x)&&x>=view.minX+pad&&x<=view.maxX-pad&&
  !world.obstacles.some(o=>x>o.x-pad&&x<o.x+o.w+pad)

// Screen-space certification only. The dock never enters collision geometry.
// The physics actor has a 6px collision radius. Two additional pixels keep
// real ground support clear without confusing background artwork with walls.
export function petGroundTarget({dog,world,view,obstacles=world.obstacles,safeAt=()=>true},from=world.x){
  if(!dog?.enabled||dog.shelter||dog.hop)return null
  const ground=world.platforms.find(p=>p.id==='ground')
  if(!ground||Math.abs(dog.y-ground.y)>1)return null
  return [-1,1].map(side=>dog.x+side*DOCK_WELCOME.contact)
    .filter(x=>clearGround(x,{obstacles},view)&&safeAt(x,ground.y))
    .sort((a,b)=>Math.abs(a-from)-Math.abs(b-from))[0]??null
}

export function planDockEntrance({dock,view,world,dog,avoid=[],direction,safeAt=()=>true,obstacles=world.obstacles}) {
  const reject=reason=>({ok:false,reason})
  const ground=world.platforms.find(p=>p.id==='ground')
  if(!ground||!dock||![dock.x,dock.y,dock.w,dock.h].every(Number.isFinite)||dock.w<100||dock.h<24||dock.visible===false)return reject('dock unavailable')
  if(dock.y<0||dock.y+dock.h>view.height+2||dock.x<0||dock.x+dock.w>view.width)return reject('dock outside canvas')
  const gy=view.screen(0,ground.y).y,gap=dock.y-gy
  if(gap<6||gap>90)return reject('foreground gap outside safe range (6–90 CSS px)')
  const candidates=[],center=dock.x+dock.w/2
  for(const dir of direction?[direction]:[-1,1])for(const offset of [35,0,55]){
    const sx=center-dir*offset,sy=dock.y
    if(sx<dock.x+dock.h/2+20||sx>dock.x+dock.w-dock.h/2-20)continue
    const preferred=Math.max(48,gap*DOCK_WELCOME.reach),startWorld=view.world(sx,sy).x
    const target=petGroundTarget({dog,world,view,obstacles,safeAt},startWorld)
    const nearDog=target===null?null:view.screen(target,ground.y).x
    const ends=[...(nearDog===null?[]:[{x:nearDog,direct:true}]),
      ...[1,.8,1.2,.6].map(f=>({x:sx+dir*preferred*f,direct:false}))]
    for(const end of ends){
      const reach=(end.x-sx)*dir
      if(reach<28||reach>Math.max(180,gap*2.2))continue
      const ex=view.world(end.x,gy).x
      if(!clearGround(ex,{obstacles},view)||!safeAt(ex,ground.y))continue
      let clear=true
      const length=Math.hypot(end.x-sx,gap),steps=Math.ceil(length/4)
      for(let i=0;i<=steps&&clear;i++){
        const p=i/steps,m=DOCK_WELCOME.foregroundScale+(1-DOCK_WELCOME.foregroundScale)*p
        const x=sx+(end.x-sx)*p,y=sy-gap*p,box={x:x-22*m,y:y-58*m,w:44*m,h:58*m}
        if(!safeAt(view.world(x,y).x,ground.y))clear=false
        if(box.x<8||box.x+box.w>view.width-8||box.y<8||avoid.some(r=>overlap(box,r)))clear=false
        // Driftwood is already a background prop in approved ground passages.
        // Its branches must not veto a foreground visual plane. Real landing
        // support still uses the complete collider list above.
        if(obstacles.some(o=>{if(o.kind==='driftwood')return false;const b=o.visualBounds??{x:o.x,y:o.y,w:o.w,h:o.bottom-o.y};const q=view.screen(b.x,b.y);return overlap(box,{...b,x:q.x-5,y:q.y-4,w:b.w+10,h:b.h+8})}))clear=false
      }
      if(!clear)continue
      const petTarget=petGroundTarget({dog,world,view,obstacles,safeAt},ex)
      const approach=petTarget===null?0:Math.abs(petTarget-ex)
      candidates.push({ok:true,start:{x:sx,y:sy},end:{x:end.x,y:gy},ground:{x:ex,y:ground.y},dir,gap,length,duration:length/DOCK_WELCOME.speed,
        pet:petTarget!==null,petTarget,dogX:dog?.x,dock:{...dock},
        score:(petTarget===null?2000:0)+approach+Math.abs(reach-preferred)*.15+Math.abs(offset-35)*.25})
    }
  }
  return candidates.sort((a,b)=>a.score-b.score)[0]??reject('no clear dock-to-ground corridor')
}

export function sampleDockPath(plan,elapsed,scale,walk) {
  if(!plan||!Number.isFinite(plan.length)||plan.length<=0||!Number.isFinite(plan.duration)||plan.duration<=0||!Number.isFinite(elapsed)||!Number.isFinite(scale)||scale<=0)return null
  const p=clamp(elapsed/plan.duration,0,1),f=DOCK_WELCOME.foregroundScale,d=1-f
  const distance=Math.abs(d)<1e-8?plan.length*p:plan.length*Math.log1p(d*p/f)/d
  return {x:plan.start.x+(plan.end.x-plan.start.x)*p,y:plan.start.y+(plan.end.y-plan.start.y)*p,
    scale:scale*(f+d*p),multiplier:f+d*p,distance,p,
    frame:p===1?'stand':walk.frames[Math.floor(distance/(walk.stride*scale)*walk.frames.length+1e-8)%walk.frames.length]}
}

// One presentation owner, stepped exclusively by the existing world scheduler.
// `canBegin` lets the Home welcome sequence the unchanged climb after Andy settles.
// `planDog` (short welcome only) plans the landing against where Andy is going.
export function createDockEntrance({world,activity,dog,graphite,loadExpression,measure,context,step,approach,onPhase=()=>{},claim=()=>true,canBegin=()=>true,planDog=()=>dog}) {
  let phase='waitingForDock',age=0,total=0,plan=null,pose=null,expression=null,pack=null,revision=0,loading=false,allowed=false
  let previousDock=null,stable=0,measureWait=0,reason='',petReason='not evaluated',handoffs=0,petRequested=false,dogTurnTarget=null
  const history=[]
  function setPhase(next){phase=next;age=0;history.push({phase:next,t:total});if(history.length>24)history.shift();onPhase(next)}
  const active=()=>phase!=='autonomous'
  const foreground=()=>active()&&!['groundApproach','groundSettle','groundedPet'].includes(phase)
  function ground(){
    const c=context(),g=world.platforms.find(p=>p.id==='ground');if(!g)return
    const target=plan?.ground.x??world.x,geometry={obstacles:c.obstacles??world.obstacles}
    const x=clearGround(target,geometry,c.view)?target:Array.from({length:101},(_,i)=>c.view.minX+22+(c.view.maxX-c.view.minX-44)*i/100)
      .filter(x=>clearGround(x,geometry,c.view)).sort((a,b)=>Math.abs(a-target)-Math.abs(b-target))[0]
    // If an edited scene fills all ground, retain normal collision recovery.
    if(x===undefined){world.platform=null;world.vx=world.vy=0;world.setState('fall');return}
    world.x=x;world.y=g.y;world.platform=g;world.vx=world.vy=0;world.distance=0;world.elapsed=0;world.setState('idle')
    if(plan)world.facing=plan.dir
  }
  function finish(why='completed') {
    if(!active())return
    revision++;reason=why;loading=false;expression?.cancel(why)
    if(foreground())ground()
    if(petRequested&&activity.name==='petDog')activity.request('wake',world,dog)
    approach?.cancel();pose=null;handoffs++;setPhase('autonomous')
  }
  function petEligibility(){
    if(!plan?.pet)return 'Andy not on the certified corridor'
    if(!dog.enabled||dog.shelter||dog.hop||dog.petTime>0)return 'Andy unavailable or protected'
    if(Math.abs(dog.y-world.y)>1)return 'Andy left the ground'
    if(!['idle','wag'].includes(dog.state))return 'Andy has not completed recovery'
    if(dog.facing!==-Math.sign(dog.x-world.x))return 'Andy is facing away from contact'
    if(Math.abs(Math.abs(dog.x-world.x)-DOCK_WELCOME.contact)>2)return 'contact spacing changed'
    return 'eligible'
  }
  async function prepare(){
    if(loading||pack)return
    loading=true;const ticket=revision
    try{const result=await loadExpression();if(ticket!==revision||!active())return;pack=result;expression=new (behaviorModules().SpriteExpression.ExpressionController)(pack.manifest)}
    catch{if(ticket===revision)finish('greeting artwork unavailable')}
    finally{if(ticket===revision)loading=false}
  }
  function dockSupports(dock){
    if(!dock?.visible||![dock.x,dock.y,dock.w,dock.h].every(Number.isFinite))return false
    const x=plan.start.x
    return Math.abs(dock.y-plan.dock.y)<.5&&x>=dock.x+dock.h/2+19&&x<=dock.x+dock.w-dock.h/2-19
  }
  function setPose(id,x=plan.start.x,y=plan.start.y,scale=world.scale*DOCK_WELCOME.foregroundScale){pose={frame:id,x,y,scale,multiplier:scale/world.scale,speed:0}}
  return {
    get phase(){return phase},get foreground(){return foreground()},get active(){return active()},
    start(value){allowed=value;if(!value)finish('motion disabled');else {onPhase(phase);prepare()}},
    // Dock observers report 'dock'. Magnification only widens the centred shell
    // and grows icons above it, so a presentation whose top edge and start
    // point are unchanged continues; anything else ends safely.
    reflow(kind){
      if(!active())return
      if(kind==='dock'&&plan&&(!foreground()||dockSupports(measure())))return
      finish('geometry changed')
    },interrupt(){finish('interrupted')},skip(){finish('skipped')},dispose(){finish('disposed')},
    snapshot(){return {phase,age,total,reason,petEligibility:petReason,handoffs,petRequested,root:pose?{x:pose.x,y:pose.y}:null,
      speed:pose?.speed??0,scale:pose?.scale??world.scale,multiplier:pose?.multiplier??1,frame:pose?.frame??graphite.selection(world,activity)?.id,
      plan,history:history.slice(),dog:{x:dog.x,y:dog.y,state:dog.state,facing:dog.facing,petTime:dog.petTime},world:{x:world.x,y:world.y,scale:world.scale,platform:world.platform?.id}}},
    tick(dt){
      if(!active())return false
      total+=dt
      const c=context()
      if(!allowed||c.unsafe){finish(c.unsafe?'unsafe weather or lifecycle':'motion disabled');return true}
      if(phase==='waitingForDock'){
        age+=dt
        if(age>DOCK_WELCOME.readinessTimeout){finish('dock/assets readiness timeout');return true}
        measureWait-=dt
        if(measureWait<=0){
          measureWait=.1;const dock=measure()
          stable=dock&&previousDock&&['x','y','w','h'].every(k=>Math.abs(dock[k]-previousDock[k])<.25)&&dock.visible?stable+.1:0
          previousDock=dock
          if(total>.7&&stable>=DOCK_WELCOME.stableTime&&pack&&canBegin()){
            const candidate=planDockEntrance({...c,dock,world,dog:planDog()})
            if(!candidate.ok){finish(candidate.reason);return true}
            if(!claim()){finish('session already visited');return true}
            plan=candidate;ground();setPhase('gripReveal');setPose('grip0')
            if(plan.pet&&['sit','sitDown','sleep','lieDown'].includes(dog.state))dog.setState(['sit','sitDown'].includes(dog.state)?'standUp':'wake')
          }
        }
        return true
      }
      if(phase==='groundApproach'){
        age+=dt
        const target=petGroundTarget({...c,world,dog},world.x)
        if(target===null||age>18){step(dt,{});finish('completed without pet: approach unavailable');return true}
        plan.petTarget=target
        if(dogTurnTarget!==null||dog.facing!==Math.sign(world.x-dog.x)){step(dt,{});return true}
        const input=approach?.input(target,dt)??{}
        step(dt,input,DOCK_WELCOME.speed)
        if(Math.abs(world.x-target)<1.3&&dog.facing===-Math.sign(dog.x-world.x)&&['idle','wag'].includes(dog.state)){
          approach?.cancel();world.facing=Math.sign(dog.x-world.x)||world.facing;setPhase('groundSettle')
        }
        return true
      }
      if(phase==='groundSettle'||phase==='groundedPet'){
        age+=dt;step(dt,{})
        if(phase==='groundedPet'){
          activity.tick(dt,world,dog)
          petReason=activity.name==='petDog'?'petDog through relaxation':'recovered'
          if(!activity.active)finish()
        }else if(age>=.22){
          petReason=petEligibility()
          if(petReason==='eligible'&&activity.request('pet',world,dog)){petRequested=true;setPhase('groundedPet')}
          else {if(petReason==='eligible')petReason=activity.status;finish('completed without pet: '+petReason)}
        }
        return true
      }
      // Preserve partial steps across the presentation phases. Ground physics
      // starts on the next tick and runs exactly once on each grounded tick.
      let remaining=dt
      while(remaining>1e-10&&foreground()){
        const climb=DOCK_CLIMB.find(v=>v[0]===phase)
        const duration=climb?.[2]??(phase==='greet'?pack.manifest.animations.greet.reduce((s,b)=>s+b.duration,0):plan.duration)
        const used=Math.min(remaining,Math.max(0,duration-age));age+=used;remaining-=used
        if(climb){setPose(climb[1]);if(phase==='gripReveal')pose.y+=6*pose.scale*(1-age/duration)}
        else if(phase==='greet'){expression.tick(used);setPose(expression.frame??'stand')}
        else {const sampled=sampleDockPath(plan,age,world.scale,graphite.m.animations.walk);if(!sampled){finish('invalid path');break}pose={...sampled,speed:sampled.p<1?DOCK_WELCOME.speed:0}}
        if(age+1e-9<duration)break
        if(climb){
          const i=DOCK_CLIMB.indexOf(climb);setPhase(DOCK_CLIMB[i+1]?.[0]??'greet')
          if(phase==='greet')expression.request('greet',plan.dir)
        }else if(phase==='greet')setPhase('depthWalk')
        else {ground();pose=null;setPhase(plan.pet?'groundApproach':'groundSettle')}
      }
      return true
    },
    tickDog(dt,weather,scene,opts){
      if(!active()||!plan?.pet){dog.tick(dt,world,weather,scene,opts);return}
      // A scoped contact reservation; never change the saved follow/roam mode,
      // gait or controller. The real controller still advances wake and wag.
      const mode=dog.mode;dog.mode='stay';dog.rest=Math.min(dog.rest,1)
      let human=world
      // Native companion movement supplies a natural turn, rather than flipping
      // a stationary/sleeping sprite. It only needs this small approach once.
      if(phase==='groundApproach'&&['idle','walk','wag'].includes(dog.state)){
        const toward=Math.sign(world.x-dog.x)
        if(dogTurnTarget===null&&toward&&dog.facing!==toward)dogTurnTarget=dog.safe(dog.x+toward*14)
        if(dogTurnTarget!==null&&Math.abs(dog.x-dogTurnTarget)>6){
          const dir=Math.sign(dogTurnTarget-dog.x);dog.mode='follow';human={x:dogTurnTarget+dir*46,y:world.y,facing:dir}
        }else dogTurnTarget=null
      }
      try{dog.tick(dt,human,weather,scene,opts)}finally{dog.mode=mode}
    },
    draw(ctx,view,dark){
      if(!foreground())return false
      if(!pose)return true
      const p=view.world(pose.x,pose.y),id=pose.frame
      ctx.save()
      if(phase!=='depthWalk'){ctx.beginPath();ctx.rect(-view.x,-view.y,view.width,plan.start.y+1.3*pose.scale);ctx.clip()}
      if(phase==='greet')pack.renderer.drawFrame(ctx,id,p.x,p.y,pose.scale,plan.dir,dark,graphite)
      else {const f=graphite.m.frames[id];ctx.translate(p.x,p.y);ctx.scale(plan.dir*pose.scale,pose.scale);ctx.drawImage(graphite.images[dark?1:0],f.x,f.y,f.w,f.h,-f.anchor.x,-f.anchor.y,f.w,f.h)}
      ctx.restore();return true
    },
  }
}
