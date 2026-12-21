// With a production server, Chrome and FFmpeg:
//   node scripts/capture-og.mjs http://127.0.0.1:3000
// Review sunset.png in the printed directory before copying it to public/og.png.
// The live render can vary between GPUs. No browser controls ship with the site.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { screenshotDirectory } from './browser/chrome.mjs'
import { worldBrowser } from './world-browser-session.mjs'

const url = process.argv[2] || 'http://127.0.0.1:3000'
const out = process.env.WORLD_ARTIFACT_DIR || screenshotDirectory('og-' + Date.now())
mkdirSync(out, { recursive: true })
console.log(out)

// Run in the disposable tab. Keep the tour on its own scheduler, feeding it
// fixed 100 ms steps. At 26.1 s the sunlit patch has cleared the foreground
// and the 911 is still in front of the crosswalk.
function startTour(frame) {
  const style = document.createElement('style')
  style.textContent = 'body * {visibility:hidden!important} [data-explore] canvas[tabindex] {visibility:visible!important;outline:none!important}'
  document.head.append(style)
  const request = window.requestAnimationFrame.bind(window)
  const start = performance.now()
  let last
  window.shutter = -1
  window.requestAnimationFrame = callback => request(now => {
    if (last !== now && window.shutter < frame) window.shutter++
    last = now
    callback(start + window.shutter * 100)
  })
  document.querySelector('[data-controls] button[title=skip]').click()
}

// Canvas coordinates below are in 2x source pixels. Ben, Andy and the beach
// stay together. Only the open sky is shortened to fit the wide card.
async function compose(home, city) {
  async function decode(data) {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    if (image.width !== 1280 || image.height !== 1200) throw Error('Expected 2x captures')
    return image
  }
  const beach = await decode(home)
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 630
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#fcfcfc'
  ctx.fillRect(0, 0, 1200, 630)
  function crop(x, y, w, h, left, top, scale) {
    ctx.drawImage(beach, x, y, w, h, left, top, w * scale, h * scale)
  }
  // Keep Ben, Andy and the car in the central 630 px for square crops.
  const benX = 563, feetY = 521, scale = 1.012
  crop(0, 700, 1280, 500, benX - 675 * scale, feetY - 356 * scale, scale)
  const haze = ctx.createLinearGradient(0, 214, 0, 269)
  haze.addColorStop(0, '#fcfcfc')
  haze.addColorStop(1, '#fcfcfc00')
  ctx.fillStyle = haze
  ctx.fillRect(0, 0, 1200, 630)
  // Both clouds and the gull are from the same Home frame.
  crop(860, 200, 210, 113, 18, 23, 1.23)
  crop(160, 200, 175, 85, 406, 74, 1.14)
  crop(450, 200, 100, 80, 297, 108, 1.21)

  const overlay = canvas.cloneNode()
  const g = overlay.getContext('2d')
  const carX = 781, carY = 527, zoom = .698
  g.imageSmoothingQuality = 'high'
  g.drawImage(await decode(city), carX - 640 * zoom, carY - 900 * zoom, 1280 * zoom, 1200 * zoom)
  g.globalCompositeOperation = 'destination-in'
  const fade = g.createLinearGradient(607, 446, 697, 470)
  fade.addColorStop(0, 'transparent')
  fade.addColorStop(1, 'black')
  g.fillStyle = fade
  g.fillRect(0, 0, 1200, 630)
  ctx.drawImage(overlay, 0, 0)
  return canvas.toDataURL().split(',')[1]
}

function optimize(data) {
  const png = execFileSync('ffmpeg', [
    '-v', 'error', '-i', 'pipe:0', '-filter_complex',
    '[0:v]split[a][b];[a]palettegen=reserve_transparent=0[p];[b][p]paletteuse=dither=sierra2_4a',
    '-frames:v', '1', '-compression_level', '9', '-c:v', 'png', '-f', 'image2pipe', 'pipe:1',
  ], { input: Buffer.from(data, 'base64') })
  assert.equal(png.readUInt32BE(16), 1200)
  assert.equal(png.readUInt32BE(20), 630)
  assert.ok(png.length < 300_000, 'Sunset exceeds the card size budget')
  writeFileSync(join(out, 'sunset.png'), png)
  console.log('sunset.png', png.length, 'bytes')
}

// Use headless Chrome with GPU rendering for Explore's WebGL canvas.
const { command, evaluate, waitFor, close } = await worldBrowser({
  width: 640, height: 600, dpr: 2, headed: true, args: ['--headless=new', '--enable-gpu', '--mute-audio'],
})
try {
  const motion = value => command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] })
  await motion('reduce')
  await command('Page.addScriptToEvaluateOnNewDocument', { source: "sessionStorage.setItem('sack.world-preview.intro.v1','1')" })
  await command('Page.navigate', { url })
  const canvas = 'document.querySelector("canvas[data-world-audio-interaction]")'
  await waitFor(canvas + '?.dataset.phase === "autonomous" && !!document.querySelector("[data-car-audio-interaction]")', 45000)
  const home = await evaluate(canvas + ".toDataURL().split(',')[1]")
  writeFileSync(join(out, 'beach-source.png'), Buffer.from(home, 'base64'))
  await motion('no-preference')
  await evaluate('[...document.querySelectorAll("button")].find(b => b.textContent === "explore").click()')
  await waitFor('!!document.querySelector("[data-explore=ready] [data-controls] button[title=skip]")', 90000)
  const frame = 261
  await evaluate('(' + startTour + ')(' + frame + ')')
  await waitFor(`window.shutter === ${frame} && !!document.querySelector("[data-explore][data-city]")`, 45000)
  const { data: city } = await command('Page.captureScreenshot', { format: 'png' })
  writeFileSync(join(out, 'sunset-source.png'), Buffer.from(city, 'base64'))
  optimize(await evaluate('(' + compose + ')(...' + JSON.stringify([home, city]) + ')'))
} finally {
  await close()
}
