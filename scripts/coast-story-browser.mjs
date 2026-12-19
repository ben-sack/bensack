// Run against next dev. Capture the three real holds in Home's Explore stage.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { screenshotDirectory } from './browser/chrome.mjs'
import { worldBrowser } from './world-browser-session.mjs'
import { highlights } from '../lib/anime-city/tour-content.mjs'

const base = process.argv[2] || 'http://127.0.0.1:3000'
const out = screenshotDirectory('story-' + new Date().toISOString().replace(/[:.]/g, '-'))
mkdirSync(out, { recursive: true })
const results = []
const api = "document.querySelector('[data-explore] canvas')?.__animeCity"
const floating = 'aside[data-art] button[aria-haspopup]'
const modal = 'dialog:modal'
const selector = css => `document.querySelector(${JSON.stringify(css)})`
const headed = process.argv.includes('--headed')
const b = await worldBrowser({consoleErrors:true, headed,
  args:headed ? ['--mute-audio'] : ['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']})
const {command, evaluate, waitFor} = b

async function key(code, vk, shift = false) {
  for (const type of ['keyDown','keyUp'])
    await command('Input.dispatchKeyEvent', {type, code, key:code, windowsVirtualKeyCode:vk, modifiers:shift ? 8 : 0})
}

async function press(css, touch) {
  const {x,y,hit} = await evaluate(`(()=>{
    const button = ${selector(css)}, r = button.getBoundingClientRect(), x = r.x + r.width/2, y = r.y + r.height/2
    return {x,y,hit:button.contains(document.elementFromPoint(x,y))}
  })()`)
  assert.ok(hit, css + ' receives input')
  if (touch) {
    for (const type of ['touchStart','touchEnd'])
      await command('Input.dispatchTouchEvent', {type, touchPoints:type==='touchStart' ? [{x,y}] : []})
  } else {
    for (const type of ['mouseMoved','mousePressed','mouseReleased'])
      await command('Input.dispatchMouseEvent', {type, x,y, button:'left', clickCount:1})
  }
}

async function enter(query) {
  await command('Page.navigate', {url:base + '/' + query})
  await waitFor("!!document.querySelector('canvas[data-world-audio-interaction]')?.__worldPreview", 90000)
  await evaluate("document.querySelector('canvas[data-world-audio-interaction]').__worldPreview.skipEntrance?.()")
  const explore = `[...document.querySelectorAll('button')].find(b=>b.textContent==='explore' && !b.disabled)`
  await waitFor(`!!${explore}`, 60000)
  await evaluate(`window.edges=[]; addEventListener('anime-city:card', e=>edges.push(e.detail)); ${explore}.click()`)
  await waitFor(`!!${api} && document.querySelector('[data-explore]').dataset.explore==='ready'`,180000)
  await sleep(750)
  await evaluate(`${api}.command('tour')`)
}

async function capture(width, height, layout) {
  const touch = width < 1000
  await command('Emulation.setDeviceMetricsOverride', {width,height,deviceScaleFactor:1,mobile:touch})
  await command('Emulation.setTouchEmulationEnabled', {enabled:touch})
  await sleep(350)
  for (const [index, item] of highlights.entries()) {
    const name = [width+'x'+height,layout,item.art].join('-')
    await evaluate(`${api}.seekTour(${api}.inspect().legs[${index}].arrive + 1)`)
    await waitFor(`!!${selector('aside[data-art="'+item.art+'"] button[aria-haspopup]')}`)
    await sleep(460)
    await b.screenshot(out+'/'+name+'-collapsed.png')
    const before = await evaluate(`({edges, ticket:history.state.__explore})`)
    assert.deepEqual(before.edges.at(-1), {open:true,art:item.art})
    assert.ok(await evaluate(`[...document.querySelectorAll('aside[data-art] button')].every(button=>{
      const r=button.getBoundingClientRect()
      return r.width>=42 && r.height>=42 && r.bottom<=innerHeight && r.right<=innerWidth && r.left>=0
    })`),name + ' floating controls fit')
    // Start a live hold before pressing More Info, including an actual touch.
    await evaluate(`${api}.play(true)`)
    if (headed) await evaluate(`${selector(floating)}.addEventListener('click',()=>{
      window.gaps=[]
      let first, last
      function sample(now) {
        if (last) gaps.push(now-last)
        first ??= now
        last = now
        if (now-first<280) requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    },{once:true})`)
    await press(floating, touch)
    await waitFor(`!!${selector(modal)}`)
    const time = await evaluate(`${api}.inspect().time`)
    await waitFor(`[...${selector(modal)}.querySelectorAll('img')].every(img=>img.complete && img.naturalWidth>0)`)
    await sleep(330)
    const detail = await evaluate(`(()=>{
      const dialog = ${selector(modal)}, card = dialog.querySelector('aside'), area = card.querySelector('[data-details]')
      const {width,height} = card.getBoundingClientRect()
      const minTarget = Math.min(...[...dialog.querySelectorAll('button,a')].map(n=>{
        const r=n.getBoundingClientRect();return Math.min(r.width,r.height)
      }))
      return {width,height,minTarget,overflow:area.scrollWidth-area.clientWidth,scroll:area.scrollHeight-area.clientHeight,
        focus:document.activeElement.getAttribute('aria-label'),roles:[...area.querySelectorAll('strong')].map(e=>e.textContent),
        links:[...area.querySelectorAll('a')].map(a=>a.getAttribute('href'))}
    })()`)
    await b.screenshot(out+'/'+name+'-expanded.png')
    if (headed) detail.frames = await evaluate('({count:gaps.length,max:Math.max(...gaps),over20:gaps.filter(g=>g>20).length})')
    results.push({name,...detail})
    console.log(name,JSON.stringify(detail))
    assert.equal(detail.focus,'Close Details')
    assert.ok(detail.minTarget>=42 && detail.overflow<=1)
    assert.equal(detail.scroll,0,name + ' details fit')
    assert.ok(detail.roles.includes(item.role) && detail.links.includes('/work'))
    if (layout==='side') assert.ok(detail.width>348 && detail.width<width/2)
    else assert.deepEqual([detail.width,detail.height],[width,height])
    await key('Tab',9,true)
    assert.equal(await evaluate("document.activeElement.getAttribute('href')"),'/work')
    await key('Tab',9)
    assert.equal(await evaluate("document.activeElement.getAttribute('aria-label')"),'Close Details')
    if (index===0) await evaluate('history.back()')
    if (index===1) await key('Escape',27)
    if (index===2) await press('dialog:modal button',touch)
    await waitFor(`!${selector(modal)} && document.activeElement===${selector(floating)}`)
    await sleep(180)
    const after = await evaluate(`(()=>{const {playing,framesScheduled,index,time}=${api}.inspect()
      return {playing,framesScheduled,index,time,edges,ticket:history.state.__explore}})()`)
    assert.deepEqual(after,{...before,playing:false,framesScheduled:false,index,time})
  }
}

try {
  await enter('')
  await capture(390,844,'full')
  await capture(320,568,'full')
  await capture(844,390,'full')
  await capture(1440,900,'side')
  await enter('?card=full')
  await capture(1440,900,'full')
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await sleep(200)
  await press(floating,false)
  await waitFor(`!!${selector(modal)}`)
  assert.equal(await evaluate(`[...${selector(modal)}.getAnimations({subtree:true})].some(a =>
    a.effect.getKeyframes().some(k => k.transform && k.transform!=='none'))`),false,'no zoom in reduced motion')
  await key('Escape',27)
  await waitFor(`!${selector(modal)}`)
  await evaluate('history.back()')
  await waitFor("!document.querySelector('[data-explore]')")
  assert.deepEqual(b.errors.filter(e=>!/WebGL|GPU stall|KHR_parallel/.test(e)),[])
  assert.deepEqual(b.failures,[])
} finally {
  writeFileSync(out+'/metrics.json',JSON.stringify(results,null,2))
  await b.close()
  console.log(out)
}
