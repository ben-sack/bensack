// Session-local intention policy. No timers, physics, sprite frames or storage.
const clamp=x=>Math.max(0,Math.min(1,x))
export function seededRandom(seed=1){let x=seed>>>0;return ()=>{x+=0x6D2B79F5;let t=Math.imul(x^x>>>15,1|x);t^=t+Math.imul(t^t>>>7,61|t);return ((t^t>>>14)>>>0)/4294967296}}
export const LIVING_TUNING=Object.freeze({decisionSeconds:1,travelTimeout:45,historyLimit:40,
  durations:{observe:[18,55],sit:[30,120],rest:[45,150],sleep:[150,420],read:[120,300],sketch:[100,260],rockSit:[30,120],explore:[35,75],pet:[2,4],think:[3,5],stretch:[2,4],look:[4,7],lean:[25,65],fetch:[20,45]},
  cooldowns:{quiet:0,recovery:25,sleep:180,study:90,gesture:100,social:120,play:360,travel:35}})
export const FAMILY=Object.freeze({observe:'quiet',sit:'quiet',rockSit:'quiet',rest:'recovery',sleep:'sleep',read:'study',sketch:'study',think:'gesture',stretch:'gesture',look:'gesture',lean:'quiet',pet:'social',fetch:'play',explore:'travel'})
const protectedDog=d=>!d?.enabled||d.hop||d.shelter||d.petTime>0||!['idle','wag'].includes(d.state)
const bounded=(a,item,max=40)=>{a.push(item);if(a.length>max)a.shift()}

export class LivingPlanner {
  constructor(world,nav,activity,dog,weather,scenes,{random=Math.random}={}){
    Object.assign(this,{world,nav,activity,dog,weather,scenes,random})
    this.unified=true;this.plan=null;this.phase='choose';this.ownedGoal=null;this.ownActivity=false
    this.motivations={energy:.72,curiosity:.48,comfort:.7,social:.3}
    this.time=0;this.decisionWait=0;this.age=0;this.dwell=0;this.distance=0;this.travelTime=0;this.previousX=world.x
    this.history=[];this.visits=[];this.failures=[];this.cooldowns={};this.lastActions={};this.companionInteractions=[];this.previousPet=0;this.candidates=[];this.scene=null;this.completed={}
    this.status='ready';this.revision=0;this.executors={};this.continuations=0;this.switches=0;this.perceptionAt=0
  }
  attach(executors){Object.assign(this.executors,executors)}
  suspend(){
    // Loaded activities simply freeze with the scheduler. A late decode cannot
    // acquire a new activity while the world is paused or off screen.
    if(this.phase==='loading'){this.cancel({wake:true});this.executors.seating?.cancel(true)}
  }
  log(message){this.status=message;bounded(this.history,{t:+this.time.toFixed(1),kind:this.plan?.kind,phase:this.phase,message});this.nav.log?.('living v2: '+message)}
  advance(dt){
    this.time+=dt;this.age+=dt;this.decisionWait-=dt
    const moved=Math.abs(this.world.x-this.previousX);this.previousX=this.world.x;this.distance+=moved
    if(moved>.05){this.dwell=0;this.travelTime+=dt}else this.dwell+=dt
    const m=this.motivations,k=this.plan?.kind,rest=['rest','sleep'].includes(k),near=this.dog?.enabled&&Math.abs(this.dog.x-this.world.x)<80
    m.energy=clamp(m.energy+dt*(rest?.0017:moved>.05?-.0018:-.00015))
    m.curiosity=clamp(m.curiosity+dt*(k==='explore'?-.004:['read','sketch','look'].includes(k)?-.0007:.0014))
    m.comfort=clamp(m.comfort+dt*(moved>.05?-.001:rest||k==='sit'||k==='rockSit'?.0009:.00015))
    m.social=clamp(m.social+dt*(near?-.00035:.0007))
    const pet=this.dog?.petTime??0
    if(pet>this.previousPet+.1){bounded(this.companionInteractions,{kind:'pet',t:this.time},8);this.lastActions.pet=this.time;this.cooldowns.social=LIVING_TUNING.cooldowns.social}
    this.previousPet=pet
    for(const family in this.cooldowns)this.cooldowns[family]=Math.max(0,this.cooldowns[family]-dt)
    this.failures=this.failures.filter(f=>f.until>this.time)
  }
  cancel({wake=false}={}){
    this.revision++
    if(this.ownedGoal&&this.nav.goal===this.ownedGoal){this.nav.goal=null;this.nav.route=[];this.nav.transition=null;this.nav.obstacle=null}
    this.executors.quiet?.cancel()
    if(this.ownActivity&&this.activity.active){if(wake){if(!this.executors.quiet?.putAway({stand:true}))this.activity.request('wake',this.world,this.dog)}else this.activity.reset()}
    this.plan=null;this.pendingChoice=null;this.ownedGoal=null;this.ownActivity=false;this.phase='choose';this.age=0;this.decisionWait=1
    this.executors.routes?.cancel()
  }
  points(scene,opts){
    const w=this.world,g=w.platforms.find(p=>p.id==='ground');if(!g)return []
    const safe=(x,pad=35)=>x>=g.x+pad&&x<=g.x+g.w-pad&&!w.obstacles.some(o=>x>o.x-pad&&x<o.x+o.w+pad)
    const types=['observe','sit','rest','sleep','think','stretch','look','explore']
    const points=[]
    if(w.platform?.id==='ground'&&safe(w.x))points.push({id:'here',x:w.x,y:g.y,types,affordances:['ground','clearance',scene==='coastal'?'shoreline':'landscape'],label:'current place'})
    for(let x=g.x+55;x<g.x+g.w-40;x+=145)if(safe(x))points.push({id:'open-'+Math.round(x),x,y:g.y,types,affordances:['ground','clearance',scene==='coastal'?'shoreline':'landscape'],label:scene==='coastal'?'shoreline view':'open landscape'})
    // Narrow end corridors can support standing/walking without admitting the
    // wider lying poses. They make the far side of edge props reachable.
    for(const [side,x] of [['left',g.x+25],['right',g.x+g.w-25]])if(safe(x,20))points.push({id:'edge-'+side,x,y:g.y,types:['observe','explore','look'],affordances:['ground','standing-clearance','landscape'],label:side+' outlook'})
    for(const [i,t] of (opts.trees?this.scenes[scene]?.trees??[]:[]).entries()){
      if(Math.abs(t[2]-g.y)>24)continue
      for(const dx of [-40,40])if(safe(t[1]+dx,45))points.push({id:`tree-${i}-${dx}`,x:t[1]+dx,y:g.y,types,affordances:['ground','clearance','shelter'],label:'beneath '+t[0]})
    }
    for(const rock of w.platforms.filter(p=>p.seatable&&p.solid&&g.y-p.y>0&&g.y-p.y<=55)){
      const dir=w.x<rock.x+rock.w/2?1:-1,approach=dir>0?rock.x-25:rock.x+rock.w+25
      if(approach<g.x+23||approach>g.x+g.w-23||w.obstacles.some(o=>o.id!==rock.id&&approach>o.x-15&&approach<o.x+o.w+15))continue
      const study=g.y-rock.y>=18.5
      points.push({id:rock.id,x:rock.seatX??rock.x+rock.w*.56,y:rock.y,types:study?['rockSit','read','sketch']:['rockSit'],affordances:['elevated','seat',...(study?['seated-leg-clearance']:[])],rock,label:rock.kind==='driftwood'?'driftwood seat':'rock outlook'})
    }
    return points
  }
  rejection(kind,p,scene,opts){
    const w=this.world,e=this.weather.exposure(scene,p.x,p.y-43,opts)
    if(e.rain>.15||e.snow>.35)return 'exposed to weather'
    if(this.failures.some(f=>f.id===p.id))return 'destination cooling down after failure'
    const target=p.rock?(w.x<p.rock.x+p.rock.w/2?p.rock.x-25:p.rock.x+p.rock.w+25):p.x
    if(w.platform?.id==='ground'&&w.obstacles.some(o=>o.id!==p.rock?.id&&o.x<Math.max(w.x,target)&&o.x+o.w>Math.min(w.x,target)&&o.bottom-o.y>55))return 'route exceeds reviewed traversal height'
    if((this.cooldowns[FAMILY[kind]]??0)>0)return 'family cooldown'
    if(kind==='lean'&&!p.affordances.includes('lean-contact'))return 'no certified leaning contact'
    if(['read','sketch','look','lean'].includes(kind)&&!this.executors.quiet)return 'quiet artwork executor unavailable'
    if(['think','stretch','fetch'].includes(kind)&&!this.executors.action)return 'action executor unavailable'
    if(['pet','fetch'].includes(kind)){
      if(protectedDog(this.dog))return 'Andy has a protected activity'
      if(w.platform?.id!=='ground'||Math.abs(this.dog.y-w.y)>5)return 'different support surfaces'
      const gap=Math.abs(this.dog.x-w.x)
      if(gap<13||gap>(kind==='pet'?60:110))return 'Andy is out of range'
      if(w.obstacles.some(o=>o.x<Math.max(w.x,this.dog.x)&&o.x+o.w>Math.min(w.x,this.dog.x)))return 'companion contact route blocked'
      const dogExposure=this.weather.exposure(scene,this.dog.x,this.dog.y-24,opts)
      if(dogExposure.rain>.15||dogExposure.snow>.4)return 'Andy is exposed'
      if(kind==='fetch'&&!this.executors.canFetch?.())return 'no clear fetch route'
    }
    if(kind==='explore'&&Math.abs(p.x-w.x)<80)return 'already at this place'
    return null
  }
  score(kind,p,pace){
    const m=this.motivations,dist=Math.abs(p.x-this.world.x),family=FAMILY[kind]
    const base={observe:1.25,sit:1.5,rockSit:1.6,rest:.5+(1-m.energy)*2,sleep:(1-m.energy)*2.2,
      read:1+m.curiosity*1.4,sketch:.55+m.curiosity*1.25,think:.18,
      stretch:.25+(1-m.comfort)*.8+Math.min(1.1,(this.time-(this.lastActions.stretch??0))/360),look:.3,lean:1,
      pet:.25+m.social*2,fetch:.3+m.energy*.6+m.social*.3,explore:.2+m.curiosity*3.5+(pace==='active'?.8:0)}[kind]
    const recent=this.history.filter(h=>h.phase==='start').slice(-5)
    const repeats=recent.filter(h=>FAMILY[h.kind]===family).length
    const visited=this.visits.filter(v=>Math.abs(v.x-p.x)<60&&this.time-v.t<300).length
    // A few seconds approaching a seat are a smaller commitment relative to
    // several minutes of study than to a brief ground observation.
    const study=['read','sketch'].includes(kind)
    const travelCost=dist/(study?400:230)+(dist>15?(study?.3:.65):0)
    const novelty=this.dwell>65&&dist>80?Math.min(1.8,(this.dwell-65)/100):0
    return base-travelCost-repeatPenalty(repeats)-visited*.2+novelty+(p.affordances.includes('shelter')&&['rest','sleep'].includes(kind)?.25:0)+(this.choiceNoise?.[kind]??0)+this.random()*.08
  }
  choose(scene,opts,pace){
    // One utility perturbation per action, so extra scenery points cannot make
    // a family win just by multiplying the number of lottery tickets.
    this.choiceNoise=Object.fromEntries(Object.keys(FAMILY).map(k=>[k,-Math.log(-Math.log(Math.max(.000001,this.random())))*.38]))
    const rows=[]
    for(const p of this.points(scene,opts))for(const kind of p.types){
      if(this.phase==='perform'&&kind===this.plan?.kind&&Math.abs(p.x-this.plan.point.x)<3)continue
      const reason=this.rejection(kind,p,scene,opts);rows.push({kind,point:p,score:reason?null:this.score(kind,p,pace),reason})
    }
    const here=this.points(scene,opts).find(p=>p.id==='here')
    if(here)for(const kind of ['pet','fetch','lean']){const reason=this.rejection(kind,here,scene,opts);rows.push({kind,point:here,score:reason?null:this.score(kind,here,pace),reason})}
    // Persistence is an eligible candidate, never an unconditional coin flip.
    const current=this.plan
    if(current&&this.phase==='perform'){
      const eligible=this.points(scene,opts).some(p=>p.id===current.point.id||current.point.id==='here'&&Math.abs(p.x-current.point.x)<3)
      const e=this.weather.exposure(scene,this.world.x,this.world.y-43,opts)
      rows.push({kind:current.kind,point:current.point,continue:true,score:eligible&&current.kind!=='explore'&&e.rain<=.15&&e.snow<=.35?this.score(current.kind,current.point,pace)+1.1-Math.min(2.5,this.age/180):null,reason:!eligible?'affordance removed':current.kind==='explore'?'walk completed':null})
    }
    rows.sort((a,b)=>(b.score??-Infinity)-(a.score??-Infinity))
    this.candidates=rows.slice(0,18).map(c=>({kind:c.kind,destination:c.point.id,score:c.score===null?null:+c.score.toFixed(3),reason:c.reason,continue:!!c.continue}))
    // Keep rejection explanations even when good candidates fill the inspector.
    for(const c of rows.filter(c=>c.reason).slice(0,6))if(!this.candidates.some(r=>r.kind===c.kind&&r.reason===c.reason))this.candidates.push({kind:c.kind,score:null,reason:c.reason})
    return rows.find(c=>c.score!==null)
  }
  duration(kind){const [a,b]=LIVING_TUNING.durations[kind];return a+(b-a)*this.random()+(this.random()<.1&&['sit','rockSit','rest','read','sketch','sleep'].includes(kind)?b*(1+this.random()):0)}
  finish(reason='completed'){
    const p=this.plan;if(p){this.completed[p.kind]=(this.completed[p.kind]??0)+1;this.cooldowns[p.family]=LIVING_TUNING.cooldowns[p.family];this.lastActions[p.kind]=this.time;bounded(this.visits,{id:p.point.id,x:p.point.x,t:this.time},12)}
    this.log(reason);this.plan=null;this.ownedGoal=null;this.ownActivity=false;this.age=0;this.phase='choose';this.decisionWait=1
    this.executors.routes?.cancel()
  }
  fail(reason){if(this.plan)bounded(this.failures,{id:this.plan.point.id,until:this.time+90,reason},12);this.log(reason);this.executors.seating?.cancel(true);this.cancel({wake:true})}
  start(chosen){
    const {kind,point}=chosen
    this.plan={kind,point,family:FAMILY[kind],duration:this.duration(kind),segmentStarted:this.time};this.switches++;this.age=0;this.phase='travel';this.log('selected '+kind+' at '+point.label)
    if(kind==='explore')this.plan.journeyUntil=this.time+this.plan.duration
    if(point.rock){
      if(this.world.platform?.id===point.id&&this.executors.seating?.posture==='sit')return
      if(!this.executors.seating?.select(point.rock,true,{managed:true}))this.fail('seat approach unavailable')
      else this.executors.routes?.plan(this.nav.goal.x,{seatId:point.id})
      return
    }
    if(Math.abs(point.x-this.world.x)>3){
      if(!this.nav.setGoal('ground',point.x)||Math.abs(this.nav.goal.x-point.x)>3){this.fail('destination inaccessible');return}
      this.ownedGoal=this.nav.goal
      this.executors.routes?.plan(point.x)
    }
  }
  request(kind,scene,opts,{destination}={}){
    const point=this.points(scene,opts).filter(p=>(!destination||p.id===destination)&&p.types.includes(kind)&&!this.rejection(kind,p,scene,opts))
      .sort((a,b)=>Math.abs(a.x-this.world.x)-Math.abs(b.x-this.world.x))[0]
    if(!point)return false
    const compatible=this.plan?.point.id===point.id&&['rockSit','read','sketch'].includes(this.plan.kind)&&['rockSit','read','sketch'].includes(kind)
    if(this.phase==='perform'&&this.plan&&(this.plan.point.rock||this.ownActivity)&&!compatible){this.exit({kind,point});return true}
    this.cancel();this.scene=scene;this.nav.setMode('roam');this.start({kind,point});return !!this.plan
  }
  exit(chosen){
    this.pendingChoice=chosen
    const puttingAway=this.executors.quiet?.putAway({stand:true})
    if(this.plan.point.rock)this.executors.seating.release({wake:!puttingAway})
    else if(!puttingAway)this.activity.request('wake',this.world,this.dog)
    this.phase='wake'
  }
  perform(){
    const p=this.plan,k=p.kind,a=this.activity
    this.age=0;this.phase='start';this.log('started '+k);this.phase='perform'
    if(k==='rockSit'){this.executors.quiet?.putAway();return}
    if(k==='observe'||k==='explore')return
    if(['think','stretch','fetch'].includes(k)){
      this.cooldowns[p.family]=LIVING_TUNING.cooldowns[p.family];this.lastActions[k]=this.time
      this.phase='action';const ticket=this.revision
      // Existing action ownership handles assets, cancellation and physics.
      void this.executors.action(k).then(ok=>{if(ticket===this.revision&&this.plan===p){if(ok)this.finish('action admitted');else this.fail('action declined')}})
      return
    }
    if(['read','sketch','look','lean'].includes(k)){
      this.phase='loading';const ticket=this.revision
      void this.executors.quiet.start(k,()=>ticket===this.revision&&this.plan===p).then(ok=>{
        if(ticket!==this.revision||this.plan!==p)return
        if(!ok){this.fail('quiet artwork unavailable');return}
        this.ownActivity=true;this.phase='perform';this.age=0
      });return
    }
    if(k==='sit'&&['read','sketch','groundSitHold'].includes(a.name))a.play(['groundSitHold'])
    else if(!a.request(k,this.world,this.dog)){this.fail('activity declined');return}
    this.ownActivity=true
    if(k==='pet')this.motivations.social=clamp(this.motivations.social-.3)
  }
  tick(dt,scene,opts,{enabled=true,pace='quiet',weatherPriority=false,seatActive=false}={}){
    if(scene!==this.scene){this.cancel({wake:true});this.scene=scene;this.failures=[];this.visits=[]}
    if(!enabled||this.nav.mode!=='roam'||weatherPriority){
      if(this.plan)this.cancel({wake:true})
      return false
    }
    if(this.phase==='loading'||this.phase==='action')return true
    if(this.phase==='wake'){
      if(this.activity.active||seatActive)return true
      this.finish('stood up');return true
    }
    const p=this.plan
    if(p){
      if(this.time>=this.perceptionAt){
        this.perceptionAt=this.time+LIVING_TUNING.decisionSeconds
        if(!this.points(scene,opts).some(q=>q.id===p.point.id&&Math.abs(q.x-p.point.x)<3&&Math.abs(q.y-p.point.y)<1)){this.fail('affordance changed');return true}
      }
      if(this.phase==='travel'){
        if(this.time-p.segmentStarted>LIVING_TUNING.travelTimeout){this.fail('route timed out');return true}
        if(p.point.rock){
          if(this.executors.seating?.seated)this.perform()
          else if(!seatActive)this.fail('seat interrupted')
          return true
        }
        if(this.nav.goal&&this.nav.goal!==this.ownedGoal){this.fail('goal replaced');return false}
        if(this.nav.goal)return false
        if(this.world.platform?.id!=='ground'||Math.abs(this.world.x-p.point.x)>3){this.fail('route did not arrive');return true}
        if(p.kind==='explore'&&this.world.state==='idle'&&this.time<p.journeyUntil){
          bounded(this.visits,{id:p.point.id,x:p.point.x,t:this.time},12)
          const next=this.points(scene,opts).filter(q=>q.types.includes('explore')&&Math.abs(q.x-this.world.x)>130&&!this.rejection('explore',q,scene,opts))
            .sort((a,b)=>this.visits.filter(v=>Math.abs(v.x-a.x)<60).length-this.visits.filter(v=>Math.abs(v.x-b.x)<60).length)
          if(next.length){const q=next[Math.floor(this.random()*Math.min(2,next.length))];p.point=q;p.segmentStarted=this.time;this.nav.setGoal('ground',q.x);this.ownedGoal=this.nav.goal;this.executors.routes?.plan(q.x);return false}
        }
        if(p.kind==='explore')p.duration=2+this.random()*4
        if(this.world.state==='idle')this.perform()
        return true
      }
      if(this.ownActivity&&!this.activity.active){this.finish();return true}
      if(this.age<p.duration||this.decisionWait>0)return true
    }else if(this.activity.active||seatActive||this.nav.goal||this.world.state!=='idle'||this.world.platform?.id!=='ground')return !!this.activity.active||seatActive
    if(this.decisionWait>0)return true
    this.decisionWait=LIVING_TUNING.decisionSeconds+this.random()*.5
    const pending=this.pendingChoice;this.pendingChoice=null
    const point=pending&&this.points(scene,opts).find(q=>q.id===pending.point.id&&Math.abs(q.x-pending.point.x)<3&&(q.types.includes(pending.kind)||q.id==='here'&&['pet','fetch','lean'].includes(pending.kind)))
    const chosen=point&&!this.rejection(pending.kind,point,scene,opts)?{...pending,point}:this.choose(scene,opts,pace)
    if(!chosen)return true
    if(chosen.continue){this.plan.duration=this.age+this.duration(this.plan.kind);this.continuations++;this.log('continued '+this.plan.kind);return true}
    if(p){
      const compatible=['rockSit','read','sketch'].includes(p.kind)&&['rockSit','read','sketch'].includes(chosen.kind)&&chosen.point.id===p.point.id
      if(compatible){this.finish('compatible change in place');this.start(chosen);return true}
      if(p.point.rock||this.ownActivity){this.exit(chosen);return true}
      this.finish('reconsidered')
    }
    this.start(chosen);return this.phase!=='travel'||!this.nav.goal
  }
  snapshot(){
    const action=this.executors.actionState?.(),owned=action?.owner&&action.owner!=='bow'
    return {time:this.time,intention:this.plan?.kind??(owned?action.status:'still'),phase:owned?action.phase:this.phase,nextIntention:this.pendingChoice?.kind,route:this.executors.routes?.snapshot(),reading:this.executors.quiet?.snapshot?.(),sketching:this.executors.quiet?.sketchSnapshot?.(),activity:action?.frame??this.activity.name??this.world.state,posture:this.executors.seating?.posture??(this.activity.active?'resting':this.world.state),motivations:{...this.motivations},destination:this.plan?.point.id,affordances:this.plan?.point.affordances??[],dwell:this.dwell,age:this.age,duration:this.plan?.duration,cooldowns:{...this.cooldowns},candidates:this.candidates,history:this.history.slice(),visits:this.visits.slice(),failures:this.failures.slice(),lastActions:{...this.lastActions},companionInteractions:this.companionInteractions.slice(),distance:this.distance,travelTime:this.travelTime,continuations:this.continuations,switches:this.switches}
  }
}
function repeatPenalty(count){return count*.55}
