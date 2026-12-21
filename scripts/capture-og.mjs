// With a production server, Chrome and FFmpeg:
//   node scripts/capture-og.mjs http://127.0.0.1:3000
// Review the PNGs in the printed directory, then copy the chosen one to public/og.png.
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
// fixed 100 ms steps up to each shutter time so even slow GPUs get the same shot.
function startTour() {
  const style = document.createElement('style')
  style.textContent = 'body * {visibility:hidden!important} [data-explore] canvas[tabindex] {visibility:visible!important;outline:none!important}'
  document.head.append(style)
  const request = window.requestAnimationFrame.bind(window)
  const start = performance.now()
  let last
  const clock = window.shutter = { frame: -1, stop: 0 }
  window.requestAnimationFrame = callback => request(now => {
    if (last !== now && clock.frame < clock.stop) clock.frame++
    last = now
    callback(start + clock.frame * 100)
  })
  document.querySelector('[data-controls] button[title=skip]').click()
}

// Canvas coordinates below are in 2x source pixels. Ben, Andy and the beach
// stay together. Only the open sky is shortened to fit the wide card.
async function compose(home, city, layout) {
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
  const graphite = layout === 'home'
  const split = layout === 'sunset'
  // Keep the name, characters and car inside the middle 630px for square unfurls.
  const [benX, feetY, scale, horizon] = graphite ? [761, 531, 1.5, 240]
    : split ? [563, 521, 1.012, 214] : [576, 522, 1.055, 240]
  crop(0, 700, 1280, 500, benX - 675 * scale, feetY - 356 * scale, scale)
  const haze = ctx.createLinearGradient(0, horizon, 0, horizon + 55)
  haze.addColorStop(0, '#fcfcfc')
  haze.addColorStop(1, '#fcfcfc00')
  ctx.fillStyle = haze
  ctx.fillRect(0, 0, 1200, 630)
  // Cloud and gull crops from the same still.
  if (split) {
    crop(860, 200, 210, 113, 8, 27, 1.23)
    crop(450, 200, 100, 80, 198, 121, 1.2)
  } else {
    crop(860, 200, 210, 113, 2, 28, 1.44)
    crop(160, 200, 175, 85, 924, 72, 1.4)
    crop(450, 200, 100, 80, 192, 159, 1.26)
    crop(990, 316, 100, 65, 896, 39, 1.15)
  }
  const [x, y, size] = graphite ? [597, 189, 121] : split ? [483, 153, 82] : [598, 137, 99]
  const font = '500 ' + size + 'px X'
  if (!(await document.fonts.load(font)).length) throw Error('Missing Home typeface')
  ctx.font = font
  ctx.letterSpacing = -size * .037 + 'px'
  ctx.wordSpacing = size * .037 + 'px'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#191a1b'
  ctx.fillText('ben sack.', x, y)

  if (city) {
    const overlay = canvas.cloneNode()
    const g = overlay.getContext('2d')
    const [carX, carY, zoom] = split ? [781, 527, .698] : [783, 481, .515]
    g.imageSmoothingQuality = 'high'
    g.drawImage(await decode(city), carX - 640 * zoom, carY - 900 * zoom, 1280 * zoom, 1200 * zoom)
    g.globalCompositeOperation = 'destination-in'
    if (split) {
      const fade = g.createLinearGradient(607, 446, 697, 470)
      fade.addColorStop(0, 'transparent')
      fade.addColorStop(1, 'black')
      g.fillStyle = fade
      g.fillRect(0, 0, 1200, 630)
    } else {
      g.arc(815, 370, 191, 0, Math.PI * 2)
      g.fill()
    }
    ctx.drawImage(overlay, 0, 0)
  }
  return canvas.toDataURL().split(',')[1]
}

function optimize(data, layout) {
  const png = execFileSync('ffmpeg', [
    '-v', 'error', '-i', 'pipe:0', '-filter_complex',
    '[0:v]split[a][b];[a]palettegen=reserve_transparent=0[p];[b][p]paletteuse=dither=sierra2_4a',
    '-frames:v', '1', '-compression_level', '9', '-c:v', 'png', '-f', 'image2pipe', 'pipe:1',
  ], { input: Buffer.from(data, 'base64') })
  assert.equal(png.readUInt32BE(16), 1200)
  assert.equal(png.readUInt32BE(20), 630)
  assert.ok(png.length < 300_000, layout + ' exceeds the card size budget')
  writeFileSync(join(out, layout + '.png'), png)
  console.log(layout, png.length, 'bytes')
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
  async function render(layout, city = null) {
    const args = JSON.stringify([home, city, layout])
    optimize(await evaluate('(' + compose + ')(...' + args + ')'), layout)
  }
  await render('home')
  await motion('no-preference')
  await evaluate('[...document.querySelectorAll("button")].find(b => b.textContent === "explore").click()')
  await waitFor('!!document.querySelector("[data-explore=ready] [data-controls] button[title=skip]")', 90000)
  await evaluate('(' + startTour + ')()')
  await waitFor('!!document.querySelector("[data-explore][data-city]")')
  for (const [layout, frame] of [['window', 130], ['sunset', 258]]) {
    await evaluate('shutter.stop = ' + frame)
    await waitFor('shutter.frame === shutter.stop', 45000)
    const { data } = await command('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(out, layout + '-source.png'), Buffer.from(data, 'base64'))
    await render(layout, data)
  }
} finally {
  await close()
}
