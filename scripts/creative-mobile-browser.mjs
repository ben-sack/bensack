import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { worldBrowser } from './world-browser-session.mjs'

const base = process.argv[2] || 'http://127.0.0.1:3000'
const out = join(process.env.WORLD_ARTIFACT_DIR || '.screenshots/world-preview', 'creative-mobile')
mkdirSync(out, { recursive: true })
const b = await worldBrowser({ width: 390, height: 844, mobile: true, dpr: 3 })
const page = e => b.evaluate(e)
const result = { checks: [] }
const click = async text => assert.equal(await page(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)});b?.click();return !!b})()`), true, text)
const saved = `JSON.parse(sessionStorage.getItem('sack.playground.world.v1:sack.world-preview.scene.v1'))`
try {
  await b.command('Emulation.setTouchEmulationEnabled', { enabled: true })
  for (const [width, height] of [[390, 844], [844, 390], [320, 568]]) {
    await b.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 3, mobile: true })
    for (const path of ['/craft', '/craft/studies', '/craft/playground/motion']) {
      await b.command('Page.navigate', { url: base + path })
      await b.waitFor(`!!document.querySelector('canvas')`, 30000)
      await sleep(300)
      assert.ok(await page(`document.documentElement.scrollWidth<=innerWidth`), path + ' within viewport')
      await b.screenshot(join(out, `${path.split('/').at(-1)}-${width}.png`))
      if (path.endsWith('/motion')) {
        assert.ok(await page(`[...document.querySelectorAll('[role="group"] button')].every(b=>{const r=b.getBoundingClientRect();return r.width>=44&&r.height>=44})`),'motion choices have real touch targets')
        const groups = await page(`[...document.querySelectorAll('[role="group"]')].map(g=>{const b=[...g.querySelectorAll('button')].map(b=>b.getBoundingClientRect());return {top:Math.min(...b.map(r=>r.top)),bottom:Math.max(...b.map(r=>r.bottom))}})`)
        for (let i = 1; i < groups.length; i++) assert.ok(groups[i].top >= groups[i-1].bottom, 'touch control rows do not overlap')
        await click('interactions'); await sleep(900)
        await b.screenshot(join(out, `motion-pet-${width}.png`))
        await page('scrollTo(0,document.documentElement.scrollHeight)')
        await b.screenshot(join(out, `motion-controls-${width}.png`))
      }
    }
    await b.command('Page.navigate', { url: base + '/craft/playground/world' })
    await b.waitFor(`document.querySelector('[data-world-sandbox]')?.dataset.worldSandbox==='ready'`, 30000)
    await click('reset sandbox')
    await b.waitFor(`document.querySelector('[data-world-sandbox]')?.dataset.worldSandbox==='ready'`, 30000)
    assert.equal(await page(`getComputedStyle(document.querySelector('canvas')).touchAction`), 'pan-y pinch-zoom')
    await click('arrange the world')
    if (height < 520) await b.waitFor(`getComputedStyle(document.getElementById('footer')).pointerEvents==='none'&&document.getElementById('footer').inert===true`, 10000)
    assert.ok(await page(`[...document.querySelectorAll('[data-world-sandbox] button')].filter(b=>b.getBoundingClientRect().width>0).every(b=>b.getBoundingClientRect().height>=44)`),'sandbox touch controls stay reachable in portrait and landscape')
    await click('+ cloud'); await sleep(300)
    const before = await page(`${saved}.scenes.coastal.clouds.at(-1)`)
    const rect = await page(`(()=>{const r=document.querySelector('canvas').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`)
    const x = rect.x + rect.w * before.x / 900
    const y = rect.y + rect.h * .88 - 490 + before.y - before.h / 2
    const target = await page(`document.elementFromPoint(${x},${y})?.tagName`)
    if (target !== 'CANVAS') {
      // Existing panel/dock can cover the newly added cloud on short layouts.
      // Use a native keyboard move to put that selected object in clear space,
      // then exercise a trusted touch drag there.
      await page(`document.querySelector('canvas').focus()`)
      for (let i = 0; i < Math.ceil((x - 12) / 10); i++) {
        await b.command('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ArrowLeft', key: 'ArrowLeft', windowsVirtualKeyCode: 37, modifiers: 8 })
        await b.command('Input.dispatchKeyEvent', { type: 'keyUp', code: 'ArrowLeft', key: 'ArrowLeft', windowsVirtualKeyCode: 37, modifiers: 8 })
      }
    }
    const start = await page(`${saved}.scenes.coastal.clouds.at(-1)`)
    const sx = rect.x + rect.w * start.x / 900
    const sy = rect.y + rect.h * .88 - 490 + start.y - start.h / 2
    assert.equal(await page(`document.elementFromPoint(${sx},${sy})?.tagName`), 'CANVAS', 'a clear touch location')
    await b.command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sx, y: sy }] })
    for (let i = 1; i <= 6; i++) await b.command('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sx + i * 5, y: sy - i * 3 }] })
    await b.command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await sleep(200)
    const after = await page(`${saved}.scenes.coastal.clouds.at(-1)`)
    assert.notEqual(after.x, start.x, 'touch drag changes stored x')
    assert.notEqual(after.y, start.y, 'touch drag changes stored y')
    await b.screenshot(join(out, `sandbox-editing-${width}.png`))
    result.checks.push({ width, height, initialCloudTarget: target, before: start, after })
    await click('done arranging')
    await b.waitFor(`document.getElementById('footer').inert===false`)
    assert.equal(await page(`getComputedStyle(document.querySelector('canvas')).touchAction`), 'pan-y pinch-zoom')
  }
  console.log(JSON.stringify(result, null, 2))
} catch (e) {
  result.error = e.stack; await b.screenshot(join(out, 'failure.png')); console.error(e); process.exitCode = 1
} finally {
  writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n')
  await b.close()
}
