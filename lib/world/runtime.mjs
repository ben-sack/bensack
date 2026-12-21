import { WorldAssets, atlasRenderer, imageMapRenderer, coastalRenderer } from './assets.mjs'
import { createPhysicsWorld, atWalkSpeed } from './physics-adapter.mjs'
import { createModules, seatableRelaxation } from './modules.mjs'
import { projection, groundGeometry, canvasSize } from './projection.mjs'
import { claimEntrance, safePerch, createEntrance, entranceClaimed, resetEntranceClaim } from './entrance.mjs'
import { scheduler } from './scheduler.mjs'
import { createSeating } from './seating.mjs'
import { groundNavigation } from './ground-navigation.mjs'
import { createTraversal, traversalAssets } from './traversal-world.mjs'
import { supportedFixtureHeight, calibratedSupportGeometry, supportedSceneGeometry, supportedEligible, fitSupportedContact, SUPPORTED_ASCENT_RATE } from './supported-traversal.mjs'
import { adaptAmbient } from './ambient-adapter.mjs'
import { groundedCompanion } from './companion-adapter.mjs'
import { composeScenery, sceneryAssetNames } from './composition.mjs'
import { CoastRenderer, coastalScene, coastalObjects, coastalClouds, coastalAssetURLs, drawCoastalBirds } from './coastal.mjs'
import { SCENES, ACTIVE_SCENES, DEFAULT_SCENE, createSceneEditor, needsCoastalDefault, COASTAL_DEFAULT_KEY } from './scene-config.mjs'
import { EnvironmentTransition, SCENE_TRANSITION_DURATION, INITIAL_REVEAL_DURATION } from './environment-transition.mjs'
import { actorBounds, hoverActor } from './actor-hover.mjs'
import { dragPlacement, hitScenery, SpriteHitMaps, visibleBounds, toolbarPosition } from './scenery-edit.mjs'

import { behaviorAssets, createBehaviorWorld } from './behavior-world.mjs'
import { LivingPlanner, seededRandom } from './living-planner.mjs'
import { createQuietActivities } from './quiet-activities.mjs'
import { createDepthRoute, depthPhysics } from './depth-route.mjs'

import { OBJECT_PRESETS } from './scene-objects.mjs'

const ROOT = '/sprite-world/'
const SETTINGS_KEY = 'sack.world-preview.scene.v1'
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

/** @param {any} options */
export function createWorld(options) {
  const { canvas, nameTagElement, selectionElement, getEditorAvoidRects = () => [], perchElement, dark = false, onStatus = () => {} } = options
  const ctx = canvas.getContext('2d')
  // A development remount can reuse the same canvas node. Never advertise the
  // retired instance's phase while this instance is still waiting for assets.
  delete canvas.dataset.phase
  delete canvas.dataset.sceneryReady
  const movementBounds=[0,0]
  if (!ctx) throw Error('Canvas is unavailable')
  const M = createModules()
  let SE = M.SpriteSceneEditor
  const opts = { sky: true, ridge: true, trees: true, ground: true, birds: true, edit: false }
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const abort = new AbortController(), removers = []
  const assets = new WorldAssets({signal:abort.signal})
  let themeRequest=0
  let disposed = false, ready = false, visible = true, paused = motion.matches
  let autonomyAdvancing=false,autonomyAdvanceRevision=0
  let view, world, nav, nature, ambient, weather, dog, activity, living, shelter, seating, entrance
  let createDockEntrance,loadEntranceExpression,entranceReviewDirection,previewCatalog
  let createHomeWelcome,HOME_WELCOME,HOME_WELCOME_SHORT,companionExtent,welcomeTuning={}
  // Retained Home lifecycle: one runtime, explicitly suspended while another
  // route is active. No simulation, scheduler, input or observers while away.
  let suspended=false,pendingStart=null,pendingScene=null
  const lifecycle={suspends:0,resumes:0}
  let graphite, ambientRenderer, dogRenderer, animation, behavior, traversal, quietActivities, depthRoute
  const dockWelcome=!!options.dockWelcome
  const homeWelcome=dockWelcome&&!!options.homeWelcome
  const studio=process.env.NODE_ENV!=='production'&&!!options.previewStudio
  let studioAutonomy=!!options.previewAutonomy,studioRate=1,studioTake=null,studioBusy=false,studioMessage='',studioRevision=0,studioStatusKey=''
  let foregroundProps=[]
  const intentionRandom=options.livingSeed===undefined?Math.random:seededRandom(options.livingSeed)
  const sceneTraversal=!!(options.homeTraversal||options.livingV2)
  let traversalReview = null, traversalReviewRequest=0, supportedArt=null, supportedLoad=null, traversalArt=null
  let coastal, coastalManifest, loadingScene = null, sceneRequest = 0
  let transition = null, geometries = {}, selectedObject = '', notice = '', pristine = null
  let loadReveal = null
  let sceneryReady=false,sceneryStarted=false
  let transitionBuffers, pendingGeometry = false
  let transitionReview = null
  let sceneryView
  let scene = DEFAULT_SCENE, pace = 'quiet', weatherType = 'none', theme = dark, config, shelterOn = true
  let sourceScenes, rockScenes, sourceClouds, sourceBirds
  let interactionUntil = 0
  // Explore hand-over (lib/explore): while set, Home autonomy and pointer
  // input stay quiet and Ben walks to the pickup spot through the ordinary
  // ground-tap path (approved put-away, stand-up, wake and supported descent).
  let exploring = null
  // Short welcome (with Explore): fast-forward and Explore cut through a 0.3 s
  // dissolve of the previous frame, never a pop.
  let welcomeFade = null, fadeCanvas = null
  function startWelcomeFade() {
    if (!options.exploreWelcome || !entrance?.active || !canvas.width) return
    fadeCanvas ??= document.createElement('canvas')
    fadeCanvas.width = canvas.width; fadeCanvas.height = canvas.height
    fadeCanvas.getContext('2d').drawImage(canvas, 0, 0)
    welcomeFade = { age: 0 }
  }
  function endWelcomeFade() { welcomeFade = null; if (fadeCanvas) fadeCanvas.width = fadeCanvas.height = 0 }
  let hoverPoint = null
  let editing=false, sceneryDrag=null
  // World play (gated): scenery moves directly, without the editor. A mouse
  // press becomes a drag only after it travels; a touch must be held still.
  const play=!!options.play, LIFT=3, EDGE=10
  let grab=null,hold=null,cursor='default',playLog=null,warmed=false
  const hitMaps=new SpriteHitMaps()
  let toolbarSize={w:176,h:36},editorAvoid=[]
  function clearNameTag() {
    hoverPoint=null
    if(nameTagElement&&!nameTagElement.hidden)nameTagElement.hidden=true
  }
  function trackHover(event) {
    hoverPoint=event.pointerType==='touch'||event.buttons ? null : {x:event.offsetX,y:event.offsetY}
  }
  function drawNameTag() {
    if(!nameTagElement)return
    let hit=null
    if(hoverPoint&&!ambient.drag&&!sceneryDrag&&!entrance?.foreground){
      const actor=seating.renderWorld(),pose=graphite.selection(actor,activity)
      const clip=dog.clip(),id=clip.frames[dog.frameIndex()]
      hit=hoverActor(view.world(hoverPoint.x,hoverPoint.y),[
        pose&&actorBounds('Ben',pose.id,pose.frame,actor,actor.scale,pose.offsetY),
        dog.enabled&&actorBounds('Andy',id,dog.frame(),dog,32/156),
      ])
    }
    if(nameTagElement.hidden!==!hit)nameTagElement.hidden=!hit
    if(!hit)return
    if(nameTagElement.textContent!==hit.name)nameTagElement.textContent=hit.name
    const p=view.screen(hit.x+hit.w/2,hit.y-7)
    const left=clamp(p.x,32,view.width-32).toFixed(1)+'px',top=Math.max(28,p.y).toFixed(1)+'px'
    if(nameTagElement.style.left!==left)nameTagElement.style.left=left
    if(nameTagElement.style.top!==top)nameTagElement.style.top=top
  }
  function selectedObjectInfo() {
    if(!ready||!selectedObject)return undefined
    const cloud=cloudEntry(selectedObject)
    if(cloud)return {id:selectedObject,kind:cloud.name,size:cloud.h,mirror:!!cloud.mirror}
    const a=objectEntry(selectedObject)?.a
    return a?{id:selectedObject,kind:a[0],size:a[3],mirror:!!a[5]}:undefined
  }
  const report = () => {
    canvas.dataset.scene = scene; canvas.dataset.destination = transition?.to ?? loadingScene ?? ''
    onStatus({ ready, paused, scene, destination: transition?.to ?? loadingScene,
    selected:selectedObjectInfo(), behavior:behavior?.snapshot(), notice, phase: entrance?.phase ?? 'waitingForAssets',preview:studio?previewOverview():undefined })
  }
  function previewOverview(){
    const action=behavior?.snapshot(),entry=entrance?.snapshot?.(),t=traversal?.snapshot()
    const screen=world?view.screen(world.x,world.y):null,dogScreen=dog?view.screen(dog.x,dog.y):null
    const phase=entrance?.active?entrance.phase:behavior?.busy?action.phase:traversal?.active?t.kind:activity?.active?activity.name:studioTake?.kind==='intention'&&living?.plan?living.phase:world?.state!=='idle'?world?.state:nav?.goal?'walking':studioTake?.id==='idle'?'idle':'ready'
    return {phase,complete:!!studioTake&&!studioBusy&&(studioTake.kind==='completed'||(['welcome','homeWelcome','andyArrival','sceneReveal'].includes(studioTake.id)?entrance?.phase==='autonomous':phase==='ready')),take:studioTake?.id??null,busy:studioBusy,message:studioMessage,autonomy:studioAutonomy,rate:studioRate,reducedMotion:motion.matches,
      seed:options.livingSeed,ready,editing,compact:view?.width<640||view?.height<520,
      frame:entrance?.active?entry?.frame:action?.dogFrame??action?.frame??(traversal?.active?t.frame:null)??quietActivities?.inspect?.()?.frame??(world?graphite?.selection(world,activity)?.id??(activity.active?activity.clip()?.frames[Math.min(activity.clip().frames.length-1,Math.floor(activity.time*activity.clip().fps))]:null):null),
      owner:entrance?.active?'Welcome':behavior?.busy?(action.owner==='bow'?'Andy action':'Action'):traversal?.active?'Traversal':living?.plan?'Living Engine':activity?.active?'Activity':'None',
      actor:world?(action?.owner==='bow'?{x:dogScreen.x,y:dogScreen.y,scale:32/156,state:dog.state,time:ambient.time}:{x:entry?.root?.x??screen.x,y:entry?.root?.y??screen.y,scale:entrance?.active?entry?.scale:world.scale,state:world.state,time:ambient.time}):null,
      petEligibility:entry?.petEligibility,reason:entry?.reason,
      welcome:entry?.welcome?{mode:entry.mode,age:entry.age,arrival:entry.arrival,visible:entry.visible,dockPhase:entry.dockPhase,revealing:entry.revealing}:undefined,
    }
  }
  function listen(target, name, handler, options) {
    target.addEventListener(name, handler, options)
    removers.push(() => target.removeEventListener(name, handler, options))
  }
  const getStorage = name => { try { return window[name] } catch { return undefined } }
  // Saved scenery normally lives in localStorage (Home). A host may inject a
  // Storage-shaped scene store (the public sandbox's own namespace) so it can
  // neither read nor write Home's layout or coastal migration flag. The
  // welcome claim is separate and unaffected (sandbox hosts do not autoplay).
  const sceneStore = () => options.sceneStorage ?? getStorage('localStorage')
  function measureDock(){
    const shell=document.querySelector('[data-world-dock]')
    if(!shell)return null
    const r=shell.getBoundingClientRect(),c=canvas.getBoundingClientRect(),style=getComputedStyle(shell)
    return {x:r.left-c.left,y:r.top-c.top,w:r.width,h:r.height,visible:Number(style.opacity)>.99&&style.pointerEvents!=='none'}
  }
  let entranceAvoid=[]
  function measureEntranceAvoid(){
    const r=canvas.getBoundingClientRect(),dock=measureDock()
    entranceAvoid=getEditorAvoidRects().filter(b=>b!==undefined).map(b=>({x:b.left-r.left,y:b.top-r.top,w:b.width,h:b.height}))
      .filter(b=>!dock||Math.abs(b.x-dock.x)>1||Math.abs(b.y-dock.y)>1||Math.abs(b.w-dock.w)>1)
  }
  function entranceContext(){
    const wet=p=>{const e=weather.exposure(scene,p.x,p.y-24,opts);return e.rain>.15||e.snow>.35}
    return {view,obstacles:geometries[scene]?.obstacles,direction:entranceReviewDirection,avoid:entranceAvoid,safeAt:(x,y)=>!wet({x,y}),unsafe:disposed||suspended||paused||motion.matches||editing||!visible||document.hidden||!!transition||!!loadingScene||wet(world)||wet(dog)}
  }
  const entranceStep=(dt,input,speed)=>atWalkSpeed(world,speed,()=>seating.step(dt,input))
  function entranceApproach(){
    let ownedGoal=null,lastTarget=null,ownsRoute=false
    return {
      input(target,dt){
        if(nav.goal&&nav.goal!==ownedGoal)return {}
        if(!ownedGoal||nav.goal!==ownedGoal||Math.abs(target-lastTarget)>1.25){
          depthRoute?.plan(target);ownsRoute=true
          // Use the same route membership as depthPhysics while admitting the
          // existing navigator's goal; restore canonical geometry immediately.
          const obstacles=world.obstacles
          world.obstacles=obstacles.filter(p=>!depthRoute?.ignore(p))
          try{nav.setGoal('ground',target);ownedGoal=nav.goal;lastTarget=target}
          finally{world.obstacles=obstacles}
        }
        return nav.tick(dt)
      },
      cancel(){
        if(ownedGoal&&nav.goal===ownedGoal){nav.goal=null;nav.route=[];nav.transition=null;nav.obstacle=null}
        if(ownsRoute)depthRoute?.cancel()
        ownedGoal=null;lastTarget=null;ownsRoute=false
      },
    }
  }
  let onHomePhase=()=>{},makeSessionDock=null
  // Painted horizontal extent of a prop (driftwood art is wider than its collider).
  const propVisualBounds=p=>p.kind==='driftwood'&&p.art?{x:p.art[1]-p.art[3]*coastalManifest.driftwood.visualAspect/2,w:p.art[3]*coastalManifest.driftwood.visualAspect}:p.visualBounds??p
  // The first-visit sequence composes the approved dock entrance; the session
  // claim belongs to the outer welcome, so the inner dock never claims again.
  function makeHomeWelcome(mode){
    // Explore's gate also admits the shorter, interruptible welcome.
    return createHomeWelcome({world,dog,mode,extent:companionExtent(dog.m,32/156),propBounds:propVisualBounds,tuning:{...(options.exploreWelcome?HOME_WELCOME_SHORT:HOME_WELCOME),...welcomeTuning},
      context:entranceContext,revealing:()=>!!loadReveal,beforePlan:measureEntranceAvoid,measure:measureDock,
      preload:()=>{loadEntranceExpression?.().catch(()=>{})},
      createDock:extra=>createDockEntrance({world,activity,dog,graphite,loadExpression:()=>loadEntranceExpression(),measure:measureDock,
        context:entranceContext,step:entranceStep,approach:entranceApproach(),claim:()=>true,...extra}),
      onPhase:phase=>onHomePhase(phase)})
  }
  function measurePerch() {
    const copy = perchElement.closest('p'), range = document.createRange()
    range.selectNodeContents(copy)
    const blockers = Array.from(range.getClientRects())
    const candidates = Array.from(copy.querySelectorAll('[data-world-perch]')).reverse()
    for (const candidate of candidates) {
      range.selectNodeContents(candidate)
      const rects = range.getClientRects(), rect = rects[rects.length - 1]
      const style = getComputedStyle(candidate)
      ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
      const metrics = ctx.measureText(candidate.textContent || '')
      // Range rects describe font boxes; use actual glyph ascent for the seat.
      const offset = Math.max(0, (metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent) - metrics.actualBoundingBoxAscent)
      const perch = safePerch(rect, view, offset, blockers)
      if (perch) return perch
    }
    return null
  }
  function placedRocks(name) {
    return rockScenes[name].map(a => {
      const placed = [...a]
      placed[1] = clamp(view.sceneryX(a[1]), view.minX + 75, view.maxX - 75)
      return placed
    })
  }
  function compose({keepSkyPosition=false,deferActorCollision=false}={}) {
    const scenes = M.SpriteNature.SCENES
    sceneryView=view
    for (const name of SCENES) {
      Object.assign(scenes[name], composeScenery(sourceScenes[name], name, sceneryView))
      if (sourceClouds[name]) {
        const current=ambient.scenes[name]
        ambient.scenes[name].clouds = sourceClouds[name].map(c => ({ ...c,
          x:keepSkyPosition ? current.clouds.find(a=>a.id===c.id)?.x ?? view.sceneryX(c.x) : view.sceneryX(c.x),
          y:Math.max(c.y,sceneryView.quietTop ? sceneryView.quietTop-view.y+c.h+6 : c.y,play ? skyTop(c.h) : -Infinity),
        }))
        ambient.scenes[name].birds = sourceBirds[name].map(b => ({ ...b,
          x:keepSkyPosition ? current.birds.find(a=>a.id===b.id)?.x ?? view.sceneryX(b.x) : view.sceneryX(b.x),
          y:Math.max(b.y,sceneryView.quietTop ? sceneryView.quietTop-view.y+36 : b.y),
        }))
      }
      const rocks = placedRocks(name)
      const props=traversalReview?.scene===name
        ? SE.rockGeometry([traversalReview.art]).map(o=>{
          if(!traversalReview.supportedSurface)return {...o,id:'traversal-review'}
          // Calibrated review contact plane: retain the native prop painting,
          // exclude boulder grass fringe from its solid body, and use the log's
          // main shaft rather than the higher branch as the supported surface.
          return {...calibratedSupportGeometry(o,traversalReview.height),id:'traversal-review'}
        }) : SE.rockGeometry(rocks).map(o=>sceneTraversal&&view.width>=640&&view.height>=520?supportedSceneGeometry(o,world.scale,{stockDriftwood:!!options.livingV2}):o)
      geometries[name] = groundGeometry(view, props)
    }
    const geometry = geometries[scene]
    const previous = world.platform
    const occupied=o=>world.x>o.x-12&&world.x<o.x+o.w+12
    const obstacles=deferActorCollision&&previous?.id==='ground'?geometry.obstacles.filter(o=>!occupied(o)):geometry.obstacles
    pendingGeometry=obstacles.length<geometry.obstacles.length
    world.obstacles=obstacles
    world.platforms=[geometry.ground,...obstacles.map(o=>({...o,solid:true}))]
    if (previous && previous.id !== 'intro-text') {
      const replacement = world.platforms.find(p => p.id === previous.id && p.x === previous.x && p.y === previous.y && p.w === previous.w && p.seatX === previous.seatX)
      if (replacement || previous.id === 'ground') world.platform = replacement || geometry.ground
      else { activity.reset(); world.platform = null; world.vy = 0; world.fallOrigin = 'edge'; world.setState('fall') }
    }
    world.x = clamp(world.x, view.minX + 15, view.maxX - 15)
    dog.x = dog.safe(dog.x)
    nature.cache.clear()
  }
  function save() {
    if (!ready || sceneryDrag) return false
    try {
      const scenes = {}
      for (const name of SCENES) scenes[name] = {
        ...SE.clone(sourceScenes[name]), rocks: rockScenes[name],
        clouds: sourceClouds[name].map(c => ({ ...c, weather: weather.config(c.id) })),
        birds: sourceBirds[name],
      }
      const data = SE.validate({ version: 1, scenes, settings: {
        scene:transition?.to??scene, dark: theme, wind: ambient.wind, pace, dog: dog.enabled, dogMode: dog.mode,
        layers: { ...opts, weatherOn: weather.enabled, shelterOn, ambientOn: ambient.active },
      } })
      const storage = sceneStore()
      if (!storage) return false
      storage.setItem(SETTINGS_KEY, JSON.stringify(data)); return true
    } catch { /* optional persistence never interrupts the scene */ }
  }
  function measureEditor() {
    if(!selectionElement)return
    const style=getComputedStyle(selectionElement),r=canvas.getBoundingClientRect()
    toolbarSize={w:parseFloat(style.width)||176,h:parseFloat(style.height)||36}
    editorAvoid=getEditorAvoidRects().map(b=>({x:b.left-r.left,y:b.top-r.top,w:b.width,h:b.height}))
  }
  function resize() {
    if (disposed || suspended) return
    endDrag('resize')
    const rect = canvas.getBoundingClientRect()
    const layoutChanged = !view || view.width !== rect.width || view.height !== rect.height
    if(layoutChanged)traversalReviewRequest++
    view = projection(rect.width, rect.height)
    movementBounds[0]=view.minX+10;movementBounds[1]=view.maxX-10
    measureEditor()
    const size = canvasSize(view.width, view.height, devicePixelRatio)
    if (canvas.width !== size.width || canvas.height !== size.height) {
      canvas.width = size.width; canvas.height = size.height
    }
    if (!ready) {
      if(sceneryReady){if(layoutChanged)compose();draw()}
      return
    }
    // A view updated while still loading (or suspended) may not have been composed yet.
    const stale = sceneryView && (sceneryView.width !== view.width || sceneryView.height !== view.height)
    if (!layoutChanged && !stale) { draw(); return }
    finishLoadReveal();finishTransition()
    traversal?.cancel('viewport changed')
    behavior?.cancel('viewport changed',{remove:true}); seating.cancel(); living.cancel({ wake: true }); shelter.clear()
    compose()
    entrance.reflow(dockWelcome?'layout':measurePerch())
    draw()
  }
  function paintObstacle(g,object,style) {
    if(object.kind==='driftwood'){coastal?.log(g,style,object.art);return}
    g.save()
    if(object.art?.[5]){g.translate(2*(object.x+object.w/2),0);g.scale(-1,1)}
    nature.obstacle(g,object,style);g.restore()
  }
  function paintScene(g, name, style) {
    if (name === 'coastal') coastal?.background(g, style, ambient.time, opts, ambient.wind, sceneryView)
    ambientRenderer.draw(g, ambient, name, style, opts)
    weather.draw(g, name, style, opts)
    for (const object of geometries[name].obstacles) {
      if(name!==scene||!foregroundProps.some(p=>p.id===object.id))paintObstacle(g,object,style)
    }
  }
  function paintGroup(g,name,group,style) {
    if(['far','waves','shore'].includes(group)){
      coastal?.background(g,style,ambient.time,opts,ambient.wind,sceneryView,group);return
    }
    if(group==='props'){
      for(const object of geometries[name].obstacles){
        paintObstacle(g,object,style)
      }
      return
    }
    const layers={sky:false,ridge:false,birds:false,trees:false,ground:false,edit:false}
    layers[group]=opts[group]
    ambientRenderer.draw(g,ambient,name,style,layers)
  }
  function groupBounds(name,group) {
    const ground=view.screen(0,490).y,base={x:0,w:view.width}
    const band=(top,bottom)=>({...base,y:top,h:Math.max(32,bottom-top)})
    if(group==='far')return band(ground-205,ground+10)
    if(group==='waves')return band(ground-180,ground+5)
    if(group==='shore')return band(ground-100,ground+50)
    const config=M.SpriteNature.SCENES[name]
    if(group==='sky'){
      const clouds=ambient.scenes[name].clouds
      return clouds.length?band(Math.min(...clouds.map(c=>view.screen(0,c.y-c.h).y))-12,Math.max(...clouds.map(c=>view.screen(0,c.y).y))+12):null
    }
    if(group==='birds'){
      const birds=ambient.scenes[name].birds
      return birds.length?band(Math.min(...birds.map(b=>view.screen(0,b.y).y))-45,Math.max(...birds.map(b=>view.screen(0,b.y).y))+20):null
    }
    const props=group==='props'?geometries[name].obstacles.map(o=>o.art):config[group]
    return props?.length?band(Math.min(...props.map(a=>view.screen(0,a[2]-a[3]).y))-32,Math.max(...props.map(a=>view.screen(0,a[2]).y))+32):null
  }
  function drawHuman(dark){
    if(entrance?.draw?.(ctx,view,dark))return
    if(!traversal?.draw(ctx,dark)&&!behavior?.drawHuman(ctx,dark)&&!quietActivities?.draw(ctx,dark))graphite.draw(ctx,seating.renderWorld(),activity,dark)
  }
  function draw() {
    if (!sceneryReady || disposed || suspended) return
    ctx.setTransform(canvas.width / view.width, 0, 0, canvas.height / view.height, 0, 0)
    ctx.clearRect(0, 0, view.width, view.height)
    ctx.translate(view.x, view.y)
    const actorDark=!!traversalReview?.dark,style = actorDark||theme ? 'dark' : 'light'
    if(actorDark){ctx.fillStyle='#181818';ctx.fillRect(-view.x,-view.y,view.width,view.height)}
    const sceneView = transitionReview ?? (transition ? {
      from:transition.from,to:transition.to,progress:clamp(transition.age/SCENE_TRANSITION_DURATION,0,1),direction:transition.direction,
    } : loadReveal ? {from:null,to:scene,progress:clamp(loadReveal.age/INITIAL_REVEAL_DURATION,0,1),direction:1} : null)
    foregroundProps=!sceneView?depthRoute?.occluders()??[]:[]
    if (sceneView?.to) {
      transitionBuffers ??= new EnvironmentTransition()
      transitionBuffers.render(ctx,{...sceneView,view,paintGroup:(g,name,group)=>paintGroup(g,name,group,style),
        paintNative:(g,name)=>paintScene(g,name,style),boundsFor:groupBounds})
      if(transition||loadReveal)weather.draw(ctx,scene,style,opts)
    } else if (sceneView) paintScene(ctx,sceneView.from,style)
    else paintScene(ctx, scene, style)
    // Stationary scenery has all of its artwork and geometry. Actor/interaction
    // dependencies may still be loading; never simulate or paint partial actors.
    if(!ready)return
    behavior?.drawProp(ctx,theme)
    // Preview experiment: keep the light actor artwork across scene themes.
    if(foregroundProps.length){
      drawHuman(actorDark)
      for(const object of foregroundProps)paintObstacle(ctx,object,style)
      if(!entrance?.hidesDog&&!behavior?.drawDog(ctx,actorDark))dogRenderer.draw(ctx,dog,actorDark)
    }else{
      if(!entrance?.hidesDog&&!behavior?.drawDog(ctx,actorDark))dogRenderer.draw(ctx, dog, actorDark)
      drawHuman(actorDark)
    }
    if(traversalReview?.guides)drawTraversalGuides()
    if(welcomeFade&&fadeCanvas?.width){ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=Math.max(0,1-welcomeFade.age/.3);ctx.drawImage(fadeCanvas,0,0);ctx.restore()}
    drawNameTag()
    drawSelection()
    if(studio){
      if(studioTake&&!studioBusy){
        const done=studioTake.kind==='intention'&&!living.plan&&!activity.active&&!behavior.busy&&!seating.active||['expression','fetch'].includes(studioTake.kind)&&!behavior.busy||studioTake.kind==='activity'&&!activity.active||studioTake.kind==='motion'&&studioTake.id!=='idle'&&!studioTake.kick&&world.state==='idle'&&!nav.goal
        if(done)studioTake={...studioTake,kind:'completed'}
      }
      const action=behavior?.snapshot(),key=[entrance.phase,action?.phase,action?.pending,activity.name,world.state,!!nav.goal,living.plan?.kind,living.phase,paused,editing,studioAutonomy,studioBusy,studioTake?.id,studioMessage].join('|')
      if(key!==studioStatusKey){studioStatusKey=key;report()}
    }
    // Event-driven diagnostics for browser review; no global inspector or React frames.
    if (process.env.NODE_ENV !== 'production') {
      canvas.dataset.actor = `${world.x.toFixed(1)},${world.y.toFixed(1)},${world.state}`
      canvas.dataset.dog = `${dog.x.toFixed(1)},${dog.y.toFixed(1)},${dog.state}`
      canvas.dataset.activity = activity.name || ''
      canvas.dataset.traversal = traversal?.snapshot().frame || ''
      canvas.dataset.transitionProgress = transition ? String(clamp(transition.age/SCENE_TRANSITION_DURATION,0,1)) : ''
      canvas.dataset.revealProgress = loadReveal ? String(clamp(loadReveal.age/INITIAL_REVEAL_DURATION,0,1)) : ''
    }
  }
  function finishLoadReveal() {
    if(!loadReveal)return
    loadReveal=null;canvas.dataset.revealing='false'
    transitionBuffers?.dispose();transitionBuffers=null
  }
  function finishTransition() {
    if (!transition) return
    const target = transition.to; transition = null
    transitionBuffers?.dispose();transitionBuffers=null
    scene = target; compose({deferActorCollision:true}); save(); report()
  }
  function tickDog(dt){
    if(dockWelcome)entrance.tickDog(dt,weather,scene,opts)
    else dog.tick(dt,world,weather,scene,opts)
  }
  function update(dt) {
    if(disposed||suspended)return
    if(welcomeFade&&(welcomeFade.age+=dt)>=.3)endWelcomeFade()
    let dogOwned=false
    ambient.tick(dt, scene, opts); weather.tick(dt, scene, opts)
    if(sceneryDrag?.lift)tickLift(dt)
    // Reveal scenery alongside the typography entrance, on the same clock.
    if(loadReveal){loadReveal.age+=dt;if(loadReveal.age>=INITIAL_REVEAL_DURATION)finishLoadReveal()}
    if(!ready)return
    living.advance?.(dt)
    depthRoute?.tick()
    if(pendingGeometry&&world.platform?.id==='ground'){
      const native=geometries[scene]
      if(!native.obstacles.some(o=>world.x>o.x-12&&world.x<o.x+o.w+12)){
        world.obstacles=native.obstacles;world.platforms=native.platforms;world.platform=native.ground;pendingGeometry=false
      }
    }
    if(sceneryDrag?.moved&&sceneryDrag.rock){
      if(!entrance.tick(dt)){seating.step(dt,{});if(activity.active)activity.tick(dt,world,dog)}
      tickDog(dt);return
    }
    if (!entrance.tick(dt)) {
      if (transition) {
        if (activity.active) { seating.step(dt, {}); activity.tick(dt,world,dog) }
        else {
          transition.age += dt
          seating.step(dt,nav.tick(dt))
          if (transition.age >= SCENE_TRANSITION_DURATION/2 && scene !== transition.to) { scene = transition.to; compose({deferActorCollision:true}) }
          if (transition.age >= SCENE_TRANSITION_DURATION) finishTransition()
        }
        tickDog(dt)
        return
      }
      // A prepared review stays put after completion; clearing it restores normal autonomy.
      if(traversalReview&&nav.mode==='roam'&&!seating.active)nav.setMode('target')
      if (nav.mode === 'target' && !nav.goal && !activity.active && !traversalReview) {nav.setMode('roam');depthRoute?.cancel()}
      const manual = world.time < interactionUntil
      const reaction = shelter.tick(dt, scene, opts, !manual && shelterOn)
      const priority = !!shelter.target || reaction !== null
      const owned=behavior?.tick(dt,priority)
      dogOwned=!!owned?.dog
      if(owned?.human){if(!owned.dog)tickDog(dt);return}
      const seat = seating.tick(dt, priority || manual)
      // An edited support can catch the descending actor on its new surface.
      // Walk off through navigation instead of leaving autonomy stranded there.
      const reviewHold=!priority&&!manual&&traversalReview?.mode==='up'&&world.platform?.id==='traversal-review'&&!traversal.active
      if(reviewHold)nav.setMode('target')
      if (!reviewHold&&seat === null && !living.plan && world.platform?.solid && !activity.active && !nav.goal) {
        const p = world.platform, left = world.x < p.x + p.w/2
        nav.setGoal('ground',left ? p.x-25 : p.x+p.w+25)
      }
      // A dog-only action must not freeze Ben or invite simultaneous petting.
      const companion=living.dog
      if(dogOwned)living.dog={enabled:false}
      let hold
      try{hold=reviewHold||(!living.unified&&seat!==null)||living.tick(dt,scene,opts,{enabled:(!studio||studioAutonomy||studioTake?.kind==='intention')&&!manual&&!editing&&(!living.unified||!loadingScene&&!loadReveal),pace,weatherPriority:priority,seatActive:seating.active})}
      finally{living.dog=companion}
      if (activity.active) { seating.step(dt, {}); activity.tick(dt, world, dog);quietActivities?.tick(dt) }
      else {
        let input=seat??reaction??(hold?{}:nav.tick(dt))
        if(studio&&studioTake?.kind==='motion'&&!priority){
          if(studioTake.id==='run'&&nav.goal&&nav.goal===studioTake.goal)input={...input,run:true}
          if(studioTake.kick){input={jump:true};studioTake.kick=false}
        }
        seating.step(dt,input)
      }
    }
    if(!dogOwned)tickDog(dt)
  }
  function sync() {
    if (!sceneryReady || disposed) return
    if (suspended) { animation?.stop(); return }
    if(ready&&visible&&!document.hidden&&pendingStart){const start=pendingStart;pendingStart=null;start()}
    if(!visible||document.hidden){if(dockWelcome)entrance?.interrupt();traversalReviewRequest++;traversal?.cancel('world suspended');clearNameTag();endDrag('hidden');behavior?.cancel('world suspended');living?.suspend?.()}
    if (paused || !visible || document.hidden || autonomyAdvancing) animation.stop()
    else animation.start()
    draw()
  }
  function reduceMotion() {
    traversalReviewRequest++;traversal?.cancel('reduced motion');behavior?.cancel('reduced motion');living?.suspend?.(); finishLoadReveal();finishTransition(); entrance?.skip(); paused = true; report(); sync()
  }
  function interrupt() { if(studio&&studioTake&&!studioBusy){studioTake=null;studioMessage='Take stopped for direct interaction.'} traversalReviewRequest++;traversal?.cancel('interrupted');behavior?.cancel('interrupted'); finishLoadReveal();finishTransition(); entrance?.interrupt() }
  function pointer(event) {
    const rect = canvas.getBoundingClientRect()
    return view.world(event.clientX - rect.left, event.clientY - rect.top)
  }
  // Touch: a press is direct interaction only once it is released without
  // travel. A touch-scroll or pinch attempt (moved, or cancelled by the
  // browser's own pan/zoom) neither interrupts the welcome nor moves Ben.
  // Mouse and pen presses, and the scenery editor, remain immediate.
  let touchPress=null
  const TAP_SLOP=10
  const pressStart=(event,kind)=>{touchPress={id:event.pointerId,x:event.clientX,y:event.clientY,event,kind}}
  const pressTravel=event=>{if(touchPress?.id===event.pointerId&&Math.hypot(event.clientX-touchPress.x,event.clientY-touchPress.y)>TAP_SLOP)touchPress=null}
  function pressEnd(event,kind){
    if(touchPress?.id!==event.pointerId||touchPress.kind!==kind)return null
    const press=touchPress;touchPress=null
    return event.type==='pointerup'?press.event:null
  }
  function down(event) {
    if(playDown(event,'canvas'))return
    if(event.pointerType==='touch'&&!editing&&!sceneryDrag){pressStart(event,'canvas');return}
    press(event)
  }
  // kind 'through': a press on the Home copy (never a control) over a cloud.
  // Mouse and pen only: touch play runs on touch events (see attachLifecycle).
  function playDown(event,kind){
    if(!play||editing||sceneryDrag||grab||event.button!==0||event.pointerType==='touch')return false
    const p=ready?pointer(event):null,hit=p&&playHit(p)
    if(!hit)return false
    options.onPlayIntent?.()
    grab={pointer:event.pointerId,event,p,x:event.clientX,y:event.clientY,item:hit,through:kind==='through'}
    canvas.setPointerCapture(event.pointerId);event.preventDefault();return true
  }
  // Play admission: never during the welcome, a scene change, Explore or the editor.
  // Play's sky is the whole viewport: a cloud's bottom edge may rise until its
  // top is 6px below the canvas top (behind the Home copy), never above it.
  function skyTop(h){return Math.min(245,h+6-view.y)}
  // The sky and grass are free during the welcome too (a first press there
  // moves them); props stay locked until the welcome has finished with them.
  function playable(){return play&&ready&&!editing&&!exploring&&!suspended&&!disposed&&!transition&&!loadingScene&&!loadReveal}
  // A prop in use (stood or sat on, routed over or claimed by an action) stays put.
  function inUse(item){
    if(!item.rock)return false
    if(entrance?.active)return true
    const id='natural-rock-'+item.id.split(':')[1]
    return world.platform?.id===id||seating.target===id||nav.obstacle?.id===id||!!behavior?.busy||
      !!traversal?.owns?.(world.platforms.find(p=>p.id===id))
  }
  // Clouds are thin pencil outlines: in play their whole box, padded, is a handle.
  const CLOUD_PAD=10
  // pad: a fingertip's extra reach around any prop (touch).
  function playHit(p,pad=0){
    if(!playable())return null
    const near=(b,n)=>p.x>=b.x-n&&p.x<=b.x+b.w+n&&p.y>=b.y-n&&p.y<=b.y+b.h+n
    const items=sceneryItems(),hit=hitScenery(p,items)??[...items].reverse().find(({cloud,bounds:b})=>cloud?near(b,Math.max(CLOUD_PAD,pad)):pad>0&&near(b,pad))??null
    return hit&&!inUse(hit)?hit:null
  }
  // First hover over movable scenery fetches the play mark's code, so the
  // first press never waits on it (pointer devices; touch warms on press).
  function warm(){if(!warmed){warmed=true;options.onPlayIntent?.()}}
  // Touch play (WebKit-safe): a touch on movable scenery drags it after a few
  // pixels, exactly like the mouse; a still tap stays an ordinary tap (the
  // pointer path). It runs on touch events, not pointer events: iOS cancels a
  // touch's pointer stream when its own long-press (selection, loupe, callout)
  // or a pan begins. A touch that starts on scenery takes no default action at
  // all, so none of those can begin and the page never scrolls from scenery;
  // touches anywhere else (empty sky, sand, text) behave as before.
  const TOUCH_DRAG=3,TOUCH_PAD=12
  const touchAt=(list,id)=>{for(const t of list)if(t.identifier===id)return t;return null}
  const touchPoint=t=>{const r=canvas.getBoundingClientRect();return view.world(t.clientX-r.left,t.clientY-r.top)}
  function touchStart(event){
    if(event.touches.length!==1){if(!sceneryDrag)hold=null;return}
    if(editing||sceneryDrag||grab||!ready)return
    if(event.target!==canvas&&!options.playPassThrough?.(event.target))return
    const t=event.changedTouches[0],p=touchPoint(t),hit=playHit(p,TOUCH_PAD)
    if(!hit)return
    options.onPlayIntent?.()
    if(event.cancelable)event.preventDefault()
    hold={id:t.identifier,x:t.clientX,y:t.clientY,p,item:hit}
  }
  function touchMove(event){
    if(hold&&!sceneryDrag){
      const t=touchAt(event.changedTouches,hold.id)
      if(t&&Math.hypot(t.clientX-hold.x,t.clientY-hold.y)>=TOUCH_DRAG){
        const g=hold;hold=null
        if(playable()&&!inUse(g.item)){touchPress=null;beginPlayDrag(g.item,{pointerId:'touch:'+g.id},g.p,true);if(sceneryDrag)sceneryDrag.touchId=g.id}
      }
    }
    const d=sceneryDrag
    if(!d?.touch)return
    event.preventDefault()
    const t=touchAt(event.touches,d.touchId)
    if(t)moveScenery(touchPoint(t))
  }
  function touchEnd(event){
    if(hold&&touchAt(event.changedTouches,hold.id))hold=null
    const d=sceneryDrag
    if(d?.touch&&touchAt(event.changedTouches,d.touchId)){
      if(event.type==='touchend')finishSceneryDrag(true,'drop');else endDrag('touchcancel')
    }
  }
  function cancelHold(){hold=null}
  function beginPlayDrag(item,event,p,touch){
    beginSceneryDrag(item,event,p)
    const d=sceneryDrag
    if(!d)return
    d.play=true;d.touch=touch;d.last=p
    d.lift=motion.matches?null:{age:0}
    if(touch&&navigator.userActivation?.hasBeenActive)try{navigator.vibrate?.(8)}catch{}
    if(d.lift)placeDrag()
  }
  // Pick-up: a small rise and a short settling wiggle while held. Positions
  // only; the sprite is never scaled. Reduced motion picks up without either.
  function tickLift(dt){
    const l=sceneryDrag.lift
    if(l.age>.36)return
    l.age=Math.min(.37,l.age+dt);placeDrag()
  }
  function liftOffset(d){
    const l=d.lift
    if(!l)return {x:0,y:0}
    const t=l.age,wiggle=t<.36?Math.sin(t*Math.PI*2*5)*1.4*(1-t/.36):0
    return {x:wiggle,y:d.cloud?0:-LIFT*Math.min(1,t/.12)}
  }
  function press(event) {
    if (!ready || event.button !== 0 || exploring) return
    if(sceneryDrag)return
    if(editing&&loadingScene){event.preventDefault();return}
    // Short welcome: a click on the scene fast-forwards to its end state.
    if(options.exploreWelcome&&homeWelcome&&entrance?.active&&!editing&&entrance.fastForward){
      startWelcomeFade();entrance.fastForward();report();draw();return
    }
    clearNameTag()
    const p = pointer(event)
    if(!editing&&Math.abs(p.y-490)<65&&behavior?.carry(p.x)){draw();return}
    interrupt()
    if(editing){
      const hit=hitScenery(p,sceneryItems(),selectedObject)
      if(hit)beginSceneryDrag(hit,event,p)
      else {selectedObject='';report();draw()}
      event.preventDefault();return
    }
    if (dogRenderer.hit(dog, p.x, p.y)) {
      dog.pet(); living.cancel(); seating.cancel(); shelter.clear()
      if (entrance.phase === 'autonomous') { activity.request('pet', world, dog); interactionUntil = world.time + 4 }
    } else if (Math.abs(p.x-world.x)<18&&p.y>=world.y-62&&p.y<=world.y+3) {
      api.requestAction('greet');return
    } else if (Math.abs(p.y - 490) < 65) {
      if(options.livingV2){living.cancel({wake:true});seating.cancel(true)}
      else {living.cancel();seating.cancel();activity.reset()}
      shelter.clear()
      nav.setMode('target'); nav.setGoal('ground', p.x)
      if(nav.goal)depthRoute?.plan(nav.goal.x)
      interactionUntil = world.time + 8
    }
    draw()
  }
  function move(event) {
    pressTravel(event)
    if (!ready) return
    trackHover(event)
    const p = pointer(event)
    if(sceneryDrag?.pointer===event.pointerId){moveScenery(p);event.preventDefault();return}
    if(grab?.pointer===event.pointerId){
      if(Math.hypot(event.clientX-grab.x,event.clientY-grab.y)<3)return
      const g=grab;grab=null
      if(!playable()||inUse(g.item))return
      beginPlayDrag(g.item,g.event,g.p,false);moveScenery(p);return
    }
    if(play&&!editing){
      const next=event.pointerType!=='touch'&&!event.buttons&&playHit(p)?'grab':'default'
      if(next==='grab')warm()
      if(next!==cursor)canvas.style.cursor=cursor=next
    }
    else canvas.style.cursor = editing&&hitScenery(p,sceneryItems(),selectedObject) ? 'grab' : 'default'
    if(editing){if(paused)draw()}
    else drawNameTag()
  }
  function end(event) {
    const tap=pressEnd(event,'canvas')
    if(tap){press(tap);return}
    if(sceneryDrag?.pointer===event.pointerId){if(event.type==='pointerup')finishSceneryDrag(true,'drop');else endDrag(event.type);return}
    if(grab?.pointer===event.pointerId){
      const g=grab;grab=null
      if(canvas.hasPointerCapture(g.pointer))canvas.releasePointerCapture(g.pointer)
      // A still press on scenery remains an ordinary click (on the copy, nothing).
      if(event.type==='pointerup'&&!g.through)press(g.event)
      return
    }
    if(event.type==='pointerup')trackHover(event)
    else clearNameTag()
    if(ready)drawNameTag()
  }
  let densityQuery
  const sizeObserver = new ResizeObserver(resize)
  const visibilityObserver = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; sync() })
  function detachLifecycle() { touchPress=null;grab=null;cancelHold(); for (const remove of removers.splice(0)) remove() }
  // Every input, viewport and lifecycle subscription is owned here so a
  // suspended Home holds no listeners or observers while another route is active.
  function attachLifecycle() {
  listen(canvas, 'pointerdown', down)
  listen(canvas, 'pointermove', move)
  listen(canvas, 'pointerleave', ()=>{clearNameTag();if(editing)draw()})
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(canvas, event, end)
  if(play){
    // Held scenery owns the touch: the page does not scroll under it. Before
    // the hold, an ordinary swipe scrolls and an ordinary tap acts as before.
    // Listened on the world's own container (canvas and Home copy), never the document.
    const stage=canvas.parentElement??canvas
    listen(stage,'touchstart',touchStart,{passive:false})
    listen(stage,'touchmove',touchMove,{passive:false})
    for(const type of ['touchend','touchcancel'])listen(stage,type,touchEnd,{passive:true})
    stage.dataset.play=''
    removers.push(()=>{delete stage.dataset.play})
    // The sky reaches behind the Home copy: a press on its text (never on a
    // link or control) may pick up a cloud there. Elsewhere text selects as usual.
    const through=event=>event.target!==canvas&&!!options.playPassThrough?.(event.target)
    listen(document,'pointerdown',event=>{if(through(event))playDown(event,'through')},{capture:true})
    listen(document,'pointermove',event=>{
      pressTravel(event)
      if(event.pointerType==='touch'||event.buttons||sceneryDrag||grab)return
      const over=through(event)&&ready&&playHit(pointer(event))
      if(over)warm()
      options.onPlayCursor?.(over?'grab':'')
    },{capture:true,passive:true})
    for(const type of ['pointerup','pointercancel'])listen(document,type,event=>{if(event.target!==canvas)pressEnd(event,'through')},{capture:true})
    listen(document,'selectstart',event=>{if(hold||sceneryDrag||grab)event.preventDefault()})
    listen(document,'contextmenu',event=>{if(sceneryDrag||hold)event.preventDefault()})
  }
  if(dockWelcome){
    listen(document,'pointerdown',event=>{
      if(event.target.closest?.('[data-entrance-review]')||event.target===canvas||!entrance?.active)return
      if(event.pointerType==='touch'){pressStart(event,'document');return}
      entrance.interrupt();draw()
    },{capture:true})
    listen(document,'pointermove',pressTravel,{capture:true,passive:true})
    for(const type of ['pointerup','pointercancel'])listen(document,type,event=>{
      if(pressEnd(event,'document')&&entrance?.active){entrance.interrupt();draw()}
    },{capture:true})
    listen(window,'pagehide',()=>entrance?.interrupt())
    // Home's root does not scroll (route scroll policy). In the short-viewport
    // fallback a real document scroll moves the scene under the fixed dock, so
    // a dock presentation in progress ends safely as a geometry change.
    listen(window,'scroll',()=>{if(entrance?.active&&entrance.phase!=='waitingForDock'){entrance.reflow();draw()}},{passive:true})
    if(window.visualViewport){listen(window.visualViewport,'resize',()=>entrance?.reflow());listen(window.visualViewport,'scroll',()=>entrance?.reflow())}
    const shell=document.querySelector('[data-world-dock]')
    if(shell){
      const invalidate=()=>{if(entrance?.active&&entrance.phase!=='waitingForDock'){entrance.reflow('dock');draw()}}
      const dockObserver=new ResizeObserver(invalidate);dockObserver.observe(shell)
      const dockMutation=new MutationObserver(invalidate);dockMutation.observe(shell,{attributes:true,attributeFilter:['style']})
      removers.push(()=>{dockObserver.disconnect();dockMutation.disconnect()})
    }
  }
  listen(document, 'visibilitychange', sync)
  listen(document,'keydown',event=>{
    if(event.defaultPrevented||event.metaKey||event.ctrlKey||event.altKey)return
    if(!editing){
      if(dockWelcome&&entrance?.active&&!event.target.closest?.('[data-entrance-review]')){entrance.interrupt();draw()}
      if(event.key==='Escape'&&behavior?.busy){event.preventDefault();behavior.cancel('cancelled',{resume:true});draw()}
      return
    }
    const target=event.target
    if(event.key==='Escape'&&selectedObject&&(selectionElement?.contains(target)||(!target?.isContentEditable&&!['INPUT','SELECT','TEXTAREA'].includes(target?.tagName)))){
      event.preventDefault();finishSceneryDrag(false);api.selectObject('');return
    }
    if(target?.isContentEditable||['INPUT','SELECT','TEXTAREA'].includes(target?.tagName))return
    if(target===canvas&&event.key==='Enter'){
      const items=sceneryItems(),index=items.findIndex(i=>i.id===selectedObject)
      if(items.length){event.preventDefault();api.selectObject(items[index<0?(event.shiftKey?items.length-1:0):(index+(event.shiftKey?-1:1)+items.length)%items.length].id)}
      return
    }
    if(!selectedObject)return
    if(event.key==='Delete'||event.key==='Backspace'){event.preventDefault();api.removeObject(selectedObject);return}
    const delta={ArrowLeft:{x:-1,y:0},ArrowRight:{x:1,y:0},ArrowUp:{x:0,y:-1},ArrowDown:{x:0,y:1}}[event.key]
    const item=sceneryItems().find(i=>i.id===selectedObject)
    if(!delta||!item)return
    event.preventDefault()
    if(!item.cloud&&delta.x===0)return
    finishSceneryDrag(false)
    const step=event.shiftKey?10:2
    api.updateObject(item.id,dragPlacement(view,item.anchor,{x:delta.x*step,y:delta.y*step},{rock:item.rock,cloud:item.cloud,height:item.height,...(play&&item.cloud?{skyTop:skyTop(item.height)}:{})}))
  })
  listen(document.fonts, 'loadingdone', () => {
    if (!ready) return
    entrance.reflow(dockWelcome?null:measurePerch());measureEditor(); draw()
  })
  // ResizeObserver watches CSS dimensions, not a monitor's pixel density.
  // Refresh a paused canvas too, without cancelling activity or moving actors.
  function watchDensity() {
    densityQuery?.removeEventListener('change', densityChanged)
    densityQuery = matchMedia(`(resolution: ${devicePixelRatio || 1}dppx)`)
    densityQuery.addEventListener('change', densityChanged)
  }
  function densityChanged() { resize(); watchDensity() }
  watchDensity()
  removers.push(() => densityQuery.removeEventListener('change', densityChanged))
  listen(motion, 'change', () => { if (motion.matches) reduceMotion() })
  sizeObserver.observe(canvas); visibilityObserver.observe(canvas)
  removers.push(() => { sizeObserver.disconnect(); visibilityObserver.disconnect() })
  }
  attachLifecycle()
  resize()

  animation = scheduler({ request: callback => requestAnimationFrame(callback), cancel: id => cancelAnimationFrame(id), update, draw, timeScale:studio?()=>studioRate:undefined })
  function startScenery(){
    if(sceneryStarted||!sceneryReady||disposed||suspended)return
    sceneryStarted=true
    loadReveal=!paused&&!motion.matches&&!options.established?{age:0}:null
    canvas.dataset.revealing=String(!!loadReveal)
  }

  const loaded = (async () => {
    // Discover independent welcome chunks alongside manifests, rather than
    // after all artwork has decoded. Catch immediately, including disposal.
    const welcomeModules=Promise.all([
      dockWelcome?import('./dock-entrance.mjs'):null,
      dockWelcome&&(homeWelcome||studio)?import('./home-welcome.mjs'):null,
      studio?import('./preview-config.mjs'):null,
    ]).then(value=>({value}),error=>({error}))
    const manifests = await Promise.all(['manifest.json', 'graphite/manifest.json', 'nature/manifest.json', 'ambient/manifest.json', 'dog/manifest.json', 'relaxation/manifest.json', 'coastal/manifest.json'].map(async path => {
      return assets.manifest(ROOT+path)
    }))
    if (disposed) return
    const [physicsManifest, graphiteManifest, natureManifest, ambientManifest, dogManifest, relaxationManifest] = manifests
    coastalManifest = manifests[6]
    SE = createSceneEditor(SE, coastalManifest)
    M.SpriteNature.SCENES.coastal = SE.clone(coastalScene)
    const assetURLs = (manifest, dir) => Object.fromEntries(Object.values(manifest.assets).flatMap(a => ['light', 'dark'].map(t => [a[t], ROOT + dir + '/' + a[t]])))
    world = createPhysicsWorld(M.SpritePhysics,physicsManifest,{horizontalBounds:()=>movementBounds})
    if(options.livingV2){
      depthRoute=createDepthRoute(world,{bounds:propVisualBounds})
      depthPhysics(world,p=>depthRoute.ignore(p))
    }
    nav = new M.SpriteNavigation.Navigator(world,{random:intentionRandom})
    // Suppress legacy Work-divider roaming; LivingController owns Home goals.
    nav.chooseGoal = () => {}
    nature = imageMapRenderer(M.SpriteNature.NatureRenderer,natureManifest,assetURLs(natureManifest,'nature'),assets)
    // The lab's fixed 900x530 bitmap cache would clip full-viewport edge scenery.
    nature.draw = (g, name, style, layers) => {
      for (const layer of ['sky', 'ridge', 'trees', 'ground']) if (layers[layer]) {
        for (const a of M.SpriteNature.SCENES[name][layer]) nature.drawAsset(g, a[0], style, ...a.slice(1))
      }
    }
    ambient = adaptAmbient(new M.SpriteAmbient.AmbientWorld(), () => view)
    ambient.scenes.coastal = { clouds: coastalClouds.map(a => ambient.createCloud(...a)),
      birds: SE.clone(ambient.scenes.meadow.birds).map(b => ({...b,id:ambient.nextId++})) }
    ambient.wind = .25
    ambientRenderer = imageMapRenderer(M.SpriteAmbient.AmbientRenderer,ambientManifest,assetURLs(ambientManifest,'ambient'),assets,{nature})
    const natureAsset = nature.drawAsset.bind(nature)
    nature.drawAsset = (g,name,style,...args) => name === 'coast-grass'
      ? coastal?.grass(g,style,...args,ambient.time,ambient.wind) : natureAsset(g,name,style,...args)
    const ambientDraw=ambientRenderer.draw.bind(ambientRenderer)
    ambientRenderer.draw=(g,model,name,style,layers)=>{
      if(layers.sky)for(const c of model.scenes[name].clouds){
        const v=model.visualCloud(c)
        ambientRenderer.drawAsset(g,c.name,style,v.x,v.y,c.h,c.opacity,!!c.mirror)
      }
      const coastalBirds=name==='coastal'&&layers.birds
      if(coastalBirds){
        // Keep saved ridge artwork behind birds, and vegetation in front, just
        // as in the native layer order (even for imported coastal layouts).
        nature.draw(g,name,style,{ridge:layers.ridge})
        drawCoastalBirds(coastal,g,model,name,style)
      }
      ambientDraw(g,model,name,style,{...layers,sky:false,ridge:layers.ridge&&!coastalBirds,birds:layers.birds&&!coastalBirds})
    }
    dog = groundedCompanion(new M.SpriteCompanion.Companion(dogManifest), () => view)
    dogRenderer = atlasRenderer(M.SpriteCompanion.DogRenderer,dogManifest,[ROOT+'dog/atlas.webp',ROOT+'dog/'+(options.supportedTraversal?'atlas-dark.webp':'atlas.webp')],assets)
    activity = seatableRelaxation(new M.SpriteRelaxation.Relaxation(relaxationManifest))
    graphite = atlasRenderer(M.GraphiteRenderer,graphiteManifest,[ROOT+'graphite/atlas.webp',ROOT+'graphite/'+(options.supportedTraversal?'atlas-dark.webp':'atlas.webp')],assets)
    weather = new M.SpriteWeather.WeatherWorld(ambient, ambientManifest.assets, M.SpriteNature.SCENES)
    shelter = new M.SpriteWeather.ShelterController(weather, world, nav)
    living = new (options.livingV2?LivingPlanner:M.SpriteLiving.LivingController)(world, nav, activity, dog, weather, M.SpriteNature.SCENES,{random:intentionRandom})
    if(options.livingV2){nav.chooseGoal=()=>{};dog.random=intentionRandom}
    traversal=createTraversal(world,{enabled:!!options.traversal,supported:!!options.supportedTraversal,ascentRate:options.supportedTraversal?SUPPORTED_ASCENT_RATE:1,contactFit:supportedContactFit,limits:options.traversalLimits,
      ignore:p=>depthRoute?.ignore(p)??false,
      allowed:()=>!(options.supportedTraversal&&motion.matches)&&(!sceneTraversal||view.width>=640&&view.height>=520)&&visible&&!document.hidden&&!editing&&!activity.active&&!behavior?.busy&&!shelter.target&&!transition&&!loadingScene&&!loadReveal&&entrance?.phase==='autonomous'&&
        (!shelterOn||(()=>{const e=weather.exposure(scene,world.x,world.y-43,opts);return e.rain<=.15&&e.snow<=.35})()),
      onChange:()=>{canvas.dataset.traversing=String(traversal.active)},
    })
    groundNavigation(nav,p=>traversal.canStep(p),(p,dir)=>traversal.entryX('up',p,dir),{ignore:p=>depthRoute?.ignore(p)??false})
    seating = createSeating(world, nav, activity, dog, living, traversal)
    sourceScenes = SE.clone(M.SpriteNature.SCENES)
    rockScenes = { meadow: [['boulder', 769, 490, 24, .87, 0]], alpine: [['boulder', 769, 490, 24, .87, 0]], coastal: SE.clone(coastalObjects) }
    // The approved arrangement, kept for play's "reset scene".
    pristine={scenes:SE.clone(sourceScenes),rocks:SE.clone(rockScenes),
      clouds:Object.fromEntries(SCENES.map(n=>[n,ambient.scenes[n].clouds.map(c=>[c.name,c.x,c.y,c.h,!!c.mirror])]))}
    let retiredScene=false
    try {
      const saved=sceneStore()?.getItem(SETTINGS_KEY)
      if(saved){const data=JSON.parse(saved);config=SE.validate(data);retiredScene=data.settings?.scene==='meadow'}
    } catch { /* use approved defaults */ }
    const migrateDefault = needsCoastalDefault(sceneStore())
    if (config) {
      sourceScenes = config.scenes; rockScenes = Object.fromEntries(Object.entries(config.scenes).map(([name, value]) => [name, value.rocks]))
      scene = config.settings.scene
      pace = config.settings.pace; ambient.wind = config.settings.wind
      dog.setMode(config.settings.dogMode)
      Object.assign(opts, Object.fromEntries(Object.keys(opts).filter(k => k in config.settings.layers).map(k => [k,config.settings.layers[k]])))
      ambient.active = config.settings.layers.ambientOn; weather.enabled = config.settings.layers.weatherOn
      shelterOn = config.settings.layers.shelterOn
      for (const name of SCENES) {
        ambient.scenes[name].clouds = config.scenes[name].clouds.map(c => {
          const cloud = ambient.createCloud(c.name, c.x, c.y, c.h)
          cloud.mirror=!!c.mirror
          weather.set(cloud.id, c.weather.type, c.weather.intensity); return cloud
        })
        ambient.scenes[name].birds = config.scenes[name].birds.map(b => {
          const id = ambient.nextId++; return {...b,id,speed:16+id%5*2,phase:id*1.37}
        })
      }
      weatherType = weather.config(ambient.scenes[scene].clouds[0]?.id).type
    }
    // Andy is a permanent part of this world; old optional-companion saves stay valid.
    dog.enabled=true
    if(migrateDefault&&!retiredScene)scene=DEFAULT_SCENE
    // Sandbox compositions (public world sandbox only; Home never passes one):
    // a new runtime may start from an explicit arrangement of one active
    // scene's ground and props. It passes the same v1 validation as a saved
    // layout, replaces only that scene, and is saved through the injected
    // store once ready. Applying it at construction means no actor is ever
    // displaced mid-motion; an invalid arrangement is ignored.
    let arranged=false
    const arrangement=options.arrangement
    if(arrangement&&ACTIVE_SCENES.includes(arrangement.scene)){
      try{
        const name=arrangement.scene
        const draft={version:1,scenes:Object.fromEntries(SCENES.map(n=>[n,{...sourceScenes[n],rocks:rockScenes[n],clouds:[],birds:[]}])),settings:{scene:name}}
        draft.scenes[name]={...SE.clone(draft.scenes[name]),...(Array.isArray(arrangement.rocks)?{rocks:arrangement.rocks}:{}),...(Array.isArray(arrangement.ground)?{ground:arrangement.ground}:{})}
        const checked=SE.validate(draft).scenes[name]
        sourceScenes={...sourceScenes,[name]:{...sourceScenes[name],ground:checked.ground}}
        rockScenes={...rockScenes,[name]:checked.rocks}
        scene=name;arranged=true
      }catch{/* keep the current arrangement */}
    }
    weatherType = weather.config(ambient.scenes[scene].clouds[0]?.id).type
    sourceClouds = Object.fromEntries(Object.entries(ambient.scenes).map(([name, data]) => [name, SE.clone(data.clouds)]))
    sourceBirds = Object.fromEntries(Object.entries(ambient.scenes).map(([name, data]) => [name, SE.clone(data.birds)]))
    compose()
    world.platform = world.platforms[0]; world.x = 425; world.y = 490
    if (world.obstacles.some(o => world.x > o.x - 18 && world.x < o.x + o.w + 18)) {
      world.x = Array.from({length:16},(_,i) => view.minX + 25 + (view.maxX-view.minX-50)*i/15)
        .filter(x => !world.obstacles.some(o => x > o.x-25 && x < o.x+o.w+25))
        .sort((a,b) => Math.abs(a-425)-Math.abs(b-425))[0] ?? view.minX+25
    }
    dog.reset(375)
    // A Home rebuilt after bounded eviction keeps the last coherent places when
    // they are still clear; otherwise the ordinary spawn rules apply.
    const memento=options.memento
    if(memento?.scene===scene){
      const x=memento.ben?.x
      if(Number.isFinite(x)&&x>view.minX+25&&x<view.maxX-25&&!world.obstacles.some(o=>x>o.x-18&&x<o.x+o.w+18)){world.x=x;world.facing=memento.ben.facing===-1?-1:1}
      if(Number.isFinite(memento.andy?.x)){dog.reset(dog.safe(memento.andy.x));dog.facing=memento.andy.facing===-1?-1:1}
    }
    let initialTheme
    const sceneryAssetsReady=(async()=>{
      do {initialTheme=theme;await Promise.all([document.fonts.ready,ensureSceneAssets(scene,initialTheme,false)])} while(!disposed&&initialTheme!==theme)
    })()
    // Scenery never waits for movement packs. Their geometry already exists;
    // action admission remains closed until all actor dependencies settle.
    const movementReady=Promise.all([
      options.traversal?traversalAssets(ROOT,assets).then(art=>{if(!disposed){traversalArt=art;traversal.setArt(art)}},error=>{
        if(!disposed&&error.name!=='AbortError')notice='Stepping artwork could not load; using low hops.'
      }):null,
      ensureSceneTraversalAssets(scene,theme),
    ])
    // Observe all actor failures immediately while scenery is being decoded.
    const actorsReady=Promise.all([dogRenderer.ready,graphite.ready,movementReady,welcomeModules]).then(value=>({value}),error=>({error}))
    await sceneryAssetsReady
    if(disposed)return
    sceneryReady=true;canvas.dataset.sceneryReady='true'
    if(!suspended){
      if(sceneryView.width!==view.width||sceneryView.height!==view.height)compose()
      startScenery();sync()
    }
    const actors=await actorsReady
    if(actors.error)throw actors.error
    if (disposed) return
    const modules=actors.value[3]
    if(modules.error)throw modules.error
    // A theme changed during the early frame/movement load must be complete
    // before interactive admission, using the same instance-owned assets.
    do {initialTheme=theme;await ensureSceneAssets(scene,initialTheme)} while(!disposed&&initialTheme!==theme)
    if(disposed)return
    if(dockWelcome){
      createDockEntrance=modules.value[0].createDockEntrance
      if(homeWelcome||studio)({createHomeWelcome,HOME_WELCOME,HOME_WELCOME_SHORT,companionExtent}=modules.value[1])
      measureEntranceAvoid()
    }
    if(studio)previewCatalog=modules.value[2]
    const loadPack=behaviorAssets(ROOT,abort.signal,{assets,lightOnly:!options.supportedTraversal})
    loadEntranceExpression=()=>loadPack('expression')
    const onEntrancePhase=phase=>{
      canvas.dataset.phase=phase
      if(phase==='autonomous'){
        if(nav.mode!=='target'||!nav.goal)nav.setMode('roam')
        if(!dockWelcome)dog.call()
      }
    }
    onHomePhase=onEntrancePhase
    makeSessionDock=()=>createDockEntrance({world,activity,dog,graphite,loadExpression:()=>loadPack('expression'),
      measure:measureDock,context:entranceContext,step:entranceStep,approach:entranceApproach(),onPhase:onEntrancePhase,
      // An explicit entrance preview is a review run, isolated from Home's
      // once-per-session claim. Reloading this preview should replay it.
      claim:()=>studio||claimEntrance(getStorage('sessionStorage')),
    })
    entrance = homeWelcome?makeHomeWelcome('full'):dockWelcome?makeSessionDock():createEntrance(world,activity,measurePerch(),{onPhase:onEntrancePhase})
    behavior=createBehaviorWorld({world,nav,dog,activity,graphite,loadPack,companionSettings:options.companionBehaviors,
      random:intentionRandom,
      state:()=>{const exposure=weather.exposure(scene,dog.x,dog.y-24,opts),dogWet=exposure.rain>.15||exposure.snow>.4;return {ready,paused,editing,scene,suspended:suspended||!visible||document.hidden,transition:!!transition||!!loadingScene||!!loadReveal,
        protected:entrance.phase!=='autonomous'||seating.active||traversal.active,
        unsafe:!!shelter.target||(shelterOn&&(()=>{const e=weather.exposure(scene,world.x,world.y-43,opts);return e.rain>.15||e.snow>.35})()),
        dogUnsafe:shelterOn&&dogWet,bowUnsafe:dogWet,bowObstacles:geometries[scene]?.obstacles,
        dogOccupied:living.plan?.kind==='pet'||activity.name==='petDog',
        livingGoal:living.ownedGoal,bounds:[Math.max(43,view.minX+23),Math.min(857,view.maxX-23)]}},
      beforeAction:()=>{traversal.cancel('action started');living.cancel();seating.cancel();shelter.clear()},step:(dt,input)=>seating.step(dt,input),
      moveRock:(index,delta,commit)=>{
        const a=rockScenes[scene][index];if(!a)return 0
        const old=a[1];a[1]=clamp(old+delta*900/view.width,65,835)
        if(delta)compose({keepSkyPosition:true})
        if(commit)save()
        return (a[1]-old)*view.width/900
      },shapeEdge:rockContactEdge,onChange:()=>{if(!disposed)report()},
    })
    if(options.livingV2){
      quietActivities=createQuietActivities({assets,Renderer:M.GraphiteRenderer,activity,world,dog,lightOnly:!options.supportedTraversal,
        seated:()=>seating.seated,
        random:options.livingSeed===undefined?Math.random:seededRandom((options.livingSeed>>>0)^0x72656164),
        dark:()=>!!traversalReview?.dark,eligible:()=>!disposed&&!suspended&&!paused&&!editing&&visible&&!document.hidden&&!transition&&!loadingScene&&!behavior.busy&&!shelter.target&&nav.mode==='roam'})
      living.attach({seating,routes:depthRoute,quiet:quietActivities,action:name=>behavior.request(name),actionState:()=>behavior.snapshot(),canFetch:()=>behavior.canAutonomousFetch()})
    }
    ready = true
    // Resize can run while initial artwork is still decoding (including a
    // suspended → active return). Its !ready path updates view but cannot yet
    // recompose; publish geometry for that latest view before the first frame.
    if(!suspended&&(sceneryView.width!==view.width||sceneryView.height!==view.height))compose()
    if((migrateDefault||retiredScene)&&save())try{sceneStore()?.setItem(COASTAL_DEFAULT_KEY,'1')}catch{}
    else if(arranged)save()
    // An already established Home (rebuilt after eviction) never replays the
    // reveal. The welcome claim is consumed only when the visitor can see it:
    // a runtime that finished loading while suspended starts on resume.
    const begin=()=>{
      startScenery()
      const autoplay=options.welcomeAutoplay!==false&&!options.established
      entrance.start(homeWelcome?autoplay&&!motion.matches&&claimEntrance(getStorage('sessionStorage'))
        :(dockWelcome?(options.welcomeAutoplay!==false):claimEntrance(getStorage('sessionStorage'))) && !motion.matches)
    }
    if(suspended||!visible||document.hidden)pendingStart=begin
    else begin()
    report(); sync()
  })().catch(error => {
    if (disposed || error.name === 'AbortError') return
    paused=true;animation.stop();finishLoadReveal();draw()
    onStatus({ error: 'The illustration could not load. The rest of the site is available.' })
    console.error('World preview:', error)
  })

  async function ensureCoastalAssets(style=theme?'dark':'light') {
    coastal ??= coastalRenderer(CoastRenderer,coastalManifest,coastalAssetURLs(coastalManifest,ROOT+'coastal/'),assets)
    await coastal.ensure(style)
  }
  async function ensureSceneAssets(name,dark=theme,includeTraversal=true) {
    const style=dark?'dark':'light',config=sceneryAssetNames(sourceScenes[name],name)
    const native=[],animated=ambient.scenes[name].clouds.map(c=>c.name)
    for(const layer of ['ridge','trees','ground'])for(const art of config[layer]) {
      const key=art[0]==='grass'&&art[5]?'grass-mirror':art[0]
      if(layer!=='ridge'&&ambientRenderer.manifest.assets[key])animated.push(key)
      else native.push(key)
    }
    if(rockScenes[name].some(a=>a[0]==='boulder'))native.push('boulder')
    if(name!=='coastal')animated.push('bird-flap','bird-glide')
    await Promise.all([nature.ensure(native,style),ambientRenderer.ensure(animated,style),
      (name==='coastal'||rockScenes[name].some(a=>a[0]==='driftwood')||config.ground.some(a=>a[0]==='coast-grass'))?ensureCoastalAssets(style):null])
    if(includeTraversal)await ensureSceneTraversalAssets(name,dark)
  }
  async function ensureSceneTraversalAssets(name,dark) {
    if(sceneTraversal&&!motion.matches&&view.width>=640&&view.height>=520&&geometries[name]?.obstacles.some(p=>supportedEligible(p,world.scale,p.bottom))){
      try{await ensureSupportedAssets(dark)}catch(error){
        if(error.name==='AbortError')throw error
        notice='Supported traversal artwork could not load; ordinary movement remains available.'
      }
    }
  }
  async function ensureSupportedAssets(dark) {
    supportedLoad??=Promise.allSettled(['mantle-up','mantle-down'].map(pack=>traversalAssets(ROOT,assets,pack))).then(results=>{
      const failed=results.find(r=>r.status==='rejected')
      if(failed){for(const r of results)if(r.status==='fulfilled')assets.release(r.value);throw failed.reason}
      const [up,down]=results.map(r=>r.value)
      assets.live();supportedArt={up,down};traversal.setSupportedArt(supportedArt)
    }).catch(error=>{supportedLoad=null;throw error})
    await supportedLoad
    await Promise.all(Object.values(supportedArt).map(art=>art.ensureTheme(dark)))
  }
  async function ensureCurrentTheme(load) {
    let value
    do {value=theme;await load(value?'dark':'light')} while(!disposed&&value!==theme)
  }
  // One cached alpha read from the unchanged boulder; no per-frame readback.
  let boulderShape
  function supportedContactFit(p,plan) {
    const wood=p.kind==='driftwood',image=wood?coastal?.images['driftwood-light']:nature.images['boulder-light']
    return fitSupportedContact(p,plan,hitMaps.get('supported-'+p.kind,[{image}]),coastalManifest.driftwood.visualAspect)
  }
  function drawTraversalGuides() {
    const s=traversal.snapshot(),mark=(p,color)=>{if(!Number.isFinite(p?.x)||!Number.isFinite(p?.y))return;ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(p.x-3,p.y);ctx.lineTo(p.x+3,p.y);ctx.moveTo(p.x,p.y-3);ctx.lineTo(p.x,p.y+3);ctx.stroke()}
    ctx.save();ctx.lineWidth=1;mark(s.origin,'#d17d15');mark({x:world.x,y:world.y},'#2992b5')
    mark(s.contact?.hand,'#db4995');mark(typeof s.contact?.foot==='object'?s.contact.foot:s.contact,'#42ab59');ctx.restore()
  }
  function rockContactEdge(o,dir,y){
    if(!boulderShape){
      const image=nature.images['boulder-'+(theme?'dark':'light')],c=document.createElement('canvas')
      c.width=image.naturalWidth;c.height=image.naturalHeight
      const g=c.getContext('2d');g.drawImage(image,0,0)
      boulderShape={w:c.width,h:c.height,p:g.getImageData(0,0,c.width,c.height).data}
    }
    const {w,h,p}=boulderShape
    if(y<o.y||y>o.bottom)return null
    const row=clamp(Math.round((y-o.y)/(o.bottom-o.y)*(h-1)),0,h-1),sign=dir*(o.art[5]?-1:1)
    let x=sign>0?0:w-1
    for(;x>=0&&x<w;x+=sign)if(p[(row*w+x)*4+3]>100)break
    if(x<0||x>=w)return null
    const u=x/(w-1)
    return o.x+(o.art[5]?1-u:u)*o.w
  }
  function objectEntry(id) {
    const [layer,index] = id.split(':')
    const list = layer === 'rocks' ? rockScenes[scene] : layer === 'ground' ? sourceScenes[scene].ground : null
    return list?.[Number(index)] ? {list,index:Number(index),a:list[Number(index)]} : null
  }
  function cloudEntry(id) {
    return id.startsWith('cloud:') ? sourceClouds[scene].find(c=>c.id===Number(id.slice(6))) : null
  }
  function sceneryItems() {
    if(!ready)return []
    const items=[],style=theme?'dark':'light'
    const add=(item,key,frames,mirror=false)=>{
      const mask=hitMaps.get(key,frames,!!item.cloud),rect=item.bounds
      items.push({...item,rect,mask,mirror,bounds:visibleBounds(rect,mask,mirror)})
    }
    if(opts.sky)for(const c of ambient.scenes[scene].clouds){
      const frames=ambientRenderer.manifest.assets[c.name].frames.map(frame=>({image:ambientRenderer.images[c.name+'-'+style],frame}))
      add({id:'cloud:'+c.id,cloud:true,height:c.h,anchor:{x:c.x,y:c.y},bounds:ambientRenderer.cloudBounds(c,ambient)},c.name,frames,!!c.mirror)
    }
    if(opts.ground)sourceScenes[scene].ground.forEach((a,index)=>{
      const art=M.SpriteNature.SCENES[scene].ground[index],h=art[3],name=art[0],asset=ambientRenderer.manifest.assets[name],image=nature.images[name+'-'+style]
      const w=name==='coast-grass'?h*396/110:asset?h*asset.width/asset.height:h*image.naturalWidth/image.naturalHeight
      const frames=name==='coast-grass'?coastalManifest.clips.grass.frames.map(n=>({image:coastal.images[n+'-'+style]})):
        asset?asset.frames.map(frame=>({image:ambientRenderer.images[name+'-'+style],frame})):[{image}]
      add({id:'ground:'+index,anchor:{x:art[1],y:art[2]},bounds:{x:art[1]-w/2,y:art[2]-h,w,h}},name,frames,!!art[5])
    })
    for(const object of geometries[scene].obstacles){
      const a=object.art,h=a[3],w=object.kind==='driftwood'?h*coastalManifest.driftwood.visualAspect:object.w
      add({id:'rocks:'+object.id.split('-').at(-1),rock:true,anchor:{x:a[1],y:a[2]},
        bounds:object.kind==='driftwood'?{x:a[1]-w/2,y:a[2]-h,w,h}:{x:object.x-1,y:object.y-1,w:object.w+2,h:object.bottom-object.y+2}},
        object.kind,[{image:object.kind==='driftwood'?coastal.images['driftwood-'+style]:nature.images['boulder-'+style]}],!!a[5])
    }
    return items
  }
  function drawSelection() {
    const items=editing&&!transition&&!loadingScene?sceneryItems():[]
    const selected=items.find(i=>i.id===selectedObject)
    const hovered=hoverPoint&&!sceneryDrag?hitScenery(view.world(hoverPoint.x,hoverPoint.y),items,selectedObject):null
    const show=selected&&!sceneryDrag?.moved
    if(selectionElement){
      if(selectionElement.hidden!==!show)selectionElement.hidden=!show
      if(show){
        const b=selected.bounds,p=toolbarPosition(view,{...b,...view.screen(b.x,b.y)},toolbarSize,editorAvoid)
        const left=p.x.toFixed(1)+'px',top=p.y.toFixed(1)+'px'
        if(selectionElement.style.left!==left)selectionElement.style.left=left
        if(selectionElement.style.top!==top)selectionElement.style.top=top
      }
    }
    for(const [item,alpha] of [[hovered?.id!==selected?.id?hovered:null,.35],[selected,.65]]){
      if(!item)continue
      const b=item.bounds
      ctx.save();ctx.globalAlpha=alpha;ctx.strokeStyle=theme?'#999':'#777';ctx.lineWidth=.7;ctx.setLineDash([2,5])
      ctx.strokeRect(b.x-3,b.y-3,b.w+6,b.h+6);ctx.restore()
    }
  }
  function beginSceneryDrag(item,event,point) {
    const entry=item.cloud?cloudEntry(item.id):objectEntry(item.id)
    if(!entry)return
    sceneryDrag={...item,pointer:event.pointerId,start:point,moved:false,entry,
      original:item.cloud?{...entry}:[...entry.a],live:item.cloud?{...ambient.getCloud(scene,entry.id)}:null}
    if(item.cloud)ambient.drag={id:entry.id,pointer:event.pointerId,scene}
    selectedObject=item.id;notice='';if(typeof event.pointerId==='number')canvas.setPointerCapture(event.pointerId);canvas.style.cursor='grabbing'
    report();draw()
  }
  function moveScenery(point) {
    const d=sceneryDrag,delta={x:point.x-d.start.x,y:point.y-d.start.y}
    if(!d.moved&&(d.cloud?Math.hypot(delta.x,delta.y):Math.abs(delta.x))<3)return
    // Play keeps a seated Ben where he is (his own seat is locked); otherwise
    // Ben stops and stands while a prop moves, then roams around its new place.
    if(!d.moved&&d.rock&&!(d.play&&seating.seated)){
      seating.cancel();living.cancel({wake:true});shelter.clear();activity.request('wake',world,dog);nav.setMode('manual');d.halted=true
    }
    d.moved=true;d.last=point
    // Play: carried to the viewport's edge, the prop fades; dropped there, it
    // is removed. Opacity only; the drawing itself is unchanged.
    if(d.play){const p=view.screen(point.x,point.y);d.out=p.x<EDGE||p.y<EDGE||p.x>view.width-EDGE||p.y>view.height-EDGE}
    placeDrag()
  }
  function placeDrag(offsets=true){
    const d=sceneryDrag,point=d.last??d.start,delta={x:point.x-d.start.x,y:point.y-d.start.y}
    const next=dragPlacement(view,d.anchor,d.moved?delta:{x:0,y:0},{rock:d.rock,cloud:d.cloud,height:d.height,...(play&&d.cloud?{skyTop:skyTop(d.height)}:{})})
    if(!d.cloud&&(!d.moved||Math.abs(delta.x)<.01))next.x=d.original[1]
    const o=offsets?liftOffset(d):{x:0,y:0},fade=d.out?.3:1
    if(d.cloud){
      Object.assign(d.entry,next)
      Object.assign(ambient.getCloud(scene,d.entry.id),{x:view.sceneryX(next.x)+o.x,y:next.y,...(d.play?{opacity:d.live.opacity*fade}:{})})
    }else{
      d.entry.a[1]=next.x+o.x*900/view.width;d.entry.a[2]=next.y+o.y
      if(d.play)d.entry.a[4]=d.original[4]*fade
      compose({keepSkyPosition:true,deferActorCollision:d.rock})
    }
    draw()
  }
  // A drag that ends any other way than a drop (lost capture, cancel, resize,
  // hidden). In play a moved prop stays where the visitor left it; the editor
  // and an unmoved press put it back as before.
  function endDrag(reason){finishSceneryDrag(!!(sceneryDrag?.play&&sceneryDrag.moved),reason)}
  function finishSceneryDrag(commit=false,reason='') {
    const d=sceneryDrag
    if(!d)return
    if(process.env.NODE_ENV!=='production'&&play){(playLog??=[]).push({reason:reason||'cancel',commit,moved:d.moved,out:!!d.out,id:d.id,at:Math.round(performance.now())});if(playLog.length>20)playLog.shift()}
    // Dropped off the edge: put everything back as for a cancel, then remove.
    const remove=d.play&&commit&&d.moved&&d.out
    if(remove)commit=false
    sceneryDrag=null
    // Play settles a held prop where it was dropped, without the lift.
    if(d.play&&commit&&d.moved){sceneryDrag=d;d.lift=null;placeDrag(false);sceneryDrag=null}
    if(d.cloud){
      ambient.drag=null
      if(!commit||d.play&&!d.moved){Object.assign(d.entry,d.original);Object.assign(ambient.getCloud(scene,d.entry.id),d.live)}
    }else{
      if(!commit||d.play&&!d.moved)d.entry.list[d.entry.index]=d.original
      if(d.moved||d.play)compose({keepSkyPosition:true,deferActorCollision:d.rock})
      if(d.rock&&d.moved){
        if(!d.play||d.halted)nav.setMode('roam')
        if(pendingGeometry){
          if(d.play&&!d.halted){seating.cancel(true);living.cancel({wake:true});activity.request('wake',world,dog)}
          const free=Array.from({length:41},(_,i)=>view.minX+22+(view.maxX-view.minX-44)*i/40)
            .filter(x=>!geometries[scene].obstacles.some(o=>x>o.x-20&&x<o.x+o.w+20)).sort((a,b)=>Math.abs(a-world.x)-Math.abs(b-world.x))[0]
          if(free!==undefined){nav.setMode('target');nav.setGoal('ground',free);interactionUntil=world.time+8}
        }
      }
    }
    canvas.style.cursor=cursor='default'
    if(typeof d.pointer==='number'&&canvas.hasPointerCapture(d.pointer))canvas.releasePointerCapture(d.pointer)
    if(disposed)return
    if(commit&&d.moved){save();if(d.play)options.onPlay?.()}
    if(d.play)selectedObject=''
    if(remove){api.removeObject(d.id);options.onPlay?.();return}
    report();draw()
  }
  function changedObjects() {
    notice = ''
    interrupt(); seating.cancel(); living.cancel(); shelter.clear(); nav.setMode('roam')
    compose({keepSkyPosition:true,deferActorCollision:true}); save(); report(); draw()
  }

  function clearTraversalReview() {
    traversalReviewRequest++
    if(!traversalReview)return
    traversal.cancel('review cleared');seating.cancel();living.cancel();activity.reset();shelter.clear()
    traversalReview=null
    compose({keepSkyPosition:true,deferActorCollision:true});nav.setMode('roam');report();draw()
  }

  const api = {
    loaded,
    configureCompanionBehaviors(patch){return behavior?.configureCompanionBehaviors(patch)},
    async requestAction(name,options={}){traversalReviewRequest++;const ok=await behavior?.request(name,options);if(!disposed){report();draw()}return !!ok},
    async addReviewRock(){
      if(!ready||behavior?.busy)return
      const candidates=Array.from({length:14},(_,i)=>view.minX+80+(view.maxX-view.minX-160)*i/13)
      const x=candidates.find(x=>Math.abs(x-world.x)>70&&!world.obstacles.some(o=>x+65>o.x-25&&x-65<o.x+o.w+25))
      if(x===undefined){notice='No clear space for a tall rock.';report();return}
      await api.addObject('boulder')
      if(disposed)return
      api.updateObject(selectedObject,{x:450+(x-450)*900/view.width,size:55})
    },
    async spawnProp(kind='stick'){traversalReviewRequest++;const ok=await behavior?.spawn(kind);if(!disposed){report();draw()}return !!ok},
    cancelAction(){traversalReviewRequest++;behavior?.cancel('cancelled',{resume:true});draw()},
    clearProp(){behavior?.cancel('prop cleared',{remove:true,resume:true});draw()},
    setEditing(value) {
      if(value){if(dockWelcome)entrance?.interrupt();traversal?.cancel('editing');clearTraversalReview()}
      finishSceneryDrag(false);if(value){finishLoadReveal();behavior?.cancel('editing');if(living.unified){living.cancel({wake:true});seating.cancel(true)}}editing=!!value
      if(!editing)selectedObject=''
      measureEditor();canvas.style.cursor='default';clearNameTag();report();draw()
    },
    reflowEditor(){measureEditor();draw()},
    // Play: restore the current scene's approved scenery (other scenes keep theirs).
    resetScene(){
      if(!ready||!pristine||transition||loadingScene)return false
      finishSceneryDrag(false)
      sourceScenes[scene]=SE.clone(pristine.scenes[scene]);rockScenes[scene]=SE.clone(pristine.rocks[scene])
      for(const c of ambient.scenes[scene].clouds)weather.remove(scene,c.id)
      const clouds=pristine.clouds[scene].map(([name,x,y,h,mirror])=>Object.assign(ambient.createCloud(name,x,y,h),{mirror}))
      sourceClouds[scene]=SE.clone(clouds)
      ambient.scenes[scene].clouds=clouds.map(c=>Object.assign(c,{x:view.sceneryX(c.x)}))
      selectedObject='';changedObjects();return true
    },
    async setTheme(value) {
      const request=++themeRequest,version=sceneRequest
      if(value===theme)return
      if(dockWelcome)entrance?.interrupt()
      if(!ready){theme=value;return}
      try {
        await Promise.all([...new Set([scene,loadingScene,transition?.from,transition?.to].filter(Boolean))].map(name=>ensureSceneAssets(name,value)))
        if(disposed||request!==themeRequest)return
        if(version!==sceneRequest)return api.setTheme(value)
        theme=value;draw()
      } catch(error) {if(!disposed&&error.name!=='AbortError'){notice='The theme artwork could not load. Try again.';report()}}
    },
    setPaused(value) { autonomyAdvanceRevision++;if (!ready||(!value&&options.supportedTraversal&&motion.matches)) return; if (!value) entrance?.interrupt();else {if(dockWelcome)entrance?.interrupt();traversalReviewRequest++;traversal?.cancel('paused');finishLoadReveal();behavior?.cancel('paused');living.suspend?.()} paused = value; report(); sync() },
    async setScene(value) {
      if (!ready || !ACTIVE_SCENES.includes(value)) return
      if(dockWelcome)entrance?.interrupt()
      finishLoadReveal()
      traversal?.cancel('scene changed');clearTraversalReview()
      behavior?.cancel('scene changed',{remove:true});finishSceneryDrag(false);transitionReview=null
      const request = ++sceneRequest
      loadingScene = value; notice = ''; report();draw()
      try { await ensureSceneAssets(value) } catch {
        if (!disposed && request === sceneRequest) { loadingScene = null; notice = 'The coastal artwork could not load. Try again.'; report() }
        return
      }
      if (disposed || request !== sceneRequest) return
      if(suspended){pendingScene=value;return}
      interrupt(); loadingScene = null; selectedObject = ''
      if (value === scene) { save();report(); return }
      seating.cancel(); living.cancel({wake:true}); shelter.clear()
      if (activity.active) activity.request('wake',world,dog)
      nav.setMode('target')
      const walking = !suspended && !paused && !motion.matches && entrance.phase === 'autonomous' && world.platform?.id === 'ground'
      if (walking) {
        const direction = world.x < (view.minX+view.maxX)/2 ? 1 : -1
        nav.setGoal('ground',clamp(world.x+direction*120,view.minX+25,view.maxX-25))
        transition = {from:scene,to:value,age:0,direction}
        dog.call()
      } else { activity.reset(); scene = value; compose(); nav.setMode('roam') }
      weatherType = weather.config(ambient.scenes[value].clouds[0]?.id).type
      save(); report(); draw()
    },
    setWeather(value) {
      if (!ready || !['none', 'rain', 'snow'].includes(value)) return
      interrupt(); weatherType = value
      for (const cloud of ambient.scenes[scene].clouds) weather.set(cloud.id, value, .55)
      save(); report(); draw()
    },
    setWind(value) { if (!ready) return; ambient.wind = clamp(Number(value)||0,0,1); save(); report(); draw() },
    selectObject(id) { finishSceneryDrag(false);selectedObject = objectEntry(id) || cloudEntry(id) ? id : ''; notice = ''; report(); draw() },
    updateObject(id, patch) {
      if (!ready) return
      finishSceneryDrag(false)
      const cloud=cloudEntry(id)
      if(cloud){
        if(transition||loadingScene)return
        for(const [key,min,max] of [['x',0,900],['size',12,100],['y',play?Math.min(12,skyTop(cloud.h)):12,245]]){
          if(key in patch&&Number.isFinite(Number(patch[key])))cloud[key==='size'?'h':key]=clamp(Number(patch[key]),min,max)
        }
        cloud.y=clamp(cloud.y,play?skyTop(cloud.h):cloud.h,245)
        if('mirror' in patch){cloud.mirror=!!patch.mirror;const live=ambient.getCloud(scene,cloud.id);if(live)live.mirror=cloud.mirror}
        if(['none','rain','snow'].includes(patch.weather))weather.set(cloud.id,patch.weather,weather.config(cloud.id).intensity)
        const live=ambient.getCloud(scene,cloud.id)
        if(live){
          if('x' in patch)live.x=view.sceneryX(cloud.x)
          Object.assign(live,{y:cloud.y,h:cloud.h})
        }
        notice='';save();report();draw();return
      }
      const entry = objectEntry(id); if (!entry) return
      const a = [...entry.a]
      for (const [key,index] of [['x',1],['y',2],['size',3],['mirror',5]]) if (key in patch) a[index] = key === 'mirror' ? Number(!!patch[key]) : Number(patch[key])
      const draft = {version:1,scenes:Object.fromEntries(SCENES.map(name => [name,{
        ...sourceScenes[name],rocks:rockScenes[name],clouds:[],birds:[],
      }])),settings:{scene}}
      draft.scenes[scene] = SE.clone(draft.scenes[scene])
      const layer = id.split(':')[0]; draft.scenes[scene][layer][entry.index] = a
      try { entry.list[entry.index] = SE.validate(draft).scenes[scene][layer][entry.index] } catch { return }
      changedObjects()
    },
    async addCloud() {
      if(!ready||transition||loadingScene)return
      finishSceneryDrag(false)
      const name=scene,request=sceneRequest,revision=lifecycle.suspends
      try{await ensureCurrentTheme(style=>ambientRenderer.ensure(['cloud-medium'],style))}catch{if(!disposed){notice='The cloud artwork could not load. Try again.';report()}return}
      if(disposed||suspended||revision!==lifecycle.suspends||name!==scene||request!==sceneRequest)return
      const cloud=ambient.addCloud(scene)
      if(!cloud){notice='This scene has enough clouds.';report();return}
      opts.sky=true
      // Keep a newly selected cloud out of the compact public editor's copy.
      // Clear side corridors remain reachable with trusted touch; short wide
      // screens keep new clouds to the right of the compact control rows.
      const x=view.height<520&&view.width>=640?840:view.width<360||view.height<520?60:390+(sourceClouds[scene].length%3)*70
      cloud.x=view.sceneryX(x)
      cloud.y=view.width<640||view.height<520?245:112+(sourceClouds[scene].length%3)*14
      sourceClouds[scene].push({...cloud,x})
      weather.set(cloud.id,weatherType,.55)
      selectedObject='cloud:'+cloud.id
      notice=''
      save();report();draw()
    },
    async addObject(kind) {
      if (!ready || !OBJECT_PRESETS[kind]) return
      finishSceneryDrag(false)
      const name = scene, request = sceneRequest, revision = lifecycle.suspends
      try {
        await ensureCurrentTheme(style=>['driftwood','coast-grass'].includes(kind)?ensureCoastalAssets(style):
          ambientRenderer.manifest.assets[kind]?ambientRenderer.ensure([kind],style):nature.ensure([kind],style))
      }
      catch { if (!disposed) { notice = 'The coastal artwork could not load. Try again.'; report() }; return }
      if (disposed || suspended || revision !== lifecycle.suspends || name !== scene || request !== sceneRequest) return
      finishSceneryDrag(false)
      const preset=OBJECT_PRESETS[kind],layer=preset.layer, list = layer === 'rocks' ? rockScenes[scene] : sourceScenes[scene].ground
      if (list.length >= 30) return
      if(layer==='ground')opts.ground=true
      list.push([kind,520,490,preset.size,preset.opacity,0]); selectedObject = layer+':'+(list.length-1)
      changedObjects()
    },
    removeObject(id) {
      if (!ready) return
      finishSceneryDrag(false)
      const cloud=cloudEntry(id)
      if(cloud){
        if(transition||loadingScene)return
        ambient.selected=cloud.id;ambient.removeCloud(scene);weather.remove(scene,cloud.id)
        sourceClouds[scene]=sourceClouds[scene].filter(c=>c.id!==cloud.id)
        selectedObject='';notice='';save();report();draw();return
      }
      const entry = objectEntry(id); if (!entry) return
      entry.list.splice(entry.index,1); selectedObject = ''; changedObjects()
    },
    seatObject(id) {
      if (!ready) return
      interrupt(); interactionUntil = 0; shelter.clear()
      const entry = objectEntry(id), object = id.startsWith('rocks:') && entry && world.platforms.find(p => p.id === 'natural-rock-'+entry.index)
      notice = object && seating.select(object) ? 'Heading to the seat.' : 'Stand on clear ground near the object first.'
      report(); draw()
    },
    get suspended(){return suspended},
    // Home → another route. Transient ownership ends in a coherent posture
    // (the same rules as a hidden tab), then the scheduler, every listener and
    // observer, and the canvas backing store are released. Decoded artwork,
    // composed geometry and the actors/planner remain in this one runtime.
    suspend() {
      if(suspended||disposed)return false
      endWelcomeFade()
      lifecycle.suspends++;autonomyAdvanceRevision++
      if(ready){
        // The approved dock welcome claims the session only once its plan is
        // admitted. Leaving before that keeps it for the visitor's return.
        const unclaimed=!homeWelcome&&!studio&&makeSessionDock&&entrance?.active&&entrance.phase==='waitingForDock'
        if(entrance?.active)entrance.interrupt()
        if(unclaimed&&!pendingStart)pendingStart=()=>{entrance=makeSessionDock();entrance.start(options.welcomeAutoplay!==false&&!motion.matches)}
        traversalReviewRequest++;traversal?.cancel('world suspended');finishSceneryDrag(false);behavior?.cancel('world suspended');living.suspend?.()
        if(activity.name==='petDog')activity.request('wake',world,dog)
        finishLoadReveal();finishTransition()
        if(editing){editing=false;selectedObject=''}
      }
      if(sceneryReady)finishLoadReveal()
      clearNameTag()
      suspended=true;animation?.stop();detachLifecycle()
      hitMaps.releaseBackingStore()
      canvas.width=0;canvas.height=0;canvas.dataset.suspended='true'
      return true
    },
    // Another route → Home. Revalidate viewport/DPR synchronously and paint a
    // coherent first frame before the browser presents it; no elapsed-time catch-up.
    resume() {
      if(!suspended||disposed)return false
      suspended=false;lifecycle.resumes++;canvas.dataset.suspended='false'
      visible=true;attachLifecycle();resize()
      if(motion.matches&&!paused)reduceMotion()
      startScenery()
      if(ready){
        report()
      }
      sync()
      if(pendingScene){const value=pendingScene;pendingScene=null;api.setScene(value)}
      return true
    },
    // Bounded eviction keeps only these few values, never runtime objects.
    memento() {
      if(!ready)return null
      return {scene:transition?.to??scene,ben:{x:world.x,facing:world.facing},andy:{x:dog.x,facing:dog.facing}}
    },
    dispose() {
      endWelcomeFade()
      if(disposed)return
      disposed=true;entrance?.dispose?.();living?.cancel();traversal?.cancel('disposed');traversalReview=null;loadReveal=null;behavior?.dispose();boulderShape=null;finishSceneryDrag(false);clearNameTag();hitMaps.dispose()
      if(selectionElement)selectionElement.hidden=true
      ready = false; sceneRequest++; transition = null;transitionBuffers?.dispose();transitionBuffers=null;abort.abort(); assets.dispose(); animation?.dispose()
      detachLifecycle()
      canvas.width=0;canvas.height=0
      if (ambient) ambient.drag = null
      if(process.env.NODE_ENV!=='production')delete canvas.__worldPreview
    },
  }
  // Explicit, opt-in preview fixtures never enter rockScenes or saved v1 data.
  if(options.traversal){
    api.reviewTraversal=async({kind='driftwood',height=10,dir=1,mirror=false,seat=false,mode='cross',dark=false,guides=false}={})=>{
      const token=++traversalReviewRequest
      await loaded
      const supported=!!options.supportedTraversal
      if(disposed||!ready||editing||motion.matches||!visible||document.hidden||!['boulder','driftwood'].includes(kind)||!(supported?[10,12,20,20.5,21,21.5,30]:[10,12,20]).includes(height)||![-1,1].includes(dir)||!['up','down','cross'].includes(mode))return false
      if(!supported&&(mode!=='cross'||dark||guides))return false
      const name=scene,request=sceneRequest
      try{
        await Promise.all([ensureSceneAssets(scene,dark||theme),graphite.ensureTheme(dark),dogRenderer.ensureTheme(dark),
          kind==='driftwood'?ensureCoastalAssets('light'):nature.ensure(['boulder'],'light'),
          kind==='driftwood'?ensureCoastalAssets(dark?'dark':'light'):nature.ensure(['boulder'],dark?'dark':'light')])
        if(supported){
          await ensureSupportedAssets(dark)
        }
        if(!traversalArt){traversalArt=await traversalAssets(ROOT,assets);traversal.setArt(traversalArt)}
        await traversalArt.ensureTheme(dark)
      }catch(error){if(!disposed&&token===traversalReviewRequest){notice='Traversal artwork could not load. The fixture can be retried.';report()}return false}
      if(disposed||motion.matches||!visible||document.hidden||token!==traversalReviewRequest||name!==scene||request!==sceneRequest)return false
      interrupt();entrance.skip();seating.cancel();living.cancel();activity.reset();shelter.clear()
      const supportedSurface=supported&&height>=21&&height<=21.5
      const artHeight=supportedSurface?supportedFixtureHeight(kind,height):kind==='driftwood'?height/coastalManifest.driftwood.seatHeightRatio:height
      traversalReview={scene,mode,dark,guides,supportedSurface,height,art:[kind,450,490,artHeight,.9,Number(mirror)]}
      compose({keepSkyPosition:true})
      const object=world.platforms.find(p=>p.id==='traversal-review')
      if(!object){clearTraversalReview();return false}
      world.platform=world.platforms[0];world.x=(dir>0?object.x:object.x+object.w)-dir*40
      world.y=490;world.vx=world.vy=0;world.facing=dir;world.setState('idle')
      if(mode==='down'){world.platform=object;world.x=traversal.entryX('down',object,dir)??(dir>0?object.x+object.w-8:object.x+8);world.y=object.y}
      dog.reset(dog.safe(world.x-dir*55));interactionUntil=0;nav.setMode('target')
      const ok=seat?seating.select(object):nav.setGoal('ground',(dir>0?object.x+object.w:object.x)+dir*50)
      notice='Temporary traversal fixture; saved objects are unchanged.'
      api.setPaused(false);report();draw();return ok
    }
    api.clearTraversalReview=clearTraversalReview
  }
  if(studio){
    function releaseStudio(){
      interrupt();clearTraversalReview();behavior?.cancel('new preview take',{remove:true});traversal?.cancel('new preview take')
      living?.cancel({wake:true});seating?.cancel();quietActivities?.cancel();activity?.reset();shelter?.clear();depthRoute?.cancel()
      nav?.setMode('manual');interactionUntil=0;studioTake=null
    }
    function stageStudio(dir,pet=false){
      const g=world.platforms.find(p=>p.id==='ground'),obstacles=geometries[scene].obstacles
      const safe=x=>x>view.minX+32&&x<view.maxX-32&&!obstacles.some(o=>x>o.x-24&&x<o.x+o.w+24)
      const x=[450,450-dir*90,450+dir*90,...Array.from({length:30},(_,i)=>view.minX+40+(view.maxX-view.minX-80)*i/29)].find(x=>safe(x)&&dog.safe(x+dir*(pet?28:62))===x+dir*(pet?28:62))
      if(x===undefined||!g)return false
      world.x=x;world.y=g.y;world.platform=g;world.vx=world.vy=world.distance=world.elapsed=0;world.facing=dir;world.setState('idle')
      dog.reset(x+dir*(pet?28:62));dog.facing=-dir
      return true
    }
    api.inspectPreview=()=>previewOverview()
    api.setPreviewRate=value=>{if([.25,.5,1].includes(Number(value))){studioRate=Number(value);report()}return studioRate}
    api.pausePreview=value=>{
      if(!ready||disposed||(!value&&motion.matches))return false
      paused=!!value;report();sync();return true
    }
    api.stepPreview=()=>{
      if(!ready||disposed||motion.matches||editing||!visible||document.hidden)return false
      animation.stop();paused=false
      try{update(1/120)}finally{paused=true;draw();report()}
      return true
    }
    api.stopPreview=()=>{
      studioRevision++;studioBusy=false;studioAutonomy=false
      interrupt();behavior?.cancel('preview stopped',{remove:true});traversal?.cancel('preview stopped')
      quietActivities?.cancel();living?.cancel({wake:true});seating?.cancel(true);activity?.request('wake',world,dog)
      nav?.setMode('manual');depthRoute?.cancel();studioTake=null;studioMessage='Stopped. Choose a take or return to autonomous life.';report();draw()
    }
    api.setPreviewAutonomy=value=>{
      if(!ready||disposed)return false
      if(value){api.stopPreview();clearTraversalReview();studioAutonomy=true;nav.setMode('roam');studioMessage='Living Engine is choosing naturally.'}
      else{studioAutonomy=false;if(studioTake?.kind!=='intention')living.cancel({wake:true});studioMessage='Autonomous choices are off between takes.'}
      report();return true
    }
    api.runPreview=async(id,review={})=>{
      await loaded
      const recipe=previewCatalog?.previewAnimation(id),ticket=++studioRevision
      const fail=message=>{if(ticket===studioRevision){studioBusy=false;studioMessage=message;report();draw()}return false}
      if(!recipe)return fail('Choose an animation from the library.')
      if(recipe.unavailable)return fail(recipe.unavailable)
      if(disposed||!ready||editing||!visible||document.hidden)return fail('Close world editing and keep the preview visible before playing.')
      if(motion.matches)return fail('Reduced motion is enabled. Turn it off in your device settings to play motion.')
      if(transition||loadingScene)return fail('Wait for the scene change to finish, then play again.')
      if(['study','traversal'].includes(recipe.kind)&&(view.width<640||view.height<520))return fail('This contact take needs a window at least 640 × 520. Widen the preview and retry.')
      releaseStudio();paused=false;studioBusy=true;studioTake={id,kind:recipe.kind};studioMessage='Preparing '+recipe.label.toLowerCase()+'…';report();sync()
      let ok=false
      try{
        const dir=Number(review.direction)===-1?-1:1
        if(recipe.kind==='entrance'){
          ok=await api.replayEntrance({direction:review.direction?dir:undefined,fixture:!!review.staged,posture:review.posture})
        }else if(recipe.kind==='homeWelcome'){
          ok=await api.replayWelcome({mode:recipe.mode,environmentHold:review.environmentHold,preBenHold:review.preBenHold})
        }else if(['traversal','study'].includes(recipe.kind)){
          ok=await api.reviewTraversal({kind:recipe.kind==='study'?'boulder':review.object??'driftwood',height:recipe.kind==='study'?21:Number(review.height)||21,dir,mirror:recipe.kind==='traversal'&&!!review.mirror,seat:false,mode:id==='climb'?'up':id==='descend'?'down':'cross',dark:recipe.kind==='traversal'&&!!review.dark,guides:recipe.kind==='traversal'&&!!review.guides})
          if(ok&&recipe.kind==='study'){
            nav.setMode('roam');ok=living.request(id,scene,opts,{destination:'traversal-review'})
            if(ok){living.plan.duration=3600;studioTake={id,kind:'intention'}}
          }
        }else{
          if(!stageStudio(dir,id==='pet'))return fail('There is no clear place to stage this take. Try another scene or remove an obstruction.')
          if(recipe.kind==='motion'){
            ok=true
            if(id==='jump')studioTake.kick=true
            else if(id!=='idle'){nav.setMode('target');ok=nav.setGoal('ground',clamp(world.x+dir*150,view.minX+35,view.maxX-35));if(ok){studioTake.goal=nav.goal;depthRoute?.plan(nav.goal.x)}}
          }else if(recipe.kind==='activity'){
            if(id==='wake')activity.play(['sleep'])
            ok=activity.request(id,world,dog)
          }else if(recipe.kind==='intention'){
            nav.setMode('roam');ok=living.request(id,scene,opts);if(ok)living.plan.duration=3600
          }else if(recipe.kind==='fetch'){
            ok=await behavior.spawn('stick');if(ticket!==studioRevision||disposed)return false
            if(ok)ok=await behavior.request('fetch')
          }else ok=await behavior.request(id,{facing:dir})
        }
      }catch(error){if(error.name==='AbortError'||disposed)return false;return fail('The artwork could not load. You can retry this take.')}
      if(ticket!==studioRevision||disposed)return false
      studioBusy=false
      if(!ok)return fail(behavior.snapshot().status||activity.status||'This take is not available in the current scene.')
      studioMessage=recipe.label+' is playing.';report();draw();return true
    }
  }
  if(play&&process.env.NODE_ENV!=='production'){
    // Development-only world play review: movable items in CSS pixels.
    api.inspectPlay=()=>{
      const r=canvas.getBoundingClientRect(),items=playable()?sceneryItems():[]
      return {playable:playable(),log:playLog,drag:sceneryDrag&&{id:sceneryDrag.id,moved:sceneryDrag.moved,lift:sceneryDrag.lift?.age??null},
        items:items.map(i=>{const p=view.screen(i.bounds.x+i.bounds.w/2,i.bounds.y+i.bounds.h/2);return {id:i.id,kind:i.cloud?'cloud':i.rock?'rock':'ground',x:r.left+p.x,y:r.top+p.y,locked:inUse(i)}}),
        ben:{screenX:r.left+view.screen(world.x,world.y).x,x:world.x,platform:world.platform?.id,seat:seating.target,seated:seating.seated,state:world.state,routing:nav.obstacle?.id??null,action:!!behavior?.busy,traversal:!!traversal?.active},obstacles:world.obstacles.map(o=>({id:o.id,x:o.x,w:o.w}))}
    }
  }
  if(dockWelcome&&process.env.NODE_ENV!=='production'){
    api.inspectEntrance=()=>entrance?.snapshot()
    // Development-only Home welcome review. It never consumes or reads the
    // production claim except through the explicit reset below.
    api.inspectHome=()=>{
      const w=entrance?.snapshot?.()
      return {welcome:w?{phase:w.phase,mode:w.mode,age:w.age,total:w.total,reason:w.reason,handoffs:w.handoffs,dockHandoffs:w.dockHandoffs,dockPhase:w.dockPhase,phases:w.phases,history:w.history,arrival:w.arrival,settled:w.settled,visible:w.visible,petEligibility:w.petEligibility}:null,
        owner:entrance?.active?'Welcome':behavior?.busy?'Action':traversal?.active?'Traversal':living?.plan?'Living Engine':activity?.active?'Activity':'None',
        ben:world&&{x:world.x,y:world.y,facing:world.facing,state:world.state,platform:world.platform?.id,visible:entrance?.hidesBen!==undefined?!entrance.hidesBen:!(entrance?.active&&entrance.phase==='waitingForDock')},
        andy:dog&&{x:dog.x,y:dog.y,facing:dog.facing,state:dog.state,mode:dog.mode,visible:!entrance?.hidesDog},
        reveal:{active:!!loadReveal,progress:loadReveal?clamp(loadReveal.age/INITIAL_REVEAL_DURATION,0,1):1},
        assets:assets.stats(),lifecycle:{...lifecycle,suspended,scheduler:!!animation?.running,ready,paused},
        claim:{claimed:entranceClaimed(getStorage('sessionStorage')),homeWelcome},tuning:HOME_WELCOME&&{...HOME_WELCOME,...welcomeTuning}}
    }
    api.setWelcomeTuning=(patch={})=>{
      for(const key of ['environmentHold','preBenHold'])if(key in patch&&Number.isFinite(Number(patch[key])))welcomeTuning[key]=clamp(Number(patch[key]),0,2.5)
      return {...HOME_WELCOME,...welcomeTuning}
    }
    api.resetWelcomeClaim=()=>{resetEntranceClaim(getStorage('sessionStorage'));return entranceClaimed(getStorage('sessionStorage'))}
    api.replayWelcome=async(review={})=>{
      await loaded
      if(!createHomeWelcome||disposed||suspended||motion.matches||editing||!visible||document.hidden||transition||loadingScene)return false
      if(review.environmentHold!==undefined||review.preBenHold!==undefined)api.setWelcomeTuning(review)
      const mode=['full','andy','reveal'].includes(review.mode)?review.mode:'full'
      entrance.dispose();behavior.cancel('welcome replay',{remove:true});traversal.cancel('welcome replay');living.cancel({wake:true});seating.cancel();activity.reset();depthRoute?.cancel();nav.setMode('roam');finishLoadReveal()
      if(mode!=='andy'){loadReveal={age:0};canvas.dataset.revealing='true'}
      entranceReviewDirection=undefined
      entrance=makeHomeWelcome(mode);entrance.start(true)
      if(studio){paused=false;report();sync()}else{report();draw()}
      return true
    }
    api.skipEntrance=()=>{entrance?.skip();draw()}
    api.replayEntrance=async(review={})=>{
      await loaded
      if(disposed||motion.matches||editing||!visible||document.hidden||transition||loadingScene)return false
      entrance.dispose();behavior.cancel('entrance replay');traversal.cancel('entrance replay');living.cancel({wake:true});seating.cancel();activity.reset();depthRoute?.cancel();nav.setMode('roam');finishLoadReveal()
      entranceReviewDirection=[-1,1].includes(review.direction)?review.direction:undefined
      if(review.fixture){
        // Explicit development-only mirrored contact staging, never saved.
        const dir=entranceReviewDirection??-1,x=450+dir*75
        if(x<view.minX+27||x>view.maxX-27)return false
        dog.reset(x);dog.facing=-dir
        if(['sit','sleep'].includes(review.posture))dog.setState(review.posture)
      }
      measureEntranceAvoid()
      entrance=createDockEntrance({world,activity,dog,graphite,loadExpression:()=>loadEntranceExpression(),measure:measureDock,context:entranceContext,
        step:entranceStep,approach:entranceApproach(),onPhase:phase=>{canvas.dataset.phase=phase;if(phase==='autonomous'&&(nav.mode!=='target'||!nav.goal))nav.setMode('roam')}})
      entrance.start(true);if(studio){paused=false;report();sync()}else draw();return true
    }
  }
  // Explore on Home (lib/explore): present only where the gate admits it,
  // so a gate-off production build folds the adapter away.
  if(process.env.NODE_ENV!=='production'||process.env.EXPLORE_BUILD==='1')Object.assign(api,{
    // Explore, step one: walk Ben to ground x with Home's own transitions.
    // Reading is put away seated, he stands fully, then descends and walks.
    // On the ground he stays where he is; on a support he steps off on the
    // nearer side (the autonomy rule). `walk: false` (reduced motion) only
    // quiets autonomy: the coast is never shown, so nothing needs to move.
    exploreBegin({ walk = true } = {}) {
      if (!ready || suspended || disposed || transition || loadingScene || exploring) return false
      // Mid-welcome: Ben is grounded and Andy stays where she is, under a dissolve.
      startWelcomeFade()
      interrupt(); finishSceneryDrag(false)
      if (editing) { editing = false; selectedObject = '' }
      const p = world.platform, onGround = p?.id === 'ground'
      const x = onGround || !p ? world.x : world.x < p.x + p.w / 2 ? p.x - 25 : p.x + p.w + 25
      // Andy holds her place (her walk ends, no new one starts), so the coast
      // can take her over exactly; her own mode returns with Home.
      exploring = { x: clamp(x, view.minX + 25, view.maxX - 25), dogMode: dog.mode }
      dog.mode = 'stay'
      interactionUntil = Infinity
      if (walk) {
        living.cancel({ wake: true }); seating.cancel(true); shelter.clear()
        nav.setMode('target'); nav.setGoal('ground', exploring.x)
        if (nav.goal) depthRoute?.plan(nav.goal.x)
      }
      report(); draw()
      return true
    },
    // Settled once Ben stands or walks on the ground with no transition
    // pending. The pose, Andy and the composed scenery are what the coast
    // continues from; positions are world coordinates (screen = view.x + x).
    exploreState() {
      if (!exploring || !ready) return null
      const ground = world.platform?.id === 'ground'
      const settled = ground && !activity.active && !traversal?.active && !seating.active && !entrance?.active &&
        !behavior?.busy && ['idle', 'walk'].includes(world.state) && (!nav.goal || Math.abs(world.x - exploring.x) < 1.5) && !dog.moving
      return {
        settled, target: exploring.x, scene, dark: !!theme,
        view: { x: view.x, y: view.y, width: view.width, height: view.height },
        // Home's ambient clock: the coast runs water, foam, clouds and birds
        // on it, so its first frame continues Home's last.
        ambientTime: ambient.time,
        birds: ambient.scenes[scene]?.birds?.map(b => ({ ...b })) ?? [],
        ben: { x: world.x, y: world.y, facing: world.facing, state: world.state, platform: world.platform?.id ?? null, elapsed: world.elapsed,
          activity: activity.active ? activity.name : null },
        andy: { x: dog.x, y: dog.y, facing: dog.facing, state: dog.state, elapsed: dog.elapsed },
        ground: M.SpriteNature.SCENES[scene].ground.map(a => [...a]),
        rocks: placedRocks(scene),
        clouds: ambient.scenes[scene]?.clouds?.map(c => ({ ...c })) ?? [],
        wind: ambient.wind,
        // Per-cloud rain/snow (development editor only today) and the layers
        // the coast's own weather must honour, so it fades out from here.
        weather: weather.enabled ? (ambient.scenes[scene]?.clouds ?? []).map(c => ({ ...weather.config(c.id) })) : [],
        layers: { ...opts },
      }
    },
    // City edges candidate: the way out ends on Home's own frame, drawn on
    // the coast's ambient clock. Carry water, foam, clouds and birds on to
    // it (bounded) so the resumed frame continues the coast's last one.
    // `andy`: where the way out settled her when her Explore spot was off
    // screen (pressed while she was still arriving): she stays there.
    exploreCatchUp(time, { andy } = {}) {
      if (!ambient || !Number.isFinite(time)) return false
      let left = Math.min(900, time - ambient.time)
      while (left > 1e-6) { const dt = Math.min(.1, left); ambient.tick(dt, scene, opts); left -= dt }
      if (dog && andy && Number.isFinite(andy.x)) {
        dog.x = dog.safe(andy.x); dog.y = 490; dog.facing = andy.facing === -1 ? -1 : 1
        dog.moving = false; dog.rest = 0; dog.hop = null; dog.setState('idle')
      }
      return true
    },
    // Explore cancelled before the hand-over: autonomy resumes where Ben is.
    exploreEnd() {
      if (!exploring) return false
      dog.mode = exploring.dogMode ?? dog.mode
      exploring = null; interactionUntil = world.time
      if (nav.mode === 'target' && nav.goal) { nav.goal = null; nav.route = []; nav.transition = null; nav.obstacle = null }
      depthRoute?.cancel(); nav.setMode('roam')
      report(); draw()
      return true
    },
  })
  if(process.env.NODE_ENV!=='production'){
    if(options.livingV2){
      api.inspectAutonomy=()=>living.snapshot()
      api.reviewIntention=(kind,review={})=>{
        if(!ready||disposed||editing||behavior.busy||motion.matches||transition||loadingScene)return false
        entrance.skip();finishLoadReveal();interactionUntil=0
        return living.request(kind,scene,opts,review)
      }
      api.advanceAutonomy=async(seconds=60)=>{
        if(autonomyAdvancing||!ready||disposed||editing||motion.matches||!visible||document.hidden)return null
        autonomyAdvancing=true;animation.stop();const prior=paused,version=autonomyAdvanceRevision;paused=false;entrance.skip();finishLoadReveal()
        let stationary=0,distance=0,elapsed=0
        try{
          const frames=Math.ceil(clamp(Number(seconds)||0,0,1800)*30)
          for(let i=0;i<frames&&version===autonomyAdvanceRevision&&!disposed&&!document.hidden&&visible&&!editing&&!motion.matches;i++){
            const x=world.x,y=world.y;update(1/30);elapsed+=1/30
            const delta=Math.hypot(world.x-x,world.y-y);distance+=delta;if(delta<.01)stationary+=1/30
            if(i%90===0)await new Promise(resolve=>setTimeout(resolve,0))
          }
          // Complete a decode admitted by these steps before restoring a
          // paused review. Its revision/eligibility checks still honor user
          // interruption while awaiting the existing asset promise.
          if(living.phase==='loading'&&version===autonomyAdvanceRevision&&!disposed)await quietActivities.settled()
          return {seconds:elapsed,stationary:elapsed?stationary/elapsed:0,distance,planner:living.snapshot()}
        }finally{autonomyAdvancing=false;if(version===autonomyAdvanceRevision)paused=prior;if(!disposed){draw();report();sync()}}
      }
    }
    api.inspectTraversalSupport=(id='traversal-review',dir=world.facing)=>traversal.inspectSupport(world.platforms.find(p=>p.id===id),dir)
    api.reviewPerformance=()=>{transitionBuffers ??= new EnvironmentTransition();transitionBuffers.profile=true;draw();transitionBuffers.profile=false;return transitionBuffers.timings}
    api.reviewTransition=async(from,to,progress)=>{
      await Promise.all([...new Set([from,to].filter(Boolean))].map(name=>ensureSceneAssets(name)))
      if(disposed||!ready)return
      finishLoadReveal()
      paused=true;transitionReview={from,to,progress,direction:1,dogAlpha:1};report();sync()
    }
    api.reviewMask=(name,group,progress,erase=false)=>{
      transitionBuffers ??= new EnvironmentTransition();transitionBuffers.resize(view)
      transitionBuffers.coverage(group,progress,groupBounds(name,group)||{x:0,y:0,w:view.width,h:view.height},erase,1)
      return transitionBuffers.mask
    }
    api.inspectBehavior=()=>({action:behavior?.snapshot(),world:{x:world.x,y:world.y,vy:world.vy,time:world.time,scale:world.scale,state:world.state,facing:world.facing,platform:world.platform?.id},dog:{x:dog.x,y:dog.y,state:dog.state,gait:dog.gaitMode},nav:{mode:nav.mode,goal:nav.goal,action:nav.action},traversal:traversal?.snapshot(),seating:seating.active,obstacles:world.obstacles})
    canvas.__worldPreview=api
  }
  return api
}
