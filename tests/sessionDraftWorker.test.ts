import assert from 'node:assert/strict'
import test from 'node:test'
import { applySessionDraftPatches, createBlankSessionDraft, createSessionDraftFromSession } from '../src/sharedSessionDrafts.ts'
import { createWorker } from '../src/server/worker.ts'
import { D1SessionStore } from '../src/server/sessionStore.ts'
import { D1SessionDraftStore } from '../src/server/sessionDraftStore.ts'
import { sqliteDatabase } from './support/sqlite.ts'
import type { SessionPlan } from '../src/types.ts'

function request(path: string, init?: RequestInit) {
  return new Request(`https://okojitsu.test${path}`, init)
}

function stores() {
  const { db, sqlite } = sqliteDatabase()
  return { store: new D1SessionStore(db), sessionDraftStore: new D1SessionDraftStore(db), sqlite }
}

test('saves and publishes technique blocks between games through the worker and database', async () => {
  const storage = stores()
  const worker = createWorker({ ...storage, seedSessions: [], isAdmin: async () => true, fetchAsset: async () => new Response('asset') })
  const draft = createBlankSessionDraft('hybrid-draft')
  assert.equal((await worker.fetch(request('/api/session-drafts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(draft) }))).status, 201)
  const blocks = [{ gameId: 'game-a', duration: 6 }, { gameId: 'technique-1', kind: 'technique', title: 'Armbar', text: 'Control the wrist\nTurn the hips', duration: 4 }, { gameId: 'game-b', duration: 7 }]
  const patched = await worker.fetch(request('/api/session-drafts/hybrid-draft', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ patches: [{ path: 'games', value: blocks }] }) }))
  assert.equal(patched.status, 200)
  assert.deepEqual((await (await worker.fetch(request('/api/session-drafts/hybrid-draft'))).json()).draft.session.games, blocks)
  const published = await worker.fetch(request('/api/session-drafts/hybrid-draft/publish', { method: 'POST' }))
  assert.equal(published.status, 201)
  const saved = (await (await worker.fetch(request('/api/sessions'))).json()).sessions[0]
  assert.deepEqual(saved.games, blocks)
  assert.equal(saved.duration, 17)
})

test('keeps a live session draft private until an admin publishes it', async () => {
  let isAdmin = false
  const storage = stores()
  const worker = createWorker({
    ...storage,
    seedSessions: [],
    isAdmin: async () => isAdmin,
    fetchAsset: async () => new Response('asset'),
  })
  const draft = applySessionDraftPatches(createBlankSessionDraft('draft-session'), [{ path: 'games', value: [{ gameId: 'guard-game', duration: 6 }] }])

  const forbidden = await worker.fetch(request('/api/session-drafts', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(draft),
  }))
  assert.equal(forbidden.status, 401)

  isAdmin = true
  const created = await worker.fetch(request('/api/session-drafts', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(draft),
  }))
  assert.equal(created.status, 201)

  const patched = await worker.fetch(request('/api/session-drafts/draft-session', {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ patches: [{ path: 'title', value: 'Collaborative class' }] }),
  }))
  assert.equal(patched.status, 200)

  assert.deepEqual(await (await worker.fetch(request('/api/session-drafts'))).json(), {
    drafts: [{ id: 'draft-session', title: 'Collaborative class', updatedAt: (await (await worker.fetch(request('/api/session-drafts/draft-session'))).json()).draft.updatedAt }],
  })

  const published = await worker.fetch(request('/api/session-drafts/draft-session/publish', { method: 'POST' }))
  assert.equal(published.status, 201)
  assert.equal((await published.json()).session.title, 'Collaborative class')
  assert.deepEqual(await (await worker.fetch(request('/api/session-drafts'))).json(), { drafts: [] })
  assert.equal((await (await worker.fetch(request('/api/sessions'))).json()).sessions[0].title, 'Collaborative class')
})

test('allows an administrator to discard an unfinished live session draft', async () => {
  const worker = createWorker({
    ...stores(),
    seedSessions: [],
    isAdmin: async () => true,
    fetchAsset: async () => new Response('asset'),
  })
  const draft = createBlankSessionDraft('discard-session')
  assert.equal((await worker.fetch(request('/api/session-drafts', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(draft),
  }))).status, 201)

  assert.equal((await worker.fetch(request('/api/session-drafts/discard-session', { method: 'DELETE' }))).status, 204)
  assert.equal((await worker.fetch(request('/api/session-drafts/discard-session'))).status, 404)
  assert.deepEqual(await (await worker.fetch(request('/api/sessions'))).json(), { sessions: [] })
})

test('publishes an edit draft by replacing the existing session', async () => {
  const storage = stores()
  const source: SessionPlan = {
    id: 'existing-session', title: 'Original title', date: '2026-09-12T10:00:00.000Z', duration: 6,
    level: 'beginner', focus: '', notes: '', games: [{ gameId: 'guard-game', duration: 6 }],
  }
  await storage.store.create(source)
  const worker = createWorker({
    ...storage,
    seedSessions: [],
    isAdmin: async () => true,
    fetchAsset: async () => new Response('asset'),
  })
  const draft = applySessionDraftPatches(
    createSessionDraftFromSession('edit-session', source, 'replace'),
    [{ path: 'title', value: 'Updated title' }],
  )

  assert.equal((await worker.fetch(request('/api/session-drafts', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(draft),
  }))).status, 201)
  const published = await worker.fetch(request('/api/session-drafts/edit-session/publish', { method: 'POST' }))

  assert.equal(published.status, 201)
  assert.equal((await published.json()).session.id, source.id)
  assert.deepEqual((await (await worker.fetch(request('/api/sessions'))).json()).sessions.map((session: SessionPlan) => session.title), ['Updated title'])
})

test('rejects publishing a blank date without losing its editable draft', async () => {
  const storage = stores()
  const worker = createWorker({ ...storage, seedSessions: [], isAdmin: async () => true, fetchAsset: async () => new Response('asset') })
  const draft = applySessionDraftPatches(createBlankSessionDraft('blank-date'), [
    { path: 'date', value: '' }, { path: 'games', value: [{ gameId: 'guard-game', duration: 6 }] },
  ])
  await storage.sessionDraftStore.create(draft)
  const response = await worker.fetch(request('/api/session-drafts/blank-date/publish', { method: 'POST' }))
  assert.equal(response.status, 400)
  assert.equal((await storage.sessionDraftStore.get(draft.id))?.isPublishing, false)
  assert.deepEqual(await storage.store.list(), [])
})

test('retries publication after a cleanup failure without leaving a partial final session', async () => {
  const storage = stores()
  const worker = createWorker({ ...storage, seedSessions: [], isAdmin: async () => true, fetchAsset: async () => new Response('asset') })
  const draft = applySessionDraftPatches(createBlankSessionDraft('cleanup-failure'), [{ path: 'games', value: [{ gameId: 'guard-game', duration: 6 }] }])
  await storage.sessionDraftStore.create(draft)
  storage.sqlite.exec("CREATE TRIGGER fail_draft_cleanup BEFORE DELETE ON session_drafts BEGIN SELECT RAISE(ABORT, 'cleanup failed'); END")
  assert.equal((await worker.fetch(request('/api/session-drafts/cleanup-failure/publish', { method: 'POST' }))).status, 500)
  assert.deepEqual(await storage.store.list(), [])
  assert.equal((await storage.sessionDraftStore.get(draft.id))?.isPublishing, false)
  storage.sqlite.exec('DROP TRIGGER fail_draft_cleanup')
  assert.equal((await worker.fetch(request('/api/session-drafts/cleanup-failure/publish', { method: 'POST' }))).status, 201)
  assert.equal((await storage.store.list()).length, 1)
  assert.equal(await storage.sessionDraftStore.get(draft.id), null)
})

test('discarding only an empty session draft respects newly saved edits', async () => {
  const storage = stores()
  const worker = createWorker({ ...storage, seedSessions: [], isAdmin: async () => true, fetchAsset: async () => new Response('asset') })
  const draft = createBlankSessionDraft('keep-planning')
  await storage.sessionDraftStore.create(draft)
  const url = '/api/session-drafts/' + draft.id + '?onlyIfEmpty=1'
  await storage.sessionDraftStore.replaceIfRevision(applySessionDraftPatches(draft, [{ path: 'level', value: 'advanced' }]), 0)
  assert.equal((await worker.fetch(request(url, { method: 'DELETE' }))).status, 409)
  assert.equal((await storage.sessionDraftStore.get(draft.id))?.session.level, 'advanced')
})
