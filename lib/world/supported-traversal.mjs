// Frozen surface-contact clips, not feet-anchored locomotion. Geometry admission
// is intentionally much narrower than the historical (deformed) mantle lab.
export const SUPPORTED_LIMITS=Object.freeze({minHeight:42,maxHeight:43,minWidth:60})
// Preview validation for the stock 39px log: its trunk contact is 20.28px
// above ground at actor scale .5. Keep this separate from the approved band.
export const STOCK_DRIFTWOOD_LIMITS=Object.freeze({...SUPPORTED_LIMITS,minHeight:40.5})
// Approved supported-ascent playback; the approved source timings stay frozen.
export const SUPPORTED_ASCENT_RATE=1.265
// Review fixture sizing; source scenery is never resized by the Home gate.
export const supportedFixtureHeight=(kind,height)=>height/(kind==='boulder'?.875:.52)
export function calibratedSupportGeometry(p,height){
  const trim=p.kind==='boulder'?p.art[3]/6:0
  return {...p,visualBounds:{x:p.x,y:p.y,w:p.w,h:p.bottom-p.y},x:p.x+trim,w:p.w-2*trim,y:p.bottom-height}
}
export function supportedSceneGeometry(p,scale,{stockDriftwood=false}={}){
  if(!p.art||!['boulder','driftwood'].includes(p.kind))return p
  const height=p.art[3]*(p.kind==='boulder'?.875:.52)
  const candidate=calibratedSupportGeometry(p,height)
  if(stockDriftwood&&p.kind==='driftwood'&&height/scale<SUPPORTED_LIMITS.minHeight){
    candidate.supportedProfile='stock-driftwood'
  }
  return supportedEligible(candidate,scale,p.bottom)?candidate:p
}
export const ROOTS=Object.freeze({
  up:[[99,202],[104,202],[111,202],[121,184],[128,166],[137,160],[137,160]],
  down:[[163,160],[166,160],[172,170],[179,190],[185,198],[192,202],[195,202]],
})
// Anatomical registration selected from the supplied cells; these are review
// markers, not alpha-bound-derived contacts. Calibration remains visual QA.
export const CONTACTS={
  up:{reach:{hand:[146,161],foot:[91,203]},plant:{hand:[146,162],foot:[116,182]},hoist:{hand:[146,162],foot:[124,162]},transfer:{hand:[146,162],foot:[124,162]}},
  down:{brace:{hand:[139,160],foot:[163,160]},plant:{hand:[139,160],foot:[197,202]},transfer:{hand:[139,160],foot:[197,202]}},
}
const BOUNDS={up:[[79,87,119,204],[71,95,153,208],[79,92,153,208],[81,89,159,208],[87,92,164,181],[103,83,162,166],[117,45,157,162]],
  down:[[143,45,183,162],[139,67,195,165],[132,82,211,192],[133,84,206,205],[133,84,203,205],[161,80,211,205],[175,87,215,204]]}
export function supportedEligible(p,scale,ground,limits=SUPPORTED_LIMITS){
  const height=(ground-p.y)/scale
  if(limits===SUPPORTED_LIMITS&&p.kind==='driftwood'&&p.supportedProfile==='stock-driftwood')limits=STOCK_DRIFTWOOD_LIMITS
  return p.seatable&&['boulder','driftwood'].includes(p.kind)&&Number.isFinite(height)&&
    scale>0&&height>=limits.minHeight-1e-7&&height<=limits.maxHeight+1e-7&&p.w>=limits.minWidth*scale
}
export function supportedPlan(kind,p,dir,scale,ground,art){
  if(!['up','down'].includes(kind)||![-1,1].includes(dir)||!art||!supportedEligible(p,scale,ground))return null
  const edge=kind==='up'?(dir>0?p.x:p.x+p.w):(dir>0?p.x+p.w:p.x)
  const offset=kind==='up'?Math.min(45*scale-6,p.kind==='driftwood'?29*scale:Math.min(44*scale,Math.max(29*scale,p.w*.43))):6-51*scale
  // The stock-log profile is at most 1.5 atlas units below the reference
  // height. Register its unchanged sheet to the real trunk contact plane;
  // start/end collision roots still resolve exactly to ground and support.
  const origin={x:edge+dir*offset,y:p.supportedProfile==='stock-driftwood'?p.y:ground-42*scale}
  const transform=([x,y])=>({x:origin.x+dir*(x-144)*scale,y:origin.y+(y-160)*scale})
  const keys=art.manifest.animations[kind==='up'?'mantleUp':'mantleDown'].frames
  const frames=keys.map((frame,index)=>({frame,...transform(ROOTS[kind][index]),duration:art.manifest.frames[frame].duration,
    contact:CONTACTS[kind][frame]?Object.fromEntries(Object.entries(CONTACTS[kind][frame]).map(([name,point])=>[name,transform(point)])):null}))
  const corners=BOUNDS[kind].flatMap(([x,y,right,bottom])=>[transform([x,y]),transform([right,bottom])])
  const body={left:Math.min(...corners.map(p=>p.x)),right:Math.max(...corners.map(p=>p.x)),top:Math.min(...corners.map(p=>p.y)),bottom:Math.max(...corners.map(p=>p.y))}
  const start=frames[0],last=frames.at(-1)
  return {kind,mode:'supported',pack:kind==='up'?'mantle-up':'mantle-down',id:p.id,dir,edge,origin,scale,
    start:{x:start.x,y:kind==='up'?ground:p.y},end:{x:last.x,y:kind==='up'?p.y:ground},frames,body,
    ground,geometry:[p.x,p.y,p.w,p.bottom,p.art?.[5]??0,p.kind,p.art?.[3]],duration:frames.reduce((n,f)=>n+f.duration,0)}
}

// Match the registered hand and foot to the same cached 48 × 48 light-art
// alpha mask used by Home. The collision root and sprite origin stay separate.
export function fitSupportedContact(p, plan, mask, woodAspect) {
  const a = p.art
  if (!a || !mask) return false
  const wood = p.kind === 'driftwood', h = a[3], w = wood ? h * woodAspect : p.w
  const left = wood ? a[1] - w / 2 : p.visualBounds?.x ?? p.x
  const top = wood ? a[2] - h : p.visualBounds?.y ?? p.y
  const width = wood ? w : p.visualBounds?.w ?? w
  const surface = x => {
    const fraction = (x - left) / width
    const col = Math.round((a[5] ? 1 - fraction : fraction) * 47)
    if (col < 0 || col > 47) return null
    for (let row = 0; row < 48; row++) if (mask.alpha[row * 48 + col]) return top + row * h / 48
    return null
  }
  const footY = surface((plan.kind === 'down' ? plan.start : plan.end).x)
  const handY = surface(plan.origin.x - plan.dir * 5 * plan.scale)
  if (footY === null || handY === null) return false
  const factor = plan.scale / .5
  plan.calibration = { footGap: footY - plan.origin.y, handGap: handY - plan.origin.y }
  return Math.abs(plan.calibration.footGap) <= 3.25 * factor &&
    plan.calibration.handGap <= 1.75 * factor && plan.calibration.handGap >= -4 * factor
}
