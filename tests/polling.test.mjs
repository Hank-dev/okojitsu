import assert from 'node:assert/strict'
import test from 'node:test'
import { mountHook } from './support/hookHarness.mjs'

test('polls while the page is visible and refreshes when the window regains focus or the network returns', () => {
  let visibility = 'visible'
  let calls = 0
  const documentListeners = new Map()
  const document = {
    get visibilityState() { return visibility },
    addEventListener: (type, listener) => documentListeners.set(type, listener),
    removeEventListener: type => documentListeners.delete(type),
  }
  // usePolling(refresh, intervalMs, enabled): the harness passes (initial, onPublished, ...args).
  const hook = mountHook(new URL('../src/usePolling.ts', import.meta.url), 'usePolling', () => { calls += 1 }, { document }, 30_000, [true])
  assert.equal(calls, 1, 'refreshes on mount')
  hook.advance(30_000)
  assert.equal(calls, 2)

  visibility = 'hidden'
  hook.advance(30_000)
  hook.emit('focus')
  assert.equal(calls, 2, 'a hidden page does not poll')

  visibility = 'visible'
  documentListeners.get('visibilitychange')()
  hook.emit('online')
  assert.equal(calls, 4)

  hook.unmount()
  hook.advance(60_000)
  hook.emit('focus')
  assert.equal(calls, 4, 'stops after unmount')
})
