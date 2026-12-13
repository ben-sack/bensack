import assert from 'node:assert/strict'
import {writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {worldBrowser} from './world-browser-session.mjs'
import {screenshotDirectory} from './browser/chrome.mjs'

// Production preview retains the public scene picker and legacy review links,
// not the development editor, pause UI, local dark override or internal APIs.
const base=process.argv[2]||'http://127.0.0.1:3001',output=screenshotDirectory('preview-production')
mkdirSync(output,{recursive:true})
const b=await worldBrowser({consoleErrors:true}),results=[]
const data=`document.querySelector('canvas[data-phase]').dataset`
async function select(scene) {
  const label=scene==='coastal'?'beach scene':'alpine scene'
  await b.evaluate(`(()=>{
    const button=document.querySelector('button[aria-label="${label}"]');
    if(!button||button.disabled)throw Error('Scene not ready');
    if(button.parentElement.hidden)document.querySelector('button[aria-controls="world-scene-options"]').click();
    button.click();
  })()`)
}
async function settled(scene) {
  await b.waitFor(`${data}.scene==='${scene}'&&!${data}.destination&&${data}.revealing==='false'`)
}
try {
  await b.command('Page.navigate',{url:base+'/world-preview'})
  await b.waitFor(`!!document.querySelector('button[aria-label="beach scene"]')&&document.querySelector('canvas[data-phase]')?.dataset.revealing==='false'`)
  assert.equal(await b.evaluate('location.pathname'),'/dev')
  assert.equal(await b.evaluate(`${data}.scene`),'coastal')
  assert.equal(await b.evaluate(`'__worldPreview' in document.querySelector('canvas[data-phase]')`),false)
  assert.equal(await b.evaluate(`document.body.innerText.includes('my story')`),false,'deferred storytelling is not promoted')
  assert.equal(await b.evaluate(`!!document.querySelector('[data-world-preview-controls],button[aria-label="pause world"],button[aria-label="resume world"]')`),false)
  assert.equal(await b.evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent==='customize world')`),false)
  // The legacy preview can be perched, where an immediate scene commit is the
  // intended fallback. Verify that picker, then exercise animated transitions on
  // a genuinely grounded Home actor rather than assuming every pose can walk.
  await select('alpine');await settled('alpine')
  await b.command('Page.navigate',{url:base+'/'})
  await b.waitFor(`document.querySelector('canvas[data-phase]')?.dataset.revealing==='false'`)
  await b.command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'})
  await b.command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'})
  await b.waitFor(`${data}.phase==='autonomous'`)
  for(const scene of ['coastal','alpine','coastal']) {
    await select(scene)
    await b.waitFor(`${data}.destination==='${scene}'`)
    await b.screenshot(join(output,'transition-'+scene+'.png'))
    await settled(scene)
    assert.equal(await b.evaluate(`JSON.parse(localStorage.getItem('sack.world-preview.scene.v1')).settings.scene`),scene)
  }
  // Site-wide light override preserves, but does not apply, the saved preference.
  await b.evaluate(`localStorage.setItem('theme','dark');window.dispatchEvent(new StorageEvent('storage',{key:'theme',newValue:'dark'}))`)
  assert.equal(await b.evaluate(`document.documentElement.style.colorScheme`),'light')
  assert.equal(await b.evaluate(`localStorage.getItem('theme')`),'dark')
  results.push('public scene transitions, persistence, production capability isolation and saved dark preference compatibility')
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  for(const [width,height] of [[390,844],[667,400]]) {
    await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false})
    await b.waitFor(`(()=>{const c=document.querySelector('canvas[data-phase]');return c.width===Math.round(c.getBoundingClientRect().width)&&c.height===${height}})()`)
    for(const scene of ['coastal','alpine']){await select(scene);await settled(scene)}
    const still=await b.evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`)
    await sleep(150)
    assert.ok(await b.evaluate(`document.querySelector('canvas[data-phase]').toDataURL()`)===still,'reduced-motion scene stays static')
    assert.equal(await b.evaluate('document.documentElement.scrollWidth'),await b.evaluate('Math.round(parseFloat(getComputedStyle(document.documentElement).width))'))
    await b.screenshot(join(output,'reduced-'+width+'.png'))
  }
  results.push('mobile/short geometry, reduced motion and scene selection')
  for(const route of ['/archive/ascii','/work','/play','/craft','/craft/flow-field-i']) {
    await b.command('Page.navigate',{url:base+route})
    await b.waitFor(`location.pathname===${JSON.stringify(route)}&&document.readyState==='complete'`)
    assert.equal(await b.evaluate(`!!document.querySelector('canvas[data-phase]')`),false,'full-document navigation disposes preview')
  }
  assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
  writeFileSync(join(output,'results.json'),JSON.stringify({results,errors:b.errors,failures:b.failures},null,2))
  console.log(JSON.stringify({results,errors:b.errors,failures:b.failures}))
} finally {await b.close()}
