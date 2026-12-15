// Layer-local graphite lifting and drawing. Raster opacity is applied by the
// native renderer once. Scratch surfaces contain coverage, never paper.
export const SCENE_TRANSITION_DURATION=2.2
// First arrival is brief; deliberate environment changes retain their pacing.
export const INITIAL_REVEAL_DURATION=.5
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v))
const smooth=t=>{t=clamp(t);return t*t*(3-2*t)}
export const localProgress=(p,start,end)=>clamp((p-start)/(end-start))
export const TRANSITION_GROUPS={
  coastal:['far','waves','shore','sky','birds','trees','ground','props'],
  alpine:['sky','ridge','birds','trees','ground','props'],
  meadow:['sky','ridge','birds','trees','ground','props'],
}
export function randomSeed(seed) {
  let state=seed>>>0
  return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
}
const hashes={far:13,waves:23,shore:37,sky:41,birds:53,ridge:67,trees:79,ground:83,props:97}
// Foreground props finish early: keep the textured arrival brief, then draw
// the approved artwork directly at native canvas resolution.
export function layerTiming(group,incoming) {
  if(!incoming)return ({shore:[0,.43],waves:[.025,.48],far:[.10,.57],ridge:[0,.54],
    trees:[.08,.60],ground:[.12,.57],props:[.10,.57],sky:[.025,.42],birds:[0,.37]})[group]
  return ({far:[.16,.70],waves:[.28,.90],shore:[.44,1],ridge:[.16,.76],
    trees:[.31,.92],ground:[.42,.98],props:[.42,.64],sky:[.48,.96],birds:[.66,1]})[group]
}
export function layerProgress(group,progress,incoming) {return localProgress(progress,...layerTiming(group,incoming))}
export function residueStrength(progress) {return .085*(1-smooth(localProgress(progress,.36,.78)))}

// Cached normalized paths: upward tree columns, directional ridge hatching,
// local foreground clusters, and broader oblique eraser passes.
export function maskRecipe(group,{erase=false,direction=1,seed=1729}={}) {
  const rand=randomSeed(seed+hashes[group]+(erase?1000:0)),stamps=[]
  const tree=group==='trees'&&!erase,near=['shore','ground','props'].includes(group)&&!erase
  const columns=tree?9:near?8:12,rows=tree?8:near?5:6
  for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
    const x=(col+.5)/columns+(rand()-.5)*.045,y=(row+.5)/rows+(rand()-.5)*.05
    const sweep=direction>0?x:1-x
    const order=tree?(1-y)*.67+sweep*.18+rand()*.1
      :near?sweep*.55+rand()*.28+row/rows*.08:sweep*.62+y*.16+rand()*.10
    stamps.push({x,y:y+(erase?(x-.5)*.14:0),at:clamp(order*.83),
      w:tree?.22:near?.27:erase?.34:.24,h:tree?.43:near?.62:erase?.65:.36,
      angle:(rand()-.5)*(erase?.7:.3)})
  }
  return stamps.sort((a,b)=>a.at-b.at)
}

export function makeBrush(createCanvas,seed=901) {
  const canvas=createCanvas();canvas.width=canvas.height=64
  const g=canvas.getContext('2d'),pixels=g.createImageData(64,64),rand=randomSeed(seed)
  // One-time paper grain. The feather is drawn by nested irregular coverage
  // paths, avoiding hundreds of transformed texture stamps per frame.
  for(let y=0;y<64;y++)for(let x=0;x<64;x++){
    pixels.data[(y*64+x)*4+3]=Math.round((.90+rand()*.10)*255)
  }
  g.putImageData(pixels,0,0);return canvas
}

export class EnvironmentTransition {
  constructor(createCanvas=()=>document.createElement('canvas')) {
    this.surface=createCanvas();this.mask=createCanvas();this.brush=makeBrush(createCanvas)
    this.grain=this.mask.getContext('2d').createPattern(this.brush,'repeat')
    this.recipes=new Map();this.width=0;this.height=0
    this.paths=new Map()
  }
  resize(view) {
    const ratio=Math.min(1,768/view.width,512/view.height)
    const w=Math.max(1,Math.round(view.width*ratio)),h=Math.max(1,Math.round(view.height*ratio))
    if(w===this.width&&h===this.height)return
    this.width=w;this.height=h;this.ratio=ratio
    this.surface.width=this.mask.width=w;this.surface.height=this.mask.height=h
    this.paths.clear()
  }
  coverage(group,p,bounds,erase,direction) {
    const g=this.mask.getContext('2d'),{width:w,height:h,ratio}=this
    g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='source-over';g.globalAlpha=1;g.clearRect(0,0,w,h)
    if(p<=0)return
    if(p>=1){g.fillStyle='#000';g.fillRect(0,0,w,h);return}
    const key=group+':'+erase+':'+direction
    if(!this.recipes.has(key))this.recipes.set(key,maskRecipe(group,{erase,direction}))
    const recipe=this.recipes.get(key)
    const sizes=[1.18,1.09,1,.93],alphas=[.12,.25,.55,1]
    const boundsKey=[bounds.x,bounds.y,bounds.w,bounds.h,ratio].join(':')
    if(this.paths.get(key)?.boundsKey!==boundsKey){
      const paths=recipe.map(s=>sizes.map(size=>{
        const x=(bounds.x+s.x*bounds.w)*ratio,y=(bounds.y+s.y*bounds.h)*ratio
        const rx=s.w*bounds.w*ratio*size/2,ry=s.h*bounds.h*ratio*size/2,path=new Path2D()
        path.ellipse(x,y,rx,ry,s.angle,0,Math.PI*2);return path
      }))
      this.paths.set(key,{boundsKey,paths})
    }
    const paths=this.paths.get(key).paths
    g.fillStyle='#000'
    for(let index=0;index<recipe.length;index++){
      const stamp=recipe[index];if(p<=stamp.at)break
      const strength=smooth((p-stamp.at)/.14)
      for(let i=0;i<sizes.length;i++){g.globalAlpha=alphas[i]*strength;g.fill(paths[index][i])}
    }
    g.globalAlpha=1;g.globalCompositeOperation='destination-in';g.fillStyle=this.grain;g.fillRect(0,0,w,h)
    g.globalCompositeOperation='source-over'
    if(p>.88){g.globalAlpha=smooth((p-.88)/.12);g.fillStyle='#000';g.fillRect(0,0,w,h);g.globalAlpha=1}
  }
  render(ctx,{from,to,progress,direction=1,view,paintGroup,paintNative,boundsFor}) {
    const p=clamp(progress)
    // A null source is blank paper: reuse the incoming sketch passes on load.
    if(p===0){if(from)paintNative(ctx,from);return}
    if(p===1){paintNative(ctx,to);return}
    this.resize(view)
    if(this.profile)this.timings=[]
    const g=this.surface.getContext('2d'),r=this.ratio
    for(const [name,incoming] of [[from,false],[to,true]])for(const group of TRANSITION_GROUPS[name]??[]){
      const bounds=boundsFor(name,group)
      if(!bounds)continue
      const t=layerProgress(group,p,incoming)
      if(incoming&&t===0)continue
      if(!incoming&&t===1&&residueStrength(p)===0)continue
      if((incoming&&t===1)||(!incoming&&t===0)){
        paintGroup(ctx,name,group);continue
      }
      g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='source-over';g.globalAlpha=1
      g.clearRect(0,0,this.width,this.height)
      const start=this.profile?performance.now():0
      g.setTransform(r,0,0,r,view.x*r,view.y*r);paintGroup(g,name,group)
      const painted=this.profile?performance.now():0
      const residue=!incoming&&t===1
      if(!residue)this.coverage(group,t,bounds,!incoming,incoming?-direction:direction)
      const covered=this.profile?performance.now():0
      g.setTransform(1,0,0,1,0,0)
      if(!residue){
        g.globalCompositeOperation=incoming?'destination-in':'destination-out'
        g.globalAlpha=incoming?1:1-residueStrength(p)
        g.drawImage(this.mask,0,0);g.globalCompositeOperation='source-over';g.globalAlpha=1
      }
      ctx.save();const matrix=ctx.getTransform();ctx.setTransform(matrix.a,0,0,matrix.d,0,0)
      if(residue)ctx.globalAlpha*=residueStrength(p)
      const sy=Math.max(0,Math.floor(bounds.y*r)),ey=Math.min(this.height,Math.ceil((bounds.y+bounds.h)*r))
      if(ey>sy)ctx.drawImage(this.surface,0,sy,this.width,ey-sy,0,sy/r,view.width,(ey-sy)/r)
      ctx.restore()
      if(this.profile)this.timings.push({name,group,paint:painted-start,mask:covered-painted,composite:performance.now()-covered})
    }
  }
  dispose() {
    this.surface.width=this.surface.height=this.mask.width=this.mask.height=this.brush.width=this.brush.height=0
    this.recipes.clear();this.paths.clear()
  }
}
