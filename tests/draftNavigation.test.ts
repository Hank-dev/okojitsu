import assert from 'node:assert/strict'
import test from 'node:test'
import { createDraftNavigation } from '../src/draftNavigation.ts'

test('waits for nested and parent draft saves before navigation', async () => {
  const navigation = createDraftNavigation()
  const calls: string[] = []
  let release!: () => void
  navigation.register(async () => { calls.push('session saved'); return true })
  navigation.register(async () => { await new Promise<void>(resolve => { release = resolve }); calls.push('game saved'); return true })
  const pending = navigation.navigate(() => { calls.push('navigated') })
  assert.deepEqual(calls, [])
  release()
  assert.equal(await pending, true)
  assert.deepEqual(calls, ['game saved', 'session saved', 'navigated'])
})

test('keeps an editor mounted when saving fails and permits a later retry', async () => {
  const navigation = createDraftNavigation()
  let saved = false
  let navigated = false
  navigation.register(async () => saved)
  assert.equal(await navigation.navigate(() => { navigated = true }), false)
  assert.equal(navigated, false)
  saved = true
  assert.equal(await navigation.navigate(() => { navigated = true }), true)
  assert.equal(navigated, true)
})

test('unregisters closed editors and coalesces repeated navigation clicks', async () => {
  const navigation = createDraftNavigation()
  const unregister = navigation.register(async () => { throw new Error('closed editor') })
  unregister()
  let release!: () => void
  navigation.register(async () => { await new Promise<void>(resolve => { release = resolve }); return true })
  let navigations = 0
  const first = navigation.navigate(() => { navigations += 1 })
  const second = navigation.navigate(() => { navigations += 1 })
  assert.equal(first, second)
  release()
  await first
  assert.equal(navigations, 1)
})
