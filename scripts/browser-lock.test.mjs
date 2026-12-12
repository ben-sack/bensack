import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {checkoutLock} from './browser/checkout-lock.mjs'

test('managed checkout runs cannot overlap or steal locks; release is idempotent',()=>{
  const root=mkdtempSync(join(tmpdir(),'sack-browser-lock-'))
  let release
  try {
    release=checkoutLock(root)
    assert.throws(()=>checkoutLock(root),/Another managed browser run/)
    assert.ok(existsSync(join(root,'managed-browser.lock/owner.json')))
    const other=checkoutLock(join(root,'other-checkout'));other()
    release();release()
    assert.equal(existsSync(join(root,'managed-browser.lock')),false)
    release=checkoutLock(root)
  } finally {release?.();rmSync(root,{recursive:true,force:true})}
})
