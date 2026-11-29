import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { mountHook } from './support/hookHarness.mjs'
import * as gameModel from '../src/sharedGameDrafts.ts'
import * as sessionModel from '../src/sharedSessionDrafts.ts'
import * as queue from '../src/liveDraftQueue.ts'

const models = [
  { name: 'game', create: gameModel.createBlankGameDraft, apply: gameModel.applyGameDraftPatches, merge: gameModel.mergeRemoteDraft },
  { name: 'session', create: sessionModel.createBlankSessionDraft, apply: sessionModel.applySessionDraftPatches, merge: sessionModel.mergeRemoteSessionDraft },
]

function mount(model, patch) {
  const name = model.name === 'game' ? 'Game' : 'Session'
  const initial = model.create('hook-test')
  let server = initial
  const save = async (id, patches) => {
    if (patch) return patch(id, patches, saveDefault)
    return saveDefault(id, patches)
  }
  const saveDefault = async (_id, patches) => {
    server = { ...model.apply(server, patches), revision: server.revision + 1 }
    return server
  }
  return mountHook(new URL(`../src/useLive${name}Draft.ts`, import.meta.url), `useLive${name}Draft`, initial, {
    ...queue,
    [`apply${name}DraftPatches`]: model.apply,
    [model.name === 'game' ? 'mergeRemoteDraft' : 'mergeRemoteSessionDraft']: model.merge,
    [`patch${name}Draft`]: save,
    [`fetch${name}Draft`]: async () => server,
    [`publish${name}Draft`]: async () => server[model.name],
    [`delete${name}Draft`]: async () => {},
  })
}

for (const model of models) {
  test(`${model.name} save retains a failed patch for explicit retry without a request loop`, async () => {
    let calls = 0, failing = true
    const hook = mount(model, async (id, patches, save) => {
      calls++
      // A regression may issue a second request; keep it pending so the test
      // can report the extra attempt instead of entering an endless microtask loop.
      if (failing && calls > 1) return new Promise(() => {})
      if (failing) throw Object.assign(new Error('Unavailable'), { status: 500 })
      return save(id, patches)
    })
    hook.result.update({ path: 'title', value: 'Retained edit' })
    hook.advance(400)
    await setImmediate()
    assert.equal(calls, 1)
    assert.equal(hook.render().status, 'error')
    assert.equal(hook.result.getDraft()[model.name].title, 'Retained edit')
    failing = false
    assert.equal(await hook.result.retry(), true)
    assert.equal(calls, 2)
    assert.equal(hook.render().status, 'saved')
    hook.unmount()
  })

  test(`${model.name} save sends a newer same-path edit after the older request fails`, async () => {
    const values = []
    let rejectFirst
    const hook = mount(model, async (id, patches, save) => {
      values.push(patches[0].value)
      if (values.length === 1) return new Promise((_resolve, reject) => { rejectFirst = reject })
      return save(id, patches)
    })
    hook.result.update({ path: 'title', value: 'First edit' })
    hook.advance(400)
    hook.result.update({ path: 'title', value: 'Latest edit' })
    rejectFirst(Object.assign(new Error('Unavailable'), { status: 500 }))
    await setImmediate()
    assert.deepEqual(values, ['First edit', 'Latest edit'])
    assert.equal(hook.render().status, 'saved')
    assert.equal(hook.result.getDraft()[model.name].title, 'Latest edit')
    hook.advance(400)
    await setImmediate()
    assert.equal(values.length, 2)
    hook.unmount()
  })

  test(`${model.name} close drains an immediate edit and exposes a current stable snapshot`, async () => {
    let calls = 0
    const hook = mount(model, async (id, patches, save) => { calls++; return save(id, patches) })
    const getDraft = hook.result.getDraft
    const close = hook.result.close
    hook.result.update({ path: 'title', value: 'Saved before exit' })
    const first = hook.result.close(), second = hook.result.close()
    assert.equal(first, second)
    assert.equal(await first, true)
    assert.equal(calls, 1)
    assert.equal(hook.result.getDraft()[model.name].title, 'Saved before exit')
    assert.equal(hook.result.getDraft().revision, 1)
    hook.render()
    assert.equal(hook.result.getDraft, getDraft)
    assert.equal(hook.result.close, close)
    hook.unmount()
  })

  test(`${model.name} rejects an invalid edit without poisoning the save queue`, async () => {
    let calls = 0
    const hook = mount(model, async (id, patches, save) => { calls++; return save(id, patches) })
    const patch = model.name === 'game' ? { path: 'unapproved', value: 'bad' } : { path: 'date', value: '2026-02-30' }
    assert.throws(() => hook.result.update(patch), /Invalid.*patch/)
    assert.equal(await hook.result.close(), true)
    assert.equal(calls, 0)
    assert.equal(hook.render().status, 'saved')
    hook.unmount()
  })
}

test('session date can be cleared, saved and completed during editing', async () => {
  const hook = mount(models[1])
  hook.result.update({ path: 'date', value: '' })
  assert.equal(hook.result.getDraft().session.date, '')
  assert.equal(await hook.result.close(), true)
  hook.result.update({ path: 'date', value: '2028-02-29' })
  assert.equal(await hook.result.close(), true)
  assert.equal(hook.result.getDraft().session.date, '2028-02-29')
  hook.unmount()
})
