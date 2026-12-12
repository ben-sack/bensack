import { overlaps } from './document-geometry.mjs'

// Compact Work presentation: eligible Experience titles become support
// surfaces when the dividers are too short for the approved divider world.
// Production promotion approved 2026-12-12 (Architect perch, 0.375, no vertical
// title traversal). Set false to restore the earlier divider/suppression policy.
export const WORK_TYPOGRAPHY_PRODUCTION = true
export const workTypographyEnabled = (env = process.env.NODE_ENV, production = WORK_TYPOGRAPHY_PRODUCTION) => env !== 'production' || production

export const TYPOGRAPHY = Object.freeze({
  // Proposed compact scale (review candidate). 0.42 and 0.5 remain review options.
  scale: .375, scales: Object.freeze([.375, .42, .5]), dividerScale: .5,
  // Divider terrain needs this much measured Experience divider; returning to it
  // from typography needs `hysteresis` more, so resizing near the edge never flickers.
  dividerMinWidth: 160, hysteresis: 32, minHeight: 400,
  minLineWidth: 48,
  // CSS px between the hidden climb body and the last glyph (review tuning).
  perchInset: 1,
  // CSS px added to the measured x-height contact line (review tuning).
  contactOffset: 0,
  // Atlas px above the soles (feet, shins and knees: ~42% of the 113-row
  // standing figure) that may touch the departure/landing glyphs.
  legBand: 48,
  // REVIEW CANDIDATE ONLY (never used by autonomy): atlas px of the departed
  // line's final glyph the body may pass, with no clearance, while stepping off.
  stepOffMargin: 20,
  // Vertical title routes are considered between these document distances.
  stepMin: 20, stepMax: 160, routeSeconds: 3,
})

// Geometry-driven terrain choice. `dividerWidth` is the first Experience
// divider's layout width (unaffected by its scale-in transform).
export function selectTerrain({height, dividerWidth = 0, typography = 0, current = null, force = null}) {
  if (!(height >= TYPOGRAPHY.minHeight)) return {terrain:'none', reason:'viewport shorter than 400px'}
  if (force === 'divider') return {terrain:'divider', reason:'forced divider terrain (review)'}
  if (force === 'typography') return typography ? {terrain:'typography', reason:'forced typography terrain (review)'} : {terrain:'none', reason:'no settled title typography'}
  const need = TYPOGRAPHY.dividerMinWidth + (current === 'typography' ? TYPOGRAPHY.hysteresis : 0)
  if (dividerWidth >= need) return {terrain:'divider', reason:`Experience divider ${Math.round(dividerWidth)}px ≥ ${need}px`}
  if (typography) return {terrain:'typography', reason:`Experience divider ${Math.round(dividerWidth)}px < ${need}px`}
  return {terrain:'none', reason:'dividers too short and no settled title typography'}
}

// Exact alpha extents in atlas pixels relative to the frame anchor. Transparent
// atlas padding never counts as occupied. `below` is the extent under the anchor row.
export class ExactExtents {
  constructor() { this.cache = new Map(); this.canvas = null }
  get(key, images, f) {
    if (this.cache.has(key)) return this.cache.get(key)
    const canvas = this.canvas ??= document.createElement('canvas')
    if (canvas.width < f.w || canvas.height < f.h) { canvas.width = f.w; canvas.height = f.h }
    const g = canvas.getContext('2d', {willReadFrequently: true})
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity, bl = Infinity, br = -Infinity
    const slabs = new Map()
    for (const image of images) {
      if (!image?.naturalWidth) continue
      g.clearRect(0, 0, f.w, f.h); g.drawImage(image, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h)
      const d = g.getImageData(0, 0, f.w, f.h).data
      for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) if (d[(y * f.w + x) * 4 + 3] > 12) {
        if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y
        if (y >= f.anchor.y) { if (x < bl) bl = x; if (x > br) br = x }
        // Occupied profile in SLAB-row bands: the torso is judged by its own pixels.
        const k = Math.floor((y - f.anchor.y) / SLAB), s = slabs.get(k)
        if (!s) slabs.set(k, {l:x, r:x, t:y, b:y}); else { if (x < s.l) s.l = x; if (x > s.r) s.r = x; if (y < s.t) s.t = y; if (y > s.b) s.b = y }
      }
    }
    const e = r < l ? null : {l:l - f.anchor.x, r:r + 1 - f.anchor.x, t:t - f.anchor.y, b:b + 1 - f.anchor.y,
      below:br < bl ? null : {l:bl - f.anchor.x, r:br + 1 - f.anchor.x},
      slabs:[...slabs.values()].map(s => ({l:s.l - f.anchor.x, r:s.r + 1 - f.anchor.x, t:s.t - f.anchor.y, b:s.b + 1 - f.anchor.y})).sort((a, c) => a.t - c.t)}
    this.cache.set(key, e); return e
  }
  releaseBackingStore() { if (this.canvas) this.canvas.width = this.canvas.height = 0; this.canvas = null }
  dispose() { this.cache.clear(); this.releaseBackingStore() }
}

const SLAB = 8
// Root-relative CSS box of exact extents. facing 0 means both facings.
export function extentBox(e, scale, {facing = 0, offsetY = 0, pad = 1} = {}) {
  const right = [e.l * scale, e.r * scale], left = [-e.r * scale, -e.l * scale]
  const [x0, x1] = facing > 0 ? right : facing < 0 ? left : [Math.min(right[0], left[0]), Math.max(right[1], left[1])]
  return {x:x0 - pad, y:(e.t + offsetY) * scale - pad, w:x1 - x0 + 2 * pad, h:(e.b - e.t) * scale + 2 * pad}
}
// The occupied profile of one facing: a box per 8-atlas-row slab.
export const extentParts = (e, scale, options = {}) => (e.slabs?.length ? e.slabs : [e]).map(s => extentBox(s, scale, options))
const unionBox = boxes => {
  const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y))
  return {x, y, w:Math.max(...boxes.map(b => b.x + b.w)) - x, h:Math.max(...boxes.map(b => b.y + b.h)) - y}
}

// Typography blockers carry the id of the title line they render. A pose may
// rest on its own support line: every typography pose keeps only feet, seat,
// dangling legs or gripping hands at or below the contact line.
export const supportBlockers = (blockers, ...ids) => blockers.filter(b => !b.surface || !ids.includes(b.surface))

// Route contact: departure/landing glyphs may only meet the lowest `band` px of
// the pose (feet and shins), never the torso or head. Everything else keeps the
// ordinary 5px clearance.
// `stepOff` ({id, edge, dir, margin}) lets the body pass in front of the
// departed line's final `margin` px while stepping off its end, never mid-word.
// `pose` is one box or an occupied profile (array of slab boxes).
export function routePoseClear(pose, blockers, bounds, contactIds = [], band = 0, stepOff = null) {
  // Slabs carry a 1px antialiasing pad at each end; a slab wholly inside the leg rows qualifies.
  const parts = Array.isArray(pose) ? pose : [pose], box = unionBox(parts), legTop = box.y + box.h - band - 2
  if (box.x < bounds.x + 3 || box.x + box.w > bounds.x + bounds.w - 3 || box.y < bounds.y + 3 || box.y + box.h > bounds.y + bounds.h - 3) return {ok:false, reason:'leaves the document bounds'}
  for (const b of blockers) {
    if (!overlaps(box, b, 5)) continue
    for (const p of parts) {
      if (!overlaps(p, b, 5)) continue
      // The whole occupied slab must lie in the feet/shins/knees band.
      if (b.surface && contactIds.includes(b.surface) && p.y >= legTop - 1e-9) continue
      if (stepOff && b.surface === stepOff.id) {
        const left = Math.max(p.x, b.x), right = Math.min(p.x + p.w, b.x + b.w)
        if (right <= left || (stepOff.dir > 0 ? left >= stepOff.edge - stepOff.margin : right <= stepOff.edge + stepOff.margin)) continue
      }
      return {ok:false, reason:b.surface ? `crosses title ${b.surface.split(':')[1]}` : 'crosses adjacent text or media', blocker:b, part:p, legTop, union:box}
    }
  }
  return {ok:true}
}

// The preferred perch right-aligns the hidden climb body with the end of the
// line's last word, so the body only ever disappears behind real letters.
export const perchX = (line, hidden, inset = TYPOGRAPHY.perchInset) => line.word.x + line.word.w - (hidden.x + hidden.w) - inset
export const hiddenWithinLetters = (line, hidden, x, tolerance = .5) => x + hidden.x >= line.x - tolerance && x + hidden.x + hidden.w <= line.x + line.w + tolerance

// Candidate contact positions on one title line, nearest to the preferred x
// first, constrained to the clear climb corridor and the lettering.
export function entranceCandidates(line, hidden, ranges, preferredX, step = 2) {
  const xs = []
  for (const [a, b] of ranges) for (let x = Math.min(b, preferredX); x >= a - 1e-9; x -= step) {
    if (hiddenWithinLetters(line, hidden, x)) xs.push(x)
    if (xs.length > 96) break
  }
  return [...new Set(xs)].sort((a, b) => Math.abs(a - preferredX) - Math.abs(b - preferredX))
}

// Analytic check for climbing up to a title above: the approved hang frames
// (grip0…) put the feet `hang` px below the hands. If that exceeds the row
// pitch, the climb would push the feet through the lower title.
export function upwardFeasibility({lower, upper, hang, stand, scale}) {
  const pitch = lower.y - upper.y
  if (hang > pitch - 1) return {ok:false, pitch, hang, reason:`approved hang frames put the feet ${(hang - pitch).toFixed(1)}px through the lower title (hang ${hang.toFixed(1)}px, rows ${pitch.toFixed(1)}px apart at ${scale}×)`}
  if (stand > pitch + 1) return {ok:false, pitch, hang, reason:`no approved standing reach: standing height ${stand.toFixed(1)}px exceeds ${pitch.toFixed(1)}px row pitch`}
  return {ok:false, pitch, hang, reason:'geometry permits a climb, but no approved jump-to-grip pose exists (review candidate only)'}
}

export const stepOffFor = (support, dir, scale) => ({id:support.id, dir, edge:dir > 0 ? support.x + support.w : support.x, margin:TYPOGRAPHY.stepOffMargin * scale})

// Trial the ORIGINAL physics at 1/120 s: walk off the end of `support` in
// `dir` and land on `target`. Each step checks the exact occupied pose.
// `poseBox(trial)` returns the trial's document-space box.
// Autonomy passes `stepOff:null` (strict); the review candidate passes stepOffFor().
export function certifyTitleStep({world, support, target, dir, poseBox, blockers, bounds, legBand, stepOff = null, seconds = TYPOGRAPHY.routeSeconds, landing = () => true}) {
  const trial = new world.constructor(world.m)
  Object.assign(trial, world, {history:[], lastEvents:[], platforms:[support, target], obstacles:[]})
  const path = []
  let landed = false
  for (let i = 0; i < seconds * 120; i++) {
    // Playback holds the direction until landing, then the native recovery runs.
    trial.tick(1 / 120, landed ? {} : {left:dir < 0, right:dir > 0, allowAutoGrab:false})
    const pose = poseBox(trial), box = Array.isArray(pose) ? unionBox(pose) : pose
    if (i % 6 === 0) path.push(box)
    const clear = routePoseClear(pose, blockers, bounds, [support.id, target.id], legBand, stepOff)
    if (!clear.ok) return {ok:false, reason:(landed ? 'landing recovery ' : '') + clear.reason, path, at:{x:trial.x, y:trial.y, state:trial.state, t:i / 120, box, blocker:clear.blocker, part:clear.part, legTop:clear.legTop, union:clear.union, frame:trial.clipName()}}
    if (!landed && trial.platform?.id === target.id) landed = true
    if (landed && trial.state === 'idle') {
      path.push(box)
      if (!landing(trial.x)) return {ok:false, reason:'landing spot cannot hold a seated pose', landingX:trial.x, path}
      return {ok:true, kind:'step', dir, target, landingX:trial.x, path, impulse:0}
    }
    if (trial.platform === null && trial.y > target.y + 2) return {ok:false, reason:'misses the lower title', path}
  }
  return {ok:false, reason:'does not reach the lower title in time', path}
}

// DOM measurement. Text blockers use the rendered glyph ink band (baseline ±
// the string's measured ink), not the taller line box, so a 5px clearance
// still protects every visible glyph while allowing poses between rows.
let metricsCanvas = null
function metric(font, text) {
  if (!metricsCanvas) {
    metricsCanvas = document.createElement('canvas')
    // measureText needs a context, not a pixel surface.
    metricsCanvas.width = metricsCanvas.height = 0
  }
  const g = metricsCanvas.getContext('2d')
  g.font = font
  const m = g.measureText(text)
  return {fa:m.fontBoundingBoxAscent, fd:m.fontBoundingBoxDescent, a:m.actualBoundingBoxAscent, d:m.actualBoundingBoxDescent}
}
const fontOf = style => `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
function baselineOf(rect, m) {
  const total = m.fa + m.fd
  return Number.isFinite(total) && total > 0 ? rect.top + m.fa * rect.height / total : rect.bottom
}
function settledElement(element, container) {
  for (let ancestor = element; ancestor && ancestor !== container; ancestor = ancestor.parentElement) {
    const style = getComputedStyle(ancestor)
    if (Number(style.opacity) < .999 || (ancestor !== element && style.transform !== 'none' && style.transform !== 'matrix(1, 0, 0, 1, 0, 0)')) return false
  }
  return true
}
export function firstDividerWidth(container) {
  const d = container.querySelector('[data-platform="work"]')
  return d ? d.offsetWidth : 0
}
export function measureTypography(container, {contactOffset = TYPOGRAPHY.contactOffset} = {}) {
  const origin = container.getBoundingClientRect()
  const relative = r => ({x:r.left - origin.left, y:r.top - origin.top, w:r.width, h:r.height})
  const blockers = [], platforms = [], unsettled = []
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
  let node
  while ((node = walker.nextNode())) {
    const parent = node.parentElement
    if (!node.textContent?.trim() || parent?.closest('[aria-hidden="true"],script,style')) continue
    const title = parent.closest('[data-world-surface="title"]')
    const style = getComputedStyle(parent), m = metric(fontOf(style), node.textContent.trim())
    const range = document.createRange(); range.selectNodeContents(node)
    const rects = [...range.getClientRects()].filter(r => r.width && r.height)
    for (const [line, r] of rects.entries()) {
      const box = relative(r)
      if (Number.isFinite(m.a) && Number.isFinite(m.d)) {
        const baseline = baselineOf(r, m) - origin.top
        box.y = baseline - m.a; box.h = m.a + m.d
      }
      if (title) box.surface = `title:${title.dataset.worldSurfaceId}:${line}`
      blockers.push(box)
    }
  }
  for (const element of container.querySelectorAll('img,video,canvas:not([data-document-world]),button,input,select,textarea')) {
    const r = element.getBoundingClientRect(); if (r.width && r.height) blockers.push(relative(r))
  }
  for (const element of container.querySelectorAll('[data-world-surface="title"]')) {
    const id = element.dataset.worldSurfaceId, text = element.textContent ?? ''
    // A scramble is still running until the exact title text is restored.
    if (text !== element.dataset.worldText || !settledElement(element, container)) { unsettled.push(id); continue }
    const textNode = [...element.childNodes].find(n => n.nodeType === 3)
    if (!textNode) continue
    const style = getComputedStyle(element), font = fontOf(style), x = metric(font, 'x'), whole = metric(font, text.trim())
    const range = document.createRange(); range.selectNodeContents(textNode)
    const rects = [...range.getClientRects()].filter(r => r.width && r.height)
    // Group character boxes by rendered line to find each line's last word.
    const chars = []
    for (let i = 0; i < textNode.length; i++) {
      const c = document.createRange(); c.setStart(textNode, i); c.setEnd(textNode, i + 1)
      const r = c.getBoundingClientRect(); chars.push({ch:textNode.data[i], left:r.left, right:r.right, top:r.top})
    }
    for (const [line, r] of rects.entries()) {
      if (r.width < TYPOGRAPHY.minLineWidth) continue
      const own = chars.filter(c => Math.abs(c.top - r.top) < r.height / 2 && !/\s/.test(c.ch))
      let end = own.length - 1, start = end
      while (start > 0 && own[start - 1].right >= own[start].left - .75) start--
      const word = own.length ? {x:own[start].left - origin.left, w:own[end].right - own[start].left} : {x:r.left - origin.left, w:r.width}
      const baseline = baselineOf(r, x) - origin.top
      const contact = baseline - (Number.isFinite(x.a) ? x.a : r.height * .36) + contactOffset
      platforms.push({id:`title:${id}:${line}`, surface:id, line, kind:'title', label:text.trim(), primary:element.dataset.worldPerch === 'primary',
        x:r.left - origin.left, y:contact, w:r.width, baseline, inkTop:baseline - (whole.a || 0), word, rect:relative(r)})
    }
  }
  return {platforms, blockers, unsettled, bounds:{x:0, y:0, w:origin.width, h:origin.height}}
}
