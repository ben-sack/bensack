import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {worldBrowser} from './world-browser-session.mjs'
import {screenshotDirectory} from './browser/chrome.mjs'

// Gate-off parity: production Home from this branch (EXPLORE_PRODUCTION off)
// against a production build of main. Usage:
//   node scripts/explore-parity-browser.mjs <baseline-url> <candidate-url>
// Compares the served HTML, the hydrated DOM and the request list (build id,
// content hashes and chunk ids normalised), Home's script bytes, and that no
// Explore code reaches the scripts Home loads.
const [baseline,candidate]=process.argv.slice(2)
assert.ok(baseline&&candidate,'usage: explore-parity-browser.mjs <baseline-url> <candidate-url>')
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
// Content hashes and webpack chunk ids change whenever any bundled byte does.
const normal=text=>text.replace(/\/_next\/(static|data)\/[A-Za-z0-9_-]{16,}\//g,'/_next/$1/BUILD/')
  .replace(/"buildId":"[^"]+"/g,'"buildId":"BUILD"')
  .replace(/chunks\/((?:pages\/)?[A-Za-z_[\]-]*?)[0-9]*[.-]?[0-9a-f]{16}\.js/g,'chunks/$1HASH.js')
  .replace(/css\/[0-9a-f]{16}\.css/g,'css/HASH.css').replace(/\b\d{1,2}:\d{2}:\d{2} [ap]m\b/g,'TIME')
// Next renders every static page in one process, so Stitches' SSR sheet for
// "/" also collects other pages' classes in build order. Compare it separately.
const sheet=/<style id="stitches">[\s\S]*?<\/style>/
const path=url=>normal(new URL(url).pathname)

async function probe(base){
  const html=await (await fetch(base+'/')).text()
  const b=await worldBrowser({consoleErrors:true,width:1280,height:900,args:['--mute-audio']})
  try{
    await b.command('Page.navigate',{url:base+'/'})
    await b.waitFor(`document.querySelector('canvas[data-world-audio-interaction]')?.dataset.phase==='autonomous'`,90000)
    await sleep(6000)
    const dom=await b.evaluate(`document.body.outerHTML`)
    const scripts=[...new Set(b.requests.filter(u=>/\.js$/.test(new URL(u).pathname)))]
    const sources=await Promise.all(scripts.map(async u=>(await fetch(u)).text()))
    await b.screenshot(screenshotDirectory(`explore-parity-${base===baseline?'baseline':'candidate'}.png`))
    return {html:normal(html.replace(sheet,'')),stitches:html.match(sheet)?.[0]??'',
      dom:normal(dom).replace(/<canvas[^>]*>/g,m=>m.replace(/ data-(actor|dog|activity|traversal|phase|transition-progress|reveal-progress)="[^"]*"/g,'')),
      requests:b.requests.map(path).sort(),
      scriptBytes:sources.reduce((n,s)=>n+s.length,0),
      explore:[...new Set(sources.flatMap(s=>s.match(/exploreBegin|exploreState|data-explore|ExploreStage|__exploreHold|anime-city\/[a-z-]+/g)??[]))].sort(),
      errors:b.errors,failures:b.failures}
  }finally{await b.close()}
}

const a=await probe(baseline),c=await probe(candidate)
const report={
  html:a.html===c.html,stitchesSheet:a.stitches===c.stitches,dom:a.dom===c.dom,
  requests:JSON.stringify(a.requests)===JSON.stringify(c.requests),requestCount:[a.requests.length,c.requests.length],
  onlyBaseline:a.requests.filter(r=>!c.requests.includes(r)),onlyCandidate:c.requests.filter(r=>!a.requests.includes(r)),
  scriptBytes:{baseline:a.scriptBytes,candidate:c.scriptBytes,delta:c.scriptBytes-a.scriptBytes},
  exploreCodeInHome:c.explore.filter(m=>!a.explore.includes(m)),baselineMatches:a.explore,errors:[...a.errors,...c.errors],failures:[...a.failures,...c.failures],
}
writeFileSync(screenshotDirectory('explore-parity.json'),JSON.stringify(report,null,2))
if(!report.dom)for(const [name,r] of [['baseline',a],['candidate',c]])writeFileSync(screenshotDirectory(`explore-parity-dom-${name}.html`),r.dom.replace(/></g,'>\n<'))
console.log(JSON.stringify(report,null,2))
assert.ok(report.html,'served Home HTML is identical apart from the build id, hashes and the build-order Stitches sheet')
assert.ok(report.dom,'hydrated Home DOM is identical')
assert.ok(report.requests,'Home requests the same resources')
assert.deepEqual(report.exploreCodeInHome,[],'no Explore code in the scripts Home loads beyond what main already has')
assert.deepEqual(report.failures,[])
