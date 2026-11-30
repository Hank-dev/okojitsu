import assert from 'node:assert/strict'
import test from 'node:test'
import { D1SessionStore } from '../src/server/sessionStore.ts'
import { applySessionDraftPatches, createBlankSessionDraft } from '../src/sharedSessionDrafts.ts'
import { D1SessionDraftStore } from '../src/server/sessionDraftStore.ts'
import { sqliteDatabase } from './support/sqlite.ts'

function publicationStores() {
  const { db, sqlite } = sqliteDatabase()
  return { store: new D1SessionStore(db), drafts: new D1SessionDraftStore(db), sqlite }
}

async function claim(storage: ReturnType<typeof publicationStores>, id = 'publication') {
  const draft = applySessionDraftPatches(createBlankSessionDraft(id), [{ path: 'games', value: [{ gameId: 'guard-game', duration: 6 }] }])
  const created = await storage.drafts.create(draft)
  const claimed = await storage.drafts.replaceIfRevision({ ...created!, isPublishing: true }, created!.revision)
  assert.ok(claimed)
  return claimed
}

test('atomically publishes a claimed session and finds it by its id', async () => {
  const storage = publicationStores()
  const draft = await claim(storage)
  assert.deepEqual(await storage.store.publishDraft(draft.session, 'create', draft.id, draft.revision), { kind: 'saved', session: draft.session })
  assert.equal(await storage.drafts.get(draft.id), null)
  assert.deepEqual(await storage.store.get(draft.session.id), draft.session)
  assert.equal(await storage.store.get('absent'), null)
})

test('rolls back both create and replace publication when draft cleanup fails', async () => {
  for (const mode of ['create', 'replace'] as const) {
    const storage = publicationStores()
    const draft = await claim(storage)
    const original = { ...draft.session, title: 'Original title' }
    if (mode === 'replace') await storage.store.create(original)
    storage.sqlite.exec("CREATE TRIGGER fail_cleanup BEFORE DELETE ON session_drafts BEGIN SELECT RAISE(ABORT, 'cleanup failed'); END")
    await assert.rejects(storage.store.publishDraft(draft.session, mode, draft.id, draft.revision), /cleanup failed/)
    assert.deepEqual(await storage.store.get(draft.session.id), mode === 'replace' ? original : null)
    assert.deepEqual(await storage.drafts.get(draft.id), draft)
  }
})

test('rejects a lost publication claim without writing or deleting either record', async () => {
  for (const mode of ['create', 'replace'] as const) {
    const storage = publicationStores()
    const draft = await claim(storage)
    const original = { ...draft.session, title: 'Original title' }
    if (mode === 'replace') await storage.store.create(original)
    const newer = await storage.drafts.replaceIfRevision({ ...draft, isPublishing: false }, draft.revision)
    assert.deepEqual(await storage.store.publishDraft(draft.session, mode, draft.id, draft.revision), { kind: 'draft-conflict' })
    assert.deepEqual(await storage.store.get(draft.session.id), mode === 'replace' ? original : null)
    assert.deepEqual(await storage.drafts.get(draft.id), newer)
  }
})

test('retains the draft when replacing a missing session or colliding with an existing id', async () => {
  const storage = publicationStores()
  const draft = await claim(storage)
  assert.deepEqual(await storage.store.publishDraft(draft.session, 'replace', draft.id, draft.revision), { kind: 'session-conflict' })
  assert.deepEqual(await storage.drafts.get(draft.id), draft)
  const original = { ...draft.session, title: 'Existing title' }
  await storage.store.create(original)
  assert.deepEqual(await storage.store.publishDraft(draft.session, 'create', draft.id, draft.revision), { kind: 'session-conflict' })
  assert.deepEqual(await storage.store.get(draft.session.id), original)
  assert.deepEqual(await storage.drafts.get(draft.id), draft)
})
