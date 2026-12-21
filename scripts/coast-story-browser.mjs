// Run on production or development. Enter and navigate the tour through
// its public controls. Development also exposes precise clock assertions.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { screenshotDirectory } from './browser/chrome.mjs'
import { worldBrowser } from './world-browser-session.mjs'
import { EXPLORE_PRODUCTION } from '../lib/explore/gate.mjs'
import { highlights } from '../lib/anime-city/tour-content.mjs'

const base = process.argv[2] || 'http://127.0.0.1:3000'
const out = screenshotDirectory('story-' + new Date().toISOString().replace(/[:.]/g, '-'))
mkdirSync(out, { recursive: true })
const results = []
const tour = 'nav[data-mode="tour"]'
const resume = tour+' button[title="resume"]'
const pause = tour+' button[title="pause"]'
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

async function enter() {
  await command('Page.navigate', {url:base + '/'})
  const home = selector('canvas[data-world-audio-interaction]')
  await waitFor(`${home}?.dataset.phase && ${home}.dataset.phase!=='waitingForAssets'`,90000)
  const explore = `[...document.querySelectorAll('button')].find(b=>b.textContent==='explore')`
  if (!EXPLORE_PRODUCTION && !await evaluate(`!!${explore}`)) return false
  await waitFor(`!!${explore} && !${explore}.disabled`,60000)
  await evaluate(`window.edges=[]; addEventListener('anime-city:card', e=>edges.push(e.detail)); ${explore}.click()`)
  await waitFor("document.querySelector('[data-explore]')?.dataset.explore==='ready'",180000)
  await key('Escape',27)
  await waitFor(`!!${selector(pause)}`,60000)
  await press(pause,false)
  await waitFor(`!!${selector(resume)}`)
  return true
}

// Follow local links in the disposable browser. Only inspect attributes for
// third-party sites, so the check never depends on their availability.
async function visit(path) {
  const url = new URL(path,base).href
  const original = await evaluate('window.__worldBrowserDocument')
  await press('dialog:modal a[href="'+path+'"]',false)
  let tab
  for (let i=0; i<100 && !tab; i++) {
    await sleep(60)
    const {targetInfos} = await command('Target.getTargets',{},false)
    tab = targetInfos.find(t=>t.type==='page' && t.url===url)
  }
  assert.ok(tab,path+' opened a separate tab')
  assert.ok(!tab.canAccessOpener,path+' has no opener access')
  await command('Target.closeTarget',{targetId:tab.targetId},false)
  await command('Page.bringToFront')
  await waitFor(`document.visibilityState==='visible' && !!${selector(modal)}`)
  assert.equal(await evaluate('window.__worldBrowserDocument'),original)
}

async function capture(item, index, width, height) {
  const touch = width < 1000
  const save = width===1440 || width===390 || (width===320 && item.art==='databricks')
  const name = width+'x'+height+'-'+item.art
  await command('Emulation.setDeviceMetricsOverride', {width,height,deviceScaleFactor:1,mobile:touch})
  await command('Emulation.setTouchEmulationEnabled', {enabled:touch})
  const card = selector('aside[data-art="'+item.art+'"]')
  await waitFor(`!!${card}?.querySelector('button[aria-haspopup]')`)
  // A resize can delay the first frame of the card's entrance. Measure
  // after the scale and tilt settle, ignoring the continuous hover.
  await waitFor(`${card}?.getAnimations({subtree:true}).every(a =>
    a.effect.getTiming().iterations===Infinity || a.playState==='finished')`,5000)
  if (save) await b.screenshot(out+'/'+name+'-collapsed.png')
  const before = await evaluate(`({edges, ticket:history.state.__explore})`)
  assert.deepEqual(before.edges.at(-1), {open:true,art:item.art})
  assert.ok(await evaluate(`[...document.querySelectorAll('aside[data-art] button')].every(button=>{
    const r=button.getBoundingClientRect()
    return r.width>=42 && r.height>=42 && r.bottom<=innerHeight && r.right<=innerWidth && r.left>=0
  })`),name + ' floating controls fit')
  // Exercise both a playing hold and an already paused one at each stop.
  if (width===390 || width===1440) {
    await press(resume,touch)
    await waitFor(`!!${selector(pause)}`)
  }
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
  const time = await evaluate(`${api}?.inspect().time`)
  assert.ok(await evaluate(`!!${selector(resume)}`),name+' pauses the tour')
  await waitFor(`[...${selector(modal)}.querySelectorAll('img')].every(img=>img.complete && img.naturalWidth>0)`)
  await sleep(330)
  const detail = await evaluate(`(()=>{
    const dialog = ${selector(modal)}, card = dialog.querySelector('aside'), area = card.querySelector('[data-details]')
    const {width,height} = card.getBoundingClientRect()
    const minTarget = Math.min(...[...dialog.querySelectorAll('button,a')].map(n=>{
      const r=n.getBoundingClientRect();return Math.min(r.width,r.height)
    }))
    const last = area.querySelector('footer').previousElementSibling
    const linkGap = area.querySelector('footer').getBoundingClientRect().top - last.getBoundingClientRect().bottom
    return {width,height,minTarget,linkGap,overflow:area.scrollWidth-area.clientWidth,scroll:area.scrollHeight-area.clientHeight,
      focus:document.activeElement.getAttribute('aria-label'),roles:[...area.querySelectorAll('strong')].map(e=>e.textContent),
      highlights:[...area.querySelectorAll('li')].map(li=>li.textContent),
      links:[...area.querySelectorAll('a')].map(a=>({href:a.getAttribute('href'),target:a.target,rel:a.rel}))}
  })()`)
  if (save) await b.screenshot(out+'/'+name+'-expanded.png')
  if (headed) detail.frames = await evaluate('({count:gaps.length,max:Math.max(...gaps),over20:gaps.filter(g=>g>20).length})')
  results.push({name,...detail})
  console.log(name,JSON.stringify(detail))
  assert.equal(detail.focus,'Close Details')
  assert.ok(detail.minTarget>=42 && detail.overflow<=1)
  assert.equal(detail.scroll,0,name + ' details fit')
  if (width<=390 && item.art==='databricks') assert.ok(detail.linkGap<=48,name+' links stay with the role')
  assert.ok(detail.roles.includes(item.role))
  assert.ok(detail.highlights.length>0 && item.more.split(' · ').every(t=>detail.highlights.includes(t)))
  if (item.art==='databricks') assert.ok(detail.highlights.includes('Fortune 500 Manufacturers'))
  if (item.art==='streaming') assert.ok(detail.highlights.includes('Hulu on Disney+ Integration'))
  assert.equal(detail.links.length,2)
  assert.equal(detail.links[1].href,'/work')
  if (item.art==='departure') assert.equal(detail.links[0].href,item.link)
  else assert.match(detail.links[0].href,/^https:\/\//)
  for (const link of detail.links) {
    assert.equal(link.target,'_blank')
    assert.deepEqual(link.rel.split(/\s+/).sort(),['noopener','noreferrer'])
  }
  if (!touch) assert.ok(detail.width>348 && detail.width<width/2)
  else assert.deepEqual([detail.width,detail.height],[width,height])
  await key('Tab',9,true)
  assert.equal(await evaluate("document.activeElement.getAttribute('href')"),'/work')
  await key('Tab',9)
  assert.equal(await evaluate("document.activeElement.getAttribute('aria-label')"),'Close Details')
  if (!touch && item.art==='databricks') await visit('/work')
  if (!touch && item.art==='departure') await visit(item.link)
  if (index===0) await evaluate('history.back()')
  if (index===1) await key('Escape',27)
  if (index===2) await press('dialog:modal button',touch)
  await waitFor(`!${selector(modal)} && document.activeElement===${selector(floating)}`)
  await sleep(180)
  const after = await evaluate(`({edges,ticket:history.state.__explore})`)
  assert.deepEqual(after,before)
  assert.ok(await evaluate(`!!${selector(resume)} && !!${selector('aside[data-art="'+item.art+'"]')}`),name+' remains paused at this stop')
  if (time!==undefined) {
    const state = await evaluate(`(()=>{const {playing,framesScheduled,index,time}=${api}.inspect()
      return {playing,framesScheduled,index,time}})()`)
    assert.deepEqual(state,{playing:false,framesScheduled:false,index,time})
  }
}

async function check() {
  if (!await enter()) { console.log('Explore gate off'); return }
  for (const [index,item] of highlights.entries()) {
    await press(tour+' button[title="next"]',false)
    await waitFor(`!!${selector('aside[data-art="'+item.art+'"]')}`)
    for (const [width,height] of [[390,844],[320,568],[844,390],[1440,900]])
      await capture(item,index,width,height)
  }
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
}

try { await check() } finally {
  writeFileSync(out+'/metrics.json',JSON.stringify(results,null,2))
  await b.close()
  console.log(out)
}
