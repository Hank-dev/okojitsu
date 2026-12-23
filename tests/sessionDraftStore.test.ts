import assert from 'node:assert/strict'
import test from 'node:test'
import { applySessionDraftPatches, createBlankSessionDraft, createSessionDraftFromSession } from '../src/sharedSessionDrafts.ts'
import { D1SessionDraftStore } from '../src/server/sessionDraftStore.ts'
import { sqliteDatabase } from './support/sqlite.ts'

test('revision-replaces, summarizes, and deletes a stored session draft', async () => {
  const store = new D1SessionDraftStore(sqliteDatabase().db)
  const created = await store.create(createBlankSessionDraft('draft-session'))
  assert.ok(created)
  const updated = applySessionDraftPatches(created, [{ path: 'title', value: 'Friday plan' }, { path: 'games', value: [{ gameId: 'guard-game', duration: 6 }] }])
  const saved = await store.replaceIfRevision(updated, created.revision)

  assert.equal(saved?.revision, 1)
  assert.deepEqual(await store.list(), [{ id: 'draft-session', title: 'Friday plan', updatedAt: saved!.updatedAt }])
  assert.equal(await store.replaceIfRevision(updated, created.revision), null)
  assert.equal(await store.deleteIfRevision(created.id, created.revision), false)
  assert.equal(await store.deleteIfRevision(created.id, saved!.revision), true)
})

test('automatically discards stale empty session drafts on list while keeping fresh or non-empty drafts', async () => {
  const { db, sqlite } = sqliteDatabase()
  const store = new D1SessionDraftStore(db)
  const stale = await store.create(createBlankSessionDraft('stale-empty'))
  const fresh = await store.create(createBlankSessionDraft('fresh-empty'))
  const edited = await store.create(applySessionDraftPatches(createBlankSessionDraft('stale-edited'), [{ path: 'title', value: 'Real class' }]))
  assert.ok(stale && fresh && edited)
  const oldTimestamp = new Date(Date.now() - 20 * 60 * 1000).toISOString()
  sqlite.prepare('UPDATE session_drafts SET updated_at = ? WHERE id IN (?, ?)').run(oldTimestamp, stale.id, edited.id)

  const listed = await store.list()
  assert.deepEqual(listed.map(item => item.id).sort(), ['fresh-empty', 'stale-edited'])
  assert.equal(await store.get('stale-empty'), null)
})

test('stale session cleanup preserves and lists a date saved after the scan', async () => {
  const { db, sqlite } = sqliteDatabase()
  const store = new D1SessionDraftStore(db)
  const draft = await store.create(createBlankSessionDraft('race'))
  assert.ok(draft)
  sqlite.prepare('UPDATE session_drafts SET updated_at = ? WHERE id = ?').run('2000-01-01T00:00:00Z', draft.id)
  const listing = store.list()
  const changed = applySessionDraftPatches(draft, [{ path: 'date', value: '2099-12-31' }])
  assert.ok(await store.replaceIfRevision(changed, draft.revision))
  assert.equal((await listing)[0]?.id, draft.id)
  assert.equal((await store.get(draft.id))?.session.date, '2099-12-31')
})

test('list and get read the same legacy session draft', async () => {
  const { db, sqlite } = sqliteDatabase()
  const store = new D1SessionDraftStore(db)
  const { isPublishing: _, initialDate: __, ...legacy } = createBlankSessionDraft('legacy')
  legacy.session.title = 'Earlier plan'
  sqlite.prepare('INSERT INTO session_drafts (id, payload_json, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run(legacy.id, JSON.stringify(legacy), 0, legacy.createdAt, legacy.updatedAt)
  assert.equal((await store.get(legacy.id))?.isPublishing, false)
  assert.equal((await store.list())[0]?.title, 'Earlier plan')
})

test('includes replace metadata on edit draft summaries', async () => {
  const store = new D1SessionDraftStore(sqliteDatabase().db)
  const source = {
    id: 'session-live',
    title: 'TTBJJ Tirsdag',
    date: '2026-12-15',
    duration: 6,
    level: 'all-levels',
    focus: 'Passing',
    notes: '',
    games: [{ gameId: 'guard-game', duration: 6 }],
  }
  const created = await store.create(createSessionDraftFromSession('edit-live', source, 'replace'))
  assert.ok(created)
  assert.deepEqual(await store.list(), [{
    id: 'edit-live',
    title: 'TTBJJ Tirsdag',
    updatedAt: created.updatedAt,
    publishMode: 'replace',
    sourceSessionId: 'session-live',
  }])
})
