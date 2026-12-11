// v0.14 supplemental coastal renderer, adapted from src/coastal.js. No physics,
// actor poses, timers or animation loop live here. Water/grass retain the lab cadence.
export const coastalScene = { sky: [], ridge: [], trees: [], ground: [
  ['coast-grass',72,490,49,.85,0], ['coast-grass',173,490,29,.65,1],
  ['grass',285,490,15,.48,0], ['rocks',468,490,14,.5,0], ['coast-grass',837,490,43,.78,1],
] }
export const coastalObjects = [['driftwood',390,490,39,.92,0], ['boulder',745,490,20,.87,0]]
export const coastalClouds = [['cloud-small',165,95,24], ['cloud-large',680,116,43]]

export function logGeometry(a, index, geometry) {
  const h=a[3], w=h*geometry.visualAspect
  const center=a[1]+(a[5] ? 1 : -1)*w*(.5-geometry.seatCenterRatio)
  return { id:'natural-rock-'+index, x:center-w*geometry.seatWidthRatio/2,
    y:a[2]-h*geometry.seatHeightRatio, w:w*geometry.seatWidthRatio,
    bottom:a[2], seatX:center, seatable:true, kind:'driftwood', art:a }
}

export function framePair(t, period, order) {
  const u=((t%period+period)%period)/period*order.length, i=Math.floor(u)
  return [order[i],order[(i+1)%order.length],u-i]
}

// Eye landmarks measured in the approved 396x132 frames. Wings change their
// silhouette/bounds; the same point on the head must stay on the flight path.
const GULL_ANCHORS = {
  'gull-0':[259.2,75.8], 'gull-1':[249.1,68.8],
  'gull-2':[225.9,54.4], 'gull-3':[216.6,60.7],
}

export function drawCoastalBirds(renderer,ctx,model,scene,theme) {
  if(scene!=='coastal')return false
  for(const bird of model.scenes[scene].birds){
    // Phase belongs to the bird, never its moving/wrapping screen position.
    renderer?.gull(ctx,theme,model.birdPose(bird),model.time+bird.phase)
  }
  return true
}

export class CoastRenderer {
  constructor(manifest, urls) {
    this.manifest=manifest; this.images={}
    this.ready=Promise.all(Object.entries(urls).map(async ([key,url])=>{
      const im=new Image(); this.images[key]=im; im.src=url; await im.decode()
    }))
  }
  image(ctx,name,theme,x,y,w,h,alpha=1,flip=false) {
    const im=this.images[name+'-'+theme]; if(!im?.naturalWidth)return
    ctx.save();ctx.globalAlpha=alpha;ctx.translate(x+w/2,y);ctx.scale(flip?-1:1,1)
    ctx.drawImage(im,-w/2,0,w,h);ctx.restore()
  }
  cycle(ctx,name,theme,x,y,w,h,t,period,alpha,flip=false) {
    const clip=this.manifest.clips[name], [a,b,f]=framePair(t,period,clip.loopOrder)
    const first=clip.frames[a], second=clip.frames[b]
    if(name==='gull'){
      const anchor=GULL_ANCHORS[first],reference=GULL_ANCHORS['gull-0']
      const dx=(reference[0]-anchor[0])*w/396*(flip?-1:1)
      const dy=(reference[1]-anchor[1])*h/132
      this.image(ctx,first,theme,x+dx,y+dy,w,h,alpha,flip);return
    }
    this.image(ctx,first,theme,x,y,w,h,alpha*(1-f),flip)
    this.image(ctx,second,theme,x,y,w,h,alpha*f,flip)
  }
  background(ctx,theme,t,opts,wind,view,pass='all') {
    if(!opts.ridge)return
    // Only distant horizontal water layers span the viewport. Actor and object
    // geometry stay in CSS pixels, as in the existing responsive landscape.
    const top=Math.max(320,Math.min(410,view.world(0,view.quietTop||0).y))
    ctx.save();ctx.translate(-view.x,490);ctx.scale(view.width/900,(490-top)/170);ctx.translate(0,-490)
    if(pass==='all'||pass==='far'){
    const dark=theme==='dark',g=ctx.createLinearGradient(0,320,0,487)
    g.addColorStop(0,dark?'rgba(200,200,200,.045)':'rgba(90,90,90,.045)')
    g.addColorStop(.63,dark?'rgba(200,200,200,.075)':'rgba(90,90,90,.075)')
    g.addColorStop(1,'rgba(128,128,128,0)');ctx.fillStyle=g;ctx.fillRect(0,320,900,167)
    ctx.strokeStyle=dark?'rgba(220,220,220,.22)':'rgba(70,70,70,.22)'
    ctx.beginPath();ctx.moveTo(0,320);ctx.lineTo(900,320);ctx.stroke()
    this.image(ctx,'horizon',theme,-10,320,920,38,.8)
    this.image(ctx,'horizon',theme,-10,343,920,28,.43,true)
    this.image(ctx,'horizon',theme,-10,373,920,35,.28,true)
    }
    const speed=.8+wind*.35
    if(pass==='all'||pass==='waves')
    for(const [x,y,w,h,phase,opacity] of [[-60,353,440,36,0,.32],[294,354,420,38,2,.35],[630,355,400,39,4,.33],[-85,394,535,48,1,.57],[385,396,590,50,3.7,.55]])
      this.cycle(ctx,'wave',theme,x,y,w,h,t*speed+phase,6.4,opacity)
    if(pass==='all'||pass==='shore')for(let i=0;i<3;i++){
      const phase=t*speed+i*2.15,dy=Math.sin(phase/7.6*Math.PI*2)*5
      this.cycle(ctx,'foam',theme,i*315-30,427+dy,340,53,phase,7.6,.57,i%2===1)
    }
    if((pass==='all'||pass==='shore')&&opts.ground)for(let i=0;i<5;i++)this.image(ctx,'sand',theme,i*195-35,469,240,45,.25,i%2===1)
    ctx.restore()
  }
  grass(ctx,theme,x,y,h,opacity,flip,t,wind) {
    const w=h*396/110
    this.cycle(ctx,'grass',theme,x-w/2,y-h,w,h,t*(.35+wind*.8)+x*.009,5.4,opacity,flip)
  }
  gull(ctx,theme,p,t) {this.cycle(ctx,'gull',theme,p.x-32,p.y-21,64,21,t,this.manifest.clips.gull.periodSeconds,.73,p.flip)}
  log(ctx,theme,a) {
    const h=a[3],w=h*this.manifest.driftwood.visualAspect
    this.image(ctx,'driftwood',theme,a[1]-w/2,a[2]-h,w,h,a[4],!!a[5])
  }
}

export function coastalAssetURLs(manifest, root) {
  const frames=['horizon','sand','driftwood',...Object.values(manifest.clips).flatMap(c=>c.frames)]
  return Object.fromEntries(frames.flatMap(name=>['light','dark'].map(theme=>[
    name+'-'+theme,root+name+'-'+theme+'.webp',
  ])))
}
