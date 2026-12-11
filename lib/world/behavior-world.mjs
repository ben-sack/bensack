import bowModule from './behavior/bow.mjs'
import { BOW_ACTIONS, BowPolicy, configuredBow } from './bow-settings.mjs'
import expression from './behavior/expression.mjs'
import manipulation from './behavior/manipulation.mjs'
import handling from './behavior/handling.mjs'
import fetchModule from './behavior/fetch.mjs'
import { atlasRenderer } from './assets.mjs'

export function behaviorModules() {
  const registry={}
  for(const install of [expression,manipulation,handling,fetchModule,bowModule])install(registry)
  return registry
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),GROUND=490,DOG_SCALE=32/156,STEP=1/120

// Assets decode only on demand, in separate approved namespaces. This has no loop.
export function behaviorAssets(root,signal,{assets,lightOnly=false}={}) {
  const cache=new Map(),modules=behaviorModules()
  return name=>{
    if(!cache.has(name))cache.set(name,(async()=>{
      const response=await fetch(root+name+'/manifest.json',{signal})
      if(!response.ok)throw Error('Unable to load '+name)
      const manifest=await response.json()
      const files=name==='bow'?['dog-bow.png','dog-bow-dark.png']:name==='fetch'?['retrieve.png','retrieve-dark.png']:['atlas.webp','atlas-dark.webp']
      const urls=(lightOnly?[files[0],files[0]]:files).map(f=>root+name+'/'+f)
      const renderer=assets?atlasRenderer(modules.SpriteExpression.ExpressionRenderer,manifest,urls,assets):new modules.SpriteExpression.ExpressionRenderer(manifest,urls)
      await renderer.ready
      return {manifest,renderer}
    })().catch(error=>{cache.delete(name);throw error}))
    return cache.get(name)
  }
}

// One arbiter owns human intent; fetch also owns Andy and delegates to handling.
// The existing scheduler calls tick once, and ordinary rendering remains external.
export function createBehaviorWorld({world:w,nav,dog,activity,graphite,loadPack,state,beforeAction,step,moveRock,shapeEdge,onChange=()=>{},companionSettings={},random=Math.random}) {
  const modules=behaviorModules(),H=modules.SpriteHandling,F=modules.SpriteFetch,P=modules.SpriteManipulation
  const hands=new H.HandlingController(),game=new F.FetchController(),bowPolicy=new BowPolicy(companionSettings,random)
  let bow=null,bowRoot=null,bowCompleted=0,awaitingWakeStretch=false
  let gesture,manip,owner=null,pending=null,saved=null,approach=null,handleFrame=null,carryTarget=null
  let fetchPose=null,fetchSaved=null,fetchTarget=null,fetchDir=1,throwSpeed=220,contact=null
  let message='ready',revision=0,lastStatus='',disposed=false
  const packs={}
  const bounds=()=>state().bounds
  const clear=(x,pad=17,except)=>x>=bounds()[0]&&x<=bounds()[1]&&!w.obstacles.some(o=>o.id!==except&&x>o.x-pad&&x<o.x+o.w+pad)
  const route=(from,to,pad=18)=>F.clearRoute(from,to,w.obstacles,pad)
  const ground=()=>w.platform?.id==='ground'&&Math.abs(w.y-GROUND)<.1&&['idle','walk','run'].includes(w.state)
  const available=()=>{const s=state();return !disposed&&s.ready&&!s.paused&&!s.suspended&&!s.editing&&!s.transition&&!s.protected&&!s.unsafe&&ground()&&!activity.active}
  const currentPhase=()=>owner==='bow'?bow.phase:game.active?game.phase:(manip?.active?.phase??(approach?'approach':hands.active?.kind??gesture?.active?.name??(owner==='handling'?'carry':'idle')))
  function snapshot(){return {owner,pending,phase:currentPhase(),status:message,prop:hands.prop?{...hands.prop}:null,frame:handleFrame??gesture?.frame??manip?.active?.frame??null,fetchPose,dogFrame:bow?.frame??null,bowKind:bow?.kind,bowCompleted,completed:game.completed,cooldowns:{expression:gesture?.cooldown??0},contact}}
  function notify(){
    const phase=currentPhase()
    const propState=hands.prop?.state
    if(lastStatus&&lastStatus.owner===owner&&lastStatus.pending===pending&&lastStatus.phase===phase&&lastStatus.status===message&&lastStatus.propState===propState)return
    lastStatus={owner,pending,phase,status:message,propState}
    onChange(snapshot())
  }
  const reject=reason=>{message=reason;notify();return false}
  function freeze(){w.vx=w.vy=0;w.setState('idle')}
  function acquire(kind){
    saved={mode:nav.mode,goal:nav.goal&&nav.goal!==state().livingGoal?{...nav.goal}:null}
    beforeAction();nav.setMode('manual');freeze();owner=kind;message=kind
  }
  function restore(resume){
    const prior=saved;saved=null;owner=null;approach=null;handleFrame=null;carryTarget=null;contact=null
    if(ground())freeze()
    nav.setMode(resume&&prior?prior.mode==='target'&&!prior.goal?'roam':prior.mode:'roam')
    if(resume&&prior?.goal&&w.platforms.some(p=>p.id===prior.goal.id&&!p.solid))nav.setGoal(prior.goal.id,prior.goal.x)
  }
  function retrievalFrame(i){return packs.fetch.manifest.frames['retrieve_'+String(i).padStart(2,'0')]}
  function mouth(){
    const f=fetchPose===null?dog.frame():retrievalFrame(fetchPose)
    const key=dog.clip().frames[dog.frameIndex()],m=fetchPose===null?packs.fetch.manifest.carry.mouthAnchors[key]:f.mouth
    return m?F.mouthPoint(dog,f,m,DOG_SCALE):null
  }
  function releaseProp(){
    const p=hands.prop;if(!p||!['held','dogHeld'].includes(p.state))return
    const pt=p.state==='dogHeld'?mouth():H.point(handleFrame||'carryIdle',w)
    Object.assign(p,pt||{x:w.x,y:w.y-20},{state:'flight',vx:0,vy:0,bounces:2})
  }
  function cancel(reason='cancelled',{remove=false,resume=false}={}){
    revision++;pending=null
    const was=owner
    releaseProp()
    if(game.active){game.finish(false,reason);if(activity.name==='petDog')activity.reset()}
    if(fetchSaved){dog.setGaitMode(fetchSaved.gait);dog.setMode(fetchSaved.mode);fetchSaved=null;dog.setState('idle');dog.moving=false;dog.rest=0}
    fetchPose=null;fetchTarget=null
    if(bow?.active){bow.cancel(reason);dogIdle();bowRoot=null}
    gesture?.cancel(reason)
    const moved=manip?.cancel(reason)
    if(moved){
      const o=geometry(moved.index)
      if(o&&w.x>o.x-10&&w.x<o.x+o.w+10){
        const safe=moved.dir>0?o.x-12:o.x+o.w+12
        if(clear(safe,8,o.id))w.x=safe
      }
    }
    hands.active=null
    if(was==='bow')owner=null
    else if(was)restore(resume)
    if(moved?.moved>0)moveRock(moved.index,0,true)
    if(remove)hands.prop=null
    message=reason;notify()
  }
  async function ensure(names){for(const name of names)if(!packs[name])packs[name]=await loadPack(name)}
  async function request(name,options={}){
    const bowKind=BOW_ACTIONS[name]
    if(bowKind&&!bowEligible(bowKind,options.facing))return reject('Andy needs unoccupied, dry ground and room for his paws')
    const carrying=owner==='handling'&&hands.prop?.state==='held'&&!hands.active&&!approach
    if(pending||(!carrying&&owner)||!available())return reject('stand on clear ground first')
    const names=bowKind?(bowKind==='invite'?['bow','handling','fetch']:['bow']):['push','pull'].includes(name)?['manipulation']:['pickup','place','throw','carry'].includes(name)?['handling']:name==='fetch'?['handling','fetch']:['expression']
    const ticket=++revision;pending=name;message='loading '+name;notify()
    try{await ensure(names)}catch{if(ticket===revision&&!disposed){pending=null;reject('The action artwork could not load. Try again.')}return false}
    if(ticket!==revision||disposed)return false
    pending=null
    if(!available())return reject('stand on clear ground first')
    let ok=false
    if(bowKind)ok=startBow(bowKind,options.facing)
    else if(name==='fetch')ok=startFetch()
    else if(['pickup','place','throw','carry'].includes(name))ok=startHandling(name,options)
    else if(['push','pull'].includes(name))ok=startManip(name,options)
    else{
      if(owner||!packs.expression.manifest.animations[name])return reject('action unavailable')
      gesture??=new modules.SpriteExpression.ExpressionController(packs.expression.manifest)
      acquire('expression');ok=gesture.request(name,w.facing)
    }
    if(ok)message=name
    notify();return ok
  }
  async function spawn(kind='stick'){
    if(!['stick','pebble'].includes(kind)||owner||pending||!available())return reject('stand on clear ground first')
    const ticket=++revision;pending='prop';notify()
    try{await ensure(['handling'])}catch{if(ticket===revision&&!disposed){pending=null;reject('The prop artwork could not load. Try again.')}return false}
    if(ticket!==revision||disposed)return false
    pending=null
    if(!available())return reject('stand on clear ground first')
    return spawnReady(kind)
  }
  function spawnReady(kind){
    const [min,max]=bounds(),choices=[w.x+w.facing*65,w.x-w.facing*65,...Array.from({length:12},(_,i)=>min+(max-min)*i/11)]
    const x=choices.find(x=>clear(x)&&Math.abs(x-w.x)>24&&route(w.x,x,17))
    if(x===undefined)return reject('no clear space for a prop')
    hands.prop=H.newProp(kind,x);message='prop ready';notify();return true
  }
  function pickup(){
    const p=hands.prop
    if(!F.grounded(p))return reject('pickup needs a settled ground prop')
    const dir=w.x<=p.x?1:-1,x=p.x-dir*H.HAND.pickup3.x*w.scale
    if(!clear(x)||!route(w.x,x,17))return reject('pickup route blocked')
    if(!owner)acquire('handling')
    nav.setMode('target')
    if(!nav.setGoal('ground',x)||Math.abs(nav.goal.x-x)>2){cancel('pickup route blocked');return false}
    approach={x,dir,age:0};return true
  }
  function release(kind){
    if(!ground()||hands.active||approach||hands.prop?.state!=='held')return reject('pick up a prop first')
    if(kind==='place'&&!clear(H.point('pickup3',w).x))return reject('no room to place')
    carryTarget=null;freeze();hands.start(kind,w.facing);handleFrame=hands.frame;return true
  }
  function startHandling(name,options){
    if(name==='pickup')return owner?reject('already holding a prop'):pickup()
    if(owner!=='handling')return reject('pick up a prop first')
    if(name==='carry')return carry(options.target)
    return release(name)
  }
  function carry(x){
    if(pending||owner!=='handling'||hands.active||approach||hands.prop?.state!=='held')return false
    if(!Number.isFinite(x))return reject('choose a ground destination')
    x=clamp(x,...bounds())
    if(!clear(x)||!route(w.x,x))return reject('carry route blocked')
    carryTarget=x;return true
  }
  function tickProjectile(p,dt){
    H.tickProp(p,dt,w.obstacles,GROUND)
    const [min,max]=bounds()
    if(p.state==='flight'&&(p.x<min||p.x>max)){p.x=clamp(p.x,min,max);p.vx*=-.35}
  }
  function handlingTick(dt){
    const p=hands.prop
    if(approach){
      approach.age+=dt
      if(approach.age>25){cancel('pickup timed out');return}
      if(nav.goal){step(dt,nav.tick(dt));return}
      if(!ground()||Math.abs(w.x-approach.x)>2){cancel('pickup approach failed');return}
      w.x=approach.x;w.facing=approach.dir;freeze();nav.setMode('manual');hands.start('pickup',w.facing);approach=null;handleFrame=hands.frame
    }else if(hands.active){
      freeze();w.facing=hands.active.dir;step(dt,{})
      hands.advance(dt,(frame,a)=>{
        if(a.kind==='pickup'&&frame==='pickup3'){
          const pt=H.point(frame,w)
          if(Math.hypot(pt.x-p.x,pt.y-p.y)<=4){p.state='held';hands.events.push('pickup')}
          else cancel('missed grip')
        }
        if(a.kind==='place'&&frame==='pickup2'&&p.state==='held'){
          Object.assign(p,H.point('pickup3',w),{y:GROUND-3,angle:0,state:'ground',vx:0,vy:0});hands.events.push('place')
        }
        if(a.kind==='throw'&&frame==='throw3'&&p.state==='held'){
          H.launch(p,H.point(frame,w),a.dir)
          if(owner==='fetch')p.vx=a.dir*throwSpeed
          hands.events.push('throw')
        }
      })
      handleFrame=hands.frame??(p.state==='held'?'carryIdle':null)
    }else if(p?.state==='held'){
      let dir=0
      if(carryTarget!==null){if(Math.abs(w.x-carryTarget)<1.5)carryTarget=null;else dir=Math.sign(carryTarget-w.x)}
      if(dir&&!clear(w.x+dir*3)){carryTarget=null;dir=0}
      step(dt,{left:dir<0,right:dir>0})
      const sel=graphite.selection(w,activity)
      handleFrame=w.state==='walk'&&sel?.name==='walk'?'carryWalk'+sel.index:'carryIdle'
    }else{step(dt,{});handleFrame=null}
    if(p?.state==='held')Object.assign(p,H.point(handleFrame||'carryIdle',w),{angle:w.facing*.12})
    if(owner==='handling'&&!hands.active&&!approach&&p?.state!=='held'){message=hands.status;restore(true)}
  }
  function geometry(index){return w.obstacles.find(o=>o.id==='natural-rock-'+index)}
  function startManip(kind,{index,weight='medium'}={}){
    if(owner||!Number.isInteger(index)||!['light','medium','heavy'].includes(weight))return reject('select a tall rock first')
    const o=geometry(index)
    if(!o||o.kind!=='boulder'||o.art[3]<48||o.art[3]>55)return reject('push/pull needs a rock 48–55 px tall')
    const dir=w.x<o.x+o.w/2?1:-1,x=dir>0?o.x-25:o.x+o.w+25
    if(!clear(x,17,o.id)||!route(w.x,x,12))return reject('approach blocked')
    manip??=new P.ManipulationController(packs.manipulation.manifest)
    acquire('manipulation');nav.setMode('target');nav.setGoal('ground',x)
    manip.start(kind,index,dir,weight);Object.assign(manip.active,{approach:x,scene:state().scene})
    return true
  }
  function manipulationTick(dt){
    const p=manip.active,o=geometry(p.index)
    if(!o||state().scene!==p.scene){cancel('object changed');return}
    if(p.phase==='approach'){
      p.total+=dt
      if(p.total>25){cancel('approach timed out');return}
      if(nav.goal){step(dt,nav.tick(dt));return}
      if(!ground()||Math.abs(w.x-p.approach)>3){cancel('approach failed');return}
      nav.setMode('manual');freeze();w.facing=p.dir;p.phase='reach';p.time=0;return
    }
    const move=delta=>{
      const current=geometry(p.index),[min,max]=bounds()
      // Bound the whole illustrated object and the actor, not only its center.
      const minCenter=min+current.w/2+(p.dir>0?32:0),maxCenter=max-current.w/2-(p.dir<0?32:0)
      const d=P.allowedDelta({...current,center:current.x+current.w/2},w.obstacles,delta,minCenter,maxCenter)
      return d?(moveRock(p.index,d,false)??d):0
    }
    if(!manip.advance(dt,move)){message=manip.status;moveRock(p.index,0,true);restore(true);return}
    const current=geometry(p.index),hand=packs.manipulation.manifest.frames[p.frame]?.hand
    freeze();w.facing=p.dir;w.time+=dt;w.elapsed+=dt;contact=null
    const resting=p.dir>0?current.x-25:current.x+current.w+25
    if(hand){
      const y=GROUND+hand.y*w.scale,edge=shapeEdge(current,p.dir,y)
      if(edge===null){cancel('no supported hand contact at this height');return}
      const target=P.contactRoot(hand,edge,p.dir,w.scale)
      if(!clear(target,8,current.id)){cancel('actor blocked');return}
      const blend=p.phase==='reach'?Math.min(1,p.time/.42):p.phase==='release'?Math.max(0,1-p.time/.6):1
      w.x=resting+(target-resting)*blend
      if(blend===1)contact={x:edge,y}
    }else w.x=resting
  }
  function dogIdle(facing=dog.facing,pose='idle'){dog.facing=facing;dog.setState(pose);dog.moving=false;dog.rest=0}
  function dogMove(target,dt,gait){
    if(target<bounds()[0]||target>bounds()[1]||!route(dog.x,target))return null
    const d=target-dog.x
    if(Math.abs(d)<.6){dogIdle();return true}
    dog.facing=Math.sign(d);dog.setState(gait)
    const amount=Math.min(Math.abs(d),dog.speed(gait)*dt)
    dog.x+=dog.facing*amount;dog.distance+=amount;dog.moving=true;return false
  }
  function startFetch(){
    if(state().dogUnsafe)return reject('Andy needs dry ground for fetch')
    if(dog.gaitMode!=='refined')return reject('fetch needs Andy’s approved refined gait')
    if(!dog.enabled||dog.hop||dog.y!==GROUND||!clear(dog.x)||!route(w.x,dog.x))return reject('Andy needs a clear ground route')
    if(owner&&owner!=='handling')return false
    if(hands.prop?.state==='held'&&hands.prop.kind!=='stick')return reject('fetch needs a stick')
    if(hands.prop?.state!=='held'){
      if(owner)return false
      if((hands.prop?.kind!=='stick'||!F.grounded(hands.prop))&&!spawnReady('stick'))return false
      if(!pickup())return false
    }
    owner='fetch';beforeAction()
    fetchSaved={mode:dog.mode,gait:dog.gaitMode};dog.hop=null;dog.shelter=null
    // Preserve the user's chosen gait; fetch anchors cover the approved refined gait.
    // Other modes are declined rather than silently replacing Andy's gait.
    game.total=0;game.events=[];game.enter('pickup');fetchPose=null;fetchTarget=null;return true
  }
  function planThrow(){
    for(const speed of [160,125,95,70,50])for(const dir of [w.facing,-w.facing]){
      const trial=H.newProp('stick',w.x);H.launch(trial,H.point('throw3',{...w,facing:dir}),dir);trial.vx=dir*speed
      for(let i=0;i<1200&&trial.state==='flight';i++)tickProjectile(trial,STEP)
      if(!F.grounded(trial)||Math.abs(trial.x-w.x)<55)continue
      const target=F.approachTarget(trial,Math.sign(trial.x-dog.x)||dir,retrievalFrame(6),DOG_SCALE),ret=w.x+dir*38
      if(!clear(target)||!clear(ret))continue
      if(route(dog.x,target)&&route(target,ret)&&route(w.x,trial.x,12))return {dir,speed}
    }
    return null
  }
  function fetchTick(dt){
    const p=hands.prop;game.tick(dt)
    if(!p||!dog.enabled||dog.hop||game.total>55){cancel('fetch interrupted');return}
    dog.elapsed+=dt;dog.petTime=Math.max(0,dog.petTime-dt);dog.y=GROUND;dog.action='fetch · '+game.phase
    // Exactly one handling/physics update, even while fetch owns human intent.
    if(game.phase!=='reward')handlingTick(dt)
    if(owner!=='fetch')return
    if(!ground()){cancel('human left ground');return}
    const age=game.age,set=p=>game.enter(p)
    switch(game.phase){
      case 'pickup':
        dogIdle(Math.sign(w.x-dog.x)||dog.facing,'wag')
        if(p.state==='held'&&!hands.active)set('anticipate')
        else if(!hands.active&&!approach){cancel('pickup failed');return}
        break
      case 'anticipate':
        dogIdle(Math.sign(w.x-dog.x)||dog.facing,'wag')
        if(age>=.65){const plan=planThrow();if(!plan){cancel('no clear throw lane');return}w.facing=fetchDir=plan.dir;throwSpeed=plan.speed;release('throw');set('throw')}
        break
      case 'throw':dogIdle(Math.sign(p.x-dog.x)||dog.facing,'wag');if(p.state==='flight')set('chase');break
      case 'chase':{
        if(p.state==='ground'&&!F.grounded(p)){cancel('stick landed on scenery');return}
        const dir=Math.sign(p.x-dog.x)||fetchDir
        let target=F.approachTarget(p,dir,retrievalFrame(6),DOG_SCALE)
        if(!F.grounded(p)){target=p.x-dir*24;if(Math.abs(target-dog.x)<4)break}
        else if(!fetchTarget)fetchTarget={x:target,dir}
        if(fetchTarget)target=fetchTarget.x
        const arrived=dogMove(target,dt,'trot')
        if(arrived===null){if(p.state==='ground')cancel('retrieval route blocked');break}
        if(arrived&&fetchTarget&&F.grounded(p)){dogIdle(fetchTarget.dir);fetchPose=0;set('retrieve')}
        break
      }
      case 'retrieve':
        fetchPose=Math.min(6,Math.floor(age*10))
        if(age>=.72){const pt=mouth();if(!pt||Math.hypot(pt.x-p.x,pt.y-p.y)>4){cancel('missed mouth contact');return}p.state='dogHeld';Object.assign(p,pt);set('raise')}
        break
      case 'raise':fetchPose=Math.max(0,6-Math.floor(age*10));if(age>=.72){fetchPose=null;fetchTarget=null;set('return')}break
      case 'return':{
        const side=Math.sign(dog.x-w.x)||fetchDir,target=w.x+side*38
        const arrived=dogMove(target,dt,Math.abs(target-dog.x)>90?'trot':'walk')
        if(arrived===null){cancel('return route blocked');return}
        if(arrived){dogIdle(-side);fetchPose=0;set('drop')}
        break
      }
      case 'drop':
        fetchPose=Math.min(6,Math.floor(age*10))
        if(age>=.72){Object.assign(p,{x:mouth().x,y:GROUND-3,state:'ground',angle:0,vx:0,vy:0});set('lift')}
        break
      case 'lift':
        fetchPose=Math.max(0,6-Math.floor(age*10))
        if(age>=.72){fetchPose=null;dogIdle(Math.sign(w.x-dog.x)||dog.facing,'wag');if(!activity.request('pet',w,dog)){cancel('reward out of range');return}set('reward')}
        break
      case 'reward':
        dogIdle(Math.sign(w.x-dog.x)||dog.facing,'wag');step(dt,{});activity.tick(dt,w,dog)
        if(!activity.active){game.finish(true,'fetch complete');dog.setGaitMode(fetchSaved.gait);dog.setMode(fetchSaved.mode);fetchSaved=null;restore(true);message='fetch complete'}
        break
    }
    if(p.state==='dogHeld'){const pt=mouth();if(!pt){cancel('missing mouth anchor');return}Object.assign(p,pt,{angle:dog.facing*.1})}
  }
  function bowClear(x,dir){
    if(!modules.SpriteBow.clearBow(x,dir,DOG_SCALE,state().bowObstacles??w.obstacles,...bounds()))return false
    const lo=Math.min(x-98*DOG_SCALE*dir,x+149*DOG_SCALE*dir)-2
    const hi=Math.max(x-98*DOG_SCALE*dir,x+149*DOG_SCALE*dir)+2
    return Math.abs(w.y-GROUND)>5||w.x+9<=lo||w.x-9>=hi
  }
  const bowDirection=(kind,facing)=>kind==='invite'?(Math.sign(w.x-dog.x)||dog.facing):(facing??dog.facing)
  function bowEligible(kind,facing){
    const s=state(),p=hands.prop
    const dir=bowDirection(kind,facing)
    return [-1,1].includes(dir)&&!owner&&dog.enabled&&!dog.hop&&dog.y===GROUND&&!dog.shelter&&dog.petTime<=0&&!(s.bowUnsafe??s.dogUnsafe)&&!s.dogOccupied&&
      ['idle','wag','sit','sitDown','lieDown','sleep','wake','standUp'].includes(dog.state)&&
      (!p||p.state==='ground')&&bowClear(dog.x,dir)&&
      (kind!=='invite'||(Math.abs(w.x-dog.x)<=110&&route(dog.x,w.x)))
  }
  function startBow(kind,facing){
    if(!bowEligible(kind,facing))return reject('Andy needs unoccupied, dry ground and room for his paws')
    bow=configuredBow(modules.SpriteBow.BowController,packs.bow.manifest,bowPolicy.settings.timing)
    const prepare=['sit','sitDown','lieDown','sleep','wake','standUp'].includes(dog.state)
    bowRoot={x:dog.x,y:dog.y,dir:bowDirection(kind,facing),scene:state().scene}
    bow.start(kind,prepare);owner='bow';dog.facing=bowRoot.dir;dog.moving=false;dog.rest=0
    if(prepare){if(!['wake','standUp'].includes(dog.state))dog.setState(['sit','sitDown'].includes(dog.state)?'standUp':'wake')}
    else dogIdle(bowRoot.dir)
    return true
  }
  function bowTick(dt){
    const s=state(),r=bowRoot
    if(!dog.enabled||dog.hop||dog.shelter||dog.petTime>0||activity.active||(s.bowUnsafe??s.dogUnsafe)||s.dogOccupied||s.scene!==r.scene||
      dog.x!==r.x||dog.y!==r.y||!bowClear(r.x,r.dir)||hands.prop&&hands.prop.state!=='ground'){
      cancel('bow interrupted');return
    }
    dog.facing=r.dir;dog.moving=false;dog.action='bow · '+bow.phase
    dog.callTime=Math.max(0,dog.callTime-dt);dog.petTime=Math.max(0,dog.petTime-dt)
    if(bow.phase==='prepare'){
      dog.elapsed+=dt
      if(dog.done()){dogIdle(r.dir);bow.prepared()}
      return
    }
    if(bow.tick(dt)){
      const invite=bow.kind==='invite';bowCompleted++;bowRoot=null;owner=null;dogIdle(r.dir)
      message='bow complete'
      if(invite){
        if(available()&&startFetch())message='invitation accepted · fetch started'
        else message='invitation complete · fetch unavailable on this ground'
      }
    }
  }
  function considerBow(dt){
    if(!bowPolicy.enabled){awaitingWakeStretch=false;return}
    if(owner==='bow'||BOW_ACTIONS[pending]||!bowPolicy.settings.autonomy.afterWakeStretchChance)awaitingWakeStretch=false
    else if(['wake','standUp'].includes(dog.state))awaitingWakeStretch=true
    else if(['sleep','lieDown','sitDown'].includes(dog.state))awaitingWakeStretch=false
    // A natural wake usually leads to walking or wagging first. Offer one
    // quiet stretch at the next safe idle, without cutting off that intent.
    const woke=awaitingWakeStretch&&dog.state==='idle'
    const eligible=!pending&&available()&&bowEligible('play')
    const consumeWake=woke&&eligible&&bowPolicy.remaining<=dt
    const action=bowPolicy.choose(dt,woke,eligible)
    if(consumeWake)awaitingWakeStretch=false
    if(action)void request(action)
  }
  function tick(dt,priority=false){
    considerBow(dt)
    gesture?.tick(owner==='expression'?0:dt)
    // Reserve eligible human intent while a lazy decode is pending. Otherwise
    // ordinary autonomy could start a protected rest between admission and load.
    if(pending&&!owner){
      const pendingBow=!!BOW_ACTIONS[pending]
      if(priority||state().unsafe||(pendingBow&&(!dog.enabled||(state().bowUnsafe??state().dogUnsafe)))||!ground()){cancel('action loading interrupted');return {human:false,dog:false}}
      if(hands.prop)tickProjectile(hands.prop,dt)
      if(pendingBow)return {human:false,dog:true}
      step(dt,{});return {human:true,dog:false}
    }
    if(owner&&(priority||state().unsafe||(['fetch','bow'].includes(owner)&&state().dogUnsafe)||(owner!=='bow'&&!ground())))cancel(priority?'weather interruption':'action interrupted')
    if(hands.prop)tickProjectile(hands.prop,dt)
    const wasBow=owner==='bow',owned=!!owner&&!wasBow,ownsDog=owner==='fetch'||wasBow
    if(owner==='expression'){
      step(dt,{})
      if(!gesture.tick(dt)){message=gesture.status;restore(true)}
    }else if(owner==='manipulation')manipulationTick(dt)
    else if(owner==='handling')handlingTick(dt)
    else if(owner==='fetch')fetchTick(dt)
    else if(wasBow)bowTick(dt)
    if(hands.events.length>32)hands.events.splice(0,hands.events.length-32)
    notify();return {human:owned||(wasBow&&owner==='fetch'),dog:ownsDog}
  }
  function humanPose(){
    if(gesture?.active)return {renderer:packs.expression.renderer,id:gesture.frame,facing:gesture.active.facing}
    if(manip?.active?.frame)return {renderer:packs.manipulation.renderer,id:manip.active.frame,facing:manip.active.dir}
    if(handleFrame)return {renderer:packs.handling.renderer,id:handleFrame,facing:w.facing}
    return null
  }
  function drawHuman(ctx,dark){const p=humanPose();return !!p&&p.renderer.drawFrame(ctx,p.id,w.x,w.y,w.scale,p.facing,dark,graphite)}
  function drawDog(ctx,dark){
    if(dog.enabled&&bow?.frame&&owner==='bow')return packs.bow.renderer.drawFrame(ctx,bow.frame,dog.x,dog.y,DOG_SCALE,dog.facing,dark,graphite)
    return dog.enabled&&fetchPose!==null&&packs.fetch.renderer.drawFrame(ctx,'retrieve_'+String(fetchPose).padStart(2,'0'),dog.x,dog.y,DOG_SCALE,dog.facing,dark,graphite)}
  function drawProp(ctx,dark){
    const p=hands.prop;if(!p)return
    ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.angle);ctx.lineCap='round';ctx.lineJoin='round'
    ctx.strokeStyle=dark?'#b7b7b7':'#696969';ctx.fillStyle=dark?'#747474':'#cecece';ctx.lineWidth=.8;ctx.beginPath()
    if(p.kind==='stick'){
      ctx.moveTo(-7,1);ctx.lineTo(-4,-1);ctx.lineTo(2,-1.6);ctx.lineTo(7,-2);ctx.lineTo(8,-.3);ctx.lineTo(2,.6);ctx.lineTo(-4,1.5);ctx.closePath();ctx.fill();ctx.stroke();ctx.beginPath();ctx.moveTo(3,-1);ctx.lineTo(5,-4);ctx.moveTo(-4,0);ctx.lineTo(3,-.6);ctx.stroke()
    }else{ctx.moveTo(-4,1);ctx.quadraticCurveTo(-3,-3,0,-3);ctx.quadraticCurveTo(4,-3,4,1);ctx.quadraticCurveTo(0,3,-4,1);ctx.fill();ctx.stroke();ctx.beginPath();ctx.moveTo(-2,-1);ctx.lineTo(0,-2);ctx.stroke()}
    ctx.restore()
  }
  return {request,spawn,carry,cancel,tick,snapshot,humanPose,drawHuman,drawDog,drawProp,
    canAutonomousFetch:()=>available()&&!protectedCompanion()&&clear(dog.x)&&route(w.x,dog.x)&&
      [w.x-180,w.x+180].some(x=>clear(x)&&route(w.x,x))&&(!hands.prop||hands.prop.kind==='stick'&&F.grounded(hands.prop)),
    get busy(){return !!owner||!!pending},get dogOwned(){return owner==='fetch'||owner==='bow'||!!BOW_ACTIONS[pending]},
    configureCompanionBehaviors:patch=>bowPolicy.configure(patch),
    dispose(){cancel('disposed',{remove:true});disposed=true},
  }
  function protectedCompanion(){return !dog.enabled||dog.hop||dog.shelter||dog.petTime>0||!['idle','wag'].includes(dog.state)}
}
