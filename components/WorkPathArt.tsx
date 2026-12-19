import type { CSSProperties } from 'react'
import key from './ExploreChip.module.css'
import s from './WorkPaths.module.css'

// Keep the moving pencil separate from the paper. All hatching is static.
export function Desk() {
  const page = { viewBox: '0 0 300 152', fill: 'none', stroke: 'currentColor', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  return <span aria-hidden="true" className={`${s.art} ${s.desk}`}>
    <svg {...page}>
      <defs>
        <pattern id="pencil-grain" width="4" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(24)">
          <path strokeWidth=".6" opacity=".54" d="M0 0v5m2-5 .5 5" />
        </pattern>
        <linearGradient id="cup-light">
          <stop stopColor="#dddcd9"/><stop offset=".31" stopColor="#fff"/><stop offset="1" stopColor="#dbdbdb"/>
        </linearGradient>
      </defs>
      <g opacity=".5" strokeWidth=".65">
        <path d="M13 107q27-3 102-6m-89 8 178-7m29-1 39-1M92 134q46-4 151-8M112 136l75-4m-34-19 140-6m-103 7 57-2M34 110l22-1m-17 3 124-5m-92 3-13 1m127 10 85-5m-58 5 28-1" />
        <path d="M225 83h51m-25 3 19-1M16 96l12-1m48-11 63-5" opacity=".5"/>
      </g>
      <path d="m77 100 31 33 144-22-19-13-124-8Z" stroke="none" fill="url(#pencil-grain)" opacity=".4" />
      <path d="M34 101q8-5 71-6l10 8-60 5z" fill="url(#pencil-grain)" opacity=".55" stroke="none" />
      <g strokeWidth=".85">
        <path d="m75 41 99-14 58 79-114 25Z" fill="#dededb"/>
        <path d="m73 42 103-15 54 77-112 24Z" fill="#fff"/>
        <path d="m71 42 102-18 55 78-111 25Z" fill="#f5f5f3"/>
        <path d="M75 38q39-6 99-19 17 27 54 81l-111 25Q98 86 75 38Z" fill="#fff" />
        <path d="m102 123 14 3 83-19m-47 17 42-9m-6-77 19 26" opacity=".5" strokeWidth=".5"/>
      </g>
      <g transform="matrix(1 -.207 .55 .94 89 46)">
        <g fill="currentColor" stroke="none">
          <path d="M0 0h31v3H0zM0 7h23v1H0zM57 2h22v1H57zm7 3h15v1H64z"/>
          <path d="M0 19h18v1.6H0zm0 23h12v1.5H0zm0 16h16v1.5H0z"/>
        </g>
        <path d="M0 14h80M0 37h80M0 53h80" strokeWidth=".45"/>
        <path strokeWidth="1.7" d="M25 20h25m-25 7h17m-17 16h27m-27 16h21"/>
        <path d="M25 23h47m-47 7h42m-43 2h34M25 46h49m-49 3h37m-37 14h48M0 23h11m-11 3h8m-8 20h9m-9 17h12" opacity=".55" strokeWidth=".65"/>
        <path d="M68 20h10m-9 7h10m-11 16h10m-10 16h10" strokeWidth=".7"/>
        <path d="M43 70q2-5 2-1l4-4-1 4 3-2q2 2 6-1l4 1m-16 4 19-2" strokeWidth=".6"/>
      </g>
      <path d="M133 34l-5-10q-2-7 3-7 2-1 4 2l10 17q2 6-2 7-4 2-7-4l-5-11q-1-3 2-4 2-1 4 4l5 9" strokeWidth="1.25" />
      <g strokeWidth="1.15">
        <path d="M40 73C19 62 27 95 45 94l1-5C31 92 23 69 41 78Z" fill="#fafafa" />
        <path d="M37 66q1 19 5 31c5 7 31 8 37-1l5-31" fill="url(#cup-light)"/>
        <ellipse cx="60.5" cy="66" rx="23.5" ry="8.2" fill="white"/>
        <ellipse cx="60.5" cy="66" rx="21" ry="6" strokeWidth=".65" />
        <path d="M41 68q17-9 39 0c-6 5-31 6-39 0Z" fill="#717171" />
        <path d="M48 67q8-3 15-1m3 0 3 1" stroke="white" strokeWidth=".65"/>
        <path d="m68 77 13-3-4 21q-2 4-12 5Z" stroke="none" fill="url(#pencil-grain)" opacity=".72"/>
        <path d="m42 78 3 15m22 7q5-3 7-7m-27 8c9 4 25 1 30-2" strokeWidth=".6"/>
      </g>
      <path d="M56 54C38 39 72 42 53 23m10 29c-9-7 5-11 0-17M48 45q-4-4 1-9" opacity=".57" strokeWidth=".82"/>
      <g strokeWidth=".85">
        <path d="M222 124q6-5 13 0c5 5-9 3-5-1s13 6 18-1m-27 5 6-1m24-4 3-2M94 128l5-2"/>
        <path d="M132 120q36 1 92-23l35-5-98 32Z" fill="url(#pencil-grain)" stroke="none" opacity=".45"/>
      </g>
    </svg>
    <svg {...page} className={s.pencil}>
      <g transform="rotate(-23 155 119)" strokeWidth="1">
        <path fill="#f8f7f4" d="M155 119l16-5h97q5 4 0 10h-97Z"/>
        <path fill="#717171" d="m155 119 6-2v4z"/>
        <path fill="#969698" d="m171 114 2 3-2 4 2 3h78v-10Z"/>
        <path stroke="#fff" d="M174 117h76" />
        <path d="M172 121h78m-74 2 74-1m0-8v10m3-10v10m3-10v10m2-10v10" />
        <path d="M260 114h8q5 5 0 10h-8Z" fill="#ccc" />
      </g>
    </svg>
  </span>
}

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

export function Skyline() {
  return <span className={`${s.art} ${s.skyline}`} aria-hidden="true" style={{ '--glimmer': key.glimmer } as CSSProperties}>
    <span className={s.horizon}>
      <span className={s.moon}/>
      <svg viewBox="0 0 160 84" preserveAspectRatio="none" shapeRendering="crispEdges">
        <path fill="#d7d3ff" opacity=".35" d="M2 25h10v-2h9v1h2v1h8v1H2zm73 10h8v-2h13v-2h8v2h9v2h5v1H75zm53-19h6v-1h10v1h8v1h-24Z"/>
        <path fill="#fffce0" d="M14 17h1v1h-1zM49 12h1v1h-1zM39 29h1v1h-1zM78 22h1v1h-1zM124 13h1v1h-1zM143 26h1v1h-1zM65 27h1v1h-1zM24 12h1v1h-1zM88 9h1v1h-1Z"/>
        <path fill="#6a4d9a" d="M0 51h17v-3h6v-4h7v8h13v-8h4v6h10v-3h11v3h7v-9h4v8h7v-4h4v7h5v5h7v-3h4v-8h6v6h12v-9h4v-8h3v4h16v9h13v24H0Z"/>
      </svg>
      <span className={s.star}/><span className={s.star}/><span className={s.star}/>
      {buildings}
      <svg className={s.water} viewBox="0 0 160 84" preserveAspectRatio="none" shapeRendering="crispEdges">
        <path fill="#141134" d="M0 71h160v13H0Z"/>
        <path fill="#514396" d="M0 73h29v1H0zm32 0h40v1H32zm9 3h12v1H41zm31 2h10v1H72zm19-5h58v1H91zm31 4h20v1h-20zM4 79h9v1H4zm50 1h10v1H54z"/>
        <path fill="#fc98aa" d="M22 73h9v1h-9zm62 1h21v1H84zm9 2h9v1h-9zm47-3h9v1h-9zM46 74h7v1h-7z"/>
        <path fill="#ffe39c" d="M101 73h12v1h-12zm-3 2h7v1h-7zm6 2h5v1h-5zm-4 3h4v1h-4zM38 77h4v1h-4z"/>
      </svg>
    </span>
  </span>
}
