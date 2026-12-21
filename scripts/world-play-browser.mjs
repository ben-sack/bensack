// World play on Home, production build (no development API):
//   node scripts/world-play-browser.mjs <base>
// - desktop: a mouse drag on a cloud moves it and the drop is saved;
// - phone (touch): a touch on scenery drags it after a few pixels, exactly
//   like the mouse (no press-and-hold); its touchstart takes no default action
//   (iOS: no selection, callout, loupe or pan), a touch on empty areas does;
//   a still tap is an ordinary tap; no Home text is ever selected; the mark
//   shows after a move;
// - scroll: whether Home can scroll at each phone size, and where it can
//   (short landscape), a swipe scrolls from empty areas but never from scenery.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { worldBrowser } from './world-browser-session.mjs'
import { screenshotDirectory } from './browser/chrome.mjs'

const base = process.argv[2] || 'http://127.0.0.1:3000'
const results = []
const KEY = 'sack.world-preview.scene.v1'
const canvas = `document.querySelector('canvas[data-world-audio-interaction]')`
const savedClouds = `(()=>{const d=JSON.parse(localStorage.getItem('${KEY}')||'null');return d?d.scenes[d.settings.scene].clouds.map(c=>[Math.round(c.x),Math.round(c.y)]):null})()`
// Approved coastal clouds (coastal.mjs) in screen space; the live drift is slow.
// Play keeps a cloud's top at least 6 px inside the viewport (runtime skyTop).
const cloudAt = (width, height, [sx, sy, h]) => {
  const vy = height * .88 - 490, bottom = Math.max(sy, Math.min(245, h + 6 - vy))
  return { x: width / 2 + (sx - 450) * width / 900, y: vy + bottom - h / 2 }
}
const LARGE = [680, 116, 43]
// Records whether each touchstart on the stage was default-prevented.
const touchProbe = `(()=>{window.__touchStarts=[];document.addEventListener('touchstart',e=>__touchStarts.push(e.defaultPrevented),{passive:true})})()`

async function ready(b) {
  await b.command('Page.navigate', { url: base + '/' })
  await b.waitFor(`${canvas}?.dataset.sceneryReady==='true'&&!!document.querySelector('button[aria-label="edit scene"]')`, 60000)
  await sleep(600)
}

// Desktop: mouse drag.
{
  const b = await worldBrowser({ consoleErrors: true, width: 1440, height: 900 })
  try {
    await ready(b)
    const before = await b.evaluate(savedClouds), c = cloudAt(1440, 900, LARGE)
    const mouse = (type, x, y) => b.command('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 })
    await b.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y, buttons: 0 })
    assert.equal(await b.evaluate(`${canvas}.style.cursor`), 'grab', 'desktop: grab cursor over a cloud')
    await mouse('mousePressed', c.x, c.y)
    for (let i = 1; i <= 20; i++) { await mouse('mouseMoved', c.x - 12 * i, c.y + i); await sleep(16) }
    await mouse('mouseReleased', c.x - 240, c.y + 20); await sleep(500)
    const after = await b.evaluate(savedClouds)
    assert.ok(after[1][0] < before[1][0] - 100, `desktop: the dropped cloud is saved where it was left (${before[1]} → ${after[1]})`)
    assert.deepEqual(b.errors, []); assert.deepEqual(b.failures, [])
    results.push({ check: 'desktop mouse drag', before: before[1], after: after[1] })
  } finally { await b.close() }
}

// Phone: direct touch drag, taps and selection.
{
  const W = 390, H = 844, b = await worldBrowser({ consoleErrors: true, width: W, height: H, dpr: 2, mobile: true })
  try {
    await b.command('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
    await ready(b); await b.evaluate(touchProbe)
    const touch = (type, x, y) => b.command('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] })
    // A still tap on empty sky: an ordinary tap, default action kept.
    await touch('touchStart', W * .5, H * .62); await sleep(60); await touch('touchEnd')
    await sleep(300)
    // A long still touch on the copy: no text selection.
    const copy = await b.evaluate(`(()=>{const r=document.querySelector('p[class*="copy"]').getBoundingClientRect();return {x:r.left+40,y:r.top+12}})()`)
    await touch('touchStart', copy.x, copy.y); await sleep(900); await touch('touchEnd'); await sleep(200)
    assert.equal(await b.evaluate(`getSelection().toString()`), '', 'phone: no Home text is selected by a long touch')
    // Touch the large cloud and move straight away: it drags (no hold).
    const before = await b.evaluate(savedClouds), c = cloudAt(W, H, LARGE)
    await touch('touchStart', c.x, c.y)
    for (let i = 1; i <= 15; i++) { await touch('touchMove', c.x - 8 * i, c.y + 2 * i); await sleep(16) }
    await touch('touchEnd'); await sleep(500)
    const after = await b.evaluate(savedClouds), starts = await b.evaluate('__touchStarts')
    assert.deepEqual(starts.slice(0, 2), [false, false], 'phone: touches on empty sky and on text keep their default action')
    assert.equal(starts[2], true, 'phone: a touch on scenery takes no default action (no iOS selection, callout or pan)')
    assert.ok(after[1][0] < before[1][0] - 80, `phone: the touched cloud drags immediately and is saved (${before[1]} → ${after[1]})`)
    await b.waitFor(`!!document.querySelector('button[aria-controls="world-play-tools"]')?.parentElement.hasAttribute('data-shown')`, 10000)
    await b.screenshot(screenshotDirectory('world-play-phone.png'))
    assert.deepEqual(b.errors, []); assert.deepEqual(b.failures, [])
    results.push({ check: 'phone direct touch drag', before: before[1], after: after[1], touchStartsPrevented: starts })
  } finally { await b.close() }
}

// Scroll: can Home scroll at phone sizes (portrait, iOS toolbar showing, landscape)?
{
  const sizes = [[390, 844], [390, 664], [375, 667], [375, 553], [320, 568], [844, 390], [667, 375], [568, 320]]
  const b = await worldBrowser({ consoleErrors: true, width: 390, height: 844, dpr: 2, mobile: true })
  try {
    await b.command('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
    const scroll = {}
    for (const [w, h] of sizes) {
      await b.command('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true })
      await ready(b)
      scroll[w + 'x' + h] = await b.evaluate(`(()=>{const r=document.scrollingElement;return r.scrollHeight-r.clientHeight})()`)
    }
    for (const [size, extra] of Object.entries(scroll)) {
      const [w, h] = size.split('x').map(Number)
      if (h >= 400) assert.ok(extra <= 1, `${size}: Home does not scroll (${extra}px)`)
    }
    // Where it can scroll, a swipe from scenery never does; one from empty sky does.
    const scrollable = Object.entries(scroll).filter(([, extra]) => extra > 1).map(([size]) => size)
    const swipes = {}
    for (const size of scrollable.slice(0, 1)) {
      const [w, h] = size.split('x').map(Number)
      await b.command('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true })
      await ready(b)
      const swipe = async (x, y) => {
        await b.evaluate('scrollTo(0,0)'); await sleep(100)
        await b.command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 2 }] })
        for (let i = 1; i <= 10; i++) { await b.command('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 12 * i, id: 2 }] }); await sleep(16) }
        await b.command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(400)
        return b.evaluate('scrollY')
      }
      const c = cloudAt(w, h, LARGE)
      swipes[size] = { scenery: await swipe(c.x, c.y), empty: await swipe(w * .5, h * .5) }
      assert.equal(swipes[size].scenery, 0, `${size}: a swipe that starts on scenery never scrolls the page`)
      assert.ok(swipes[size].empty > 0, `${size}: a swipe from an empty area still scrolls`)
    }
    assert.deepEqual(b.errors, []); assert.deepEqual(b.failures, [])
    results.push({ check: 'scroll by size', scroll, swipes })
  } finally { await b.close() }
}

writeFileSync(screenshotDirectory('world-play.json'), JSON.stringify(results, null, 2))
console.log(JSON.stringify(results))
