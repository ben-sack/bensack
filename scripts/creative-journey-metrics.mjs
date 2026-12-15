import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { worldBrowser } from './world-browser-session.mjs'

// Local Chromium observations, not production RUM. Same probes on both builds.
// Navigation readiness is a DOM/canvas milestone polled at 25 ms. Decode call
// counts are JS Image.decode admissions, not native decoded-surface reuse.
const base = process.argv[2], label = process.argv[3] || 'candidate'
const mobile = process.argv.includes('--mobile'), baseline = process.argv.includes('--baseline')
const out = join(process.env.WORLD_ARTIFACT_DIR || '.screenshots/world-preview', 'creative-journeys')
mkdirSync(out, { recursive: true })
const b = await worldBrowser({ width: mobile ? 390 : 1440, height: mobile ? 844 : 900, dpr: mobile ? 3 : 1, mobile })
const result = { base, label, mobile, baseline, journeys: [], galleries: [], contextual: [] }
const probe = `(()=>{
 const p=window.__j={raf:0,pending:new Set(),decodes:[],inactiveDraws:0,intervals:[],last:0};
 const r=requestAnimationFrame.bind(window),c=cancelAnimationFrame.bind(window);
 window.requestAnimationFrame=cb=>{let id=r(t=>{p.pending.delete(id);if(p.last&&t>p.last)p.intervals.push(t-p.last);p.last=t;cb(t)});p.raf++;p.pending.add(id);return id};
 window.cancelAnimationFrame=id=>{p.pending.delete(id);c(id)};
 const decode=HTMLImageElement.prototype.decode;HTMLImageElement.prototype.decode=function(){p.decodes.push(this.src);return decode.call(this)};
 const clear=CanvasRenderingContext2D.prototype.clearRect;CanvasRenderingContext2D.prototype.clearRect=function(...a){if(this.canvas.matches('[data-genart-canvas],[data-world-audio-interaction],[data-document-world],[data-motion-study]')&&(!this.canvas.isConnected||this.canvas.closest('[hidden]')))p.inactiveDraws++;return clear.apply(this,a)}
})()`
const homeInk = `(()=>{const c=document.querySelector('[data-retained-home="active"] canvas');if(c?.dataset.sceneryReady!=='true'||!c.width)return false;const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let ink=0;for(let y=.55;y<1;y+=.045)for(let x=.025;x<1;x+=.05){if(d[(Math.floor(y*c.height)*c.width+Math.floor(x*c.width))*4+3]>8)ink++}return ink>50})()`
const ready = path => path === '/' ? homeInk
  : path.endsWith('/world') ? `document.querySelector('[data-world-sandbox]')?.dataset.worldSandbox==='ready'`
  : path.endsWith('/motion') ? `document.querySelector('[data-motion-studio]')?.dataset.motionStudio==='playing'`
  : path.endsWith('/generative') || path === '/craft/curl-flow-i' ? `!!document.querySelector('[data-genart-canvas]')`
  : path === '/craft' || path === '/craft/studies' ? `!!document.querySelector('[data-craft-study] [data-genart-canvas]')`
  : `document.querySelectorAll('[data-playground-exhibit]').length===5`
const snapshot = () => b.evaluate(`(()=>{const canvases=[...document.querySelectorAll('canvas')];return {raf:__j.raf,pending:__j.pending.size,decodes:__j.decodes.length,uniqueDecodedURLs:new Set(__j.decodes).size,inactiveDraws:__j.inactiveDraws,backingBytes:canvases.reduce((n,c)=>n+c.width*c.height*4,0),canvases:canvases.length,animating:document.querySelectorAll('[data-genart="active"]').length,heapBytes:performance.memory?.usedJSHeapSize??null}})()`)
try {
  result.browser = await b.command('Browser.getVersion', {}, false)
  await b.command('Network.setCacheDisabled', { cacheDisabled: true })
  await b.command('Page.addScriptToEvaluateOnNewDocument', { source: probe })
  const journeys = [
    ['/', '/craft', '/craft/playground', '/craft/playground/world', '/'],
    ['/', '/craft/playground', '/craft/playground/motion', '/'],
    ['/craft', '/craft/playground/generative', '/craft/curl-flow-i', '/craft'],
  ]
  for (let sample = 0; sample < 3; sample++) for (const paths of journeys) {
    await b.command('Page.navigate', { url: base + paths[0] }); await b.waitFor(ready(paths[0]), 40000)
    await sleep(1200)
    const stages = []
    for (const path of paths.slice(1)) {
      const before = await snapshot()
      const start = await b.evaluate('performance.now()')
      await b.evaluate(`window.next.router.push(${JSON.stringify(path)})`)
      await b.waitFor(`location.pathname===${JSON.stringify(path)}&&(${ready(path)})`, 40000)
      const visibleMs = await b.evaluate('performance.now()') - start
      await sleep(1200)
      const after = await snapshot()
      stages.push({ path, visibleMs: Math.round(visibleMs), newDecodeCalls: after.decodes - before.decodes, ...after })
      assert.equal(after.inactiveDraws, 0, 'inactive routes never clear a canvas')
    }
    result.journeys.push({ sample, paths, stages })
  }
  for (const destination of ['landing', 'collection']) {
    const path = destination === 'landing' || baseline ? '/craft' : '/craft/studies'
    await b.command('Page.navigate', { url: base + path }); await b.waitFor(ready(path), 40000); await sleep(1200)
    const before = await snapshot()
    // A test-only frame monitor samples browser frame intervals even when no
    // artwork is visible. App callback counts alone would confuse suspension
    // gaps with slow scrolling.
    await b.evaluate(`window.__scrollProbe={frames:[],last:0,handle:0};(()=>{const p=__scrollProbe;function frame(t){if(p.last)p.frames.push(t-p.last);p.last=t;p.handle=requestAnimationFrame(frame)}p.handle=requestAnimationFrame(frame)})()`)
    const max = await b.evaluate('document.documentElement.scrollHeight-innerHeight')
    for (let i = 0; i <= 30; i++) { await b.evaluate(`scrollTo(0,${max * i / 30})`); await sleep(45) }
    const intervals = await b.evaluate('(cancelAnimationFrame(__scrollProbe.handle),__scrollProbe.frames.slice().sort((a,b)=>a-b))')
    const pct = p => intervals[Math.min(intervals.length - 1, Math.floor(intervals.length * p))] ?? null
    result.galleries.push({ destination, path, before, scroll: { p50: pct(.5), p95: pct(.95), max: pct(1) }, after: await snapshot() })
  }
  if (!baseline) for (let i = 0; i < 3; i++) {
    await b.command('Page.navigate', { url: base + '/craft/playground/motion' })
    await b.waitFor(ready('/craft/playground/motion'), 30000)
    const start = await b.evaluate('performance.now()')
    await b.evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent==='interactions').click()`)
    await b.waitFor(`document.querySelector('canvas')?.dataset.motionStudy==='petting-andy'`, 30000)
    const visibleMs = Math.round(await b.evaluate('performance.now()') - start)
    await sleep(1200)
    result.contextual.push({ visibleMs, ...await snapshot() })
  }
  console.log(JSON.stringify(result, null, 2))
} finally {
  writeFileSync(join(out, `${label}${mobile ? '-mobile' : ''}.json`), JSON.stringify(result, null, 2) + '\n')
  await b.close()
}
