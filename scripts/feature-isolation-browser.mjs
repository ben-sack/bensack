import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'
import {screenshotDirectory} from './browser/chrome.mjs'

const base=process.argv[2]||'http://127.0.0.1:3000'
const development=process.argv.includes('--development'),b=await worldBrowser({consoleErrors:true})
const results=[]
try {
  // Focus on capability boundaries, not the welcome duration.
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  for(const route of ['/?entrance=1&autonomy=1&supported=1&behaviors=1&seed=9','/dev','/world-preview?entrance=1&autonomy=1&supported=1&behaviors=1&seed=9','/work']) {
    await b.command('Page.navigate',{url:base+route})
    const work=route==='/work',canvas=work?'[data-document-world]':'canvas[data-phase]'
    await b.waitFor(`document.querySelector(${JSON.stringify(canvas)})?.dataset.${work?'ready':'phase'}${work?"==='true'":"&&document.querySelector('canvas[data-phase]').dataset.phase!=='waitingForAssets'"}`)
    if(development&&work)await b.waitFor(`!!document.querySelector('[data-work-entrance-controls]')`)
    const state=await b.evaluate(`(()=>{
      const c=document.querySelector(${JSON.stringify(canvas)}),api=c.${work?'__documentWorld':'__worldPreview'};
      return {path:location.pathname,api:!!api,studio:!!api?.runPreview,
        replay:typeof ${work?'api?.entrance?.replay':'api?.replayWelcome'}==='function',
        controls:!!document.querySelector('[data-world-preview-controls]'),
        workControls:!!document.querySelector('[data-work-entrance-controls]'),
        editor:!![...document.querySelectorAll('button')].find(b=>b.textContent==='customize world')};
    })()`)
    assert.equal(state.api,development,route+': inspection API isolation')
    assert.equal(state.replay,development,route+': replay API isolation')
    assert.equal(state.controls,development&&!work&&route!=='/?entrance=1&autonomy=1&supported=1&behaviors=1&seed=9',route+': studio isolation')
    assert.equal(state.studio,state.controls,route+': studio API and UI have the same development admission')
    assert.equal(state.workControls,development&&work,route+': Work review UI isolation')
    if(!development)assert.equal(state.editor,false,route+': no production customization editor')
    if(route.startsWith('/world-preview'))assert.equal(state.path,'/dev','legacy redirect remains compatible')
    results.push({route,...state})
  }
  assert.deepEqual(b.errors,[]);assert.deepEqual(b.failures,[])
  // screenshot() creates the artifact parent before writing the JSON alongside it.
  await b.screenshot(screenshotDirectory('feature-isolation.png'))
  writeFileSync(screenshotDirectory('feature-isolation.json'),JSON.stringify({development,results,errors:b.errors,failures:b.failures},null,2))
  console.log(JSON.stringify({development,results}))
} finally {await b.close()}
