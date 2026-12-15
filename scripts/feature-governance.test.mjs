import assert from 'node:assert/strict'
import {readdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import test from 'node:test'
import {releaseGates} from './feature-governance.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const source=path=>readFileSync(join(root,path),'utf8')
function files(dir) {
  return readdirSync(join(root,dir),{withFileTypes:true}).flatMap(entry=>{
    const path=dir+'/'+entry.name
    return entry.isDirectory()?files(path):/\.(mjs|[jt]sx?)$/.test(path)?[path]:[]
  })
}

test('every exported production release gate has approval, fallback and a retirement condition',()=>{
  const found=['lib','components','pages'].flatMap(files).flatMap(path=>
    [...source(path).matchAll(/export const ([A-Z_]+_PRODUCTION)\s*=/g)].map(m=>({name:m[1],source:path})))
  assert.deepEqual(found.sort((a,b)=>a.name.localeCompare(b.name)),
    releaseGates.map(({name,source})=>({name,source})).sort((a,b)=>a.name.localeCompare(b.name)))
  assert.equal(new Set(releaseGates.map(g=>g.name)).size,releaseGates.length)
  for(const gate of releaseGates) {
    assert.match(gate.approved,/^\d{4}-\d{2}-\d{2}$/)
    assert.ok(gate.owner.length>0)
    assert.ok(gate.fallback.length>20)
    assert.ok(gate.retireWhen.length>40)
  }
})

test('all recent gates preserve production rollback and development review independently',()=>{
  // Fresh processes avoid mutating NODE_ENV in the test worker/module cache.
  for(const env of ['production','development']) {
    const script=`
      import assert from 'node:assert/strict';
      import {homeWelcomeEnabled,worldFeatures} from './lib/world/traversal-config.mjs';
      import {workEntranceEnabled} from './lib/world/work-entrance.mjs';
      import {workTypographyEnabled} from './lib/world/typography-terrain.mjs';
      import {craftEntranceCandidate,CRAFT_ENTRANCE_PRODUCTION} from './lib/world/craft-entrance.mjs';
      assert.equal(CRAFT_ENTRANCE_PRODUCTION,true);
      assert.equal(craftEntranceCandidate(undefined),'arrive');
      assert.equal(craftEntranceCandidate(undefined,undefined,false),'instant','rollback restores the instant seat');
      assert.equal(craftEntranceCandidate('drawn'),${env==='production'?"'arrive'":"'drawn'"},'review candidates never reach production');
      for(const enabled of [homeWelcomeEnabled,workEntranceEnabled,workTypographyEnabled]){
        assert.equal(enabled(),true);
        assert.equal(enabled(undefined,false),${env!=='production'});
        assert.equal(enabled(undefined,true),true);
      }
      const normal=worldFeatures(false,''),queries=worldFeatures(false,'?autonomy=1&seed=9&entrance=1&traversal=1&supported=1');
      // previewAutonomy is a recipe input, consumed only by the disabled studio
      // on Home. The remaining feature admission must be identical.
      const {previewAutonomy:normalAutonomy,...normalPolicy}=normal;
      const {previewAutonomy:queryAutonomy,...queryPolicy}=queries;
      assert.equal(normalAutonomy,false);assert.equal(queryAutonomy,true);
      assert.deepEqual(queryPolicy,normalPolicy,'legacy queries cannot change Home feature admission');
      assert.equal(normal.previewStudio,false);
      assert.equal(normal.livingSeed,undefined);
      assert.equal(normal.livingV2,true);
      const preview=worldFeatures(true,'');
      assert.equal(preview.previewStudio,${env!=='production'});
      assert.equal(preview.homeWelcome,false);
      assert.equal(preview.welcomeAutoplay,false);
      assert.equal(worldFeatures(true,'?entrance=1').welcomeAutoplay,${env!=='production'});
    `
    const result=spawnSync(process.execPath,['--input-type=module','-e',script],{cwd:root,env:{...process.env,NODE_ENV:env},encoding:'utf8'})
    assert.equal(result.status,0,result.stderr)
  }
})
