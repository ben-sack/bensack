import {writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {worldBrowser} from './world-browser-session.mjs'

// Deterministic artwork comparison between builds. requestAnimationFrame is
// replaced by a manual clock, so each build advances exactly the same number of
// frames at the same timestamps; canvas pixels are then hashed per artwork.
// Gallery hashes compare builds with the same layout (canvas sizes are part of
// each artwork); the full-bleed study routes compare across layouts.
// Usage: node scripts/craft-equivalence-browser.mjs <base> <label> [--mobile]
// Compare two outputs with: node scripts/craft-equivalence-browser.mjs --compare a.json b.json
if(process.argv[2]==='--compare'){
 const {readFileSync}=await import('node:fs'),[a,b]=process.argv.slice(3).map(f=>JSON.parse(readFileSync(f,'utf8')))
 let same=0,diff=[]
 for(const phase of Object.keys(a.hashes))for(const [k,v] of Object.entries(a.hashes[phase])){if(!(k in b.hashes[phase]))continue;if(b.hashes[phase][k]===v)same++;else diff.push(`${phase}:${k}`)}
 console.log(JSON.stringify({identical:same,different:diff},null,1));process.exit(diff.length?1:0)
}
const base=process.argv[2]||'http://127.0.0.1:3000',label=process.argv[3]||'current',mobile=process.argv.includes('--mobile')
const width=mobile?390:1440,height=mobile?844:900
const out=join(process.env.WORLD_ARTIFACT_DIR||'.screenshots/world-preview','craft-equivalence');mkdirSync(out,{recursive:true})
const manual=`(()=>{let id=0,q=new Map();window.__now=1000
window.requestAnimationFrame=cb=>{q.set(++id,cb);return id};window.cancelAnimationFrame=i=>q.delete(i)
window.__step=(n)=>{for(let k=0;k<n;k++){window.__now+=1000/60;const c=[...q.values()];q.clear();for(const f of c)f(window.__now)}}})()`
const HASH=`(()=>{const o={};const vh=innerHeight;for(const a of document.querySelectorAll('[data-craft-study], .grid a, body')){const c=a.matches('body')?document.querySelector('canvas[data-genart-canvas], main canvas'):a.querySelector('canvas');if(!c||c.width<=1)continue
 if(!a.matches('body')){const r=a.getBoundingClientRect();if(!(r.bottom>-80&&r.top<vh+80))continue}
 const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=2166136261;for(let i=0;i<d.length;i++){h^=d[i];h=Math.imul(h,16777619)}
 o[(a.getAttribute&&(a.dataset.href||a.getAttribute('href')))||location.pathname]=c.width+'x'+c.height+':'+(h>>>0).toString(16)}return o})()`
const b=await worldBrowser({width,height,mobile})
await b.command('Page.addScriptToEvaluateOnNewDocument',{source:manual})
const hashes={}
await b.command('Page.navigate',{url:base+'/craft/studies'})
await b.waitFor(`document.querySelectorAll('[data-craft-study] canvas, .grid a canvas').length>=2`,30000)
await sleep(1500) // let IntersectionObserver tiers settle (independent of rAF)
await b.evaluate('__step(90)');hashes.top90=await b.evaluate(HASH)
await b.screenshot(join(out,`${label}-${mobile?'mobile':'desktop'}-top90.png`))
// Scroll away, advance time, return: continuation after suspension.
await b.evaluate('scrollTo(0,document.documentElement.scrollHeight)');await sleep(800)
await b.evaluate('__step(30)');hashes.bottom30=await b.evaluate(HASH)
await b.evaluate('scrollTo(0,0)');await sleep(800)
await b.evaluate('__step(30)');hashes.returned30=await b.evaluate(HASH)
// A time-based artwork (curl drift) that animated, was suspended while time
// advanced, then resumed. The baseline jumps its drift clock by the suspended
// time; the scheduler restarts the delta clock. Expected to differ (documented).
await b.evaluate(`document.querySelector('[data-craft-study*="curl-flow"], .grid a[href*="curl-flow"]').scrollIntoView({block:'center'})`);await sleep(800)
await b.evaluate('__step(30)')
await b.evaluate('scrollTo(0,document.documentElement.scrollHeight*(innerWidth<600?0:1))');await sleep(800)
await b.evaluate('__step(60)')
await b.evaluate(`document.querySelector('[data-craft-study*="curl-flow"], .grid a[href*="curl-flow"]').scrollIntoView({block:'center'})`);await sleep(800)
await b.evaluate('__step(30)');hashes.curlResumed=Object.fromEntries(Object.entries(await b.evaluate(HASH)).filter(([k])=>k.includes('curl-flow')))
for(const slug of ['strange-attractor-iv','curl-flow-i','charge-field-ii','flow-field-iii']){
 await b.command('Page.navigate',{url:`${base}/craft/${slug}`});await b.waitFor(`!!document.querySelector('main canvas')`,30000);await sleep(800)
 await b.evaluate('__step(60)');hashes[slug]=await b.evaluate(HASH)
}
writeFileSync(join(out,`${label}-${mobile?'mobile':'desktop'}.json`),JSON.stringify({label,width,height,hashes},null,1))
console.log(JSON.stringify(Object.fromEntries(Object.entries(hashes).map(([k,v])=>[k,Object.keys(v).length]))))
await b.close()
