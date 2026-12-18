import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import {BETWEEN_WORLDS_V01} from '../lib/between-worlds/v01.mjs'

// Between Worlds v0.1 is a frozen historical reference: it loads exactly the approved 993 Turbo
// packs (10° and its 0° eye-level companion, blank plate) and the approved departure v0.6, named
// explicitly so a new default vehicle elsewhere cannot change it. The hashes below are the bytes
// Ben approved (the same values the packs' manifests record and graphite-3d-pack.test.mjs checks);
// they are written out here so that a re-rendered pack plus a rewritten manifest still fails.
const root=new URL('../',import.meta.url)
const sha=p=>createHash('sha256').update(readFileSync(new URL(p,root))).digest('hex')

const PINNED_PACKS={
 '/graphite-3d/993-turbo/':{
  'manifest.json':'9279bd87c87fe512e5fd10f31b38363e15f4e595dc3bd60749aae3cbabafd6d9',
  'views.png':'349218fc4e30cc1b72084a27433aa0cc7d6b8c7dc985c631fb9cab647949e429',
  'body.png':'217734e965cba64257630d1e537ec1ad884650b34a3c3812531b29e640f8772d',
  'wheels.png':'27db742d48712c852f02712bd66a5fdf942b07ddbab73286ec5c71de5347b5b1',
  'lamps.png':'a93fddb8b563014403299553589de198be8bd0ea5e64313abcf8a6c396fe654d',
 },
 '/graphite-3d/993-turbo-el0/':{
  'manifest.json':'2a6d83544efa7400fb829763cea238e1fe452f5b8d5af1d015b1b08b342e65df',
  'views.png':'acd1cef31c7adeefbc410bc8d19e4abccaa48ab4b2c559511b61e32e5d06179f',
  'body.png':'aebcde0998fdabb4e6d4de75c2e748855412a66d096057e7ea73340a72b60a2d',
  'wheels.png':'a83eab86c29833913e5aec6ad981165df52a25857fbdc03462a29f37dbb64c9f',
  'lamps.png':'4112c56767a33c02b771ae704b98634414362fc74dc7a235d62f33feed53babe',
 },
}

test('v0.1 names its pinned artwork explicitly',()=>{
 assert.deepEqual(JSON.parse(JSON.stringify(BETWEEN_WORLDS_V01)),{
  departure:'/graphite-between-worlds/departure-v0.6/',pack:'/graphite-3d/993-turbo/',lower:['/graphite-3d/993-turbo-el0/'],
 })
 assert.ok(Object.isFrozen(BETWEEN_WORLDS_V01)&&Object.isFrozen(BETWEEN_WORLDS_V01.lower))
 assert.deepEqual([BETWEEN_WORLDS_V01.pack,...BETWEEN_WORLDS_V01.lower],Object.keys(PINNED_PACKS))
})

test('v0.1 pack URLs serve exactly the pinned bytes',()=>{
 for(const [url,files] of Object.entries(PINNED_PACKS)){
  const dir='public'+url
  assert.deepEqual(readdirSync(new URL(dir,root)).sort(),Object.keys(files).sort(),url)
  for(const [f,h] of Object.entries(files))assert.equal(sha(dir+f),h,url+f)
  const m=JSON.parse(readFileSync(new URL(dir+'manifest.json',root)))
  assert.match(m.approval,/^Approved by Ben \(2026-12-16\) for the public Between Worlds exhibit/,url)
  assert.equal(m.camera.elevationDeg,url.endsWith('-el0/')?0:10,url)
 }
})

test('the v0.1 exhibit passes the pin to the runtime, never a default vehicle',()=>{
 const src=readFileSync(new URL('components/BetweenWorldsLab.tsx',root),'utf8')
 assert.match(src,/createBetweenWorldsLab\(\{[^}]*assets: BETWEEN_WORLDS_V01/)
 assert.doesNotMatch(src,/vehicle[:,]/,'no vehicle selection in the exhibit')
 const lab=readFileSync(new URL('lib/between-worlds/lab.mjs',root),'utf8')
 assert.match(lab,/const PACK = assets\?\.pack \?\? /)
 assert.match(lab,/LOWER = assets \? \[\.\.\.assets\.lower\]/)
 assert.match(lab,/const DEPARTURE = assets\?\.departure \?\? /)
})

test('v0.1 keeps its URL and preview in the playground',()=>{
 const src=readFileSync(new URL('lib/exhibits.ts',root),'utf8')
 const entry=src.slice(src.indexOf("id: 'between-worlds'"),src.indexOf('}',src.indexOf("preview: { src: '/craft/previews/between-worlds.webp'")))
 assert.match(entry,/title: 'Between Worlds v0\.1', href: `\$\{PLAYGROUND_PATH\}\/between-worlds`/)
 assert.match(entry,/preview: \{ src: '\/craft\/previews\/between-worlds\.webp'/)
})
