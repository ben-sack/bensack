import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {browserSuites,selectedChecks} from './browser/suites.mjs'

test('browser selection is explicit, bounded and rejects misspelled checks',()=>{
  assert.equal(selectedChecks([]).suite,'smoke')
  assert.equal(selectedChecks(['--suite=development']).development,true)
  assert.equal(selectedChecks(['--suite=production']).development,false)
  assert.throws(()=>selectedChecks(['--suite=typo']),/Unknown browser suite/)
  assert.throws(()=>selectedChecks(['--only=typo']),/--only/)
  assert.throws(()=>selectedChecks(['--only=']),/--only/)
  assert.deepEqual(selectedChecks(['--only=work-world-browser']).checks,[['work-world-browser.mjs',['--production']]])
  for(const checks of Object.values(browserSuites)) {
    assert.equal(new Set(checks.map(([file])=>file)).size,checks.length)
    for(const [file,,timeout] of checks){
      assert.ok(existsSync(new URL(file,import.meta.url)),file)
      assert.ok(timeout===undefined||(Number.isInteger(timeout)&&timeout>0&&timeout<=1800000),`${file}: bounded explicit deadline`)
    }
  }
})

test('release tiers carry the cross-route lifecycle budgets',()=>{
  const names=suite=>browserSuites[suite].map(([file,args])=>[file,...args].join(' '))
  assert.ok(names('smoke').includes('craft-lifecycle-browser.mjs ci --assert'))
  assert.ok(names('smoke').includes('craft-sketchbook-browser.mjs'))
  assert.ok(names('production').includes('craft-lifecycle-browser.mjs ci --assert --mobile'))
  assert.ok(names('production').includes('performance-lifecycle-browser.mjs ci'))
  assert.ok(names('production').includes('scroll-policy-browser.mjs'))
  assert.ok(names('extended').includes('performance-lifecycle-browser.mjs ci --idle'))
  assert.equal(selectedChecks(['--suite=extended']).development,false,'soaks run against an optimized build')
})
