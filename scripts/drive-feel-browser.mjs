// Development Home. Exercise the actual two-thumb targets with trusted CDP touches.
import assert from 'node:assert/strict'
import { worldBrowser } from './world-browser-session.mjs'
import { screenshotDirectory } from './browser/chrome.mjs'

const base = process.argv[2] || 'http://127.0.0.1:3000'
const b = await worldBrowser({width:390,height:844,mobile:true,
  args:['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']})
const {command,evaluate,waitFor} = b
const api = 'document.querySelector("[data-explore] canvas")?.__animeCity'
const state = `${api}.inspect()`
const take = 'document.querySelector("nav [data-take]")'
const touch = (type,...touchPoints) => command('Input.dispatchTouchEvent',{type,touchPoints})
const centre = (r,id) => ({id,x:r.x+r.width/2,y:r.y+r.height/2})
const shot = name => process.argv.includes('--captures') && b.screenshot(screenshotDirectory(name+'.png'))
try {
  await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5})
  await command('Page.navigate',{url:base+'/'})
  await waitFor(`document.querySelector('canvas[data-phase]')?.dataset.phase && document.querySelector('canvas[data-phase]').dataset.phase!=='waitingForAssets'`,90000)
  const button = `[...document.querySelectorAll('button')].find(b=>b.textContent==='explore'&&!b.disabled)`
  await waitFor(`!!${button}`,90000)
  await evaluate(`${button}.click()`)
  await waitFor(`!!${api} && document.querySelector('[data-explore]')?.dataset.explore==='ready'`,90000)
  await evaluate(`${api}.seekTour(14)`)
  await waitFor(`!!${take}`)
  const tap = await evaluate(`${take}.getBoundingClientRect().toJSON()`)
  await touch('touchStart',centre(tap,1))
  await touch('touchEnd')
  await waitFor(`document.querySelector('[data-action="steer"]')?.offsetWidth>0`)
  for (const [width,height] of [[390,844],[844,390],[820,1180]]) {
    await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true})
    await evaluate(`${api}.command('reset')`)
    await waitFor(`innerWidth===${width} && innerHeight===${height}`)
    const rects = await evaluate(`Object.fromEntries([...document.querySelectorAll('[data-action]')].map(e=>{
      const r=e.getBoundingClientRect(), top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
      return [e.dataset.action,{...r.toJSON(),hit:e.contains(top),touch:getComputedStyle(e).touchAction}]
    }))`)
    for (const key of ['steer','gas','brake','handbrake']) {
      const r = rects[key]
      assert.ok(r.hit && r.touch==='none' && r.width>=44 && r.height>=44 && r.left>=0 && r.right<=width && r.bottom<=height,
        `${width}px ${key} ${JSON.stringify(r)}`)
    }
    if (width!==820) await shot('drive-'+width)
    const left = centre(rects.steer,1), gas = centre(rects.gas,2), brake = centre(rects.brake,2), drift = centre(rects.handbrake,2)
    const steer = dx => ({...left,x:left.x+dx})
    const before = await evaluate('scrollY')
    await touch('touchStart',left,gas)
    await waitFor(`${state}.car.throttle===1 && ${state}.car.speed>1`)
    assert.equal(await evaluate(`${state}.drive.steer`),0)
    await touch('touchMove',steer(-23),gas)
    await waitFor(`${state}.drive.steer>.045 && ${state}.drive.steer<.22`)
    await touch('touchMove',steer(-75),gas)
    await waitFor(`${state}.drive.steer>.24 && ${state}.car.throttle>0`)
    await touch('touchMove',steer(60),drift)
    await waitFor(`${state}.drive.steer<-.13 && ${state}.drive.handbrake===1 && ${state}.car.throttle===0`)
    await touch('touchMove',steer(60),brake)
    await waitFor(`${state}.drive.handbrake===0 && ${state}.drive.brake===1`)
    await touch('touchCancel')
    await waitFor(`${state}.drive.brake===0 && !document.querySelector('[data-action][data-held]')`)
    assert.equal(await evaluate('scrollY'),before)
    assert.equal(await evaluate('String(getSelection())'),'')
    assert.equal(await evaluate(`document.querySelector('[data-action="steer"]').valueAsNumber`),0)
  }
  await command('Emulation.setTouchEmulationEnabled',{enabled:false})
  await command('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false})
  await waitFor(`document.querySelector('[data-action="steer"]').offsetWidth===0`)
  await evaluate(`${api}.command('reset')`)
  await shot('drive-desktop')
  // The separate Graphite City lab shares the pad but owns its own input map.
  await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5})
  await command('Emulation.setDeviceMetricsOverride',{width:820,height:1180,deviceScaleFactor:1,mobile:true})
  await command('Page.navigate',{url:base+'/craft/playground/city'})
  const city = "document.querySelector('[data-city=ready] canvas')?.__graphiteCity"
  await waitFor(`!!${city} && !!document.querySelector('[data-action=gas]')`,90000)
  const [steer,gas] = await evaluate(`(()=>{
    document.querySelector('[data-city=ready]').scrollIntoView({block:'center',behavior:'instant'})
    return ['steer','gas'].map(k=>document.querySelector('[data-action='+k+']').getBoundingClientRect().toJSON())
  })()`)
  await touch('touchStart',{...centre(steer,1),x:steer.x+53},centre(gas,2))
  await waitFor(`${city}.car.speed>1 && ${city}.car.steer>.06 && ${city}.car.steer<.32`)
  await touch('touchEnd')
  await waitFor(`!document.querySelector('[data-action][data-held]') && Math.abs(${city}.car.steer)<.03`)
  assert.deepEqual(b.errors,[])
  console.log('Drive controls passed at 390×844, 844×390, 820×1180 and 1280×800.')
} finally {
  await b.close()
}
