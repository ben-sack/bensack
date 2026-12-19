// Development-only Home comparisons. Each variant gets its own first visit
// so switching from ?cue=hint to ?cue=all still demonstrates the whole take.
const variants = ['car', 'label', 'hint', 'all']
const key = 'sack.dev.explore-cues.v1'
export function claimCue(mode, storage) {
  const bit = variants.indexOf(mode)
  if (bit < 0) return false
  try {
    const store = storage ?? window.localStorage
    const seen = Number(store.getItem(key)) & 15
    if (seen & (1 << bit)) return false
    store.setItem(key, String(seen | (1 << bit)))
    return true
  } catch {
    // If we can't remember, don't risk repeating an unsolicited hint.
    return false
  }
}

// Native eye-level drawings in the same units as the pickup. A narrower
// shoulder on phones keeps the actors readable without altering proportions.
export function parking(width, alpine) {
  const scale = Math.min(.5, width / 1000)
  const inset = Math.max(190 * scale + 8, width * .16)
  return { x: alpine ? inset : width - inset, scale }
}

// Distances along the car's forward axis. The camera pan carries the original
// anchor separately, so a pickup behind the bumper rolls backwards naturally.
export function parkedPickup(slot, stopX, direction, progress, scale) {
  const gap = direction * (slot.x - stopX)
  return { gap: gap * (1 - progress), distance: gap * progress,
    size: slot.scale + (scale - slot.scale) * progress, pitch: 0, heave: 0 }
}

async function loadCar(scene, signal) {
  const response = await fetch('/api/dev/explore-cue?scene=' + scene, { signal })
  if (!response.ok) throw Error('Parked 911 unavailable')
  const { size: [w,h], ground: [gx,gy], lamp: [dx,dy,lw,lh] } = JSON.parse(response.headers.get('X-Sprite'))
  const rgba = new Uint8ClampedArray(await response.arrayBuffer())
  signal.throwIfAborted()
  const frame = (pixels, width, height) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0)
    return canvas
  }
  const body = frame(rgba.subarray(0, w*h*4), w, h)
  const lights = frame(rgba.subarray(w*h*4), lw, lh)
  return {
    position: width => parking(width, scene === 'alpine'),
    pickup: parkedPickup,
    draw(g, x, y, scale, lamp = 0) {
      g.save()
      g.translate(x, y)
      g.scale(scale, scale)
      g.drawImage(body, -gx, -gy)
      if (lamp) {
        g.globalAlpha = lamp
        g.drawImage(lights, dx-gx, dy-gy)
      }
      g.restore()
    },
    dispose() { body.width = body.height = lights.width = lights.height = 0 },
  }
}

const ramp = t => Math.min(1, Math.max(0, t))
const ease = t => ramp(t) ** 2 * (3 - 2*ramp(t))

// One low pool of passing light. The centre follows the road, not the actor.
function sweep(ctx, view, from, age) {
  const t = age / 1.85
  if (t <= 0 || t >= 1) return
  ctx.save()
  ctx.translate(view.width * (.5 + from * (.72 - 1.44 * ease(t))) - view.x, 465)
  ctx.scale(view.width * .38, 75)
  const beam = ctx.createRadialGradient(0,0,0, 0,0,1)
  beam.addColorStop(0, 'rgba(255,229,156,.42)')
  beam.addColorStop(.44, 'rgba(255,223,149,.23)')
  beam.addColorStop(1, 'rgba(255,220,134,0)')
  ctx.fillStyle = beam
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}

// A short flat-six idle on Home's already authorised Howler output. Never
// create an AudioContext, unlock playback or fetch an Explore recording.
function rumble({ ctx, masterGain }) {
  if (ctx?.state !== 'running' || !masterGain) return
  const gain = ctx.createGain(), now = ctx.currentTime
  gain.connect(masterGain)
  gain.gain.setValueAtTime(0, now)
  gain.gain.linearRampToValueAtTime(.021, now + .42)
  gain.gain.linearRampToValueAtTime(0, now + 1.72)
  for (const order of [1, 2, 3.03]) {
    const tone = ctx.createOscillator()
    tone.frequency.setValueAtTime(44 * order, now)
    tone.frequency.linearRampToValueAtTime(57 * order, now + .65)
    tone.frequency.linearRampToValueAtTime(39 * order, now + 1.72)
    tone.connect(gain)
    tone.start(now)
    tone.stop(now + 1.73)
  }
  return () => gain.disconnect()
}

export function createCueReview({ mode, label, car, hint, status, redraw }) {
  const includes = name => mode === name || mode === 'all'
  let first, start, parked, requestedScene, abort, stopSound, disposed = false
  let quietAt, hintAt, from, listening, held = false
  let finished = !includes('hint')
  let time = 0, parkedAt, nextBlink, lastBox
  const dismiss = () => {
    finished = true
    hint.hidden = true
    stopSound?.()
    stopSound = null
    listening?.abort()
    listening = null
  }
  function gesture(event) {
    if (hint.contains(event.target)) return
    if (hintAt != null) { dismiss(); return }
    if (event.type === 'pointerdown') held = true
    if (event.type === 'pointerup' || event.type === 'pointercancel') held = false
    quietAt = time + 2
  }
  function listen() {
    listening = new AbortController()
    for (const type of ['pointerdown','pointerup','pointercancel','keydown','wheel'])
      document.addEventListener(type, gesture, { capture: true, passive: true, signal: listening.signal })
  }
  function clearCar() {
    abort?.abort()
    parked?.dispose()
    parked = requestedScene = lastBox = null
    car.hidden = true
  }
  function request(scene) {
    clearCar()
    requestedScene = scene
    abort = new AbortController()
    const { signal } = abort
    loadCar(scene, signal).then(frame => {
      if (signal.aborted) { frame.dispose(); return }
      parked = frame
      parkedAt = time
      nextBlink = parkedAt + 1.8
      redraw()
    }).catch(error => { if (!signal.aborted) console.warn(error) })
  }
  function paintCar({ ctx, view, scene, paused, exploring, changing, editing }) {
    if (changing || editing) { if (!car.hidden) car.hidden = true; return }
    if (!exploring && requestedScene !== scene) request(scene)
    if (!parked || requestedScene !== scene) return
    const { x, scale } = parked.position(view.width)
    const age = time - nextBlink
    const lamp = paused || exploring ? 0 : ease(age / .13) * (1 - ease((age - .32) / .32))
    if (age > .64) nextBlink = time + 12 + Math.random() * 13
    parked.draw(ctx, x-view.x, 490, scale, lamp)
    if (car.hidden !== exploring) car.hidden = exploring
    const width = scale * 350, height = Math.max(44, scale * 114)
    const box = [x, view.y, width, height].join()
    if (box !== lastBox) {
      Object.assign(car.style, { left: x + 'px', top: view.y + 490 + 'px', width: width + 'px', height: height + 'px' })
      lastBox = box
    }
    car.toggleAttribute('data-first', first && time - parkedAt < 6)
  }
  function paint(frame) {
    const { ctx, view, paused, visible, exploring, changing, editing, settled, interacting, dog } = frame
    if (disposed) return dog
    if (!visible) { suspend(); return dog }
    if (first == null) {
      first = claimCue(mode)
      start = time
      if (!first || paused) finished = true
      if (!finished) listen()
      if (includes('label')) label.setAttribute('data-cue-label', '')
    }
    if (includes('label')) {
      label.toggleAttribute('data-new', first && !exploring && time - start < 9)
      label.toggleAttribute('data-still', paused || exploring)
    }
    if (includes('car')) paintCar(frame)
    if (finished) return dog
    if (paused || exploring || changing || editing || interacting) {
      dismiss()
      return dog
    }
    if (!settled || held || status.current.blocked) {
      if (hintAt != null) dismiss()
      quietAt = time + .95
      return dog
    }
    quietAt ??= time + .95
    if (time < quietAt) return dog
    const canLook = !dog.moving && ['idle','wag','sit'].includes(dog.state)
    if (hintAt == null) {
      // The sound toggle can end the welcome with Andy still catching up.
      // Never turn a walking dog or leave a surprise pending indefinitely.
      if (!canLook) {
        if (time - quietAt > 9) dismiss()
        return dog
      }
      hintAt = time
      from = -dog.facing
      if (status.current.audio) stopSound = rumble(status.current.audio)
    }
    const age = time - hintAt
    if (age > 1.75 || !status.current.audio) { stopSound?.(); stopSound = null }
    const focus = hint === document.activeElement || hint.matches(':active')
    if (age >= 4.9 && !focus) { dismiss(); return dog }
    sweep(ctx, view, from, age)
    const opacity = focus ? 1 : ease((age - .38) / .64) * (1 - ease((age - 3.92) / .98))
    if (hint.hidden !== (opacity <= 0)) hint.hidden = opacity <= 0
    hint.style.opacity = String(opacity)
    // Use the native resting silhouette for a brief look. Leave all motion,
    // contacts, transitions and the simulation's actual facing untouched.
    if (age > .12 && age < 1.58 && canLook)
      return Object.assign(Object.create(dog), { facing: from })
    return dog
  }
  function suspend() {
    dismiss()
    car.hidden = true
    if (includes('label')) label.setAttribute('data-still', '')
    if (!parked) clearCar()
  }
  function dispose() {
    disposed = true
    dismiss()
    clearCar()
    for (const attr of ['data-cue-label','data-still','data-new']) label.removeAttribute(attr)
  }
  return { tick(dt) { time += dt }, paint, get parked() { return parked }, suspend, dispose }
}
