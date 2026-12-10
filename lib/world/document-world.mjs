import { WorldAssets, atlasRenderer, imageMapRenderer } from './assets.mjs'
import { createPhysicsWorld } from './physics-adapter.mjs'
import { createCoreModules } from './core.mjs'
import installAmbient from './vendor/ambient.mjs'
import installExpression from './behavior/expression.mjs'
import { scheduler } from './scheduler.mjs'
import { SpriteHitMaps } from './scenery-edit.mjs'
import { at, overlaps, union, clearPose, safeIntervals, contains, sameSurface, certifyRoute, measureDocument } from './document-geometry.mjs'

const ROOT='/sprite-world/'
const between=(a,b)=>a+Math.random()*(b-a)

// A DOM adapter over the shared physics, activity controllers, Graphite and
// ambient renderers. It owns no gait frames, gravity or independent sprite loop.
export function createDocumentWorld({canvas,container,dark=false,quiet=false}) {
  const ctx=canvas.getContext('2d'),M=createCoreModules(),extra={}
  if(!quiet)installAmbient(M)
  installExpression(extra)
  const motion=matchMedia('(prefers-reduced-motion: reduce)'),compact=matchMedia('(max-width: 639px)')
  const abort=new AbortController(),removers=[],masks=new SpriteHitMaps()
  const assets=new WorldAssets({signal:abort.signal})
  let disposed=false,ready=false,loading=false,theme=dark,visible=true,settling=true
  let world,activity,graphite,reading,expression,expressionRenderer,birds,envelopes
  let readingLoad=null,expressionLoad=null,themeRequest=0,intent=0
  let geometry=null,originY=0,support=null,placed=false,stage='waiting',wait=0,pending=null,walk=null,route=null
  let measureTimer=null,time=0,birdWait=8,flock=[],lastDPR=0,chrome=[]
  const enabled=()=>!compact.matches&&innerHeight>=400
  const local=p=>({...p,y:p.y-originY})
  const localBlockers=()=>geometry.blockers.map(local)
  const localBounds=()=>local(geometry.bounds)
  const actorY=()=>world.y+originY
  const intervals=(p,kind)=>envelopes[kind]?safeIntervals(p,envelopes[kind],geometry.blockers,geometry.bounds):[]
  const safe=(kind,x=world.x,y=actorY())=>!!envelopes[kind]&&clearPose(envelopes[kind],x,y,geometry.blockers,geometry.bounds)
  const onScreen=(y,height=90)=>{const r=container.getBoundingClientRect();return r.top+y+height>0&&r.top+y-height<innerHeight}
  const skyVisible=()=>!quiet&&container.getBoundingClientRect().top>85&&scrollY<60
  const actorVisible=()=>{
    if(!placed||!onScreen(actorY()))return false
    const rect=container.getBoundingClientRect(),box=at(currentEnvelope(),world.x+rect.left,actorY()+rect.top)
    return !chrome.some(r=>overlaps(box,r,8))
  }
  function measureChrome() {
    chrome=[...document.querySelectorAll('header,nav,[role="navigation"],#footer')].map(e=>{
      const r=e.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}
    })
  }
  function listen(target,name,handler,options) {
    target.addEventListener(name,handler,options);removers.push(()=>target.removeEventListener(name,handler,options))
  }
  function clear() {ctx?.clearRect(0,0,canvas.width,canvas.height)}
  function resizeCanvas() {
    const dpr=Math.min(devicePixelRatio||1,2),w=Math.round(innerWidth*dpr),h=Math.round(innerHeight*dpr)
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    lastDPR=dpr
  }
  function invalidate() {
    if(disposed)return
    settling=true;animation.stop();clearTimeout(measureTimer)
    // Let ResizeObserver, font/image changes and reveal callbacks converge.
    measureTimer=setTimeout(measure,180)
  }
  function geometryChanged() {
    if(!ready||!placed){invalidate();return}
    // Real viewport/font/media changes need immediate clearance and buffer
    // validation. Only reveal/hover churn uses the coalesced quiet interval.
    clearTimeout(measureTimer);animation.stop();measure()
  }
  function retire() {
    intent++;placed=false;support=null;route=null;walk=null;pending=null;stage='waiting'
    activity?.reset();expression?.cancel();canvas.dataset.state='waiting';canvas.dataset.actor=''
  }
  function sit() {
    intent++;walk=null;pending=null
    world.vx=world.vy=0;world.setState('idle')
    if(safe('sit')) {activity.play([quiet?'groundSitHold':motion.matches?'ledgeSit':'ledgeDangle']);stage='sit'}
    else {activity.reset();stage='idle'}
    wait=quiet?between(30,55):between(14,25)
  }
  function place(p,x) {
    // Keep the legacy physics' local vertical domain around the active surface.
    // Document coordinates and DOM measurement are never altered.
    expression.cancel();activity.reset();originY=p.y-200;support=p
    world.platforms=geometry.platforms.map(local);world.platform=local(p);world.obstacles=[]
    world.x=x;world.y=200;world.facing=quiet&&p.side==='right'?-1:1;world.elapsed=0;world.distance=0
    placed=true;sit()
  }
  function currentEnvelope() {
    return envelopes[route?'flight':expression.active?'stretch':stage==='read'?'read':stage==='sketch'?'sketch':
      ['hang','hangDown','hangUp'].includes(stage)?'hang':['sit','rest'].includes(stage)?'sit':activity.active?'rise':'walk']
  }
  function measure() {
    if(disposed||!ready)return
    resizeCanvas();geometry=measureDocument(container,{quiet});settling=false
    if(!enabled()){retire();flock=[];sync();return}
    if(placed) {
      const next=geometry.platforms.find(p=>sameSurface(p,support))
      const target=route&&geometry.platforms.find(p=>sameSurface(p,route.documentTarget))
      const routeValid=!route||(target&&certifyRoute(world,{kind:'continue',target:local(target),dir:route.dir},envelopes.flight,localBlockers(),localBounds()))
      if(!next||!routeValid||!clearPose(currentEnvelope(),world.x,actorY(),geometry.blockers,geometry.bounds))retire()
      else {support=next;if(!route){world.platforms=geometry.platforms.map(local);world.platform=local(next)}}
    }
    if(!placed) {
      for(const p of geometry.platforms) {
        if(!onScreen(p.y))continue
        const choices=intervals(p,'sit')
        if(!choices.length)continue
        const [a,b]=choices.reduce((best,v)=>v[1]-v[0]>best[1]-best[0]?v:best)
        place(p,quiet?(p.side==='left'?b-2:a+2):(a+b)/2);break
      }
    }
    sync()
  }
  function routeTo(kind,target,dir=0) {
    if(!contains(intervals(target,'walk'),world.x)&&kind!=='cross')return null
    return certifyRoute(world,{kind,target:local(target),dir},envelopes.flight,localBlockers(),localBounds())
  }
  function drop(kind=activity.active?'drop':'edge') {
    const startY=support.y+(kind==='release'?world.feetOffset():kind==='drop'?36*world.scale:0)
    const min=kind==='release'?world.feetOffset()+4:38
    for(const p of geometry.platforms.filter(p=>p.y>support.y+min&&p.y<support.y+420).sort((a,b)=>a.y-b.y)) {
      if(geometry.platforms.some(q=>q.y>startY+1&&q.y<p.y-1&&world.x>=q.x&&world.x<=q.x+q.w))continue
      const plan=routeTo(kind,p)
      if(!plan)continue
      activity.reset();expression.cancel();route={...plan,documentTarget:p};walk=null
      if(kind==='release')world.release()
      else {world.platform=null;if(kind==='drop')world.y+=36*world.scale;world.vy=30;world.vx=0;world.fallOrigin=kind==='edge'?'edge':'release';world.setState('fall')}
      world.platforms=[plan.target];stage='drop';return true
    }
    return false
  }
  function approachDrop() {
    if(drop('edge'))return
    const choices=[]
    for(const [a,b] of intervals(support,'walk')) {
      if(world.x<a||world.x>b)continue
      for(let x=a+2;x<b-2;x+=8) {
        const trial=Object.assign(new world.constructor(world.m),world,{x})
        for(const p of geometry.platforms.filter(p=>p.y>support.y+38&&p.y<support.y+420)) {
          if(!contains(intervals(p,'walk'),x)||geometry.platforms.some(q=>q.y>support.y+1&&q.y<p.y-1&&x>=q.x&&x<=q.x+q.w))continue
          if(certifyRoute(trial,{kind:'edge',target:local(p)},envelopes.flight,localBlockers(),localBounds()))choices.push(x)
        }
      }
    }
    choices.sort((a,b)=>Math.abs(a-world.x)-Math.abs(b-world.x))
    if(choices.length){walk={x:choices[0],drop:true};stage='walk'}else sit()
  }
  function startWalk(forceCross=false) {
    const range=intervals(support,'walk').find(([a,b])=>world.x>=a&&world.x<=b&&b-a>=40)
    if(!range)return sit()
    const adjacent=geometry.platforms.find(p=>p.kind==='project'&&support.kind==='project'&&p.id!==support.id&&Math.abs(p.y-support.y)<1&&
      ((p.x>support.x&&p.x-support.x-support.w<=26&&p.x>=support.x+support.w)||
      (p.x<support.x&&support.x-p.x-p.w<=26&&p.x+p.w<=support.x)))
    if(adjacent&&(forceCross||Math.random()<.4)) {
      const dir=adjacent.x>support.x?1:-1,x=dir>0?support.x+support.w-10:support.x+10
      if(contains([range],x)){walk={x,cross:adjacent,dir};stage='walk';return}
    }
    const ends=range.filter(x=>Math.abs(x-world.x)>24)
    if(!ends.length)return sit()
    const end=ends[Math.floor(Math.random()*ends.length)]
    walk={x:world.x+Math.sign(end-world.x)*Math.min(Math.abs(end-world.x),between(40,95))};stage='walk'
  }
  function standingAction(name) {
    if(name==='drop')return approachDrop()
    if(name==='walk')return startWalk()
    if(name==='stretch'){startStretch();return}
    if(name==='hang'&&contains(intervals(support,'hang'),world.x)) {
      world.tick(1/120,{down:true});stage='hangDown';return
    }
    sit()
  }
  function choose() {
    if(quiet) {
      if(Math.random()<.7){wait=45;startReading('sketch',between(35,65))}else sit()
      return
    }
    const n=Math.random()
    if(n<.18){wait=25;startReading('read',between(18,32));return}
    if(n<.4&&safe('sit')){activity.play(['ledgeSit']);stage='rest';wait=between(18,30);return}
    const name=n>.9?'drop':n>.82?'hang':n>.7?'stretch':'walk'
    if(activity.active?!contains(intervals(support,'rise'),world.x):!safe('walk'))return sit()
    pending=name
    if(activity.active){activity.request('wake',world);stage='wake'}
    else {pending=null;standingAction(name)}
  }
  function update(dt) {
    time+=dt
    if(actorVisible()) {
      if(route) {
        world.tick(dt,{left:route.dir<0,right:route.dir>0,run:route.kind==='cross',allowAutoGrab:false})
        if(world.platform) {
          const p=route.documentTarget;route=null
          // Rebase after the engine's landing recovery, without moving the art.
          support=p;stage='land'
        }
      } else if(stage==='land') {
        world.tick(dt,{})
        if(world.state==='idle'){const x=world.x;place(support,x)}
      } else if(stage==='walk') {
        const delta=walk.x-world.x,speed=world.clipSpeed('walk')
        if(Math.abs(delta)<=speed*dt+.1) {
          world.tick(dt,{})
          const crossing=walk.cross,dir=walk.dir,dropping=walk.drop
          if(dropping){if(!drop('edge'))sit()}
          else if(crossing) {
            const plan=routeTo('cross',crossing,dir)
            if(plan) {
              world.tick(dt,{jump:true,run:true,left:dir<0,right:dir>0,allowAutoGrab:false})
              world.vy=plan.impulse;world.platforms=[plan.target];route={...plan,documentTarget:crossing};stage='cross';walk=null
            } else sit()
          } else sit()
        } else world.tick(dt,{left:delta<0,right:delta>0})
      } else if(stage==='waitingForAction') {
        world.tick(dt,{})
      } else if(stage==='stretch') {
        expression.tick(dt);if(!expression.active)sit()
      } else if(['hangDown','hangUp'].includes(stage)) {
        world.tick(dt,{})
        if(world.state==='hang'){stage='hang';wait=between(3,5)}
        else if(world.state==='idle')sit()
      } else if(stage==='hang') {
        world.tick(dt,{});wait-=dt
        if(wait<=0&&!drop('release')){world.tick(dt,{up:true});stage='hangUp'}
      } else if(stage==='wake') {
        activity.tick(dt,world)
        if(!activity.active){const name=pending;pending=null;standingAction(name)}
      } else {
        if(activity.active)activity.tick(dt,world);else world.tick(dt,{})
        wait-=dt;if(wait<=0)choose()
      }
      // Fail closed even if a late DOM change beats an observer callback.
      if(!clearPose(currentEnvelope(),world.x,actorY(),geometry.blockers,geometry.bounds))retire()
    }
    if(skyVisible()) {
      birdWait-=dt
      if(birdWait<=0&&flock.length===0){flock=[{x:-25,y:35,phase:0},{x:-65,y:49,phase:.7}];birdWait=between(45,70)}
      for(const b of flock)b.x+=dt*30
      flock=flock.filter(b=>b.x<innerWidth+40)
    } else flock=[]
    if(!actorVisible()&&!skyVisible())sync()
  }
  function draw() {
    // Retain the last safe frame during a coalesced measurement. A hover on
    // an unrelated card must not blank Ben on his unchanged divider.
    // A scroll/visibility event must still repaint an existing pose with the
    // current camera while geometry is pending; otherwise it sticks to glass.
    if(settling&&!disposed&&!placed)return
    clear()
    if(!ctx||!ready||!enabled()||disposed)return
    const dpr=Math.min(devicePixelRatio||1,2)
    if(dpr!==lastDPR)resizeCanvas()
    ctx.save();ctx.scale(dpr,dpr)
    const rect=container.getBoundingClientRect()
    if(actorVisible()) {
      ctx.save();ctx.translate(rect.left,rect.top+originY)
      if(!expressionRenderer?.draw(ctx,expression,world,theme,graphite))
        (['read','sketch'].includes(activity.name)?reading:graphite).draw(ctx,world,activity,theme)
      ctx.restore()
    }
    if(skyVisible()&&!motion.matches)for(const b of flock) {
      const y=Math.min(b.y,rect.top-32),box={x:b.x-15,y:y-15,w:30,h:30}
      const blocked=chrome.some(r=>overlaps(box,r,8))
      if(!blocked)birds.drawAsset(ctx,'bird-flap',theme?'dark':'light',b.x,y,24,.42,false,Math.floor((time+b.phase)*8)%5)
    }
    ctx.restore()
    canvas.dataset.state=placed?stage:'waiting'
    canvas.dataset.actor=placed?`${world.x.toFixed(1)},${actorY().toFixed(1)}`:''
  }
  const animation=scheduler({request:fn=>requestAnimationFrame(fn),cancel:id=>cancelAnimationFrame(id),update,draw})
  function sync() {
    measureChrome()
    const run=ready&&enabled()&&!settling&&visible&&!document.hidden&&!motion.matches&&(actorVisible()||skyVisible())
    canvas.dataset.running=String(run)
    if(run)animation.start();else animation.stop()
    draw()
  }
  function envelope(renderer,names,key) {
    const boxes=[]
    for(const name of names)for(const [index,id] of renderer.m.animations[name].frames.entries()) {
      const f=renderer.m.frames[id]
      if(renderer.images.filter(Boolean).some(im=>f.x+f.w>im.naturalWidth||f.y+f.h>im.naturalHeight))throw Error('Invalid document pose dimensions')
      const mask=masks.get(key+id,renderer.images.filter(Boolean).map(image=>({image,frame:f})))
      if(!mask)throw Error('Empty document pose')
      const [l,t,r,b]=mask.extent,offset=renderer.m.animations[name].visualOffsetsY?.[index]||0,s=world.scale
      const x=(l*f.w-f.anchor.x)*s,right=(r*f.w-f.anchor.x)*s
      // Include both facing directions, alpha sampling error and visual offsets.
      boxes.push({x:Math.min(x,-right)-2,y:(t*f.h-f.anchor.y+offset)*s-2,w:2*Math.max(Math.abs(x),Math.abs(right))+4,h:(b-t)*f.h*s+4})
    }
    return union(boxes)
  }
  function rebuildEnvelopes() {
    const sit=envelope(graphite,quiet?['groundSitHold']:['ledgeSit','ledgeDangle'],'g'),walk=envelope(graphite,['idle','walk','land'],'g')
    envelopes={sit,walk,rise:union([sit,walk,envelope(graphite,['ledgeSitDown','ledgeStandUp'],'g')]),
      hang:envelope(graphite,['hang','climbDown','climbUp'],'g'),
      flight:union([walk,envelope(graphite,['fallRelease','fallEdge','runJump','runJumpFall'],'g')])}
    if(reading){envelopes.read=union([sit,envelope(reading,['read'],'r')]);envelopes.sketch=union([sit,envelope(reading,['sketch'],'r')])}
    if(expressionRenderer){
      const e=expressionRenderer.m
      const art={m:{frames:{...e.frames,stand:graphite.m.frames.stand},animations:{stretch:{frames:e.animations.stretch.map(f=>f.frame)}}},images:expressionRenderer.images}
      envelopes.stretch=union([walk,envelope(art,['stretch'],'e')])
    }
  }
  async function ensureReading() {
    if(!readingLoad)readingLoad=(async()=>{
      const t=await assets.manifest(ROOT+'traversal/manifest.json')
      const animations={read:{frames:t.clips.read,fps:2,loop:true},sketch:{frames:t.clips.sketch,fps:1.5,loop:true}}
      const candidate=atlasRenderer(M.GraphiteRenderer,{frames:t.frames,animations},[ROOT+'traversal/atlas.png',ROOT+'traversal/atlas-dark.png'],assets,theme)
      await candidate.ready
      if(disposed)return
      let requestedTheme
      do {requestedTheme=theme;await candidate.ensureTheme(requestedTheme)} while(!disposed&&requestedTheme!==theme)
      if(disposed)return
      reading=candidate;Object.assign(activity.m.animations,animations);rebuildEnvelopes()
    })().catch(error=>{readingLoad=null;throw error})
    return readingLoad
  }
  async function startReading(name,duration) {
    const request=++intent
    try{await ensureReading()}catch{return false}
    if(disposed||request!==intent||!placed||motion.matches||!safe(name))return false
    activity.play([name]);stage=name;wait=duration;draw();return true
  }
  async function ensureExpression() {
    if(!expressionLoad)expressionLoad=(async()=>{
      const e=await assets.manifest(ROOT+'expression/manifest.json')
      const candidate=atlasRenderer(extra.SpriteExpression.ExpressionRenderer,e,[ROOT+'expression/atlas.webp',ROOT+'expression/atlas-dark.webp'],assets,theme)
      await candidate.ready
      if(disposed)return
      let requestedTheme
      do {requestedTheme=theme;await candidate.ensureTheme(requestedTheme)} while(!disposed&&requestedTheme!==theme)
      if(disposed)return
      expressionRenderer=candidate;expression.m=e;rebuildEnvelopes()
    })().catch(error=>{expressionLoad=null;throw error})
    return expressionLoad
  }
  async function startStretch() {
    const request=++intent
    stage='waitingForAction'
    try{await ensureExpression()}catch{if(!disposed)sit();return false}
    if(disposed||request!==intent)return false
    if(!placed||motion.matches||!safe('stretch')){if(placed)sit();return false}
    expression.request('stretch',world.facing);stage='stretch';draw();return true
  }
  async function load() {
    if(loading||ready||!enabled()||!ctx)return
    loading=true
    try {
      const [physics,g,r,a]=await Promise.all(['manifest.json','graphite/manifest.json','relaxation/manifest.json',...(!quiet?['ambient/manifest.json']:[])].map(path=>assets.manifest(ROOT+path)))
      if(disposed)return
      world=createPhysicsWorld(M.SpritePhysics,physics,{document:true})
      activity=new M.SpriteRelaxation.Relaxation(r)
      graphite=atlasRenderer(M.GraphiteRenderer,g,[ROOT+'graphite/atlas.webp',ROOT+'graphite/atlas-dark.webp'],assets,theme)
      expression=new extra.SpriteExpression.ExpressionController({animations:{}})
      if(!quiet){
        const manifest={assets:{'bird-flap':a.assets['bird-flap']}},urls=Object.fromEntries(['light','dark'].map(style=>{const f=a.assets['bird-flap'][style];return [f,ROOT+'ambient/'+f]}))
        birds=imageMapRenderer(M.SpriteAmbient.AmbientRenderer,manifest,urls,assets)
      }
      await Promise.all([graphite.ready,birds?.ensure(['bird-flap'],theme?'dark':'light'),document.fonts.ready])
      if(disposed)return
      let requestedTheme
      do {
        requestedTheme=theme
        await Promise.all([graphite.ensureTheme(requestedTheme),birds?.ensure(['bird-flap'],requestedTheme?'dark':'light')])
      } while(!disposed&&requestedTheme!==theme)
      if(disposed)return
      rebuildEnvelopes();ready=true;canvas.dataset.ready='true';invalidate()
    } catch(error) {
      if(!disposed){canvas.dataset.state='unavailable';clear()}
    } finally {loading=false}
  }
  async function setTheme(value) {
    const request=++themeRequest
    if(value===theme)return
    if(!ready){theme=value;return}
    try{
      let priorReading,priorExpression
      do {
        priorReading=reading;priorExpression=expressionRenderer
        await Promise.all([graphite.ensureTheme(value),reading?.ensureTheme(value),expressionRenderer?.ensureTheme(value),birds?.ensure(['bird-flap'],value?'dark':'light')])
        if(disposed||request!==themeRequest)return
      } while(priorReading!==reading||priorExpression!==expressionRenderer)
      if(disposed||request!==themeRequest)return
      theme=value;masks.dispose();rebuildEnvelopes();invalidate()
    }catch{/* Keep the current, decoded theme and posture if an optional theme fails. */}
  }
  listen(container,'document-world-layout',invalidate)
  listen(container,'load',geometryChanged,true)
  listen(window,'resize',()=>{load();geometryChanged()})
  listen(window,'scroll',sync,{passive:true})
  listen(document,'visibilitychange',sync)
  listen(document.fonts,'loadingdone',geometryChanged)
  listen(compact,'change',()=>{load();invalidate()})
  listen(motion,'change',()=>{if(placed){activity.reset();expression.cancel();retire()}invalidate()})
  const resize=new ResizeObserver(geometryChanged);resize.observe(container)
  const mutations=new MutationObserver(invalidate)
  mutations.observe(container,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['data-world-settled']})
  const visibility=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()});visibility.observe(container)
  // Local motion review only; no controls, globals or production API.
  if(process.env.NODE_ENV!=='production')canvas.__documentWorld={
    inspect:()=>({ready,placed,stage,settling,originY,geometry,envelopes,support,quiet,birds:flock.length,
      actor:placed?{x:world.x,y:actorY(),state:world.state,pose:at(currentEnvelope(),world.x,actorY())}:null,
      opportunities:ready&&geometry?geometry.platforms.map(p=>({id:p.id,kind:p.kind,y:p.y,
        sit:intervals(p,'sit'),walk:intervals(p,'walk'),hang:intervals(p,'hang')})):[]}),
    advance(seconds){for(let t=0;t<Math.min(seconds,90);t+=1/120)update(1/120);draw()},
    async review(name,id){
      intent++
      if(!ready||!geometry||motion.matches)return false
      if(id){const p=geometry.platforms.find(p=>p.id===id),ranges=p&&intervals(p,name==='sit'||name==='read'?'sit':'walk');if(!ranges?.length)return false;place(p,(ranges[0][0]+ranges[0][1])/2)}
      if(!placed)return false
      if(quiet&&name!=='sit'&&name!=='sketch')return false
      if(name==='sketch')return startReading('sketch',45)
      if(name==='drop')return drop()
      if(name==='read')return startReading('read',25)
      if(name==='sit'){sit();draw();return true}
      if(name==='cross'&&!activity.active){startWalk(true);draw();return stage==='walk'}
      if(activity.active&&!contains(intervals(support,'rise'),world.x))return false
      if(name==='stretch')await ensureExpression()
      name=name==='descend'?'drop':name
      if(activity.active){pending=name;activity.request('wake',world);stage='wake'}else standingAction(name)
      draw();return true
    },
  }
  resizeCanvas();load()
  return {setTheme,dispose(){disposed=true;abort.abort();assets.dispose();clearTimeout(measureTimer);animation.dispose();resize.disconnect();mutations.disconnect();visibility.disconnect();removers.forEach(remove=>remove());masks.dispose();delete canvas.__documentWorld;clear()}}
}
