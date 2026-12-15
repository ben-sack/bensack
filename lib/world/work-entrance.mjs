import { at, overlaps, union, contains } from './document-geometry.mjs'

// Production promotion approved 2026-12-11. Set false to restore the shipped
// instant seat in production; development always keeps the entrance for review.
export const WORK_ENTRANCE_PRODUCTION = true
export const workEntranceEnabled = (env = process.env.NODE_ENV, production = WORK_ENTRANCE_PRODUCTION) => env !== 'production' || production

// Approved Graphite frames only. Durations follow the reviewed Home dock climb
// (grip .22, peek .55, pull .24, hoist .26, recover .32, endpoint .28) at Work's
// normal character scale. `clip` marks frames whose body continues below the
// divider; from climbStand onward no pixel is below the line, so removing the
// clip there is pixel-identical.
export const WORK_CLIMB = Object.freeze([
  ['hidden','grip0',.3,true],
  ['gripReveal','grip0',.25,true],
  ['grip','grip0',.22,true],
  ['peek','climbA',.55,true],
  ['pull','climbB',.24,true],
  ['hoist','climbC',.26,true],
  ['recover','climbD',.32,true],
  ['climbEndpoint','climbStand',.28,false],
  ['settle','stand',.2,false],
])
// grip0's knuckles occupy exactly six atlas rows above the platform anchor.
export const WORK_ENTRANCE = Object.freeze({revealRows:6,minWidth:96,viewportMargin:6,chromePad:8,stableMeasures:2,stableDelay:.25,maxStableAttempts:12})
export const WORK_SIT_DOWN = Object.freeze(['ledgeSitDown','ledgeDangle'])
export const clippedFrames = () => WORK_CLIMB.filter(c => c[3]).map(c => c[1])
export const openFrames = () => WORK_CLIMB.filter(c => !c[3]).map(c => c[1])
export const climbDuration = () => WORK_CLIMB.reduce((s, c) => s + c[2], 0)

// Visible portion of a root-relative envelope above the clip line (y=0).
export function clipAbove(box, limit = 0) {
  const bottom = Math.min(box.y + box.h, limit)
  return bottom > box.y ? {...box, h: bottom - box.y} : null
}
export function entranceEnvelope({clipped, open}) {
  return union([...clipped.map(b => clipAbove(b)).filter(Boolean), ...open])
}

// Pure admission. Coordinates are container-relative document CSS px; `view`
// projects them to the viewport. Every rejection has a readable reason.
// `surface:'title'` admits an Experience title line (compact typography terrain).
const SURFACES = {
  work:{kind:'work', noun:'divider', support:'an Experience divider', minWidth:WORK_ENTRANCE.minWidth},
  title:{kind:'title', noun:'title', support:'an Experience title', minWidth:48},
  // Craft arrival (approved 2026-12-15; see craft-entrance.mjs).
  craft:{kind:'craft', noun:'hairline', support:'a Craft collection hairline', minWidth:WORK_ENTRANCE.minWidth},
}
export function planWorkEntrance({platform, preferredX, ranges, box, view, chrome = [], surface = 'work'}) {
  const reject = reason => ({ok:false, reason}), s = SURFACES[surface]
  if (!platform) return reject(`no settled ${s.noun}`)
  if (platform.kind !== s.kind) return reject(`initial support is not ${s.support}`)
  if (!(platform.w >= s.minWidth)) return reject(`${s.noun} too narrow for the climb`)
  if (!box || !ranges?.length) return reject(`no clear climb corridor on this ${s.noun}`)
  let x = preferredX
  if (!contains(ranges, x)) {
    x = ranges.map(([a, b]) => Math.max(a, Math.min(b, preferredX))).sort((a, b) => Math.abs(a - preferredX) - Math.abs(b - preferredX))[0]
  }
  if (!Number.isFinite(x)) return reject(`no clear climb corridor on this ${s.noun}`)
  const screen = at(box, view.left + x, view.top + platform.y), m = WORK_ENTRANCE.viewportMargin
  if (screen.x < m || screen.y < m || screen.x + screen.w > view.width - m || screen.y + screen.h > view.height - m) return reject('climb would leave the viewport')
  if (chrome.some(r => overlaps(screen, r, WORK_ENTRANCE.chromePad))) return reject('climb would pass behind navigation')
  return {ok:true, x, y:platform.y, platform:{...platform}, box:at(box, x, platform.y), screen}
}

// One finite presentation owner stepped by Work's existing scheduler. It never
// moves the root: the canonical actor stays on the divider for the whole climb.
// `scale` may be a getter: compact typography uses a smaller actor scale, fixed
// before the climb starts and never changed while it runs.
export function createWorkEntrance({scale: scaleOption, beginSitDown, tickSitDown, release, onPhase = () => {}}) {
  const currentScale = () => typeof scaleOption === 'function' ? scaleOption() : scaleOption
  let phase = 'idle', age = 0, total = 0, plan = null, handoffs = 0, reason = '', starts = 0
  const history = []
  const active = () => phase !== 'idle' && phase !== 'autonomous'
  function set(next, t = total) {
    phase = next; age = 0; history.push({phase:next, t:Math.round(t * 1e4) / 1e4})
    if (history.length > 24) history.shift()
    onPhase(next)
  }
  function finish(why) {
    if (!active()) return false
    reason = why; handoffs++; set('autonomous'); release(why)
    return true
  }
  return {
    get phase() { return phase }, get active() { return active() }, get handoffs() { return handoffs },
    start(next) { finish('superseded'); plan = next; total = 0; reason = ''; starts++; history.length = 0; set(WORK_CLIMB[0][0]) },
    cancel: finish,
    tick(dt) {
      if (!active()) return false
      total += dt
      let remaining = dt
      while (remaining > 1e-10 && active()) {
        const i = WORK_CLIMB.findIndex(c => c[0] === phase)
        if (i < 0) { age += remaining; const step = remaining; remaining = 0; if (!tickSitDown(step)) finish('completed'); break }
        const duration = WORK_CLIMB[i][2], used = Math.min(remaining, Math.max(0, duration - age))
        age += used; remaining -= used
        if (age + 1e-9 < duration) break
        // Record the exact boundary, not the end of a coarse step.
        if (WORK_CLIMB[i + 1]) set(WORK_CLIMB[i + 1][0], total - remaining)
        else { set('sitDown', total - remaining); beginSitDown() }
      }
      return true
    },
    // Presentation for the current climb phase, or null for native rendering.
    pose() {
      const c = WORK_CLIMB.find(v => v[0] === phase)
      if (!c) return null
      const rows = WORK_ENTRANCE.revealRows, scale = currentScale()
      const offsetY = phase === 'hidden' ? rows * scale : phase === 'gripReveal' ? rows * scale * (1 - Math.min(1, age / c[2])) : 0
      return {frame:c[1], offsetY, clip:c[3]}
    },
    snapshot() {
      return {phase, age, total, reason, handoffs, starts, plan, history:history.slice(), pose:this.pose()}
    },
  }
}
