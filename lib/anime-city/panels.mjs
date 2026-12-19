import { Raycaster, Vector2 } from 'three'
import { WorldAssets } from '../world/assets.mjs'
import { anchors } from './tour.mjs'
import { coastPanels, stops, marks } from './tour-content.mjs'

// Allow for the card, viewport margin and tilted edge in CoastStory.module.css.
// Keep the travel direction fixed while composing the shot beside it.
export function panelFrame(width,height,out,manual = false) {
  const landscapePhone = height<width && height<=480 && width<=960
  if (width<=600 && !landscapePhone) {
    // The single row and shallow card free up the middle of a short phone.
    const compact = width<=480
    const top = compact ? 92 : 110
    const bottom = compact ? 248 : Math.min(346,height*.54)
    out.x = 0
    out.y = (bottom-top)/2
    out.zoom = Math.max(manual ? 1 : 1.15/1.63,width/1.63/Math.max(120,height-bottom-top-16))
  } else {
    const right = landscapePhone
      ? Math.min(258,Math.max(242,width*.31))+58
      : Math.min(348,Math.max(248,width*.255))+Math.min(84,Math.max(28,width*.045))+18
    // On short landscape screens the top controls reach the viaduct.
    // Its highest corner sits 40% of the projected height above centre.
    const top = landscapePhone ? 84 : width<=720 ? 120 : 88
    const span = Math.min(height,width/1.63)
    out.x = right/2
    out.zoom = Math.max(1,(manual ? 1 : .73)*width/(width-right),.92*span/Math.max(120,height-top-16))
    out.y = Math.min(0,height/2-.4*span/out.zoom-top)
  }
}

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
// The panels' source images, fetched and decoded. Explore starts this with
// the coast (panelArt) so the city is not waiting on them after it.
export const panelSide = carBase => carBase+'-el0/views.png'
// The side is el0's 180° view. Explore reads a 71 KB sheet in the same
// geometry holding only that crop (scripts/build-coast-packs.mjs; same
// pixels on the board, GPU or not) and falls back to the full sheet.
export const panelSides = (carBase,side) => [...(side ? [side] : []),panelSide(carBase)]
export async function panelArt(signal,carBase = '/graphite-3d/993-turbo',side = true) {
  const assets = new WorldAssets({signal})
  try {
    const files = side ? {...marks, side:panelSide(carBase)} : {...marks}
    const images = await Promise.all(Object.entries(files).map(async ([key,url])=>{
      // Fall back to the original medallion on the affected board only.
      const image = await assets.image(url).catch(()=>null)
      return [key,image]
    }))
    assets.live()
    return Object.fromEntries(images)
  } finally {
    assets.dispose()
  }
}

export async function loadPanels(contents,sheet,signal,carBase = '/graphite-3d/993-turbo',art = null) {
  const images = await (art ?? panelArt(signal,carBase))
  if (signal.aborted) throw new DOMException('Panels left','AbortError')
  const stripes = process.env.NODE_ENV !== 'production' && new URLSearchParams(location.search).get('databricks')==='a'
  printPanels(contents,sheet,images,!stripes)
  return {images,skyline:!stripes}
}

// Draw in the panel's physical aspect. Each face keeps the existing 1024 × 512 UV slot.
function printArt(g,images,{art,title},{width,height},skyline) {
  if (!images[art]) return false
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
    for (const x of [970,1018,1066]) poly('#162422',x,0,x+30,0,x-160,H,x-190,H)
    image(images.nvidia,295,H/2,H*.97*16/9,16/9)
  } else if (art==='streaming') {
    // Match the half-percent UV inset so the entire 4:1 banner is visible.
    base('#000')
    image(images.streaming,512,H/2,W*.99)
  } else if (art==='databricks') {
    const navy='#102639', red='#ff3621', white='#fff'
    base(navy)
    if (skyline) {
      // Sunset behind the elevated railway. Keep the skyline to the
      // first 350 px, leaving a full letter's width before the lockup.
      disc(red,151,184,148)
      for (const [x,y,w] of [[0,92,94],[0,113,56],[202,139,121],[235,156,115]]) {
        box(white,x,y,w,7)
      }
      for (let i=0;i<12;i++) {
        const y=178+i*37%64
        box('#b61d16',i*23,y,24,306-y)
      }
      for (const [x,w,y] of [[0,43,137],[43,29,211],[72,51,166],[123,32,241],[155,37,204],[192,44,103],[236,21,242],[257,60,196]]) {
        box(navy,x,y,w,H-y)
        for (let j=x+6;j<x+w-5;j+=12) {
          for (let k=y+11;k<302-j*.32;k+=18) if ((k+j)%3) box('#ffb676',j,k,6,7)
        }
      }
      box(navy,198,87,32,16)
      box(navy,212,53,4,38)
      disc(white,214,53,5)
      for (const x of [43,188]) poly(red,x,H,x,366-x*.32,x+34,355-x*.32,x+34,H)
      for (const [y,w,c] of [[328,7,white],[345,36,red],[393,8,white]]) {
        poly(c,0,y,350,y-113,350,y-113+w*.45,0,y+w)
      }
      image(images.databricks,686,H/2,510)
    } else {
      // The stripes bend inwards from the edges like paired chevrons.
      for (const d of [-1,1]) {
        const edge=512+512*d, tip=edge-d*166
        for (const [y,w,c] of [[-50,82,red],[49,15,white],[85,26,red],[341,15,white],[375,89,red]]) {
          const offset=y<200 ? 105 : -105
          poly(c,edge,y,tip,y+offset,tip,y+offset+w,edge,y+w)
        }
      }
      image(images.databricks,512,H/2,535)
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
    image(images.progressive,512,(H+145)/2,994)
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
    image(images.streets,512,H/2,755,6570.4/715.4)
  } else if (art==='departure') {
    base('#f4eddb')
    const slope=0.32, split=609
    const cut=[split,0,W,0,W,H,split-H*slope,H]
    poly('#ed5439',...cut)
    // Both approved eye-level frames at the same native wheelbase.
    // Anchor the rendered side at its manifest contact point.
    const k=2.31,x=510,y=H-35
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
    g.fillStyle='#17191b'
    g.font='900 132px "Helvetica Neue",Arial,sans-serif'
    g.textBaseline='middle'
    g.fillText(title,46,91,930)
    for (let j=0;j<4;j++) box('#27272a',44,209+36*j,67+j*16,5)
  }
  return true
}

export function printPanels(contents = stops,sheet = document.createElement('canvas'),images = {},skyline = true) {
  sheet.width = 2048
  sheet.height = 2048
  const g = sheet.getContext('2d')
  contents.forEach((item,i) => printItem(g,images,item,i,skyline))
  return sheet
}

// Explore prints the sheet before the car's side render has loaded (that
// board shows its departure drawing alone) and reprints just that board once
// it has, before the city is on screen. Same pixels as a single print.
export function reprintPanel(contents,sheet,images,art,skyline = true) {
  const i = contents.findIndex(item=>item.art===art)
  if (i<0 || !sheet.width) return false
  const g = sheet.getContext('2d')
  g.clearRect(i%2*1024,Math.floor(i/2)*512,1024,512)
  printItem(g,images,contents[i],i,skyline)
  return true
}

const stock = '#fff5d8'
const inks = ['#153c55','#005a61','#29345b','#8d2834','#1d3957','#322650']
const suns = ['#ff8255','#ffcf55','#66efd2','#ffd184','#ff8468','#ff9a70']
function printItem(g,images,item,i,skyline) {
    g.save()
    g.translate(i%2*1024,Math.floor(i/2)*512)
    if (!printArt(g,images,item,anchors[i],skyline)) {
      g.fillStyle = inks[i]
      g.fillRect(0,0,1024,512)
      g.fillStyle = suns[i]
      g.fillRect(0,0,18,512)
      g.fillRect(46,360,932,6)
      g.font = '900 149px "Helvetica Neue",Arial,sans-serif'
      g.fillStyle = stock
      g.fillText(item.title,44,284,708)
      g.beginPath()
      g.arc(878,208,95,0,Math.PI*2)
      g.clip()
      g.fillStyle = suns[i]
      g.fillRect(778,108,200,200)
      g.fillStyle = inks[i]
      for (let j=0;j<13;j++) g.fillRect(778+16*j,269-7*((j*7+i*3)%5),17,62)
    }
    g.restore()
}
