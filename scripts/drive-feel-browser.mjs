// Exercise the public Explore path with trusted CDP touches. Development
// additionally checks actual wheel/pedal travel and the separate City lab.
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { worldBrowser } from './world-browser-session.mjs'
import { screenshotDirectory } from './browser/chrome.mjs'

const base = process.argv[2] || 'http://127.0.0.1:3000'
const metal = process.argv.includes('--metal')
const production = process.argv.includes('--production')
const b = await worldBrowser({width:390,height:844,mobile:true,headed:metal,
  // Keep Chrome headless but omit the launcher's --disable-gpu for Metal captures.
  args:metal ? ['--headless=new','--enable-gpu','--use-angle=metal','--mute-audio']
    : ['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']})
const {command,evaluate,waitFor} = b
const api = 'document.querySelector("[data-explore] canvas")?.__animeCity'
const state = `${api}.inspect()`
const zone = "document.querySelector('[data-pad] [data-action=stick]')"
const label = `${zone}.querySelector('span:last-of-type').textContent`
const touch = (type,...touchPoints) => command('Input.dispatchTouchEvent',{type,touchPoints})
const centre = (r,id) => ({id,x:r.x+r.width/2,y:r.y+r.height/2})
async function shot(name) {
  if (!process.argv.includes('--captures')) return
  await sleep(400) // Let the native tap highlight on reset finish.
  await b.screenshot(screenshotDirectory(name+'.png'))
}
const box = selector => evaluate(`document.querySelector('${selector}').getBoundingClientRect().toJSON()`)
const tick = () => evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(1))))')
async function tap(button) {
  const rect = await evaluate(`${button}.getBoundingClientRect().toJSON()`)
  await touch('touchStart',centre(rect,1))
  await touch('touchEnd')
}
async function reset() {
  await tap("[...document.querySelectorAll('nav[data-mode=drive] button')].find(b=>b.textContent.trim()==='reset')")
  await waitFor(`${label}==='brake'`)
  await tick()
}
async function checkTouch(width,height) {
  await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true})
  await waitFor(`innerWidth===${width} && innerHeight===${height}`)
  await reset()
  const rects = await evaluate(`Object.fromEntries([...document.querySelectorAll('[data-pad] [data-action]')].map(e=>{
    const r=e.getBoundingClientRect(), top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
    return [e.dataset.action,{...r.toJSON(),hit:e.contains(top),touch:getComputedStyle(e).touchAction}]
  }))`)
  assert.deepEqual(Object.keys(rects),['stick','handbrake'])
  for (const [key,r] of Object.entries(rects)) {
    assert.ok(r.hit && r.touch==='none' && r.width>=44 && r.height>=44 && r.left>=0 && r.right<=width && r.bottom<=height,
      `${width}px ${key} ${JSON.stringify(r)}`)
  }
  assert.ok(rects.stick.right<width/2 && rects.handbrake.left>width/2)
  assert.equal(await evaluate("document.querySelectorAll('[data-pad] button').length"),1)
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-explore]')).userSelect"),'none')
  if (width!==820) await shot(`drive-${width}`)
  const stick = (dx=0,dy=0) => ({id:1,x:rects.stick.left+94+dx,y:rects.stick.bottom-92+dy})
  const drift = centre(rects.handbrake,2), before = await evaluate('scrollY')
  await touch('touchStart',stick())
  const ring = centre(await box('[data-action=stick] > div'),1)
  assert.ok(Math.hypot(ring.x-stick().x,ring.y-stick().y)<1,'floats to thumb')
  await touch('touchMove',stick(0,-22))
  await waitFor(`parseFloat(${zone}.style.getPropertyValue('--y'))===-22`)
  if (production && metal && width===390) {
    const intervals = await evaluate(`(async()=>{
      const times = []
      while (times.length<101) times.push(await new Promise(requestAnimationFrame))
      return times.slice(1).map((t,i)=>t-times[i])
    })()`)
    console.log('Driving at 390px', {frames:intervals.length,over20ms:intervals.filter(t=>t>20).length,
      maxMs:Math.max(...intervals).toFixed(1)})
  }
  if (!production) {
    await waitFor(`${state}.car.throttle>.35 && ${state}.car.throttle<.5 && ${state}.car.speed>.1`)
    assert.equal(await evaluate(`${state}.drive.steer`),0)
  }
  await touch('touchMove',stick(-28,-36))
  await waitFor(`parseFloat(${zone}.style.getPropertyValue('--x'))< -27`)
  if (!production) await waitFor(`${state}.drive.steer>.15 && ${state}.car.throttle>.6`)
  await touch('touchEnd')
  await waitFor(`!${zone}.hasAttribute('data-held') && !${zone}.style.getPropertyValue('--x')`)
  await touch('touchStart',stick(),drift)
  await touch('touchMove',stick(42,-30),drift)
  await waitFor(`document.querySelectorAll('[data-pad] [data-held]').length===2 && parseFloat(${zone}.style.getPropertyValue('--x'))>35`)
  if (!production) await waitFor(`${state}.drive.steer<-.18 && ${state}.drive.handbrake===1`)
  await touch('touchMove',stick(0,50),drift)
  if (!production) await waitFor(`${state}.drive.brake===1 && ${state}.car.throttle===0`)
  await waitFor(`${label}==='reverse'`)
  await touch('touchCancel')
  await waitFor(`!document.querySelector('[data-pad] [data-held]') && !${zone}.style.getPropertyValue('--y')`)
  if (!production) await waitFor(`${state}.drive.brake===0 && ${state}.drive.handbrake===0 && Math.abs(${state}.drive.steer)<.03`)
  assert.equal(await evaluate('scrollY'),before)
  assert.equal(await evaluate('String(getSelection())'),'')
  console.log(width,'passed')
}
async function checkCity() {
  await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5})
  await command('Emulation.setDeviceMetricsOverride',{width:820,height:1180,deviceScaleFactor:1,mobile:true})
  await command('Page.navigate',{url:base+'/craft/playground/city'})
  const city = "document.querySelector('[data-city=ready] canvas')?.__graphiteCity"
  await waitFor(`!!${city} && !!${zone}`,90000)
  await evaluate("document.querySelector('[data-city=ready]').scrollIntoView({block:'center',behavior:'instant'})")
  const origin = centre(await box('[data-action=stick]'),1)
  await touch('touchStart',origin)
  await touch('touchMove',{id:1,x:origin.x-20,y:origin.y-38})
  await waitFor(`${city}.car.speed>1 && ${city}.car.steer>.06 && ${city}.car.steer<.32`)
  await touch('touchEnd')
  await waitFor(`!document.querySelector('[data-action][data-held]') && Math.abs(${city}.car.steer)<.03`)
  console.log('Graphite City passed')
}
try {
  await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5})
  await command('Page.navigate',{url:base+'/'})
  await waitFor(`document.querySelector('canvas[data-phase]')?.dataset.phase && document.querySelector('canvas[data-phase]').dataset.phase!=='waitingForAssets'`,90000)
  const button = "[...document.querySelectorAll('button')].find(b=>b.textContent==='explore'&&!b.disabled)"
  await waitFor(`!!${button}`,90000)
  await tap(button)
  await waitFor("document.querySelector('[data-explore]')?.dataset.explore==='ready'",90000)
  const skip = "document.querySelector('[data-explore] [data-controls] button[title=skip]')"
  const take = "document.querySelector('nav [data-take]')"
  await waitFor(`!!${skip} || !!${take}`,60000)
  if (await evaluate(`!!${skip}`)) await tap(skip)
  await waitFor(`!!${take}`,60000)
  await tap(take)
  await waitFor(`${zone}?.offsetWidth>0`)
  assert.equal(await evaluate(`!!${api}`),!production)
  const renderer = await evaluate(`(()=>{const gl=document.querySelector('[data-explore] canvas').getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)})()`)
  console.log(renderer)
  if (metal) assert.match(renderer,/Apple M2/)
  await sleep(850) // Let the Home dock finish leaving before the first capture.
  for (const [width,height] of [[390,844],[844,390],[820,1180]]) await checkTouch(width,height)
  await command('Emulation.setTouchEmulationEnabled',{enabled:false})
  await command('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false})
  await waitFor(`${zone}.offsetWidth===0`)
  await reset()
  await shot('drive-desktop')
  console.log('Desktop passed')
  if (!production) await checkCity()
  assert.deepEqual(b.errors,[])
} finally {
  await b.close()
}
