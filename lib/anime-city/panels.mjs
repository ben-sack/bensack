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

export async function loadPanels(contents,sheet,signal) {
  const assets = new WorldAssets({signal})
  try {
    const images = await Promise.all(Object.entries(sources).map(async ([key,url])=>{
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

// The six physical faces have different aspect ratios but identical UV
// rectangles. Fit the full source in physical units, including its margins.
function printArt(g,art,images,{width,height}) {
  const stretch = width/(2*height)
  function fit(image,x,y,w,h,aspect=image.naturalWidth/image.naturalHeight) {
    const ratio = aspect/stretch
    const dw = Math.min(w,h*ratio), dh = dw/ratio
    g.drawImage(image,x+(w-dw)/2,y+(h-dh)/2,dw,dh)
  }
  if (art==='streaming') {
    if (!images.hulu || !images.disney) return
    // Leave one lowercase u of space around the green logo. Keep the
    // separate Disney+ press image intact, including its background.
    g.fillStyle = '#000'
    g.fillRect(606,0,418,512)
    fit(images.hulu,695,71,240,94)
    fit(images.disney,606,236,418,242)
    return { title:524,date:524,rule:534 }
  }
  const image = images[art]
  if (!image) return
  switch (art) {
    case 'databricks':
      fit(image,682,33,295,190)
      return { title:586 }
    case 'nvidia':
      // The vertical logo sits inside a wide transparent SVG viewBox.
      // Give the visible mark a white field and one “n” on every side.
      g.fillStyle = '#fff'
      g.fillRect(444,30,480,452)
      fit(image,344,0,680,512,2560/1440)
      return { title:366,date:366,rule:366 }
    case 'progressive':
      fit(image,480,269,536,230)
      return { date:418 }
    case 'streets':
      // This SVG specifies only a viewBox. Avoid rounded browser defaults.
      fit(image,379,283,599,190,6570.4/715.4)
      return {}
    case 'departure':
      fit(image,419,280,556,196)
      return {}
  }
}

export function printPanels(contents = stops,sheet = document.createElement('canvas'),images = {}) {
  sheet.width = 2048
  sheet.height = 2048
  const g = sheet.getContext('2d')
  const stock = '#fff5d8'
  const inks = ['#153c55','#005a61','#29345b','#8d2834','#1d3957','#322650']
  const suns = ['#ff8255','#ffcf55','#66efd2','#ffd184','#ff8468','#ff9a70']
  contents.forEach(({title,date,art},i) => {
    const ink = art==='databricks' && images[art] ? '#102639' : inks[i], sun = suns[i]
    g.save()
    g.translate(i%2*1024,Math.floor(i/2)*512)
    g.fillStyle = ink
    g.fillRect(0,0,1024,512)
    g.fillStyle = sun
    g.fillRect(0,0,18,512)
    const layout = printArt(g,art,images,anchors[i])
    g.fillStyle = sun
    g.fillRect(46,254,layout?.rule ?? 932,6)
    function type(str,x,y,size,weight,color,width) {
      g.font = weight+' '+size+'px "Helvetica Neue",Arial,sans-serif'
      g.fillStyle = color
      g.fillText(str,x,y,width)
    }
    type(title,44,193,149,900,stock,layout?.title ?? 708)
    type(date,48,393,122,700,stock,layout?.date ?? 922)
    if (!layout) {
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
