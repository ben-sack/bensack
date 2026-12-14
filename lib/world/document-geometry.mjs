// Document geometry is in CSS pixels. Padding is deliberately conservative:
// platforms are decorative opportunities, never a reason to cover content.
export const overlaps = (a,b,pad=0) => a.x < b.x+b.w+pad && a.x+a.w > b.x-pad && a.y < b.y+b.h+pad && a.y+a.h > b.y-pad
export const at = (box,x,y) => ({x:x+box.x,y:y+box.y,w:box.w,h:box.h})
export function union(boxes) {
  const x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y))
  return {x,y,w:Math.max(...boxes.map(b=>b.x+b.w))-x,h:Math.max(...boxes.map(b=>b.y+b.h))-y}
}
export function clearPose(box,x,y,blockers,bounds) {
  const r=at(box,x,y)
  return r.x>=bounds.x+3 && r.x+r.w<=bounds.x+bounds.w-3 && r.y>=bounds.y+3 && r.y+r.h<=bounds.y+bounds.h-3 && !blockers.some(b=>overlaps(r,b,5))
}
export function safeIntervals(platform,box,blockers,bounds) {
  if (platform.w < Math.max(40,box.w+16)) return []
  let ranges=[[Math.max(platform.x+8,bounds.x+3-box.x),Math.min(platform.x+platform.w-8,bounds.x+bounds.w-3-box.x-box.w)]]
  if(ranges[0][1]<ranges[0][0])return []
  const r=at(box,0,platform.y)
  if(r.y<bounds.y+3 || r.y+r.h>bounds.y+bounds.h-3)return []
  for(const b of blockers) {
    if(r.y>=b.y+b.h+5 || r.y+r.h<=b.y-5)continue
    const lo=b.x-5-box.x-box.w,hi=b.x+b.w+5-box.x
    ranges=ranges.flatMap(([a,z])=>hi<=a||lo>=z?[[a,z]]:[[a,Math.min(z,lo)],[Math.max(a,hi),z]].filter(([l,h])=>h-l>=8))
  }
  return ranges.filter(([a,b])=>b-a>=8)
}
// Document-anchored actor layer, in integer container CSS px: the bounds' width
// by the pose union `envelope` (relative to the root) plus `pad`, following the
// root vertically and clamped inside the bounds so it never adds page overflow.
export function anchoredLayer(bounds,envelope,rootY,pad=12) {
  const x=Math.max(0,Math.floor(bounds.x)),w=Math.max(0,Math.floor(bounds.x+bounds.w)-x)
  const top=Math.floor(bounds.y),limit=Math.floor(bounds.y+bounds.h)
  const h=Math.max(0,Math.min(Math.ceil(envelope.h+2*pad),limit-top))
  const y=Math.max(top,Math.min(limit-h,Math.floor(rootY+envelope.y-pad)))
  return w&&h?{x,y,w,h}:null
}
export const contains = (ranges,x) => ranges.some(([a,b])=>x>=a&&x<=b)
export const sameSurface = (a,b) => !!a&&!!b&&a.id===b.id&&Math.abs(a.x-b.x)<.5&&Math.abs(a.y-b.y)<.5&&Math.abs(a.w-b.w)<.5

// Trial the ORIGINAL physics at the same fixed step used for playback. Reject
// the entire route if any pose envelope crosses text/media or misses its target.
export function certifyRoute(world,{kind,target,dir=0},box,blockers,bounds) {
  const trial=new world.constructor(world.m)
  Object.assign(trial,world,{history:[],lastEvents:[],platforms:[target],obstacles:[]})
  if(kind==='cross') {
    trial.tick(1/120,{jump:true,run:true,left:dir<0,right:dir>0,allowAutoGrab:false})
    const distance=Math.abs((dir>0?target.x+10:target.x+target.w-10)-world.x)
    trial.vy=-1050*distance/trial.clipSpeed('run')/2
  } else if(kind!=='continue') {
    trial.platform=null;trial.y+=kind==='release'?trial.feetOffset():kind==='drop'?36*trial.scale:0
    trial.vx=0;trial.vy=30;trial.fallOrigin=kind==='edge'?'edge':'release';trial.setState('fall')
  }
  const impulse=trial.vy
  for(let i=0;i<240;i++) {
    if(!clearPose(box,trial.x,trial.y,blockers,bounds))return null
    if(trial.platform)return trial.platform.id===target.id?{kind,target,dir,impulse}:null
    trial.tick(1/120,{left:dir<0,right:dir>0,run:kind==='cross',allowAutoGrab:false})
  }
  return null
}

export function measureDocument(container,{quiet=false}={}) {
  const origin=container.getBoundingClientRect()
  const relative=r=>({x:r.left-origin.left,y:r.top-origin.top,w:r.width,h:r.height})
  const blockers=[],walker=document.createTreeWalker(container,NodeFilter.SHOW_TEXT)
  let node
  while((node=walker.nextNode())) {
    if(!node.textContent?.trim() || node.parentElement?.closest('[aria-hidden="true"],script,style'))continue
    const range=document.createRange();range.selectNodeContents(node)
    for(const r of range.getClientRects())if(r.width&&r.height)blockers.push(relative(r))
  }
  for(const element of container.querySelectorAll('img,video,canvas:not([data-document-world]),button,input,select,textarea')) {
    const r=element.getBoundingClientRect();if(r.width&&r.height)blockers.push(relative(r))
  }
  const platforms=[]
  if(quiet) {
    // The masonry cards remain full exclusion zones, even before a dynamic
    // canvas/video has mounted. Margin seats never enter the artwork or gutters.
    const left=Math.min(128,Math.max(0,origin.left-12)),right=Math.min(128,Math.max(0,innerWidth-origin.right-12))
    for(const [index,element] of [...container.querySelectorAll('[data-platform="gallery"]')].entries()) {
      const r=relative(element.getBoundingClientRect());blockers.push(r)
      const y=r.y+Math.min(150,r.h*.65)
      if(r.x<12&&left>0)platforms.push({id:'gallery-left-'+index,x:-left+4,y,w:left-12,kind:'gallery',side:'left'})
      if(r.x+r.w>origin.width-12&&right>0)platforms.push({id:'gallery-right-'+index,x:origin.width+8,y,w:right-12,kind:'gallery',side:'right'})
    }
    return {platforms,blockers,bounds:{x:-left,y:0,w:origin.width+left+right,h:origin.height}}
  }
  for(const [index,element] of [...container.querySelectorAll('hr,[data-platform="work"],[data-platform="project"]')].entries()) {
    // Labels are text, not borders. Unrevealed, scaling and hovered cards wait.
    if(element.tagName!=='HR'&&element.dataset.worldSettled!=='true')continue
    let settled=true
    for(let ancestor=element;ancestor&&ancestor!==container;ancestor=ancestor.parentElement) {
      const style=getComputedStyle(ancestor)
      if(Number(style.opacity)<.999 || (ancestor!==element&&style.transform!=='none'&&style.transform!=='matrix(1, 0, 0, 1, 0, 0)'))settled=false
    }
    const r=relative(element.getBoundingClientRect())
    if(!settled||r.w<40)continue
    // `rect` is the measured element box for diagnostics; identity stays id/x/y/w.
    platforms.push({id:'document-'+index,semantic:element.dataset.worldSupportId??null,x:r.x,y:element.dataset.platform==='work'?r.y+r.h:r.y,w:r.w,kind:element.dataset.platform||'divider',rect:r})
  }
  return {platforms,blockers,bounds:{x:0,y:0,w:origin.width,h:origin.height}}
}
