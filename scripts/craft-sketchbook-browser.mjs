import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {worldBrowser} from './world-browser-session.mjs'

// Craft sketchbook (production): editorial layout, accessible study links,
// in-place reseed/caption sync, the study view's seed URL contract, scoped PNG
// export, history, and the Craft actor's measured hairline contact and
// suppression. Page-level checks only; no review APIs are needed.
//   node scripts/craft-sketchbook-browser.mjs <base> [--captures]
const base=process.argv[2]||'http://127.0.0.1:3000'
const captures=process.argv.includes('--captures')
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','craft-sketchbook');mkdirSync(out,{recursive:true})
const result={base,checks:[]}
const pass=name=>{result.checks.push(name);console.log('ok -',name)}
const ACTOR=`document.querySelector('canvas[data-document-world="craft"]')`
const STUDIES=`[...document.querySelectorAll('[data-craft-study]')]`

const b=await worldBrowser({width:1440,height:900})
const page=e=>b.evaluate(e)
async function viewport(width,height=900,mobile=false,dpr=1){await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile});await sleep(450)}
async function key(code,key=code==='Space'?' ':code){for(const type of ['keyDown','keyUp'])await b.command('Input.dispatchKeyEvent',{type,code,key,windowsVirtualKeyCode:{Tab:9,Enter:13,Space:32,Escape:27}[code]||0,...(code==='Space'?{text:' '}:{})})}
async function click(x,y){for(const type of ['mousePressed','mouseReleased'])await b.command('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1})}
// Actor root (container coordinates) against the hairline's measured bottom edge.
const CONTACT=`(()=>{const c=${ACTOR};if(!c||!c.dataset.actor)return null;const [x,y]=c.dataset.actor.split(',').map(Number)
 const box=document.querySelector('[data-craft-gallery]').getBoundingClientRect(),line=document.querySelector('[data-platform="craft"]').getBoundingClientRect()
 const frames=[...document.querySelectorAll('[data-craft-study] [data-frame]')].map(f=>f.getBoundingClientRect())
 return {x,y,state:c.dataset.state,running:c.dataset.running,lineBottom:line.bottom-box.top,lineLeft:line.left-box.left,lineRight:line.right-box.left,
  firstFrameTop:frames[0].top-box.top,layerTransform:c.style.transform,pointerEvents:getComputedStyle(c).pointerEvents}})()`
try{
  await b.command('Page.navigate',{url:base+'/craft/studies'})
  await b.waitFor(`${STUDIES}.length===18`,30000)
  // 1. Every study remains published once, with its canonical seed and a link.
  const studies=await page(`${STUDIES}.map(f=>({slug:f.dataset.craftStudy,href:f.querySelector('figcaption a')?.getAttribute('href'),label:f.querySelector('figcaption a')?.getAttribute('aria-label'),canvasInLink:!!f.querySelector('a canvas')}))`)
  assert.equal(new Set(studies.map(s=>s.slug)).size,18)
  assert.ok(await page(`document.querySelector('[data-craft-study] [data-frame]').getBoundingClientRect().width<=720`),'complete collection preserves the editorial column')
  for(const s of studies){assert.match(s.href,new RegExp(`^/craft/${s.slug}\\?seed=[0-9a-f]{6}$`));assert.match(s.label,/^Open .+, seed [0-9a-f]{6}$/);assert.equal(s.canvasInLink,false,'no artwork inside a link')}
  assert.equal(studies[0].slug,'strange-attractor-ii','curated featured study')
  assert.equal(await page(`document.querySelectorAll('[data-craft-study] a a, a button, button a').length`),0,'no nested interactive elements')
  pass('18 studies, each with one accessible link and its canonical seed')

  // 2. The actor sits on the hairline (measured contact), clear of artwork, without blocking input.
  await b.command('Page.navigate',{url:base+'/craft'})
  await b.waitFor(`${ACTOR}?.dataset.ready==='true'&&!!${ACTOR}.dataset.actor`,20000)
  await b.waitFor(`['sketch','sit','rest'].includes(${ACTOR}.dataset.state)`,15000)
  let contact=await page(CONTACT)
  assert.ok(Math.abs(contact.y-contact.lineBottom)<.5,`root on the hairline (${contact.y} vs ${contact.lineBottom})`)
  assert.ok(contact.x>contact.lineLeft+20&&contact.x<contact.lineRight-20,'seated within the hairline span')
  assert.ok(contact.firstFrameTop-contact.y>24,'clearance above the featured artwork')
  assert.equal(contact.pointerEvents,'none')
  if(captures)await b.screenshot(join(out,'desktop-sketching.png'))
  pass(`actor ${contact.state} on the measured hairline`)

  // 3. Keyboard reaches every study link in order.
  await b.command('Page.navigate',{url:base+'/craft/studies'})
  await b.waitFor(`${STUDIES}.length===18&&!!document.querySelector('[data-genart-canvas]')`,20000)
  await b.command('Page.bringToFront')
  const order=[]
  await page('window.scrollTo(0,0);document.querySelector(\'nav[aria-label="Breadcrumb"] a\').focus()')
  for(let i=0;i<40&&order.length<18;i++){await key('Tab');const href=await page(`document.activeElement?.closest?.('[data-craft-study]')?.dataset.craftStudy||null`);if(href&&!order.includes(href))order.push(href)}
  assert.deepEqual(order,studies.map(s=>s.slug),'tab order follows the numbered reading order')
  pass('keyboard reaches every study in reading order')

  // 4. Clicking an artwork reseeds it in place; caption and link follow.
  await page(`window.scrollTo(0,0)`);await sleep(300)
  const pt=await page(`(()=>{const r=document.querySelector('[data-craft-study] [data-frame]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`)
  await click(pt.x,pt.y);await sleep(200)
  const reseeded=await page(`(()=>{const f=document.querySelector('[data-craft-study]');return {seed:f.querySelector('[data-seed]').textContent,href:f.querySelector('figcaption a').getAttribute('href'),path:location.pathname}})()`)
  assert.equal(reseeded.path,'/craft/studies','artwork click does not navigate')
  assert.notEqual(reseeded.seed,'seed aab83b');assert.ok(reseeded.href.endsWith(reseeded.seed.slice(5)),'link carries the displayed seed')
  pass('in-place reseed keeps caption and link in sync')

  // 5. Opening a study via its caption link carries the seed; history returns.
  await page(`document.querySelector('[data-craft-study] figcaption a').focus()`);await key('Enter')
  await b.waitFor(`location.pathname==='/craft/strange-attractor-ii'&&!!document.querySelector('[data-genart-canvas]')`,20000)
  assert.equal(await page('location.search'),'?seed='+reseeded.seed.slice(5))
  assert.equal(await page(`document.querySelector('[data-seed]').textContent`),reseeded.seed)
  assert.equal(await page(`!!${ACTOR}`),false,'no actor on the full-bleed study')
  await page('history.back()');await b.waitFor(`location.pathname==='/craft/studies'&&${STUDIES}.length===18`,20000)
  pass('caption link opens the study with its seed; back returns to the gallery')

  // 6. Direct custom seed is never overwritten; Space reseeds and syncs the URL.
  await b.command('Page.navigate',{url:base+'/craft/curl-flow-i?seed=0badc0'})
  await b.waitFor(`!!document.querySelector('[data-genart-canvas]')`,20000);await sleep(600)
  assert.equal(await page('location.search'),'?seed=0badc0','custom seed kept');assert.match(await page(`document.querySelector('[data-seed]').textContent`),/0badc0/)
  await page('document.activeElement?.blur()');await key('Space');await sleep(500)
  const spaced=await page(`({search:location.search,seed:document.querySelector('[data-seed]').textContent})`)
  assert.notEqual(spaced.search,'?seed=0badc0');assert.equal('?seed='+spaced.seed.slice(5),spaced.search,'URL follows Space reseed')
  // A tap/click on the artwork reseeds and the HUD + URL follow (previously desynchronized).
  await click(700,450);await sleep(500)
  const tapped=await page(`({search:location.search,seed:document.querySelector('[data-seed]').textContent})`)
  assert.notEqual(tapped.search,spaced.search);assert.equal('?seed='+tapped.seed.slice(5),tapped.search,'URL follows an artwork click')
  // Space on a focused control activates only that control.
  await page(`[...document.querySelectorAll('button')].find(b=>b.textContent==='reseed').focus()`);await key('Space');await sleep(400)
  const once=await page(`location.search`);assert.notEqual(once,tapped.search)
  pass('custom seed, Space, click and button reseeds keep the URL in sync')

  // 7. The HUD fades but never leaves invisible clickable controls; focus reveals it.
  await page('document.activeElement?.blur()');await sleep(3600)
  const faded=await page(`(()=>{const h=document.querySelector('[data-shown]');return {shown:h.dataset.shown,events:getComputedStyle(h.querySelector('[data-region="controls"]')).pointerEvents}})()`)
  assert.deepEqual(faded,{shown:'false',events:'none'})
  await key('Tab');await sleep(100)
  assert.equal(await page(`document.querySelector('[data-shown]').dataset.shown`),'true','keyboard focus reveals the HUD')
  pass('HUD hides without leaving invisible active controls; focus reveals it')

  // 8. PNG export reads this study's canvas only.
  const exported=await page(`(()=>{let name=null;const o=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){name=this.download;HTMLAnchorElement.prototype.click=o};[...document.querySelectorAll('button')].find(b=>b.textContent==='save png').click();return name})()`)
  assert.match(exported,/^curl-flow-i-[0-9a-f]{6}\.png$/);assert.equal(exported,`curl-flow-i-${(await page('location.search')).slice(6)}.png`)
  pass('PNG export names the displayed study and seed')

  // 9. Escape returns to the gallery; study → study history does not carry seeds across.
  await page('document.activeElement?.blur()');await key('Escape');await b.waitFor(`location.pathname==='/craft'`,15000)
  await b.command('Page.navigate',{url:base+'/craft/flow-field-i'});await b.waitFor(`location.search==='?seed=1f4e8a'`,20000)
  await b.command('Page.navigate',{url:base+'/craft/flow-field-ii?seed=00beef'});await b.waitFor(`!!document.querySelector('[data-genart-canvas]')`,20000)
  await page('history.back()');await b.waitFor(`location.pathname==='/craft/flow-field-i'`,15000);await sleep(800)
  assert.equal(await page('location.search'),'?seed=1f4e8a');assert.match(await page(`document.querySelector('[data-seed]').textContent`),/1f4e8a/)
  pass('Escape returns; studies never inherit another study\'s seed')

  // 10. Responsive: no horizontal overflow; compact layouts suppress the actor.
  await b.command('Page.navigate',{url:base+'/craft'});await b.waitFor(`${STUDIES}.length===1`,20000)
  const widths=[]
  for(const [w,h,mobile] of [[320,640,true],[390,844,true],[820,1180,true],[1024,768,false],[1440,900,false]]){
    await viewport(w,h,mobile);await sleep(500)
    // Stable scrollbar gutters reserve layout space on Linux even when Chrome
    // hides the scrollbar. Match Home's content-box measurement, not clientWidth.
    const s=await page(`({overflow:document.documentElement.scrollWidth-Math.round(parseFloat(getComputedStyle(document.documentElement).width)),actor:${ACTOR}?.dataset.actor||'',frames:${STUDIES}.map(f=>Math.round(f.getBoundingClientRect().width))})`)
    assert.equal(s.overflow,0,`no horizontal overflow at ${w}px`)
    if(w===1024){
      const forced=await page(`(()=>{const probe=document.createElement('div');probe.style.cssText='position:absolute;left:0;top:0;height:1px;width:'+(innerWidth+64)+'px';document.body.append(probe);try{return document.documentElement.scrollWidth-Math.round(parseFloat(getComputedStyle(document.documentElement).width))}finally{probe.remove()}})()`)
      assert.ok(forced>0,'the layout-width measurement still detects deliberate horizontal overflow')
    }
    if(w<640)assert.equal(s.actor,'','compact layouts suppress the actor')
    widths.push({width:w,actor:!!s.actor,featured:s.frames[0],sheet:s.frames.at(-1)})
    if(captures)await b.screenshot(join(out,`width-${w}.png`))
  }
  assert.ok(widths.at(-1).actor,'desktop actor restored after resizing back')
  await b.waitFor(`!!${ACTOR}.dataset.actor`,10000)
  contact=await page(CONTACT);assert.ok(Math.abs(contact.y-contact.lineBottom)<.5,'re-measured contact after resize')
  result.widths=widths
  pass('no overflow at 320–1440 px; compact suppression and re-measured placement')

  // 11. Reduced motion: still seated pose, no loop.
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  await b.waitFor(`${ACTOR}.dataset.running==='false'&&['sit','rest'].includes(${ACTOR}.dataset.state)&&!!${ACTOR}.dataset.actor`,15000)
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]})
  pass('reduced motion keeps a still seated actor')

  // 12. Route switching disposes the actor and recreates it already settled.
  for(const name of ['Work','Craft','Home','Craft']){
    await page(`document.querySelector('#footer button[aria-label="${name}"]').click()`)
    await b.waitFor(`location.pathname===${JSON.stringify(name==='Home'?'/':'/'+name.toLowerCase())}`,20000)
    if(name!=='Craft')assert.equal(await page(`!!${ACTOR}`),false,'no Craft actor elsewhere')
    else{await b.waitFor(`!!${ACTOR}?.dataset.actor`,20000);assert.ok(['sketch','sit','rest'].includes(await page(`${ACTOR}.dataset.state`)),'quiet placement, no scripted entrance')}
  }
  pass('route switches dispose and re-place the actor without an entrance')
  assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
}catch(error){result.error=String(error.stack||error);process.exitCode=1;await b.screenshot(join(out,'failure.png')).catch(()=>{})}
finally{
  result.errors=b.errors;result.failures=b.failures
  writeFileSync(join(out,'results.json'),JSON.stringify(result,null,2)+'\n')
  if(result.error)console.error(result.error)
  await b.close()
}
