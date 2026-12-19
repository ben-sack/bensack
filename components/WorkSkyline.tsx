import type { CSSProperties } from 'react'
import key from './ExploreChip.module.css'
import s from './WorkChooser.module.css'

type Tower = [number, number, number]
const block = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h-${w}Z`

// Pixel silhouettes and window banks are compiled once, in a 160×84 grid.
function district(towers: Tower[], colour: string, seed: number) {
  let face = '', shade = '', amber = '', violet = ''
  for (const [x, w, y] of towers) {
    face += block(x, y, w, 73 - y)
    shade += block(x + w - 3, y, 3, 73 - y)
    if (w > 9) face += block(x + 2, y - 2, w - 6, 2)
    for (let i = x + 2; i < x + w - 2; i += 3) {
      for (let j = y + 3; j < 71; j += 4) {
        const n = (i * 7 + j * 3 + i * j + seed) % 17
        if (n < 3) amber += block(i, j, 1, 2)
        if (n === 7 || n === 10) violet += block(i, j, 2, 1)
      }
    }
  }
  return <span className={s.district}>
    <svg viewBox="0 0 160 84" preserveAspectRatio="none" shapeRendering="crispEdges">
      <path fill={colour} d={face}/>
      <path fill="#070422" fillOpacity=".3" d={shade}/>
      {seed === 2 && <path fill={colour} d="M51 43V32h3v-6h2v-7h1v7h2v6h3v11Z" />}
    </svg>
    <svg className={s.lights} viewBox="0 0 160 84" preserveAspectRatio="none" shapeRendering="crispEdges">
      <path fill="#ffe7a8" d={amber}/>
      <path fill="#eea2f7" d={violet}/>
      {seed === 2 && <path fill="#fffce0" d="M56 19h1v1h-1zm-2 16h1v3h-1zm4 0h1v3h-1z"/>}
    </svg>
  </span>
}

const buildings = <>
  {district([[0,9,49],[8,12,36],[20,8,50],[28,13,43],[41,7,53],[46,12,48],[59,8,52],[68,9,45],[78,13,51],[92,12,59],[108,8,50],[117,9,39],[122,13,28],[138,8,54],[148,12,36]], '#443684', 1)}
  {district([[0,14,58],[12,9,47],[23,10,56],[35,6,49],[41,9,52],[49,15,40],[64,7,48],[70,6,54],[78,10,58],[88,10,63],[100,13,56],[112,8,45],[121,8,52],[131,10,39],[142,8,36],[150,13,58]], '#29256d', 2)}
  {district([[0,8,44],[8,14,63],[21,10,46],[31,12,56],[44,8,60],[52,9,55],[62,12,60],[74,7,64],[81,8,67],[97,14,63],[111,10,55],[121,10,60],[130,8,52],[138,15,59],[151,10,46]], '#151239', 3)}
</>

export default function WorkSkyline() {
  return <span className={s.skyline} style={{ '--glimmer': key.glimmer } as CSSProperties}>
    <span className={s.horizon}>
      <span className={s.moon}/>
      <svg viewBox="0 0 160 84" preserveAspectRatio="none" shapeRendering="crispEdges">
        <path fill="#d7d3ff" opacity=".35" d="M2 25h10v-2h9v1h2v1h8v1H2zm73 10h8v-2h13v-2h8v2h9v2h5v1H75zm53-19h6v-1h10v1h8v1h-24Z"/>
        <path fill="#fffce0" d="M14 17h1v1h-1zM49 12h1v1h-1zM39 29h1v1h-1zM78 22h1v1h-1zM124 13h1v1h-1zM143 26h1v1h-1zM65 27h1v1h-1zM24 12h1v1h-1zM88 9h1v1h-1Z"/>
        <path fill="#6a4d9a" d="M0 51h17v-3h6v-4h7v8h13v-8h4v6h10v-3h11v3h7v-9h4v8h7v-4h4v7h5v5h7v-3h4v-8h6v6h12v-9h4v-8h3v4h16v9h13v24H0Z"/>
      </svg>
      <span className={s.star}/><span className={s.star}/><span className={s.star}/>
      {buildings}
      <svg viewBox="0 0 160 84" preserveAspectRatio="none" shapeRendering="crispEdges">
        <path fill="#141134" d="M0 71h160v13H0Z"/>
        <path fill="#514396" d="M0 73h29v1H0zm32 0h40v1H32zm9 3h12v1H41zm31 2h10v1H72zm19-5h58v1H91zm31 4h20v1h-20zM4 79h9v1H4zm50 1h10v1H54z"/>
        <path fill="#fc98aa" d="M22 73h9v1h-9zm62 1h21v1H84zm9 2h9v1h-9zm47-3h9v1h-9zM46 74h7v1h-7z"/>
        <path fill="#ffe39c" d="M101 73h12v1h-12zm-3 2h7v1h-7zm6 2h5v1h-5zm-4 3h4v1h-4zM38 77h4v1h-4z"/>
      </svg>
    </span>
  </span>
}
