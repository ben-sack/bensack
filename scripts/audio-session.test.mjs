import test from 'node:test'
import assert from 'node:assert/strict'
import { createPlaybackSession } from '../lib/audio-session.mjs'

function fixture() {
  const doc = new EventTarget(), writes = []
  doc.defaultView = new EventTarget()
  const userActivation = { hasBeenActive: false }
  const audioSession = { set type(value) { writes.push(value) } }
  const session = createPlaybackSession({ audioSession, userActivation }, doc)
  function visible(value) {
    doc.hidden = !value
    doc.dispatchEvent(new Event('visibilitychange'))
  }
  function gesture() {
    userActivation.hasBeenActive = true
    session.authorize()
  }
  return { session, writes, visible, gesture, view: doc.defaultView }
}

test('the saved setting, synthetic intent and visibility alone cannot claim playback', () => {
  const { session, writes, visible, gesture } = fixture()
  session.setEnabled(true)
  session.authorize()
  visible(false)
  visible(true)
  assert.deepEqual(writes, [])
  gesture()
  gesture()
  session.setEnabled(true)
  assert.deepEqual(writes, ['playback'])
  session.setEnabled(false)
  visible(false)
  visible(true)
  assert.deepEqual(writes, ['playback', 'auto'])
  session.setEnabled(true)
  session.dispose()
  assert.deepEqual(writes, ['playback', 'auto', 'playback', 'auto'])
})

test('a muted gesture waits for enable and a hidden page waits for foreground', () => {
  const { session, writes, visible, gesture } = fixture()
  session.setEnabled(false)
  gesture()
  visible(false)
  session.setEnabled(true)
  assert.deepEqual(writes, [])
  visible(true)
  visible(false)
  visible(false)
  visible(true)
  assert.deepEqual(writes, ['playback', 'auto', 'playback'])
  session.dispose()
  session.dispose()
  assert.deepEqual(writes, ['playback', 'auto', 'playback', 'auto'])
})

test('pagehide releases playback even before a visibility event and disposal fences pageshow', () => {
  const { session, writes, view, gesture } = fixture()
  session.setEnabled(true)
  gesture()
  view.dispatchEvent(new Event('pagehide'))
  assert.deepEqual(writes, ['playback', 'auto'])
  view.dispatchEvent(new Event('pageshow'))
  assert.equal(writes.at(-1), 'playback')
  session.dispose()
  view.dispatchEvent(new Event('pageshow'))
  assert.deepEqual(writes, ['playback', 'auto', 'playback', 'auto'])
})

test('disposing a hidden world clears its intent before the next visit', () => {
  const { session, writes, visible, gesture } = fixture()
  session.setEnabled(true)
  gesture()
  visible(false)
  session.dispose()
  visible(true)
  session.setEnabled(true)
  assert.deepEqual(writes, ['playback', 'auto'])
  gesture()
  session.dispose()
  assert.deepEqual(writes, ['playback', 'auto', 'playback', 'auto'])
})

test('absent, incomplete and restricted audio sessions leave sound controls usable', () => {
  const incomplete = {}
  for (const nav of [{}, { audioSession: incomplete },
    { get audioSession() { throw Error('unavailable') } },
    { audioSession: { set type(value) { throw Error('read only') } } }]) {
    const session = createPlaybackSession(nav, new EventTarget())
    session.setEnabled(true)
    session.authorize()
    session.setEnabled(false)
    session.dispose()
  }
  assert.deepEqual(incomplete, {})
})
