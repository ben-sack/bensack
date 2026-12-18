import { Raycaster, Vector2 } from 'three'
import { WorldAssets } from '../world/assets.mjs'
import { anchors } from './tour.mjs'
import { coastPanels, stops } from './tour-content.mjs'

// Only on a tap. Resolve the nearest visible triangle, so buildings, traffic
// and the backs of signs occlude the print just as they do in the ink pass.
export function pickPanel(scene,camera,u,v) {
  const ray = new Raycaster()
  ray.setFromCamera(new Vector2(u*2-1,1-v*2),camera)
  const [hit] = ray.intersectObjects(scene.children.filter(o=>o.visible))
  if (!hit?.face || hit.object.geometry.attributes.aSurf?.getZ(hit.face.a)!==-1) return
  const {x,y} = hit.uv
  return coastPanels[Math.floor(2*x)+2*Math.floor(4*(1-y))]
}

// Print from the original files once, before warming the scene. Only the
// existing sheet survives admission. See docs/handoffs/anime-city-logos.md.
const logos = '/anime-city/logos/'
const sources = {
  databricks: logos+'databricks.svg',
  hulu: logos+'hulu.png',
  disney: logos+'disney-plus.jpg',
  progressive: logos+'progressive.png',
  streets: logos+'streets-ahead.svg',
  nvidia: logos+'nvidia.svg',
  departure: '/graphite-between-worlds/departure-v0.6/assets/parked.png',
}

export async function loadPanels(contents,sheet,signal,carBase = '/graphite-3d/993-turbo') {
  const assets = new WorldAssets({signal})
  try {
    const files = {...sources, side:carBase+'-el0/views.png'}
    const images = await Promise.all(Object.entries(files).map(async ([key,url])=>{
      // Fall back to the original medallion on the affected board only.
      const image = await assets.image(url).catch(()=>null)
      return [key,image]
    }))
    assets.live()
    printPanels(contents,sheet,Object.fromEntries(images))
  } finally {
    assets.dispose()
  }
}

// Draw in the panel's physical aspect. Each face keeps the existing 1024 × 512 UV slot.
function printArt(g,images,{art,title,date},{width,height}) {
  if (art==='streaming' ? !images.disney || !images.hulu : !images[art]) return false
  const W = 1024, H = W*height/width
  g.scale(1,512/H)
  g.beginPath()
  g.rect(0,0,W,H)
  g.clip()
  function box(c,x,y,w,h) {
    g.fillStyle=c
    g.fillRect(x,y,w,h)
  }
  const base = c => box(c,0,0,W,H)
  function poly(c,...coords) {
    g.fillStyle=c
    g.beginPath()
    for (let j=0;j<coords.length;j+=2) g.lineTo(coords[j],coords[j+1])
    g.closePath()
    g.fill()
  }
  function line(c,w,...coords) {
    g.strokeStyle=c
    g.lineWidth=w
    g.beginPath()
    for (let j=0;j<coords.length;j+=2) g.lineTo(coords[j],coords[j+1])
    g.stroke()
  }
  function disc(c,x,y,r) {
    g.fillStyle=c
    g.beginPath()
    g.arc(x,y,r,0,Math.PI*2)
    g.fill()
  }
  function text(str,x,y,size,c,align='center',weight=700,maxWidth=1024) {
    g.fillStyle=c
    g.font=weight+' '+size+'px "Helvetica Neue",Arial,sans-serif'
    g.textAlign=align
    g.textBaseline='middle'
    g.fillText(str,x,y,maxWidth)
  }
  function image(img,x,y,w,aspect=img.naturalWidth/img.naturalHeight) {
    const h=w/aspect
    g.drawImage(img,x-w/2,y-h/2,w,h)
  }
  function gradient(top,bottom) {
    const grad=g.createLinearGradient(0,0,0,H)
    grad.addColorStop(0,top)
    grad.addColorStop(1,bottom)
    return grad
  }
  if (art==='nvidia') {
    // The wide SVG has transparent side margins. Its entire eye and
    // wordmark sit on white with one n free on every side.
    base('#fff')
    poly('#76b900',802,0,W,0,W,H,612,H)
    for (const x of [783,764,745]) poly('#76b900',x,0,x+10,0,x-180,H,x-190,H)
    poly('#161d1a',641,H*.51,W,H*.51,W,H*.81,584,H*.81)
    poly('#273334',979,0,W,0,W,31,941,126,930,126)
    poly('#273334',1011,0,W,0,W,34,968,171,942,171)
    image(images.nvidia,295,H/2,H*.97*16/9,16/9)
    text(date,811,H*.666,76,'#fff','center',700,357)
  } else if (art==='streaming') {
    // A double feature above the lanterns, with the date on its own
    // illuminated strip. Keep a full u around Hulu and the whole Disney+ still.
    base('#000')
    const y = 166
    image(images.hulu,203,y,264)
    text('on',435,y+4,68,'#fff','center',500)
    image(images.disney,752,y,532)
    box('#1ce783',0,0,486,16)
    box('#007987',486,0,W-486,16)
    box('#103436',0,320,W,H-320)
    box('#ffefc4',0,337,W,H-354)
    const centre = (H+320)/2
    text(date,512,centre+3,118,'#123335','center',800,614)
    for (const d of [-1,1]) {
      const x = 512+512*d
      for (const j of [-1,0,1]) {
        const end = x-d*(j ? 103 : 134)
        line('#096366',13,x,centre+j*31,end,centre+j*31)
      }
      const cx = x-d*166
      poly('#096366',cx,centre-25,cx+16,centre,cx,centre+25,cx-16,centre)
    }
  } else if (art==='progressive') {
    base('#0068d9')
    // A little suspension bridge continuing the hill's diagonal across the enamel.
    box('#76d6ff',0,0,W,123)
    disc('#fff2bd',651,91,64)
    poly('#219af1',0,89,143,63,303,103,463,54,620,111,838,77,W,29,W,165,0,165)
    for (const x of [173,808]) {
      box('#064397',x-12,20,24,123)
      box('#72dfff',x-4,29,8,28)
      box('#72dfff',x-4,66,8,39)
    }
    const cable = x=>26+(x<173 ? (173-x)*.38 : x>808 ? (x-808)*.34 : 79*(1-((x-490)/317)**2))
    for (let x=0;x<1024;x+=26) {
      line('#064397',5,x,cable(x),x+26,cable(x+26))
      box('#064397',x,cable(x),3,142-cable(x))
    }
    box('#064397',0,128,W,17)
    image(images.progressive,520,294,994)
    text(date,512,H-85,92,'#fff')
  } else if (art==='streets') {
    base(gradient('#62291e','#2f1717'))
    // Saddle stitches and eyelets beside the brass straps.
    for (const y of [25,H-25]) {
      box('#2d1414',0,y-10,W,16)
      for (let x=2;x<W;x+=23) line('#e8af75',4,x,y-2,x+15,y-4)
    }
    for (const x of [82,942]) {
      disc('#241313',x,H/2,23)
      disc('#d6a369',x,H/2-2,17)
      disc('#5d3220',x,H/2-3,10)
    }
    image(images.streets,512,H*.41,737,6570.4/715.4)
    text(date,512,H*.735,70,'#ffdc9b','center',600)
    for (const x of [278,632]) box('#d29c63',x,H*.735-2,114,4)
  } else if (art==='departure') {
    base('#f4eddb')
    const slope=0.32, split=609
    const cut=[split,0,W,0,W,H,split-H*slope,H]
    poly('#ed5439',...cut)
    // Both approved eye-level frames at the same native wheelbase.
    // Anchor the rendered side at its manifest contact point.
    const k=2.01,x=510,y=H-77
    image(images.departure,x,y-(126-70)*k,k*362)
    if (images.side) {
      g.save()
      g.beginPath()
      for (let j=0;j<cut.length;j+=2) g.lineTo(cut[j],cut[j+1])
      g.closePath()
      g.clip()
      base('#ed5439')
      g.drawImage(images.side,382,426,380,141,x-185*k,y-124*k,380*k,141*k)
      g.restore()
    }
    line('#1e2227',5,split-157*slope,157,split-H*slope,H)
    text(title,46,91,132,'#17191b','left',900,930)
    text(date,985,H-56,83,'#1b1e22','right',800)
    for (let j=0;j<4;j++) box('#27272a',44,209+36*j,67+j*16,5)
  }
  return true
}

export function printPanels(contents = stops,sheet = document.createElement('canvas'),images = {}) {
  sheet.width = 2048
  sheet.height = 2048
  const g = sheet.getContext('2d')
  const stock = '#fff5d8'
  const inks = ['#153c55','#005a61','#29345b','#8d2834','#1d3957','#322650']
  const suns = ['#ff8255','#ffcf55','#66efd2','#ffd184','#ff8468','#ff9a70']
  contents.forEach(({title,date,art},i) => {
    const lockup = art==='databricks' && images[art]
    const ink = lockup ? '#102639' : inks[i], sun = lockup ? '#ffcf55' : suns[i]
    g.save()
    g.translate(i%2*1024,Math.floor(i/2)*512)
    if (art!=='databricks' && printArt(g,images,contents[i],anchors[i])) {
      g.restore()
      return
    }
    g.fillStyle = ink
    g.fillRect(0,0,1024,512)
    g.fillStyle = sun
    g.fillRect(0,0,18,512)
    // Original viaduct lockup. A missing file falls back to the skyline.
    if (lockup) {
      const {width,height} = anchors[i]
      const ratio = lockup.naturalWidth/lockup.naturalHeight*2*height/width
      const w = Math.min(295,190*ratio), h = w/ratio
      g.drawImage(lockup,682+(295-w)/2,33+(190-h)/2,w,h)
    }
    g.fillStyle = sun
    g.fillRect(46,254,932,6)
    function type(str,x,y,size,weight,color,width) {
      g.font = weight+' '+size+'px "Helvetica Neue",Arial,sans-serif'
      g.fillStyle = color
      g.fillText(str,x,y,width)
    }
    type(title,44,193,149,900,stock,lockup ? 586 : 708)
    type(date,48,393,122,700,stock,922)
    if (!lockup) {
      g.beginPath()
      g.arc(878,130,95,0,Math.PI*2)
      g.clip()
      g.fillStyle = sun
      g.fillRect(778,30,200,200)
      g.fillStyle = ink
      for (let j=0;j<13;j++) g.fillRect(778+16*j,191-7*((j*7+i*3)%5),17,62)
    }
    g.restore()
  })
  return sheet
}
