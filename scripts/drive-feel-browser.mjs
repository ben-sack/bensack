// Development Home. Exercise the floating stick with trusted CDP touches.
import assert from 'node:assert/strict'
import { worldBrowser } from './world-browser-session.mjs'
import { screenshotDirectory } from './browser/chrome.mjs'

const base = process.argv[2] || 'http://127.0.0.1:3000'
const metal = process.argv.includes('--metal')
const b = await worldBrowser({width:390,height:844,mobile:true,headed:metal,
  // Keep Chrome headless but omit the launcher's --disable-gpu for Metal captures.
  args:metal ? ['--headless=new','--enable-gpu','--use-angle=metal','--mute-audio']
    : ['--mute-audio','--enable-unsafe-swiftshader','--use-angle=swiftshader']})
const {command,evaluate,waitFor} = b
const api = 'document.querySelector("[data-explore] canvas")?.__animeCity'
const state = `${api}.inspect()`
const take = 'document.querySelector("nav [data-take]")'
const touch = (type,...touchPoints) => command('Input.dispatchTouchEvent',{type,touchPoints})
const centre = (r,id) => ({id,x:r.x+r.width/2,y:r.y+r.height/2})
const shot = name => process.argv.includes('--captures') && b.screenshot(screenshotDirectory(name+'.png'))
const box = selector => evaluate(`document.querySelector('${selector}').getBoundingClientRect().toJSON()`)
const tick = () => evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(1))))')
async function tap(selector) {
  await touch('touchStart',centre(await box(selector),1))
  await touch('touchEnd')
}
try {
  await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5})
  await command('Page.navigate',{url:base+'/'})
  await waitFor(`document.querySelector('canvas[data-phase]')?.dataset.phase && document.querySelector('canvas[data-phase]').dataset.phase!=='waitingForAssets'`,90000)
  const button = `[...document.querySelectorAll('button')].find(b=>b.textContent==='explore'&&!b.disabled)`
  await waitFor(`!!${button}`,90000)
  await evaluate(`${button}.click()`)
  await waitFor(`!!${api} && document.querySelector('[data-explore]')?.dataset.explore==='ready'`,90000)
  const renderer = await evaluate(`(()=>{const gl=document.querySelector('[data-explore] canvas').getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)})()`)
  console.log(renderer)
  if (metal) assert.match(renderer,/Apple M2/)
  await evaluate(`${api}.seekTour(14)`)
  await waitFor(`!!${take}`)
  await tap('nav [data-take]')
  await waitFor(`document.querySelector('[data-pad=a] [data-action=stick]')?.offsetWidth>0`)
  for (const [width,height] of [[390,844],[844,390],[820,1180]]) {
    await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true})
    await waitFor(`innerWidth===${width} && innerHeight===${height}`)
    await tick()
    for (const mode of ['a','b','c','d']) {
      await tap(`[data-pad] button[data-mode=${mode}]`)
      await waitFor(`document.querySelector('[data-pad=${mode}] button[data-mode=${mode}]')?.ariaPressed==='true'`)
      assert.equal(await evaluate('new URL(location.href).searchParams.get("pad")'),mode)
      await evaluate(`${api}.command('reset')`)
      await tick()
      const rects = await evaluate(`Object.fromEntries([...document.querySelectorAll('[data-action]')].map(e=>{
        const r=e.getBoundingClientRect(), top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
        return [e.dataset.action,{...r.toJSON(),hit:e.contains(top),touch:getComputedStyle(e).touchAction}]
      }))`)
      for (const key of ['stick','handbrake',...(mode==='c'?['pedal']:mode==='d'?['brake']:[])]) {
        const r = rects[key]
        assert.ok(r.hit && r.touch==='none' && r.width>=44 && r.height>=44 && r.left>=0 && r.right<=width && r.bottom<=height,
          `${width}px ${mode} ${key} ${JSON.stringify(r)}`)
      }
      if (width!==820) await shot(`${mode}-${width}`)
      const stick = (dx=0,dy=0) => ({id:1,x:rects.stick.left+94+dx,y:rects.stick.bottom-92+dy})
      const drift = centre(rects.handbrake,2), before = await evaluate('scrollY')
      if (mode==='a' || mode==='b') {
        await touch('touchStart',stick())
        const ring = centre(await box('[data-action=stick] > div'),1)
        assert.ok(Math.hypot(ring.x-stick().x,ring.y-stick().y)<1,'floats to thumb')
        await touch('touchMove',stick(0,-22))
        await waitFor(`${state}.car.throttle>.35 && ${state}.car.throttle<.5 && ${state}.car.speed>.1`)
        assert.equal(await evaluate(`${state}.drive.steer`),0)
        await touch('touchMove',stick(-28,-36))
        await waitFor(`${state}.drive.steer>.15 && ${state}.car.throttle>.6`)
        await touch('touchEnd')
        await touch('touchStart',stick(),drift)
        await touch('touchMove',stick(42,-30),drift)
        await waitFor(`${state}.drive.steer<-.18 && ${state}.drive.handbrake===1`)
        await touch('touchMove',stick(0,50),drift)
        await waitFor(`${state}.drive.brake===1 && ${state}.car.throttle===0`)
      } else if (mode==='c') {
        const pedal = dy => ({...centre(rects.pedal,2),y:rects.pedal.y+rects.pedal.height/2+dy})
        await touch('touchStart',stick(),pedal(-23))
        await touch('touchMove',stick(-42),pedal(-23))
        await waitFor(`${state}.drive.steer>.24 && ${state}.car.throttle>.45 && ${state}.car.throttle<.55`)
        await touch('touchMove',stick(42),drift)
        await waitFor(`${state}.drive.steer<-.18 && ${state}.drive.handbrake===1 && ${state}.car.throttle===0`)
        await touch('touchMove',stick(42),pedal(50))
        await waitFor(`${state}.drive.handbrake===0 && ${state}.drive.brake===1`)
      } else {
        await touch('touchStart',stick())
        await waitFor(`${state}.car.throttle>0 && ${state}.car.speed>1`)
        await touch('touchEnd')
        assert.equal(await evaluate('document.querySelector("[data-action=brake]").textContent.trim()'),'brake')
        await touch('touchStart',stick(),centre(rects.brake,2))
        await waitFor(`${state}.drive.reversing && ${state}.car.throttle===0 && document.querySelector('[data-action=brake]').textContent.trim()==='reverse'`)
      }
      await touch('touchCancel')
      await waitFor(`${state}.drive.brake===0 && ${state}.drive.handbrake===0 && !document.querySelector('[data-action][data-held]')`)
      assert.equal(await evaluate('scrollY'),before)
      assert.equal(await evaluate('String(getSelection())'),'')
      console.log(width,mode,'passed')
    }
  }
  await command('Emulation.setTouchEmulationEnabled',{enabled:false})
  await command('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false})
  await waitFor(`document.querySelector('[data-action="stick"]').offsetWidth===0`)
  await evaluate(`${api}.command('reset')`)
  await shot('drive-desktop')
  // The separate Graphite City lab shares the pad but owns its own input map.
  await command('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5})
  await command('Emulation.setDeviceMetricsOverride',{width:820,height:1180,deviceScaleFactor:1,mobile:true})
  await command('Page.navigate',{url:base+'/craft/playground/city?pad=b'})
  const city = "document.querySelector('[data-city=ready] canvas')?.__graphiteCity"
  await waitFor(`!!${city} && !!document.querySelector('[data-pad=b] [data-action=stick]')`,90000)
  await evaluate("document.querySelector('[data-city=ready]').scrollIntoView({block:'center',behavior:'instant'})")
  const origin = centre(await box('[data-action=stick]'),1)
  await touch('touchStart',origin)
  await touch('touchMove',{id:1,x:origin.x-20,y:origin.y-38})
  await waitFor(`${city}.car.speed>1 && ${city}.car.steer>.06 && ${city}.car.steer<.32`)
  await touch('touchEnd')
  await waitFor(`!document.querySelector('[data-action][data-held]') && Math.abs(${city}.car.steer)<.03`)
  assert.deepEqual(b.errors,[])
  console.log('Desktop and Graphite City passed.')
} finally {
  await b.close()
}
