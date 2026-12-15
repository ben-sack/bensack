import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { worldBrowser } from './world-browser-session.mjs'

// Public DOM/canvas controls only. Visibility is emulated with a configurable
// document.hidden getter + the native visibilitychange event, not a real OS tab.
const base = process.argv[2] || 'http://127.0.0.1:3000'
const out = join(process.env.WORLD_ARTIFACT_DIR || '.screenshots/world-preview', 'creative-refinement')
mkdirSync(out, { recursive: true })
const b = await worldBrowser({ width: 1440, height: 900 })
const result = { checks: [], stills: [], motion: {} }
const pass = name => { result.checks.push(name); console.log('ok -', name) }
const page = e => b.evaluate(e)
const go = async (path, ready) => { await b.command('Page.navigate', { url: base + path }); if (ready) await b.waitFor(ready, 45000) }
const push = async path => { await page(`window.next.router.push(${JSON.stringify(path)})`); await b.waitFor(`location.pathname===${JSON.stringify(path)}`, 20000) }
const click = async text => assert.equal(await page(`(()=>{const e=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)});if(!e)return false;e.click();return true})()`), true, 'button ' + text)
const capture = name => b.screenshot(join(out, name + '.png'))
const canvas = `document.querySelector('[data-motion-studio] canvas')`
const phase = `${canvas}?.dataset.motionPhase`
const hash = () => page(`${canvas}.toDataURL()`)
const key = async (code, key = code) => { for (const type of ['keyDown', 'keyUp']) await b.command('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: code === 'Enter' ? 13 : code === 'Space' ? 32 : 0,
  ...(type === 'keyDown' && code === 'Enter' ? { text: '\r' } : {}) }) }
const hidden = async value => page(`window.__hidden=${value};document.dispatchEvent(new Event('visibilitychange'))`)
await b.command('Page.addScriptToEvaluateOnNewDocument', { source: `window.__hidden=false;Object.defineProperty(document,'hidden',{get:()=>window.__hidden,configurable:true});window.__raf=0;const r=requestAnimationFrame.bind(window);window.requestAnimationFrame=cb=>{window.__raf++;return r(cb)};` })
try {
  await go('/craft/playground/motion', `${phase}==='idle'`)
  await click('interactions'); await b.waitFor(`${phase}==='pet'`, 20000)
  await sleep(500)
  await capture('petting-andy-contact')
  await click('pause'); const held = await hash(); await sleep(700)
  assert.equal(await hash(), held, 'native petting frame stays paused')
  await click('replay'); const initial = await hash()
  await click('play'); await sleep(1200); await click('pause'); await click('replay')
  assert.equal(await hash(), initial, 'replay restores identical initial canvas')
  await click('play'); await b.waitFor(`${phase}==='rest'`, 20000)
  pass('Ben & Andy: native pet contact, actual pause, identical replay, coherent rest')
  await click('across a low rock')
  const poses = new Set()
  for (let i = 0; i < 100; i++) {
    poses.add(await page(`document.querySelector('[data-frame-label]').textContent`))
    if (i % 10 === 0) await capture('low-rock-' + String(i).padStart(3, '0'))
    if (await page(`${phase}==='rest'`)) break
    await sleep(100)
  }
  assert.ok([...poses].some(p => p.includes('stepUp')), 'native ascent observed')
  assert.ok([...poses].some(p => p.includes('stepDown')), 'native descent observed')
  assert.equal(await page(phase), 'rest')
  result.motion.terrainFrames = [...poses]
  pass('certified low rock: native ascent, supported crossing and descent')
  await click('sequences')
  const phases = new Set()
  for (let i = 0; i < 380; i++) {
    phases.add(await page(phase))
    if (i % 10 === 0) await capture('afternoon-' + String(i / 10).padStart(2, '0'))
    if (i > 10 && await page(`${phase}==='rest'`)) break
    await sleep(100)
  }
  assert.ok(phases.has('sit') && phases.has('cadence') && phases.has('put-away') && phases.has('leave') && phases.has('rest'), [...phases].join(','))
  await capture('afternoon-final')
  result.motion.sequencePhases = [...phases]
  await click('a moment reading'); await b.waitFor(`${phase}==='cadence'`, 15000); await capture('reading')
  await hidden(true); const hiddenInk = await hash(); const raf = await page('__raf')
  await sleep(600); assert.equal(await hash(), hiddenInk); assert.equal(await page('__raf'), raf)
  await hidden(false)
  // Rapid category switching must release the previous study before resetting.
  for (const name of ['characters', 'interactions', 'sequences', 'characters']) await click(name)
  await b.waitFor(`${phase}==='idle'`, 20000)
  assert.equal(await page(`document.querySelectorAll('[data-motion-studio] canvas').length`), 1)
  await capture('motion-individual')
  pass('sequences: sit → seeded cadence → put-away → stand → walk; hidden clock and rapid switching')

  const welcomeClaim = await page(`sessionStorage.getItem('sack.world-preview.intro.v1')`)
  await go('/craft/playground/world', `document.querySelector('[data-world-sandbox]')?.dataset.worldSandbox==='ready'`)
  const home = await page('JSON.stringify(Object.fromEntries(Object.entries(localStorage)))')
  assert.equal(await page(`sessionStorage.getItem('sack.world-preview.intro.v1')`), welcomeClaim)
  await click('alpine')
  await b.waitFor(`document.querySelector('canvas')?.dataset.scene==='alpine'&&document.querySelector('canvas')?.dataset.destination===''`, 15000)
  await click('arrange the world')
  await click('+ grass'); await sleep(300)
  const otherScene = await page(`JSON.stringify(JSON.parse(sessionStorage.getItem('sack.playground.world.v1:sack.world-preview.scene.v1')).scenes.alpine)`)
  await click('open coast'); await b.waitFor(`document.querySelector('[data-world-sandbox]')?.dataset.worldSandbox==='ready'`, 20000)
  const saved = `JSON.parse(sessionStorage.getItem('sack.playground.world.v1:sack.world-preview.scene.v1'))`
  assert.equal(await page(`${saved}.scenes.coastal.rocks.length`), 0)
  assert.equal(await page(`JSON.stringify(${saved}.scenes.alpine)`), otherScene, 'other-scene edits survive composition application')
  await capture('sandbox-open-coast')
  await click('arrange the world'); await click('driftwood coast')
  await b.waitFor(`document.querySelector('[data-world-sandbox]')?.dataset.worldSandbox==='ready'`, 20000)
  assert.equal(await page(`${saved}.scenes.coastal.rocks.length`), 1)
  await click('arrange the world')
  await page(`document.querySelector('canvas').focus()`)
  await key('Enter')
  assert.equal(await page(`document.querySelector('[aria-label="selected scenery"]')?.hidden===false`), true)
  await capture('sandbox-editing')
  assert.equal(await page('JSON.stringify(Object.fromEntries(Object.entries(localStorage)))'), home)
  assert.equal(await page(`sessionStorage.getItem('sack.world-preview.intro.v1')`), welcomeClaim, 'presets/reset never consume the Home welcome')
  assert.equal(await page(`sessionStorage.getItem('sack.playground.world.hint.v1')`), 'seen')
  await click('done arranging'); await click('reset sandbox')
  await b.waitFor(`document.querySelector('[data-world-sandbox]')?.dataset.worldSandbox==='ready'`, 20000)
  assert.equal(await page(`${saved}.scenes.coastal.rocks.length`), 2)
  assert.equal(await page('JSON.stringify(Object.fromEntries(Object.entries(localStorage)))'), home)
  pass('sandbox: both bounded compositions, keyboard selection, reset, Home byte-identity')

  await b.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true })
  await b.command('Emulation.setTouchEmulationEnabled', { enabled: true })
  await go('/play', `document.querySelector('[data-arcade-phase]')?.dataset.arcadePhase==='launcher'`)
  await click('▸ buddy run')
  await b.waitFor(`document.querySelector('[data-arcade-phase]').dataset.arcadePhase==='menu'`, 10000)
  await key('Enter')
  await b.waitFor(`!!document.querySelector('button[aria-label="pause run"]')`, 10000)
  await b.waitFor(`document.getElementById('footer').inert===true`)
  const tapButton = async label => {
    const p = await page(`(()=>{const r=document.querySelector('button[aria-label="${label}"]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height}})()`)
    assert.ok(p.w >= 44 && p.h >= 44, label + ' touch target')
    await b.command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] })
    await b.command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await tapButton('pause run'); await b.waitFor(`document.querySelector('[data-arcade-phase]').dataset.arcadePhase==='paused'`)
  await b.waitFor(`document.getElementById('footer').inert===false`)
  await capture('buddy-run-paused-mobile')
  await hidden(true); await sleep(1200); await hidden(false); await sleep(300)
  assert.equal(await page(`document.querySelector('[data-arcade-phase]').dataset.arcadePhase`), 'paused')
  await tapButton('resume run'); await b.waitFor(`document.querySelector('[data-arcade-phase]').dataset.arcadePhase==='playing'`)
  await hidden(true); await hidden(false); await sleep(300)
  assert.equal(await page(`document.querySelector('[data-arcade-phase]').dataset.arcadePhase`), 'paused', 'hidden run stays paused after return')
  await key('KeyP', 'p'); await b.waitFor(`document.querySelector('[data-arcade-phase]').dataset.arcadePhase==='playing'`)
  await key('KeyP', 'p')
  await b.command('Page.bringToFront')
  await page(`document.querySelector('[aria-label="resume run"]').focus()`)
  await key('Enter')
  await b.waitFor(`document.querySelector('[data-arcade-phase]').dataset.arcadePhase==='playing'`)
  await page(`document.querySelector('[aria-label="pause run"]').focus()`)
  await key('Enter')
  await b.waitFor(`document.querySelector('[data-arcade-phase]').dataset.arcadePhase==='paused'`)
  await push('/craft/playground'); await sleep(1500)
  const away = await page('__raf'); await sleep(600); assert.equal(await page('__raf'), away, 'no game callbacks after exit')
  pass('Buddy Run: trusted touch pause/resume, hidden requires explicit resume, P preserved, exit cancels loop')

  await b.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  const studies = [
    'flow-field-i','flow-field-ii','flow-field-iii','charge-field-i','charge-field-ii','charge-field-iii',
    'curl-flow-i','curl-flow-ii','curl-flow-iii',
    'strange-attractor-i','strange-attractor-ii','strange-attractor-iii','strange-attractor-iv',
    'strange-attractor-v','strange-attractor-vi','strange-attractor-vii','strange-attractor-viii','strange-attractor-ix',
  ]
  for (const slug of studies) {
    const t = Date.now()
    await go('/craft/' + slug, `document.querySelector('[data-genart-canvas]')?.dataset.still==='ready'`)
    const readinessMs = Date.now() - t
    await capture('still-' + slug)
    const frame = await page(`document.querySelector('[data-genart-canvas]').toDataURL()`)
    const count = await page('__raf'); await sleep(150)
    assert.equal(await page('__raf'), count, slug + ' has no ongoing animation')
    assert.equal(await page(`document.querySelector('[data-genart-canvas]').toDataURL()`), frame)
    result.stills.push({ slug, readinessMs })
  }
  await click('play'); await sleep(500)
  assert.ok(await page(`document.querySelector('[data-genart]')?.dataset.genart==='active'`))
  await click('pause'); await sleep(200)
  const stillRaf = await page('__raf'); await sleep(500); assert.equal(await page('__raf'), stillRaf)
  await go('/craft/studies', `!!document.querySelector('[data-genart-canvas][data-still="ready"]')`)
  await capture('studies-reduced-desktop')
  await sleep(4000); const idle = await page('__raf'); await sleep(700); assert.equal(await page('__raf'), idle)
  pass('all 18 seeded developed stills; zero recurring frames; explicit play/pause; static full collection')
  assert.deepEqual(b.errors, []); assert.deepEqual(b.failures, [])
} catch (error) {
  result.error = error.stack; await capture('failure').catch(() => {}); console.error(error); process.exitCode = 1
} finally {
  writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n')
  await b.close()
}
