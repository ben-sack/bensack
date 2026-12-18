import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { surfaceGeometry } from '../lib/graphite-city/graphite.mjs'
import { SURFACES } from '../lib/graphite-city/surfaces.mjs'
import { boardwalk } from '../lib/anime-city/boardwalk.mjs'
import { buildMap } from '../lib/anime-city/map.mjs'
import { low } from '../lib/anime-city/route.mjs'
import { bake, size, frames, period } from '../lib/anime-city/ocean/bake.mjs'
import { bayGrid, removeSlab } from '../lib/anime-city/ocean/bay.mjs'

test('the pinned FFT solver has no imports and produces a bounded looping field', async () => {
  const bytes = readFileSync(new URL('../lib/anime-city/ocean/zerolang/ocean.wasm',import.meta.url))
  assert.equal(createHash('sha256').update(bytes).digest('hex'),
    '4a5ea415b3884314c06edf0ccd9043a59827b17804b48b090a725a5d6842e7a8')
  const { module, instance } = await WebAssembly.instantiate(bytes)
  assert.deepEqual(WebAssembly.Module.imports(module), [])
  const { memory, prepare, buffer_table_ptr } = instance.exports
  const loop = bake(instance.exports)
  assert.equal(memory.buffer.byteLength,16*1024*1024)
  assert.equal(loop.byteLength,4*1024*1024)
  const stride = size*size*4
  assert.equal(loop.byteLength,stride*frames)
  assert.notDeepEqual(loop.subarray(0,stride),loop.subarray(stride,2*stride))
  const table = new Uint32Array(memory.buffer,buffer_table_ptr(),18)
  prepare(period)
  const height = new Float32Array(memory.buffer,table[2],table[3]/4)
  for (let i=0;i<size;i++) assert.ok(Math.abs(loop[i*4]-128-16*height[i*8])<=.5)
})

test('the one-piece water grid covers both slab footprints at the existing sea level', () => {
  const water = SURFACES.water
  for (const coast of [false,true]) {
    const grid = bayGrid(coast)
    const { position, aSurf, color } = grid.attributes
    grid.computeBoundingBox()
    const { min, max } = grid.boundingBox
    assert.deepEqual([min.x,max.x,min.z,max.z],[-173,coast?203:87,-149,-33])
    assert.equal(min.y,Math.fround(low-1.79))
    assert.equal(max.y,min.y)
    assert.ok(grid.index.count/3<=25000)
    assert.ok(grid.index.array.every(i=>i<position.count))
    for (let i=0;i<position.count;i++) {
      assert.equal(aSurf.getX(i),water.mat)
      assert.equal(aSurf.getY(i),Math.fround(water.tone))
      assert.equal(color.getX(i),water.color[0])
      assert.equal(color.getY(i),water.color[1])
      assert.equal(color.getZ(i),water.color[2])
    }
    grid.dispose()
  }
})

test('installing the waves removes only the sea boxes and preserves the span and boardwalk', () => {
  for (const {data} of [buildMap(true).find(b=>b.id==='bay'),boardwalk()]) {
    const geometry = surfaceGeometry(data)
    const dry = data.index.filter(i=>data.surf[3*i]!==SURFACES.water.mat)
    assert.equal(data.index.length-dry.length,36)
    removeSlab(geometry)
    assert.deepEqual(geometry.index.array.subarray(0,geometry.drawRange.count),dry)
    geometry.dispose()
  }
})
