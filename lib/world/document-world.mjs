import { WorldAssets, atlasRenderer, imageMapRenderer, memoizedFetchJSON } from './assets.mjs'
import { createPhysicsWorld } from './physics-adapter.mjs'
import { createCoreModules } from './core.mjs'
import installAmbient from './vendor/ambient.mjs'
import installExpression from './behavior/expression.mjs'
import { scheduler } from './scheduler.mjs'
import { SpriteHitMaps } from './scenery-edit.mjs'
import { readingRenderer, putAwayStudy } from './quiet-activities.mjs'
import { ReadingCadence } from './reading-cadence.mjs'
import { SketchCadence } from './sketch-cadence.mjs'
import { at, overlaps, union, clearPose, safeIntervals, contains, sameSurface, certifyRoute, measureDocument, anchoredLayer } from './document-geometry.mjs'
import { WORK_ENTRANCE, WORK_SIT_DOWN, createWorkEntrance, planWorkEntrance, entranceEnvelope, clippedFrames, openFrames } from './work-entrance.mjs'
import { CRAFT_ENTRANCE_CANDIDATES, craftEntranceCandidate, claimCraftEntrance, craftEntranceClaimed } from './craft-entrance.mjs'
import { TYPOGRAPHY, ExactExtents, extentBox, extentParts, selectTerrain, measureTypography, firstDividerWidth, supportBlockers, routePoseClear,
  perchX, entranceCandidates, certifyTitleStep, upwardFeasibility, stepOffFor } from './typography-terrain.mjs'

const ROOT='/sprite-world/'
const between=(a,b)=>a+Math.random()*(b-a)
const IDLE={active:false}
const CADENCES={read:ReadingCadence,sketch:SketchCadence}

// A DOM adapter over the shared physics, activity controllers, Graphite and
// ambient renderers. It owns no gait frames, gravity or independent sprite loop.
// `entrance:'climb'` is the divider pull-up; 'instant' is the earlier seat (rollback).
// `typography` enables the responsive Work terrain policy: wide dividers keep the
// approved divider world; compact layouts use settled Experience title lines.
// Coordinate spaces: DOM support geometry, blockers and the actor root are
// container-relative document coordinates; physics uses a local vertical domain
// (`originY`). `canvas` is a document-anchored actor layer positioned in
// container coordinates, so native scrolling carries Ben with his support and a
// pure scroll never repaints, remeasures or moves him. It is sized to the
// actor's occupied envelopes, never to the document or the viewport. `sky` is a
// small viewport strip for the ambient birds only (same scheduler and draw).
export function createDocumentWorld({canvas,sky:skyCanvas=/** @type {HTMLCanvasElement|null} */(null),container,dark=false,quiet=false,entrance:entranceOption='instant',typography:typographyPolicy=false,frames=/** @type {{request:(cb:(now:number)=>void)=>number,cancel:(id:number)=>void}|null} */(null),
  active=true,entranceConsumed:consumed=false,onEntranceConsumed=()=>{},craftEntrance=/** @type {string|undefined} */(undefined)}) {
  const ctx=canvas.getContext('2d'),skyCtx=skyCanvas?.getContext('2d'),M=createCoreModules(),extra={}
  if(!quiet)installAmbient(M)
  installExpression(extra)
  const motion=matchMedia('(prefers-reduced-motion: reduce)'),compact=matchMedia('(max-width: 639px)')
  const abort=new AbortController(),removers=[],masks=new SpriteHitMaps(),exact=new ExactExtents()
  typographyPolicy=typographyPolicy&&!quiet
  // Active terrain of the current/next placement. Scale changes only while unplaced.
  let terrain=null,terrainReason='waiting for settled layout',baseScale=.5,cadence=null,routeReport=null,landing=null
  // Development review overrides; production never changes them.
  let forceTerrain=null,reviewScale=null,contactOffset=TYPOGRAPHY.contactOffset,perchInset=TYPOGRAPHY.perchInset,perchId=null,diagnostics=false,forcedStep=null
  // Manifests are memoized for the page (see assets.mjs); images stay owned here.
  const assets=new WorldAssets({signal:abort.signal,fetchJSON:memoizedFetchJSON()})
  let disposed=false,suspended=!active,ready=false,loading=false,theme=dark,visible=true,settling=true
  let restoration=null,envelopesDirty=false
  let world,activity,graphite,reading,expression,expressionRenderer,birds,envelopes
  let readingLoad=null,expressionLoad=null,themeRequest=0,intent=0
  let geometry=null,originY=0,support=null,placed=false,stage='waiting',wait=0,pending=null,walk=null,route=null
  let measureTimer=null,time=0,birdWait=8,flock=[],chrome=[]
  // Actor layer in container CSS px; `painted` means it holds the current pose.
  let layer={x:0,y:0,w:0,h:0,ratio:0},layerPainted=false,viewKey='',skyKey=false,viewportKey=''
  // Development evidence only (never read by policy): paint and scroll work.
  const counters={paints:0,skyPaints:0,scrollEvents:0,scrollSyncs:0,measures:0,layerMoves:0,allocations:0}
  // Entrance state: consumed once for the runtime's initial placement only.
  // Craft entrance: production resolves to the shipped 'arrive' (or 'instant'
  // on rollback); development may review other candidates. See craft-entrance.mjs.
  let craftCandidate=quiet?craftEntranceCandidate(craftEntrance):'instant',craftReviewing=false,craftClaimed=false,craftArrival=null,reveal=null,nextSketch=false
  // Candidate B's reveal module is fetched only in development (dead code in production).
  let createDrawnReveal=null
  if(process.env.NODE_ENV!=='production'&&quiet)import('./craft-reveal.mjs').then(m=>{createDrawnReveal=m.createDrawnReveal}).catch(()=>{})
  let climb=null,entranceMode=quiet?(craftCandidate==='arrive'?'climb':'instant'):entranceOption,entranceConsumed=consumed,admission='waiting for settled divider'
  let stableCandidate=null,stableCount=0,stableAttempts=0,reviewFacing=1,paused=false,rate=1
  // The shipped policy suppresses compact widths; the typography policy decides
  // from measured geometry in `measure()` instead of a width breakpoint.
  const enabled=()=>typographyPolicy?innerHeight>=TYPOGRAPHY.minHeight:!compact.matches&&innerHeight>=400
  const typographic=()=>terrain==='typography'
  const local=p=>({...p,y:p.y-originY})
  const localBlockers=()=>geometry.blockers.map(local)
  const localBounds=()=>local(geometry.bounds)
  const actorY=()=>world.y+originY
  // A pose may rest on its own title line (feet, seat, legs, hands only); every
  // other glyph keeps its clearance. Divider terrain is unchanged.
  const blockersFor=(p=support)=>typographic()&&p?supportBlockers(geometry.blockers,p.id):geometry.blockers
  const intervals=(p,kind)=>envelopes[kind]?safeIntervals(p,envelopes[kind],blockersFor(p),geometry.bounds):[]
  const safe=(kind,x=world.x,y=actorY())=>!!envelopes[kind]&&clearPose(envelopes[kind],x,y,blockersFor(),geometry.bounds)
  const onScreen=(y,height=90)=>{const r=container.getBoundingClientRect();return r.top+y+height>0&&r.top+y-height<innerHeight}
  // No ambient birds on compact typography terrain.
  const skyVisible=()=>!quiet&&!typographic()&&container.getBoundingClientRect().top>85&&scrollY<60&&!!skyCtx
  // Viewport policy only: navigation chrome hides the actor; offscreen pauses him.
  const occluded=()=>{
    const rect=container.getBoundingClientRect(),box=at(currentEnvelope(),world.x+rect.left,actorY()+rect.top)
    return chrome.some(r=>overlaps(box,r,8))
  }
  const actorVisible=()=>placed&&onScreen(actorY())&&!occluded()
  function measureChrome() {
    chrome=[...document.querySelectorAll('header,nav,[role="navigation"],#footer')].map(e=>{
      const r=e.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}
    })
  }
  function listen(target,name,handler,options) {
    target.addEventListener(name,handler,options);removers.push(()=>target.removeEventListener(name,handler,options))
  }
  const ratio=()=>Math.min(devicePixelRatio||1,2)
  function clear() {ctx?.clearRect(0,0,canvas.width,canvas.height)}
  // Bounded actor layer: the container's width by the union of every pose
  // envelope (plus antialiasing pad), following the actor root vertically. It
  // contains any approved pose at the current root, including entrance and
  // traversal clips, and stays inside the container so it never adds overflow.
  function layerFor() {
    if(!placed||!ready||!enabled()||!geometry||!envelopes?.layer)return null
    const pad=12+(process.env.NODE_ENV!=='production'&&diagnostics?220:0)
    return anchoredLayer(geometry.bounds,envelopes.layer,actorY(),pad)
  }
  // Returns true when the layer moved or was (re)allocated, which clears it.
  function placeLayer(next) {
    const r=next?ratio():0,w=next?.w??0,h=next?.h??0,x=next?.x??0,y=next?.y??0
    const resized=w!==layer.w||h!==layer.h||r!==layer.ratio,moved=x!==layer.x||y!==layer.y
    if(!resized&&!moved)return false
    if(resized) {
      canvas.width=Math.round(w*r);canvas.height=Math.round(h*r)
      if(canvas.style){canvas.style.width=w+'px';canvas.style.height=h+'px'}
      if(w)counters.allocations++
    }
    if(moved&&canvas.style)canvas.style.transform=`translate(${x}px,${y}px)`
    if(moved)counters.layerMoves++
    layer={x,y,w,h,ratio:r};layerPainted=false
    return true
  }
  function releaseLayers() {
    placeLayer(null)
    if(canvas.width||canvas.height){canvas.width=0;canvas.height=0}
    if(skyCanvas){skyCanvas.width=0;skyCanvas.height=0}
  }
  function invalidate() {
    if(disposed||suspended)return
    settling=true;animation.stop();clearTimeout(measureTimer)
    // Let ResizeObserver, font/image changes and reveal callbacks converge.
    measureTimer=setTimeout(measure,180)
  }
  function geometryChanged() {
    if(disposed||suspended)return
    if(!ready||!placed){invalidate();return}
    // Real viewport/font/media changes need immediate clearance and buffer
    // validation. Only reveal/hover churn uses the coalesced quiet interval.
    clearTimeout(measureTimer);animation.stop();measure()
  }
  function retire(why='retired') {
    climb?.cancel(why)
    intent++;placed=false;support=null;route=null;walk=null;pending=null;stage='waiting';cadence=null;landing=null
    craftArrival=null;reveal?.dispose();reveal=null;nextSketch=false
    activity?.reset();expression?.cancel();canvas.dataset.state='waiting';canvas.dataset.actor=''
  }
  function sit(instant=false) {
    intent++;walk=null;pending=null;cadence=null
    const standing=!activity.active
    world.vx=world.vy=0;world.setState('idle')
    // Craft (quiet) uses the same approved ledge seat on its hairline as Work's dividers.
    const seat=motion.matches?'ledgeSit':'ledgeDangle'
    // On typography a standing actor sits through the native sit-down; only an
    // initial (instant) placement appears already seated.
    if(typographic()&&standing&&!instant&&!motion.matches&&framesClear([WORK_SIT_DOWN[0]],world.x,actorY(),world.facing,support,landing?.stepOff)){activity.play([WORK_SIT_DOWN[0],seat]);stage='sit'}
    // Craft: a standing actor sits through the native sit-down on the hairline.
    else if(quiet&&standing&&!instant&&!motion.matches&&safe('rise')){activity.play([WORK_SIT_DOWN[0],seat]);stage='sit'}
    else if(safe('sit')) {activity.play([seat]);stage='sit'}
    else {activity.reset();stage='idle'}
    wait=quiet?between(20,45):typographic()?between(18,40):between(14,25)
  }
  function place(p,x,plan=null,instant=true) {
    climb?.cancel('superseded')
    // Keep the legacy physics' local vertical domain around the active surface.
    // Document coordinates and DOM measurement are never altered.
    expression.cancel();activity.reset();originY=p.y-200;support=p
    world.platforms=geometry.platforms.map(local);world.platform=local(p);world.obstacles=[]
    world.x=x;world.y=200;world.facing=plan?.facing??(instant?(quiet&&x>p.x+p.w/2?-1:1):world.facing);world.elapsed=0;world.distance=0
    placed=true
    if(!plan)return sit(instant)
    // The canonical actor already holds its final root; only presentation moves.
    intent++;walk=null;pending=null;world.vx=world.vy=0;world.setState('idle');stage='entrance';climb.start(plan)
  }
  function releaseEntrance(why) {
    craftArrival=null
    // Craft arrival: seated after arriving, the sketchbook comes out shortly.
    if(why==='completed'&&quiet){stage='sit';wait=between(1,2.2);nextSketch=true}
    else if(why==='completed'){stage='sit';wait=typographic()?between(20,35):between(14,25)}
    else if(placed&&(why==='skipped'||why==='review'))sit()
    announce()
  }
  function announce() {
    if(process.env.NODE_ENV==='production')return
    canvas.dataset.entrance=stage==='entrance'?climb.phase:climb?.handoffs?'released':entranceConsumed?'declined':'waiting'
    canvas.dispatchEvent(new CustomEvent('document-world-entrance',{detail:entranceSnapshot()}))
  }
  function entranceSnapshot() {
    const s=climb?.snapshot(),pose=stage==='entrance'?climb.pose():null,r=container.getBoundingClientRect()
    return {mode:entranceMode,consumed:entranceConsumed,admission,stage,paused,rate,
      owner:stage==='entrance'?(quiet?'Craft entrance':'Work entrance'):reveal?'Craft reveal':placed?(quiet?'Craft autonomy':'Work autonomy'):'none',
      candidate:craftCandidate,reveal:reveal?.snapshot()??null,arrival:craftArrival?{...craftArrival}:null,
      phase:stage==='entrance'?s.phase:placed?'autonomous':'waiting',age:s?.age??0,total:s?.total??0,reason:s?.reason??'',
      handoffs:s?.handoffs??0,starts:s?.starts??0,history:s?.history??[],plan:s?.plan??null,
      support:support?{id:support.id,kind:support.kind,x:support.x,y:support.y,w:support.w}:null,divider:support?.rect??null,
      root:placed&&world?{x:world.x,y:actorY(),viewportX:world.x+r.left,viewportY:actorY()+r.top}:null,
      scale:world?.scale??null,facing:world?.facing??null,frame:pose?.frame??(placed&&graphite?graphite.selection(world,activity)?.id:null),
      revealOffset:pose?.offsetY??0,clipY:pose?.clip?actorY():null,
      terrain:terrain??'none',terrainReason,policy:typographyPolicy?'responsive':'shipped',
      review:{force:forceTerrain,scale:reviewScale,contactOffset,perchInset,perch:perchId,diagnostics},
      contactY:typographic()&&support?support.y:null,activity:activity?.name??null,cadence:cadence?.controller.snapshot()??null,
      surfaces:typographic()&&geometry?geometry.platforms.map(p=>({id:p.id,label:p.label,primary:p.primary,x:p.x,y:p.y,w:p.w,word:p.word})):[],
      routes:routeReport,layer:layerSnapshot(r)}
  }
  // Development inspection of the coordinate spaces and attachment evidence.
  function layerSnapshot(r=container.getBoundingClientRect()) {
    const c=canvas.getBoundingClientRect?.()
    return {...layer,bytes:canvas.width*canvas.height*4,backing:[canvas.width,canvas.height],painted:layerPainted,
      viewportLeft:c?c.left:r.left+layer.x,viewportTop:c?c.top:r.top+layer.y,
      // Rendered root minus the DOM support, through the layer's actual position.
      registration:placed&&support&&c?{support:support.id,document:+(actorY()-support.y).toFixed(3),
        viewport:+((c.top+actorY()-layer.y)-(r.top+support.y)).toFixed(3)}:null,
      sky:skyCanvas?{backing:[skyCanvas.width,skyCanvas.height],bytes:skyCanvas.width*skyCanvas.height*4}:null,
      visible:placed&&actorVisible(),onScreen:placed&&onScreen(actorY()),occluded:placed&&occluded(),
      scrollY,policy:document.querySelector?.('main')?.dataset?.scrollPolicy??null,counters:{...counters}}
  }
  // Compact typography admission. Order: preferred contact on the primary
  // (current role) title, nearby contacts on the same line, other titles in
  // view, then an instant seat if safe; otherwise no actor at all.
  function perchOrder() {
    const lines=geometry.platforms.filter(p=>onScreen(p.y))
    const rank=p=>perchId?(p.id===perchId||p.surface===perchId?0:1):p.primary?0:1
    // Prefer the last rendered line of a wrapped title (the end of the role).
    return lines.sort((a,b)=>rank(a)-rank(b)||(a.surface===b.surface?b.line-a.line:a.y-b.y))
  }
  function hiddenBox() {return envelopes.entranceHidden}
  function admitTypography() {
    const lines=perchOrder()
    if(!lines.length){admission='no title in view';return announce()}
    const first=lines[0],preferred=perchX(first,hiddenBox(),perchInset)
    const seat=()=>{
      for(const p of lines) {
        const choices=intervals(p,'sit')
        if(!choices.length)continue
        const x=p===first&&contains(choices,preferred)?preferred:choices.map(([a,b])=>Math.max(a,Math.min(b,perchX(p,hiddenBox(),perchInset))))
          .sort((a,b)=>Math.abs(a-preferred)-Math.abs(b-preferred))[0]
        place(p,x);return true
      }
      admission+=' · no safe title perch: character suppressed';return false
    }
    if(entranceConsumed||entranceMode!=='climb'){seat();return announce()}
    if(motion.matches){entranceConsumed=true;admission='reduced motion keeps the still seated pose';seat();return announce()}
    if(!sameSurface(stableCandidate,first)){stableCandidate=first;stableCount=1}else stableCount++
    if(stableCount<WORK_ENTRANCE.stableMeasures) {
      if(++stableAttempts>WORK_ENTRANCE.maxStableAttempts){entranceConsumed=true;admission='title did not settle';seat();return announce()}
      admission='confirming settled title'
      clearTimeout(measureTimer);measureTimer=setTimeout(measure,WORK_ENTRANCE.stableDelay*1000);return announce()
    }
    measureChrome()
    const r=container.getBoundingClientRect(),view={left:r.left,top:r.top,width:document.documentElement.clientWidth||innerWidth,height:innerHeight}
    const reasons=[]
    for(const p of lines) {
      const ranges=intervals(p,'entrance'),want=perchX(p,hiddenBox(),perchInset)
      const xs=entranceCandidates(p,hiddenBox(),ranges,want)
      let plan=planWorkEntrance({platform:p,preferredX:xs[0]??want,ranges:xs.length?ranges:[],box:envelopes.entrance,view,chrome,surface:'title'})
      if(plan.ok&&!xs.length)plan={ok:false,reason:'climb would show outside the lettering'}
      for(const x of xs.slice(1)) {
        if(plan.ok)break
        plan=planWorkEntrance({platform:p,preferredX:x,ranges:[[x,x]],box:envelopes.entrance,view,chrome,surface:'title'})
      }
      if(plan.ok) {
        entranceConsumed=true
        admission=p===first&&Math.abs(plan.x-want)<.01?'admitted':`admitted at a fallback contact (${p===first?'nearby on the same title':p.id})`
        place(p,plan.x,{...plan,facing:reviewFacing});return announce()
      }
      reasons.push(`${p.id}: ${plan.reason}`)
    }
    entranceConsumed=true;admission=reasons[0]??'no title admitted the climb'
    seat();announce()
  }
  // Exact occupied pose of a (trial) world, in document coordinates.
  function precisePose(w=world,a=w===world?activity:IDLE) {
    const sel=graphite.selection(w,a),f=sel&&graphite.m.frames[sel.id]
    const e=f&&exact.get('g'+sel.id,graphite.images,f)
    return e?at(extentBox(e,w.scale,{facing:w.facing,offsetY:sel.offsetY||0}),w.x,w.y+originY):at(envelopes.flight,w.x,w.y+originY)
  }
  // The same pose as an occupied profile (one box per 8-atlas-row slab).
  function poseParts(w=world,a=w===world?activity:IDLE) {
    const sel=graphite.selection(w,a),f=sel&&graphite.m.frames[sel.id]
    const e=f&&exact.get('g'+sel.id,graphite.images,f)
    return e?extentParts(e,w.scale,{facing:w.facing,offsetY:sel.offsetY||0}).map(b=>at(b,w.x,w.y+originY)):[at(envelopes.flight,w.x,w.y+originY)]
  }
  // Facing-specific occupied profiles of whole clips (typography only), e.g. the
  // native sit-down whose standing first frame is taller than the seat.
  function framesClear(names,x=world.x,y=actorY(),facing=world.facing,p=support,stepOff=null) {
    const blockers=blockersFor(p)
    for(const name of names)for(const id of graphite.m.animations[name].frames) {
      const e=exact.get('g'+id,graphite.images,graphite.m.frames[id])
      if(!e||!routePoseClear(extentParts(e,world.scale,{facing}).map(b=>at(b,x,y)),blockers,geometry.bounds,[],0,stepOff).ok)return false
    }
    return true
  }
  // Typography routes and landings check the exact current frame; all other
  // poses use their certified envelope against the support-aware blockers.
  function poseSafe() {
    if(typographic()&&(route?.kind==='step'||stage==='land'))
      return routePoseClear(poseParts(),geometry.blockers,geometry.bounds,(route??landing)?.contacts??[support.id],TYPOGRAPHY.legBand*world.scale,(route??landing)?.stepOff).ok
    return clearPose(currentEnvelope(),world.x,actorY(),blockersFor(),geometry.bounds)
  }
  // Choose the terrain from measured geometry (responsive policy only).
  function measureTerrain() {
    if(!typographyPolicy){terrain='divider';terrainReason='shipped divider policy';return measureDocument(container,{quiet})}
    const type=measureTypography(container,{contactOffset})
    const choice=selectTerrain({height:innerHeight,dividerWidth:firstDividerWidth(container),typography:type.platforms.length,current:terrain,force:forceTerrain})
    terrainReason=choice.reason+(type.unsettled.length&&choice.terrain!=='divider'?` · waiting for ${type.unsettled.length} title(s) to settle`:'')
    if(placed&&choice.terrain!==terrain)retire('terrain changed')
    if(choice.terrain==='none'){if(placed)retire('terrain unavailable');return null}
    if(!placed)applyTerrain(choice.terrain)
    return terrain==='typography'?type:measureDocument(container,{quiet})
  }
  function applyTerrain(next) {
    const scale=next==='typography'?(reviewScale??TYPOGRAPHY.scale):baseScale
    const changed=next!==terrain||Math.abs(world.scale-scale)>1e-9
    terrain=next;world.scale=scale
    if(changed)rebuildEnvelopes()
  }
  // Admission for the initial placement. A divider that fits a seat but not
  // the complete climb uses the shipped seated placement once; it never loops.
  function admit(p,x) {
    if(quiet&&craftCandidate!=='instant')return admitCraft(p,x)
    if(entranceConsumed||entranceMode!=='climb')return place(p,x)
    if(motion.matches){entranceConsumed=true;admission='reduced motion keeps the still seated pose';place(p,x);return announce()}
    if(!sameSurface(stableCandidate,p)){stableCandidate=p;stableCount=1}else stableCount++
    if(stableCount<WORK_ENTRANCE.stableMeasures) {
      if(++stableAttempts>WORK_ENTRANCE.maxStableAttempts){entranceConsumed=true;admission='divider did not settle';place(p,x);return announce()}
      admission='confirming settled divider'
      clearTimeout(measureTimer);measureTimer=setTimeout(measure,WORK_ENTRANCE.stableDelay*1000);return announce()
    }
    measureChrome()
    const r=container.getBoundingClientRect()
    const plan=planWorkEntrance({platform:p,preferredX:x,ranges:intervals(p,'entrance'),box:envelopes.entrance,
      view:{left:r.left,top:r.top,width:document.documentElement.clientWidth||innerWidth,height:innerHeight},chrome})
    entranceConsumed=true;admission=plan.ok?'admitted':plan.reason
    if(plan.ok)place(p,plan.x,{...plan,facing:reviewFacing});else place(p,x)
    announce()
  }
  // Craft entrance admission. Every refusal keeps the approved seated
  // placement; nothing is retried in a loop.
  function admitCraft(p,x) {
    const store=(()=>{try{return window.sessionStorage}catch{return undefined}})()
    // Claim once per runtime: the stability retry below re-enters admission.
    if(!entranceConsumed&&!craftReviewing&&!craftClaimed){if(claimCraftEntrance(store))craftClaimed=true;else{entranceConsumed=true;admission='already arrived this session: approved seat'}}
    if(entranceConsumed)return place(p,x)
    entranceConsumed=true
    if(motion.matches){admission='reduced motion keeps the still seated pose';place(p,x);return announce()}
    if(craftCandidate==='drawn'){admission=createDrawnReveal?'admitted':'reveal module unavailable: approved seat';place(p,x);reveal=createDrawnReveal?.()??null;return announce()}
    // Candidate A: confirm a settled hairline first, like Work's divider.
    if(!sameSurface(stableCandidate,p)){stableCandidate=p;stableCount=1}else stableCount++
    if(stableCount<WORK_ENTRANCE.stableMeasures) {
      entranceConsumed=false
      if(++stableAttempts>WORK_ENTRANCE.maxStableAttempts){entranceConsumed=true;admission='hairline did not settle';place(p,x);return announce()}
      admission='confirming settled hairline'
      clearTimeout(measureTimer);measureTimer=setTimeout(measure,WORK_ENTRANCE.stableDelay*1000);return announce()
    }
    measureChrome()
    // Climb at the far end of the clear corridor, then walk to the usual place.
    const r=container.getBoundingClientRect(),ranges=intervals(p,'entrance'),walks=intervals(p,'walk')
    const corridor=ranges.filter(([a,b])=>walks.some(([c,d])=>a<=d&&b>=c)).sort((u,v)=>v[1]-u[1])[0]
    const plan=planWorkEntrance({platform:p,preferredX:corridor?corridor[1]:x,ranges:corridor?[corridor]:[],box:envelopes.entrance,
      view:{left:r.left,top:r.top,width:document.documentElement.clientWidth||innerWidth,height:innerHeight},chrome,surface:'craft'})
    const lane=plan.ok&&walks.find(([a,b])=>plan.x>=a&&plan.x<=b&&x>=a&&x<=b)
    if(!plan.ok||!lane||!clearPose(envelopes.sit,x,p.y,blockersFor(p),geometry.bounds)){
      admission=plan.ok?'no clear walk from the climb to the seat':plan.reason;place(p,x);return announce()
    }
    admission='admitted';craftArrival={x,walking:false,from:plan.x}
    place(p,plan.x,{...plan,facing:x<plan.x?-1:1});return announce()
  }
  function currentEnvelope() {
    if(stage==='entrance')return envelopes.entrance
    return envelopes[route?'flight':expression.active?'stretch':stage==='read'?'read':stage==='sketch'?'sketch':
      ['hang','hangDown','hangUp'].includes(stage)?'hang':['sit','rest'].includes(stage)?'sit':activity.active?'rise':'walk']
  }
  function measure() {
    if(disposed||suspended||!ready)return
    settling=false;counters.measures++;viewportKey=viewport()
    if(!enabled()){geometry=measureDocument(container,{quiet});retire();flock=[];sync();return}
    const measured=measureTerrain()
    if(!measured){geometry=measureDocument(container,{quiet});flock=[];sync();announce();return}
    geometry=measured
    // A suspended activity is never resumed against stale DOM coordinates.
    // Semantic support first, then normal safe admission; no raw y restoration.
    if(restoration&&!placed) {
      const saved=restoration;restoration=null
      const p=geometry.platforms.find(p=>saved.semantic ? p.semantic===saved.semantic : p.id===saved.id)
      const ranges=p&&intervals(p,'sit')
      if(ranges?.length) {
        const x=ranges.map(([a,b])=>Math.max(a,Math.min(b,saved.x))).sort((a,b)=>Math.abs(a-saved.x)-Math.abs(b-saved.x))[0]
        place(p,x);world.facing=saved.facing
      }
    }
    if(placed) {
      const next=geometry.platforms.find(p=>sameSurface(p,support))
      const target=route&&geometry.platforms.find(p=>sameSurface(p,route.documentTarget))
      const routeValid=!route||(target&&(route.kind==='step'?stepValid(next,target):
        certifyRoute(world,{kind:'continue',target:local(target),dir:route.dir},envelopes.flight,localBlockers(),localBounds())))
      if(next)support=next
      if(!next||!routeValid||!poseSafe())retire('geometry changed')
      else if(!route){world.platforms=geometry.platforms.map(local);world.platform=local(next)}
    }
    if(!placed&&typographic())admitTypography()
    else if(!placed) {
      for(const p of geometry.platforms) {
        if(!onScreen(p.y))continue
        const choices=intervals(p,'sit')
        if(!choices.length)continue
        const [a,b]=choices.reduce((best,v)=>v[1]-v[0]>best[1]-best[0]?v:best)
        // Craft: settle toward the far end of the hairline, away from its
        // heading, already sketching (the reading pack is preloaded).
        admit(p,quiet?a+(b-a)*.72:(a+b)/2)
        if(quiet&&placed&&stage!=='entrance'&&!reveal)startReading('sketch',between(50,110))
        break
      }
    }
    if(entranceConsumed)onEntranceConsumed()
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
  // Typography routes. Down: walk to the end of the current title and step off
  // with the native edge fall onto the adjacent title below. Each candidate is
  // trialled from its exact start with the original physics at 1/120 s.
  // `relaxed` is the development-only review candidate (see TYPOGRAPHY.stepOffMargin).
  function certifyStep(from,target,dir,start=null,relaxed=false) {
    let trial=world
    if(start!==null){trial=Object.assign(new world.constructor(world.m),world,{x:start,y:from.y-originY,vx:0,vy:0,platform:local(from),facing:dir});trial.state='idle';trial.elapsed=0;trial.distance=0}
    const legBand=TYPOGRAPHY.legBand*world.scale,blockers=geometry.blockers,bounds=geometry.bounds
    const stepOff=relaxed?stepOffFor(from,dir,world.scale):null
    return certifyTitleStep({world:trial,support:local(from),target:local(target),dir,legBand,bounds:local(bounds),
      blockers:blockers.map(local),poseBox:t=>poseParts(t,IDLE).map(local),stepOff,
      landing:x=>framesClear([WORK_SIT_DOWN[0]],x,target.y,dir,target,stepOff)&&clearPose(envelopes.sit,x,target.y,blockersFor(target),geometry.bounds)})
  }
  function stepValid(from,target) {
    if(!from||!target)return false
    return certifyStep(from,target,route.dir,null,!!route.relaxed).ok
  }
  function stepCandidates(from=support) {
    const out=[],range=intervals(from,'walk').find(([a,b])=>world.x>=a-1&&world.x<=b+1)
    const below=geometry.platforms.filter(p=>p.kind==='title'&&p.y>from.y+TYPOGRAPHY.stepMin&&p.y<from.y+TYPOGRAPHY.stepMax).sort((a,b)=>a.y-b.y)
    // Prefer the adjacent title row; farther rows are considered only if it has no route.
    for(const target of below) {
      for(const dir of [1,-1]) {
        if(!range){out.push({from:from.id,target:target.id,dir,ok:false,reason:'cannot stand here (no clear standing interval)'});continue}
        const x=dir>0?range[1]:range[0],result=certifyStep(from,target,dir,x)
        // Development review: the best relaxed step-off candidate, never autonomous.
        const candidate=process.env.NODE_ENV!=='production'&&!result.ok?certifyStep(from,target,dir,x,true):null
        out.push({from:from.id,target:target.id,dir,x,ok:result.ok,reason:result.ok?'certified':result.reason,landingX:result.landingX,at:result.at,
          path:result.ok?result.path:candidate?.ok?candidate.path:result.path,
          candidate:candidate&&{ok:candidate.ok,reason:candidate.ok?'review candidate (relaxed step-off)':candidate.reason,landingX:candidate.landingX}})
      }
      if(out.some(r=>r.ok&&r.target===target.id))break
    }
    for(const upper of geometry.platforms.filter(p=>p.kind==='title'&&p.y<from.y-TYPOGRAPHY.stepMin&&p.y>from.y-TYPOGRAPHY.stepMax).sort((a,b)=>b.y-a.y).slice(0,1)) {
      const grip=exact.get('ggrip0',graphite.images,graphite.m.frames.grip0),stand=exact.get('gstand',graphite.images,graphite.m.frames.stand)
      const up=upwardFeasibility({lower:from,upper,hang:grip.b*world.scale,stand:-stand.t*world.scale,scale:world.scale})
      out.push({from:from.id,target:upper.id,dir:0,up:true,ok:false,reason:up.reason})
    }
    routeReport={support:from.id,scale:world.scale,candidates:out.map(({path,...r})=>r),paths:out.filter(r=>r.path).map(r=>({target:r.target,dir:r.dir,ok:r.ok,path:r.path}))}
    return out
  }
  function approachStep(forced=null) {
    const relaxed=!!forced?.relaxed
    const candidates=stepCandidates().filter(r=>(relaxed?r.ok||r.candidate?.ok:r.ok)&&!r.up&&(!forced?.target||r.target===forced.target&&(!forced.dir||r.dir===forced.dir)))
    candidates.sort((a,b)=>Math.abs(a.x-world.x)-Math.abs(b.x-world.x))
    const pick=candidates[0]
    if(!pick){sit();return false}
    walk={x:pick.x,step:{target:geometry.platforms.find(p=>p.id===pick.target),dir:pick.dir,relaxed:relaxed&&!pick.ok}};stage='walk';return true
  }
  function startStep({target,dir,relaxed=false}) {
    if(!target)return false
    const result=certifyStep(support,target,dir,null,relaxed)
    if(!result.ok)return false
    activity.reset();expression.cancel();walk=null;cadence=null
    route={kind:'step',dir,target:local(target),documentTarget:target,contacts:[support.id,target.id],stepOff:relaxed?stepOffFor(support,dir,world.scale):null,relaxed,impulse:0}
    world.platforms=[local(support),local(target)];stage='drop';return true
  }
  function chooseTypography() {
    const n=Math.random()
    // The wait guards against an unavailable optional pack re-choosing every step.
    if(n<.2){wait=between(10,20);startReading('read',between(25,60));return}
    if(n<.34){wait=between(10,20);startReading('sketch',between(30,70));return}
    if(n<.56&&safe('sit')){cadence=null;activity.play(['ledgeSit']);stage='rest';wait=between(20,40);return}
    // No hanging on typography; descending is rare and only along certified routes.
    wait=between(8,16)
    const name=n>.93?'drop':n>.8?'stretch':'walk'
    if(activity.active?!contains(intervals(support,'rise'),world.x):!safe('walk'))return sit()
    pending=name
    if(activity.active){activity.request('wake',world);stage='wake'}
    else {pending=null;standingAction(name)}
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
    // Typography walks are proportionally shorter at the smaller actor scale.
    const reach=typographic()?world.scale/baseScale:1
    walk={x:world.x+Math.sign(end-world.x)*Math.min(Math.abs(end-world.x),between(40,95)*reach)};stage='walk'
  }
  function standingAction(name) {
    if(name==='drop'){const forced=forcedStep;forcedStep=null;return typographic()?approachStep(forced):approachDrop()}
    if(name==='walk')return startWalk()
    if(name==='stretch'){startStretch();return}
    if(name==='hang'&&contains(intervals(support,'hang'),world.x)) {
      world.tick(1/120,{down:true});stage='hangDown';return
    }
    sit()
  }
  function choose() {
    if(quiet)return chooseCraft()
    if(typographic())return chooseTypography()
    const n=Math.random()
    if(n<.18){wait=25;startReading('read',between(18,32));return}
    if(n<.4&&safe('sit')){activity.play(['ledgeSit']);stage='rest';wait=between(18,30);return}
    const name=n>.9?'drop':n>.82?'hang':n>.7?'stretch':'walk'
    if(activity.active?!contains(intervals(support,'rise'),world.x):!safe('walk'))return sit()
    pending=name
    if(activity.active){activity.request('wake',world);stage='wake'}
    else {pending=null;standingAction(name)}
  }
  // Craft is about observation and creation: long irregular sketching (the
  // approved cadence includes considered pauses and rare outward looks), quiet
  // seated rests, and only occasionally a few steps along the same hairline
  // before sitting down again. No drops, hangs, crossings or birds.
  function chooseCraft() {
    // After the arrival (or a reviewed reveal), the sketchbook comes out first.
    if(nextSketch){nextSketch=false;wait=between(10,20);startReading('sketch',between(50,120));return}
    const n=Math.random()
    if(n<.56){wait=between(10,20);startReading('sketch',between(50,120));return}
    if(n<.88&&safe('sit')){cadence=null;activity.play([n<.74||motion.matches?'ledgeSit':'ledgeDangle']);stage='rest';wait=between(25,60);return}
    wait=between(8,16)
    if(activity.active?!contains(intervals(support,'rise'),world.x):!safe('walk'))return sit()
    pending='walk'
    if(activity.active){activity.request('wake',world);stage='wake'}
    else {pending=null;standingAction('walk')}
  }
  function update(dt) {
    if(disposed||suspended)return
    time+=dt
    if(actorVisible()) {
      // Candidate B owns presentation only; the seated actor continues natively.
      if(reveal){reveal.tick(dt);if(reveal.done){reveal.dispose();reveal=null;nextSketch=true;wait=0}}
      if(stage==='entrance') {
        // Exclusive owner: no ordinary choice, walk or physics tick.
        climb.tick(dt)
      } else if(route) {
        world.tick(dt,{left:route.dir<0,right:route.dir>0,run:route.kind==='cross',allowAutoGrab:false})
        // A title step starts on its departure line; only the target ends it.
        if(world.platform&&world.platform.id===route.target.id) {
          const p=route.documentTarget;if(route.kind==='step')landing={contacts:route.contacts,stepOff:route.stepOff};route=null
          // Rebase after the engine's landing recovery, without moving the art.
          support=p;stage='land'
        }
      } else if(stage==='land') {
        world.tick(dt,{})
        if(world.state==='idle'){const x=world.x;typographic()?place(support,x,null,false):place(support,x);landing=null}
      } else if(stage==='walk') {
        const delta=walk.x-world.x,speed=world.clipSpeed('walk')
        if(Math.abs(delta)<=speed*dt+.1) {
          world.tick(dt,{})
          const crossing=walk.cross,dir=walk.dir,dropping=walk.drop,step=walk.step
          if(step){if(!startStep(step))sit()}
          else if(dropping){if(!drop('edge'))sit()}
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
        // A seated cadence advances on this world step only while its clip plays.
        if(cadence){if(activity.name===cadence.kind)cadence.controller.tick(dt);else cadence=null}
        wait-=dt
        if(wait<=0) {
          // Typography: put the book/sketchbook away while seated before anything else.
          if((typographic()||quiet)&&['read','sketch'].includes(stage)&&putAwayStudy(activity)){cadence=null;stage='sit';wait=between(4,10)}
          else choose()
        }
      }
      // Fail closed even if a late DOM change beats an observer callback.
      if(placed&&!poseSafe())retire('unsafe pose')
    }
    if(skyVisible()) {
      birdWait-=dt
      if(birdWait<=0&&flock.length===0){flock=[{x:-25,y:35,phase:0},{x:-65,y:49,phase:.7}];birdWait=between(45,70)}
      for(const b of flock)b.x+=dt*30
      flock=flock.filter(b=>b.x<innerWidth+40)
    } else flock=[]
    if(!actorVisible()&&!skyVisible())sync()
  }
  // `force` repaints the current pose (state changes, measurement, lifecycle).
  // Scheduler frames repaint only an actor that can advance, or a moved layer.
  // An offscreen actor keeps its last painted pose in the document, so it is
  // already attached when scrolled back into view.
  function draw(force=true,actor=true) {
    if(disposed||suspended)return
    // Retain the last safe frame during a coalesced measurement. A hover on
    // an unrelated card must not blank Ben on his unchanged divider.
    if(settling&&!disposed&&!placed)return
    if(!ctx||!ready||!enabled()||disposed){releaseLayers();return}
    const rect=container.getBoundingClientRect(),moved=placeLayer(layerFor())
    if(layer.w&&placed&&occluded()){if(layerPainted||moved){clear();layerPainted=false}}
    else if(layer.w&&(force||moved||!layerPainted||actor&&actorVisible())) {
      clear();counters.paints++
      ctx.save();ctx.scale(canvas.width/layer.w,canvas.height/layer.h);ctx.translate(-layer.x,originY-layer.y)
      const pose=stage==='entrance'?climb.pose():null
      const paintNative=g=>{if(!expressionRenderer?.draw(g,expression,world,theme,graphite))
        (['read','sketch','readPutAway','sketchPutAway'].includes(activity.name)?reading:graphite).draw(g,world,activity,theme)}
      if(pose)drawClimb(pose)
      // Candidate B: the native pose, masked while it is sketched in.
      else if(reveal&&!reveal.revealed)reveal.draw(ctx,at(currentEnvelope(),world.x,world.y),canvas.width/layer.w,paintNative)
      else paintNative(ctx)
      ctx.restore()
      if(process.env.NODE_ENV!=='production'&&diagnostics&&geometry)drawDiagnostics()
      layerPainted=true
    }
    drawSky(rect)
    canvas.dataset.state=placed?stage:'waiting'
    canvas.dataset.actor=placed?`${world.x.toFixed(1)},${actorY().toFixed(1)}`:''
  }
  // Viewport-relative birds on a strip allocated only while a flock is in view.
  function drawSky(rect) {
    if(!skyCanvas)return
    const show=skyVisible()&&!motion.matches&&flock.length>0
    if(!show){if(skyCanvas.width){skyCanvas.width=0;skyCanvas.height=0}return}
    const r=ratio(),w=Math.round(innerWidth*r),h=Math.round(80*r)
    if(skyCanvas.width!==w||skyCanvas.height!==h){skyCanvas.width=w;skyCanvas.height=h}
    skyCtx.clearRect(0,0,w,h);counters.skyPaints++
    skyCtx.save();skyCtx.scale(r,r)
    for(const b of flock) {
      const y=Math.min(b.y,rect.top-32),box={x:b.x-15,y:y-15,w:30,h:30}
      const blocked=chrome.some(r=>overlaps(box,r,8))
      if(!blocked)birds.drawAsset(skyCtx,'bird-flap',theme?'dark':'light',b.x,y,24,.42,false,Math.floor((time+b.phase)*8)%5)
    }
    skyCtx.restore()
  }
  // Approved Graphite frame at the canonical root, the same transform as
  // GraphiteRenderer.draw. A local clip above the divider's bottom edge hides
  // the body behind the real line; no fill, panel or replacement edge is drawn.
  function drawClimb(pose) {
    const f=graphite.m.frames[pose.frame],s=world.scale
    ctx.save()
    if(pose.clip){ctx.beginPath();ctx.rect(world.x-f.w*s,world.y-f.h*s,2*f.w*s,f.h*s);ctx.clip()}
    ctx.translate(world.x,world.y+pose.offsetY);ctx.scale(world.facing*s,s)
    ctx.drawImage(graphite.images[theme?1:0],f.x,f.y,f.w,f.h,-f.anchor.x,-f.anchor.y,f.w,f.h)
    ctx.restore()
  }
  // `frames` lets a host share its page loop (Craft: the gallery's frame scheduler).
  const animation=scheduler({request:frames?frames.request:fn=>requestAnimationFrame(fn),cancel:frames?frames.cancel:id=>cancelAnimationFrame(id),update,draw:()=>draw(false),timeScale:()=>rate})
  // Development-only geometry diagnostics. Painted on the excluded world canvas,
  // so they never enter measured document geometry.
  // The layer widens around the actor while diagnostics are shown (dev only).
  function drawDiagnostics() {
    if(process.env.NODE_ENV==='production')return
    const g=ctx,box=(b,color,dash=[])=>{g.setLineDash(dash);g.strokeStyle=color;g.strokeRect(b.x+.5,b.y+.5,b.w,b.h)}
    g.save();g.scale(canvas.width/layer.w,canvas.height/layer.h);g.translate(-layer.x,-layer.y);g.lineWidth=1
    const near=b=>!placed||Math.abs(b.y-actorY())<160
    for(const b of geometry.blockers)if(near(b))box(b,support&&b.surface===support.id?'rgba(230,120,0,.9)':'rgba(120,120,120,.55)',b.surface?[3,2]:[])
    for(const p of geometry.platforms) {
      if(p.rect)box(p.rect,'rgba(40,110,240,.45)')
      g.setLineDash([]);g.strokeStyle='rgba(220,30,30,.9)';g.beginPath();g.moveTo(p.x,p.y+.5);g.lineTo(p.x+p.w,p.y+.5);g.stroke()
      if(p.word){g.fillStyle='rgba(220,30,30,.9)';g.fillRect(p.word.x+p.word.w-.5,p.y-3,1,6)}
      const lane=(ranges,dy,color)=>{g.fillStyle=color;for(const [a,b] of ranges)g.fillRect(a,p.y+dy,Math.max(1,b-a),2)}
      lane(intervals(p,'sit'),3,'rgba(20,160,70,.8)');lane(intervals(p,'walk'),6,'rgba(0,170,200,.8)')
    }
    if(placed) {
      box(at(currentEnvelope(),world.x,actorY()),'rgba(140,60,200,.8)',[2,2])
      if(typographic()&&graphite)box(precisePose(),'rgba(230,0,160,.95)')
      if(stage==='entrance'&&envelopes.entranceHidden)box(at(envelopes.entranceHidden,world.x,actorY()),'rgba(230,0,160,.95)',[1,1])
    }
    for(const r of routeReport?.paths??[])for(const b of r.path)box(b.y!==undefined?{...b,y:b.y+originY}:b,r.ok?'rgba(230,190,0,.6)':'rgba(220,30,30,.35)')
    const s=entranceSnapshot(),lines=[`terrain ${s.terrain} · ${s.terrainReason}`,`owner ${s.owner} · stage ${s.stage} · phase ${s.phase}`,
      `support ${s.support?.id??'—'} · scale ${s.scale??'—'} · ${s.admission}`,
      ...(routeReport?.candidates??[]).slice(0,6).map(r=>`${r.up?'↑':'↓'} ${r.target}${r.dir?` (${r.dir>0?'→':'←'})`:''}: ${r.reason}`)]
    g.font='10px ui-monospace, monospace';g.fillStyle=theme?'rgba(255,255,255,.85)':'rgba(0,0,0,.75)'
    lines.forEach((t,i)=>g.fillText(t,layer.x+8,layer.y+layer.h-4-(lines.length-1-i)*12))
    g.restore()
  }
  // Viewport state that can change the loop or the painted layers on scroll.
  const view=()=>placed?`${onScreen(actorY())}|${occluded()}`:''
  const viewport=()=>`${innerWidth}|${ratio()}|${enabled()}`
  // `paintActor=false` (sky-only change) leaves an unchanged actor layer alone.
  function sync(paintActor=true) {
    if(disposed||suspended){animation.stop();canvas.dataset.running='false';return}
    measureChrome();viewKey=view();skyKey=skyVisible()
    const run=ready&&enabled()&&!settling&&!paused&&visible&&!document.hidden&&!motion.matches&&(actorVisible()||skyVisible())
    canvas.dataset.running=String(run)
    if(run)animation.start();else animation.stop()
    draw(paintActor,paintActor)
  }
  // A pure scroll moves the anchored layer natively: no repaint, measurement or
  // actor movement. Only a change in offscreen/chrome/sky state is applied.
  function scrolled() {
    if(disposed||suspended)return
    counters.scrollEvents++
    measureChrome()
    const actor=view()!==viewKey
    if(actor||skyVisible()!==skyKey){counters.scrollSyncs++;sync(actor)}
  }
  // A height-only viewport change (mobile browser chrome) cannot move
  // container-relative geometry; container reflow reports through ResizeObserver.
  function viewportChanged() {
    load()
    if(ready&&!settling&&viewport()===viewportKey){sync();return}
    geometryChanged()
  }
  function frameBox(renderer,id,key,offset=0) {
    const f=renderer.m.frames[id]
    if(renderer.images.filter(Boolean).some(im=>f.x+f.w>im.naturalWidth||f.y+f.h>im.naturalHeight))throw Error('Invalid document pose dimensions')
    // Typography terrain is tighter: use exact occupied atlas pixels (both
    // facings, 1px antialiasing pad) instead of the coarse 48px hit mask.
    if(typographic()) {
      const e=exact.get(key+id,renderer.images.filter(Boolean),f)
      if(!e)throw Error('Empty document pose')
      return extentBox(e,world.scale,{offsetY:offset})
    }
    const mask=masks.get(key+id,renderer.images.filter(Boolean).map(image=>({image,frame:f})))
    if(!mask)throw Error('Empty document pose')
    const [l,t,r,b]=mask.extent,s=world.scale
    const x=(l*f.w-f.anchor.x)*s,right=(r*f.w-f.anchor.x)*s
    // Include both facing directions, alpha sampling error and visual offsets.
    return {x:Math.min(x,-right)-2,y:(t*f.h-f.anchor.y+offset)*s-2,w:2*Math.max(Math.abs(x),Math.abs(right))+4,h:(b-t)*f.h*s+4}
  }
  function envelope(renderer,names,key) {
    const boxes=[]
    for(const name of names)for(const [index,id] of renderer.m.animations[name].frames.entries())
      boxes.push(frameBox(renderer,id,key,renderer.m.animations[name].visualOffsetsY?.[index]||0))
    return union(boxes)
  }
  function rebuildEnvelopes() {
    if(disposed||suspended){envelopesDirty=true;return}
    envelopesDirty=false
    const sit=envelope(graphite,['ledgeSit','ledgeDangle'],'g'),walk=envelope(graphite,['idle','walk','land'],'g')
    envelopes={sit,walk,rise:union([sit,walk,envelope(graphite,['ledgeSitDown','ledgeStandUp'],'g')]),
      hang:envelope(graphite,['hang','climbDown','climbUp'],'g'),
      flight:union([walk,envelope(graphite,['fallRelease','fallEdge','runJump','runJumpFall'],'g')]),
      sitDown:union([sit,envelope(graphite,[WORK_SIT_DOWN[0]],'g')])}
    // Climb frames count only their visible portion above the clip line; the
    // sit-down and final seat keep their complete, unclipped silhouettes.
    if(!quiet||craftCandidate==='arrive')envelopes.entrance=union([entranceEnvelope({clipped:clippedFrames().map(id=>frameBox(graphite,id,'g')),open:openFrames().map(id=>frameBox(graphite,id,'g'))}),
      envelope(graphite,[WORK_SIT_DOWN[0]],'g'),sit,...(quiet?[walk]:[])])
    // Typography: horizontal extent of the climb body hidden below the contact
    // line (both facings). It must stay behind real letters, never beside them.
    if(!quiet&&typographic()) {
      const parts=clippedFrames().map(id=>exact.get('g'+id,graphite.images.filter(Boolean),graphite.m.frames[id])).filter(e=>e?.below)
      const l=Math.min(...parts.map(e=>Math.min(e.below.l,-e.below.r))),r=Math.max(...parts.map(e=>Math.max(e.below.r,-e.below.l)))
      envelopes.entranceHidden={x:l*world.scale-1,y:0,w:(r-l)*world.scale+2,h:1}
    }
    if(reading){envelopes.read=union([sit,envelope(reading,['read'],'r')]);envelopes.sketch=union([sit,envelope(reading,['sketch'],'r')])}
    if(expressionRenderer){
      const e=expressionRenderer.m
      const art={m:{frames:{...e.frames,stand:graphite.m.frames.stand},animations:{stretch:{frames:e.animations.stretch.map(f=>f.frame)}}},images:expressionRenderer.images}
      envelopes.stretch=union([walk,envelope(art,['stretch'],'e')])
    }
    // The actor layer holds every pose the renderers can paint at this scale,
    // including seated cadence and put-away frames from the optional reading pack.
    envelopes.layer=union([...Object.entries(envelopes).filter(([k])=>k!=='entranceHidden').map(([,b])=>b),
      ...(reading?[envelope(reading,Object.keys(reading.m.animations),'r')]:[])])
  }
  async function ensureReading() {
    if(!readingLoad)readingLoad=(async()=>{
      const candidate=await readingRenderer({assets,Renderer:M.GraphiteRenderer,dark:theme})
      if(disposed)return
      let requestedTheme
      do {requestedTheme=theme;await candidate.ensureTheme(requestedTheme)} while(!disposed&&requestedTheme!==theme)
      if(disposed)return
      // Typography reading/sketching use the shared cadence controllers. The
      // renderer only reads their current frame; the world step advances them.
      const selection=candidate.selection.bind(candidate)
      candidate.selection=(w,a)=>{
        const c=cadence&&a===activity&&a.name===cadence.kind?cadence.controller:null
        return c?{name:a.name,id:c.frame,frame:candidate.m.frames[c.frame],index:0,offsetY:0}:selection(w,a)
      }
      reading=candidate;Object.assign(activity.m.animations,candidate.m.animations);rebuildEnvelopes()
    })().catch(error=>{readingLoad=null;throw error})
    return readingLoad
  }
  async function startReading(name,duration) {
    const request=++intent
    try{await ensureReading()}catch{return false}
    if(disposed||suspended||request!==intent||!placed||motion.matches||!safe(name))return false
    cadence=typographic()||quiet?{kind:name,controller:new CADENCES[name]()}:null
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
    try{await ensureExpression()}catch{if(!disposed&&!suspended&&request===intent)sit();return false}
    if(disposed||suspended||request!==intent)return false
    if(!placed||motion.matches||!safe('stretch')){if(placed)sit();return false}
    expression.request('stretch',world.facing);stage='stretch';draw();return true
  }
  async function load() {
    if(disposed||suspended||loading||ready||!enabled()||!ctx)return
    loading=true
    try {
      const [physics,g,r,a]=await Promise.all(['manifest.json','graphite/manifest.json','relaxation/manifest.json',...(!quiet?['ambient/manifest.json']:[])].map(path=>assets.manifest(ROOT+path)))
      if(disposed)return
      world=createPhysicsWorld(M.SpritePhysics,physics,{document:true});baseScale=world.scale
      activity=new M.SpriteRelaxation.Relaxation(r)
      graphite=atlasRenderer(M.GraphiteRenderer,g,[ROOT+'graphite/atlas.webp',ROOT+'graphite/atlas-dark.webp'],assets,theme)
      expression=new extra.SpriteExpression.ExpressionController({animations:{}})
      climb=createWorkEntrance({scale:()=>world.scale,onPhase:()=>announce(),release:releaseEntrance,
        beginSitDown(){if(craftArrival){craftArrival.walking=true;world.vx=0;world.setState('idle')}else activity.play([...WORK_SIT_DOWN])},
        // Native Relaxation timing and Graphite selection own the sit-down.
        // The Craft arrival first walks the certified lane to its seat.
        tickSitDown(dt){
          if(craftArrival?.walking){
            const delta=craftArrival.x-world.x
            if(Math.abs(delta)<=world.clipSpeed('walk')*dt+.1){world.tick(dt,{});craftArrival.walking=false;activity.play([...WORK_SIT_DOWN])}
            else world.tick(dt,{left:delta<0,right:delta>0})
            return true
          }
          activity.tick(dt,world);return activity.name===WORK_SIT_DOWN[0]}})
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
      // Craft's first placement is already sketching: decode the optional
      // seated pack before admission (a failure only means no sketching).
      if(quiet){try{await ensureReading()}catch{/* seated rest remains available */}}
      if(disposed)return
      rebuildEnvelopes();ready=true;canvas.dataset.ready='true'
      // Craft revisits (arrival already claimed this tab) keep the seated,
      // sketching Ben continuous with the page: measure now instead of after
      // the 180 ms convergence debounce, which read as Ben flashing back in.
      // Later layout changes still re-validate through geometryChanged().
      if(quiet&&craftCandidate!=='drawn'&&craftEntranceClaimed((()=>{try{return window.sessionStorage}catch{return undefined}})()))measure()
      else invalidate()
    } catch(error) {
      if(!disposed){canvas.dataset.state='unavailable';if(!suspended)clear()}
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
      theme=value;masks.dispose();exact.dispose();rebuildEnvelopes();invalidate()
    }catch{/* Keep the current, decoded theme and posture if an optional theme fails. */}
  }
  function attachLifecycle() {
    if(disposed||suspended||removers.length)return
    listen(container,'document-world-layout',invalidate)
    listen(container,'load',geometryChanged,true)
    listen(window,'resize',viewportChanged)
    listen(window,'scroll',scrolled,{passive:true})
    listen(document,'visibilitychange',sync)
    listen(document.fonts,'loadingdone',geometryChanged)
    listen(compact,'change',()=>{load();invalidate()})
    listen(motion,'change',()=>{if(placed){activity.reset();expression.cancel();retire('reduced motion changed')}invalidate()})
    const resize=new ResizeObserver(geometryChanged);resize.observe(container)
    const mutations=new MutationObserver(invalidate)
    mutations.observe(container,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['data-world-settled']})
    const visibility=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()});visibility.observe(container)
    removers.push(()=>resize.disconnect(),()=>mutations.disconnect(),()=>visibility.disconnect())
  }
  function detachLifecycle() {for(const remove of removers.splice(0))remove()}
  attachLifecycle()
  // Local motion review only; no controls, globals or production API.
  if(process.env.NODE_ENV!=='production')canvas.__documentWorld={
    inspect:()=>({ready,placed,stage,settling,originY,geometry,envelopes,support,quiet,birds:flock.length,entrance:entranceSnapshot(),
      actor:placed?{x:world.x,y:actorY(),state:world.state,pose:at(currentEnvelope(),world.x,actorY())}:null,
      opportunities:ready&&geometry?geometry.platforms.map(p=>({id:p.id,kind:p.kind,y:p.y,
        sit:intervals(p,'sit'),walk:intervals(p,'walk'),hang:intervals(p,'hang')})):[]}),
    layer:()=>layerSnapshot(),
    advance(seconds){for(let t=0;t<Math.min(seconds,90);t+=1/120)update(1/120);draw()},
    async review(name,id,options={}){
      intent++
      if(stage==='entrance')climb.cancel('review')
      if(!ready||disposed||suspended||!geometry||motion.matches)return false
      if(typographic()) {
        // Title perches: place at the preferred end-of-word contact when possible.
        if(id){
          const p=geometry.platforms.find(p=>p.id===id||p.surface===id),ranges=p&&intervals(p,['sit','read','sketch','rest'].includes(name)?'sit':'walk')
          if(!ranges?.length)return false
          const want=perchX(p,hiddenBox(),perchInset)
          place(p,ranges.map(([a,b])=>Math.max(a,Math.min(b,want))).sort((a,b)=>Math.abs(a-want)-Math.abs(b-want))[0])
          id=null
        }
        if(!placed)return false
        if(name==='rest'){if(!safe('sit'))return false;cadence=null;activity.play(['ledgeSit']);stage='rest';wait=30;draw();return true}
        if(name==='drop'||name==='step') {
          const relaxed=!!options.candidate
          if(!stepCandidates().some(r=>(r.ok||relaxed&&r.candidate?.ok)&&!r.up&&(!options.target||r.target===options.target))){announce();return false}
          forcedStep={target:options.target,dir:options.dir,relaxed}
          if(activity.active){if(!contains(intervals(support,'rise'),world.x))return false;pending='drop';activity.request('wake',world);stage='wake'}
          else standingAction('drop')
          draw();return true
        }
      }
      if(id){const p=geometry.platforms.find(p=>p.id===id),ranges=p&&intervals(p,name==='sit'||name==='read'?'sit':'walk');if(!ranges?.length)return false;place(p,(ranges[0][0]+ranges[0][1])/2)}
      if(!placed)return false
      if(quiet&&!['sit','sketch','rest','walk'].includes(name))return false
      if(quiet&&name==='rest'){if(!safe('sit'))return false;cadence=null;activity.play(['ledgeSit']);stage='rest';wait=30;draw();return true}
      if(name==='sketch')return startReading('sketch',45)
      if(name==='drop')return drop()
      if(name==='read')return startReading('read',25)
      if(name==='sit'){sit();draw();return true}
      if(name==='cross'&&!activity.active){startWalk(true);draw();return stage==='walk'}
      if(activity.active&&!contains(intervals(support,'rise'),world.x))return false
      if(name==='stretch'){
        const request=intent
        await ensureExpression()
        if(disposed||suspended||request!==intent||!placed)return false
      }
      name=name==='descend'?'drop':name
      if(activity.active){pending=name;activity.request('wake',world);stage='wake'}else standingAction(name)
      draw();return true
    },
    // Development review of the entrance on the real Work markup.
    entrance:{
      inspect:entranceSnapshot,
      replay({mode='climb',facing=1,terrain:force,scale,contact,inset,perch}={}) {
        if(quiet) {
          // Craft candidates: replays bypass the session claim (development review).
          if(!ready||disposed||suspended||!CRAFT_ENTRANCE_CANDIDATES.includes(mode))return false
          retire('replay');craftCandidate=craftEntranceCandidate(mode);entranceMode=craftCandidate==='arrive'?'climb':'instant'
          entranceConsumed=false;craftReviewing=true;stableCandidate=null;stableCount=0;stableAttempts=0
          admission='waiting for settled hairline';paused=false;rebuildEnvelopes();announce()
          if(!settling&&geometry)measure();else invalidate()
          return true
        }
        if(!ready||disposed||suspended||!['climb','instant'].includes(mode))return false
        retire('replay');entranceMode=mode;entranceConsumed=false;stableCandidate=null;stableCount=0;stableAttempts=0
        // Terrain/scale/contact overrides apply only while unplaced (review only).
        if(force!==undefined)forceTerrain=['divider','typography'].includes(force)?force:null
        if(scale!==undefined)reviewScale=TYPOGRAPHY.scales.includes(scale)?scale:null
        if(Number.isFinite(contact))contactOffset=Math.max(-4,Math.min(4,contact))
        if(Number.isFinite(inset))perchInset=Math.max(-6,Math.min(12,inset))
        if(perch!==undefined)perchId=perch||null
        reviewFacing=facing<0?-1:1;admission='waiting for settled divider';paused=false;announce()
        if(!settling&&geometry)measure();else invalidate()
        return true
      },
      routes(){if(!placed||!typographic())return null;stepCandidates();announce();return routeReport},
      diagnostics(value){diagnostics=!!value;draw();announce();return diagnostics},
      // The site forces its light appearance; review the dark actor sheets here.
      theme(value){return setTheme(!!value)},
      // Clearance of the seat/sit-down at a title position (review diagnostics).
      probe(id,x,facing=1){
        const p=geometry?.platforms.find(p=>p.id===id);if(!p||!typographic())return null
        const blocked=(names)=>{const out=[];for(const name of names)for(const f of graphite.m.animations[name].frames){const e=exact.get('g'+f,graphite.images,graphite.m.frames[f]);const r=routePoseClear(extentParts(e,world.scale,{facing}).map(b=>at(b,x,p.y)),blockersFor(p),geometry.bounds);if(!r.ok)out.push({frame:f,reason:r.reason,blocker:r.blocker,part:r.part})}return out}
        return {sitDown:blocked([WORK_SIT_DOWN[0]]),seat:clearPose(envelopes.sit,x,p.y,blockersFor(p),geometry.bounds),sitBox:at(envelopes.sit,x,p.y)}
      },
      skip(){const ok=stage==='entrance'&&climb.cancel('skipped');draw();return ok},
      pause(value){paused=!!value;sync();announce();return paused},
      step(){if(!paused||!ready)return false;update(1/120);draw();announce();return true},
      setRate(value){rate=[1,.5,.25].includes(value)?value:1;announce();return rate},
    },
  }
  // The layer is allocated only once a pose is placed; nothing is held before.
  releaseLayers();load()
  canvas.dataset.suspended=String(suspended)
  canvas.dataset.running='false'
  return {
    setTheme,
    suspend(){
      if(disposed||suspended)return
      restoration=placed?{id:support.id,semantic:support.semantic,x:world.x,facing:world.facing}:null
      // Interrupted entrances are consumed; return establishes a safe seat.
      if(stage==='entrance'){entranceConsumed=true;onEntranceConsumed()}
      retire('route suspended');suspended=true;animation.stop();clearTimeout(measureTimer)
      detachLifecycle();flock=[];masks.releaseBackingStore();exact.releaseBackingStore();releaseLayers()
      canvas.dataset.running='false';canvas.dataset.suspended='true'
    },
    resume(){
      if(disposed||!suspended)return
      suspended=false;visible=true;canvas.dataset.suspended='false'
      attachLifecycle()
      if(ready){if(envelopesDirty)rebuildEnvelopes();measure()}else load()
    },
    dispose(){
      if(disposed)return
      disposed=true;climb?.cancel('disposed');reveal?.dispose();reveal=null;intent++;abort.abort();assets.dispose()
      clearTimeout(measureTimer);animation.dispose();detachLifecycle();masks.dispose();exact.dispose()
      delete canvas.__documentWorld;releaseLayers()
    },
  }
}
