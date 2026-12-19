import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { resume } from '../lib/data'
import { stops } from '../lib/anime-city/tour-content.mjs'
import { makeBrush } from '../lib/world/environment-transition.mjs'
import s from './WorkTimeline.module.css'

// The résumé lists promotions separately, newest first. The two 2025
// starts overlap, so keep NVIDIA's consulting dates just as the tour does.
function tenure(company: string) {
  const roles = resume.work.filter(job => job.company === company)
  return roles[roles.length - 1].start + '–' + roles[0].end
}

const nvidia = stops.find(stop => stop?.art === 'nvidia')!
const history = [
  { name: 'Progressive', dates: tenure('Progressive Insurance'), x: 56, y: 60 },
  { name: 'Disney Streaming', dates: tenure('Disney Streaming'), x: 106, y: 61 },
  { name: nvidia.title, dates: nvidia.date, x: 167, y: 65 },
  { name: 'Databricks', dates: tenure('Databricks'), x: 235, y: 58 },
]

// A small single-stroke alphabet for the four names. Vary the baseline
// by a fraction of a pixel and keep the dates in Home type.
const letters: Record<string, [number, string]> = {
  P: [9, 'M1 12 .8 1M0 1Q8-2 7 4Q6 7 1 7'],
  D: [10, 'M1 12 1 1M0 1C11-2 12 12 .6 12'],
  S: [9, 'M7 2C5-1 0 1 1 4C2 6 8 6 7 9C6 13 1 12 0 11'],
  N: [10, 'M1 12 .8 1Q5 7 8 12L8 .5'],
  V: [10, 'M0 1Q2 7 4 12L8 .5'],
  I: [6, 'M0 1H4M2 1V12M0 12H4'],
  A: [10, 'M0 12 4 1 8 12M2 8 7 8'],
  a: [8, 'M6 5C1 2-2 12 2 12Q5 12 6 6L6 12'],
  b: [8, 'M.7 0 1 12C0 4 6 2 6 7Q6 12 1 12'],
  c: [7, 'M5.4 5Q2 3 .7 8C0 12 2 13 5.5 11'],
  e: [8, 'M1 9Q7 8 5.7 5.5C4 3 0 6 1 10Q2 14 6 11'],
  g: [8, 'M6 5C1 2-2 12 2 12Q5 12 6 6L6 12Q6 18 0 15'],
  i: [4, 'M1 5 1 12M1 1.3 1 1.7'],
  k: [8, 'M1 0 1 12M6 4 1 9M3 8 6 12'],
  m: [12, 'M1 5 1 12C1 4 5 2 5.4 7V12C5 4 10 2 10 7V12'],
  n: [8, 'M1 5 1 12C1 5 6 1 6 7L6 12'],
  o: [8, 'M4 4.5C0 4 0 12 3 12C7 12 7 4 4 4.5'],
  r: [6, 'M1 5V12Q1 5 5 4.5'],
  s: [7, 'M5 5C2 3-1 7 2 8C8 10 4 13 .5 11.5'],
  t: [6, 'M2 2Q1 13 4 12M0 6 5 5'],
  v: [8, 'M0 5 3 12 6 4.5'],
  y: [8, 'M0 5 3 12M6 4Q2 17 0 16'],
  ' ': [5, ''],
}

function lettering(name: string) {
  let x = 0
  const glyphs = Array.from(name, (letter, i) => {
    const [width, d] = letters[letter]
    const at = x
    x += width + .25
    return <path key={i} transform={`translate(${at} ${Math.sin(i * 2) * .36})`} d={d} />
  })
  return <g transform={`translate(${76 - x / 2} 2) skewX(-7)`} fill="none" stroke="currentColor" strokeWidth="1.55"
    strokeLinecap="round" strokeLinejoin="round">{glyphs}</g>
}

const labels = history.map(({ name, dates, x, y }, i) => {
  const above = i % 2 === 0
  const style = { left: x / 3 + '%', top: y / 124 * 100 + '%', '--delay': 730 + 190 * i + 'ms' } as CSSProperties
  return <span key={name} style={style} className={`${s.stop} ${above ? s.above : s.below}`}>
    <svg className={s.pin} viewBox="0 0 20 20">
      <g id={`work-pin-${i}`} fill="none" stroke="currentColor">
        <path d="M10 6Q9 3 10 0m-1 0v5" strokeWidth=".85"/>
        <path d="M12 6C7 4 4 9 6 12S14 15 14 10Q14 6 9 6" strokeWidth="1.6" fill="#fffdf6"/>
        <path d="M13 7C8 2 3 10 7 13S17 9 12 7M9 10l2-1-2 2" opacity=".69"/>
      </g>
    </svg>
    <span className={s.cut}>
      <svg className={s.words} viewBox="0 0 150 38">
        <title>{name} {dates}</title>
        <g id={`work-name-${i}`}>
          {lettering(name)}
          <text textAnchor="middle" x="75" y="33" fontSize="12.5" fill="#5e584e">{dates}</text>
        </g>
      </svg>
    </span>
  </span>
})

function Pencil() {
  return <span className={s.hand}>
    <svg viewBox="0 0 94 24" className={s.lead}>
      <defs>
        <linearGradient id="work-ferrule" x2="0" y2="1">
          <stop stopColor="#66635c"/><stop offset=".35" stopColor="#faf8f2"/>
          <stop offset=".64" stopColor="#aca9a0"/><stop offset="1" stopColor="#34332f"/>
        </linearGradient>
        <radialGradient id="work-shadow">
          <stop stopColor="#473c32" stopOpacity=".42"/><stop offset="1" stopColor="#473c32" stopOpacity="0"/>
        </radialGradient>
      </defs>
      <g id="work-pencil">
        <ellipse fill="url(#work-shadow)" cx="44" cy="16" rx="44" ry="7"/>
        <path fill="#dedbd1" stroke="#6e685c" strokeWidth=".7" d="M4 12 21 6H87Q92 6 92 12T87 18H21Z"/>
        <path fill="#a39b89" d="M5 12 23 13 21 18Z"/>
        <path fill="#3e3c38" d="M4 12 10 9.8 11 14Z"/>
        <path fill="#373735" d="M21 6H76V18H21Q24 16 21 14Q25 12 21 10Q24 8 21 6"/>
        <path fill="#72716e" d="M21 10H76V14H21Q25 12 21 10"/>
        <path fill="#adaba6" d="M21 6 76 6 76 9.5 22 9Z"/>
        <path fill="#88837c" d="M84 6H87Q92 6 92 12T87 18H84Z"/>
        <path fill="url(#work-ferrule)" stroke="#47443f" strokeWidth=".6" d="M74 6h10v12H74zM76 6v12m6-12v12"/>
        <path stroke="#fcf9ed" strokeWidth=".7" opacity=".89" d="M25 9 74 9M86 8Q89 8 90 10M13 10l6-2M26 14H45"/>
        <path stroke="#272725" strokeWidth=".55" opacity=".8" d="M19 17 84 18M23 7l34 .2M12 13l7 2m-4-3h4M34 12l21-.5m-3 2h17M87 17q3 0 4-3"/>
        <path fill="none" stroke="#f0ebe0" strokeWidth=".79" d="M61 10v3m2-3v3m-2-1.5h2m2-1.5v3q4 0 1-1.5 2-1.5-1-1.5Z"/>
      </g>
    </svg>
  </span>
}

export default function WorkTimeline() {
  const paper = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    // Invert the coverage from Home's actual 64px grain tile once, then
    // let the browser tile it over the still and the moving graphite.
    const brush = makeBrush(() => document.createElement('canvas'))
    const g = brush.getContext('2d')
    g.globalCompositeOperation = 'source-out'
    g.fillStyle = '#503b1e'
    g.fillRect(0, 0, brush.width, brush.height)
    paper.current!.style.setProperty('--grain', `url(${brush.toDataURL()})`)
    brush.width = brush.height = 0
  }, [])
  return <span className={s.paper} ref={paper}>
    <span hidden id="work-dates">{history.map(stop => stop.name + ' ' + stop.dates).join(', ')}</span>
    <span className={s.page}>
      <span className={s.range}/>
      <span className={s.trail}>
        <svg viewBox="0 0 300 124" className={s.ink}>
          <g id="work-trail" fill="none" stroke="currentColor" strokeLinecap="round">
            <path strokeWidth="4" opacity=".13" d="M13 65Q52 57 86 59C140 61 148 72 205 62T278 55"/>
            <path strokeWidth="1.28" opacity=".88" d="M9 64Q30 62 55 60L82 59Q94 59 107 61C144 64 151 69 186 64S245 55 282 56"/>
            <path fill="currentColor" stroke="none" opacity=".83" d="m14 63 28-2 30-2-12 2-22 1zm67-4 19 .4 24 4-20-2-15-1zm33 2.6 40 3.8 24-.5-17 1.9-18-.8zm66 2.7 33-4.7 24-1-39 5zm51-6.6 33-2.1 12 .9-24 .2Z"/>
            <path strokeWidth=".69" opacity=".76" d="M6 66Q38 59 60 61L91 59M18 65L37 62M68 58L92 59Q106 60 146 66M134 65L168 67M165 65Q217 62 243 56L271 56M228 60L287 55M236 59L269 58"/>
          </g>
        </svg>
      </span>
      {labels}
      <Pencil />
      {/* A single composited impression lifts off the page on desktop.
          Reuse only the static strokes, never their moving wrappers. */}
      <svg className={s.impression} viewBox="0 0 300 124">
        <use href="#work-trail"/>
        {history.map(({ name, x, y }, i) =>
          <g key={name} transform={`translate(${x} ${y}) rotate(${i % 2 ? 1 : -2})`}>
            <use href={`#work-pin-${i}`} transform={i % 2 ? 'rotate(180)' : ''} x="-10" y="-10"/>
            <use href={`#work-name-${i}`} x="-75" y={i % 2 ? 14 : -54}/>
          </g>
        )}
        <use href="#work-pencil" transform="translate(285 50.84) rotate(212) translate(-4 -12)"/>
      </svg>
    </span>
  </span>
}
