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

// Keep the skyline medallion. Only the title and date go to the printer.
export function printPanels(contents = stops,sheet = document.createElement('canvas')) {
  sheet.width = 2048
  sheet.height = 2048
  const g = sheet.getContext('2d')
  const stock = '#fff5d8'
  const inks = ['#153c55','#005a61','#29345b','#8d2834','#1d3957','#322650']
  const suns = ['#ff8255','#ffcf55','#66efd2','#ffd184','#ff8468','#ff9a70']
  contents.forEach(({title,date},i) => {
    const ink = inks[i], sun = suns[i]
    g.save()
    g.translate(i%2*1024,Math.floor(i/2)*512)
    g.fillStyle = ink
    g.fillRect(0,0,1024,512)
    g.fillStyle = sun
    g.fillRect(0,0,18,512)
    g.fillRect(46,254,932,6)
    function type(str,x,y,size,weight,color,width) {
      g.font = weight+' '+size+'px "Helvetica Neue",Arial,sans-serif'
      g.fillStyle = color
      g.fillText(str,x,y,width)
    }
    type(title,44,193,149,900,stock,708)
    type(date,48,393,122,700,stock,922)
    g.save()
    g.beginPath()
    g.arc(878,130,95,0,Math.PI*2)
    g.clip()
    g.fillStyle = sun
    g.fillRect(778,30,200,200)
    g.fillStyle = ink
    for (let j=0;j<13;j++) g.fillRect(778+16*j,191-7*((j*7+i*3)%5),17,62)
    g.restore()
    g.restore()
  })
  return sheet
}
