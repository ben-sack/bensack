import { Raycaster, Vector2 } from 'three'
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

// One small print run. Each two-colour medallion combines a rising disc,
// a cut-paper skyline and the route number. The type stays clear of its edge.
export function printPanels(contents = stops) {
  const sheet = document.createElement('canvas')
  sheet.width = 2048
  sheet.height = 2048
  const g = sheet.getContext('2d')
  const stock = '#fff5d8'
  const inks = ['#153c55','#005a61','#29345b','#8d2834','#1d3957','#322650']
  const suns = ['#ff8255','#ffcf55','#66efd2','#ffd184','#ff8468','#ff9a70']
  contents.forEach(({title,subtitle,text},i) => {
    const ink = inks[i], sun = suns[i]
    g.save()
    g.translate(i%2*1024,Math.floor(i/2)*512)
    g.fillStyle = ink
    g.fillRect(0,0,1024,512)
    g.fillStyle = sun
    g.fillRect(0,0,18,512)
    g.fillRect(46,248,932,6)
    function type(str,x,y,size,weight,color,width) {
      g.font = weight+' '+size+'px "Helvetica Neue",Arial,sans-serif'
      g.fillStyle = color
      g.fillText(str,x,y,width)
    }
    type(title,44,142,114,900,stock,708)
    type(subtitle,48,216,52,700,stock,708)
    g.save()
    g.beginPath()
    g.arc(878,130,95,0,Math.PI*2)
    g.clip()
    g.fillStyle = sun
    g.fillRect(778,30,200,200)
    g.fillStyle = ink
    for (let j=0;j<13;j++) g.fillRect(778+16*j,191-7*((j*7+i*3)%5),17,62)
    type('0'+(i+1),820,142,94,900,ink,120)
    g.restore()
    // Balance the two lines on a word boundary, including short last words.
    const words = text.split(' ')
    let split = 1
    for (let j=2;j<words.length;j++) {
      const error = k => Math.abs(text.length/2-words.slice(0,k).join(' ').length)
      if (error(j)<error(split)) split = j
    }
    const lines = [words.slice(0,split),words.slice(split)].map(words=>words.join(' '))
    g.font = '600 60px "Helvetica Neue",Arial,sans-serif'
    const font = Math.min(68,60*928/Math.max(...lines.map(str=>g.measureText(str).width)))
    lines.forEach((str,j) => type(str,46,344+88*j,font,600,stock,928))
    g.restore()
  })
  return sheet
}
