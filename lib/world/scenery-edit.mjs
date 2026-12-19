const clamp=(value,min,max)=>Math.max(min,Math.min(max,value))
export const sourceX=(view,x)=>450+(x-450)*900/view.width

// Ground props retain their height; only sky actors have a vertical drag axis.
// Use the displayed anchor, including responsive rock clamping, to avoid an
// initial jump when the saved source is beyond the narrow physical corridor.
// World play opens the whole viewport's sky: skyTop (the highest a cloud's
// bottom edge may rise, world units) is then the viewport's top, not the world's.
export function dragPlacement(view,anchor,delta,{rock=false,cloud=false,height=0,skyTop=height}={}) {
  const x=rock?clamp(anchor.x+delta.x,view.minX+75,view.maxX-75):clamp(anchor.x+delta.x,-view.x,view.width-view.x)
  return {x:clamp(sourceX(view,x),rock?65:0,rock?835:900),y:cloud?clamp(anchor.y+delta.y,skyTop,245):anchor.y}
}

export function hitScenery(point,items,selectedId='') {
  const contains=({bounds:b})=>b&&point.x>=b.x-4&&point.x<=b.x+b.w+4&&point.y>=b.y-4&&point.y<=b.y+b.h+4
  const selected=items.find(item=>item.id===selectedId)
  return selected&&contains(selected)?selected:[...items].reverse().find(item=>contains(item)&&spriteContains(point,item))??null
}

function spriteContains(p,item) {
  const {mask,rect:r}=item
  if(!mask||!r)return true
  const x=(item.mirror?1-(p.x-r.x)/r.w:(p.x-r.x)/r.w)*48,y=(p.y-r.y)/r.h*48
  const dx=Math.min(4,Math.ceil(3*48/r.w)),dy=Math.min(4,Math.ceil(3*48/r.h))
  for(let j=Math.max(0,Math.floor(y)-dy);j<=Math.min(47,Math.ceil(y)+dy);j++)
    for(let i=Math.max(0,Math.floor(x)-dx);i<=Math.min(47,Math.ceil(x)+dx);i++)if(mask.alpha[j*48+i])return true
  return false
}

// One tiny alpha read per decoded asset, on first edit. Nothing is read back
// during animation or changed in the approved images. Wind frames share a union.
export class SpriteHitMaps {
  constructor(){this.cache=new Map();this.canvas=null}
  get(key,frames,solid=false) {
    if(this.cache.has(key))return this.cache.get(key)
    const canvas=this.canvas??=document.createElement('canvas');canvas.width=canvas.height=48
    const g=canvas.getContext('2d',{willReadFrequently:true})
    for(const {image,frame} of frames){
      if(!image?.naturalWidth)continue
      const f=frame??{x:0,y:0,w:image.naturalWidth,h:image.naturalHeight}
      g.drawImage(image,f.x,f.y,f.w,f.h,0,0,48,48)
    }
    const pixels=g.getImageData(0,0,48,48).data,alpha=new Uint8Array(48*48)
    let left=48,right=-1,top=48,bottom=-1
    for(let y=0;y<48;y++){
      let first=48,last=-1
      for(let x=0;x<48;x++)if(pixels[(y*48+x)*4+3]>12){alpha[y*48+x]=1;first=Math.min(first,x);last=x}
      if(last>=first){
        left=Math.min(left,first);right=Math.max(right,last);top=Math.min(top,y);bottom=y
        if(solid)for(let x=first;x<=last;x++)alpha[y*48+x]=1
      }
    }
    const mask=right<0?null:{alpha,extent:[left/48,top/48,(right+1)/48,(bottom+1)/48]}
    this.cache.set(key,mask);return mask
  }
  releaseBackingStore(){if(this.canvas)this.canvas.width=this.canvas.height=0;this.canvas=null}
  dispose(){this.cache.clear();this.releaseBackingStore()}
}

export function visibleBounds(rect,mask,mirror=false) {
  if(!mask)return rect
  const [left,top,right,bottom]=mask.extent
  return {x:rect.x+(mirror?1-right:left)*rect.w,y:rect.y+top*rect.h,w:(right-left)*rect.w,h:(bottom-top)*rect.h}
}

export function toolbarPosition(view,bounds,size,avoid=[]) {
  const gap=9,edge=8,cx=bounds.x+bounds.w/2,cy=bounds.y+bounds.h/2
  const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y))
  const positions=[{x:cx-size.w/2,y:bounds.y-gap-size.h},{x:cx-size.w/2,y:bounds.y+bounds.h+gap},
    {x:bounds.x+bounds.w+gap,y:cy-size.h/2},{x:bounds.x-gap-size.w,y:cy-size.h/2}]
  const candidates=positions.map((p,index)=>{
    const r={x:clamp(p.x,edge,Math.max(edge,view.width-size.w-edge)),y:clamp(p.y,edge,Math.max(edge,view.height-size.h-edge)),...size}
    const score=overlap(r,bounds)*20+avoid.reduce((n,b)=>n+overlap(r,b),0)*5+Math.abs(r.x-p.x)+Math.abs(r.y-p.y)+index*.1
    return {r,score}
  }).sort((a,b)=>a.score-b.score)
  const r=candidates[0].r;return {x:r.x+r.w/2,y:r.y+r.h}
}
