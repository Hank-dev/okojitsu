import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyGameDraftPatches,
  createBlankGameDraft,
  createGameDraftFromGame,
} from '../src/sharedGameDrafts.ts'
import { D1GameDraftStore } from '../src/server/gameDraftStore.ts'
import { sqliteDatabase } from './support/sqlite.ts'
import type { Game } from '../src/types.ts'

const customGame: Game = {
  id: 'custom-turtle',
  title: 'Turtle Circle',
  category: 'turtle',
  source: 'custom',
  level: 'beginner',
  type: 'mixed',
  startingPosition: 'Start seated.',
  players: [
    { role: 'Player 1', objective: 'Stay compact.', winCondition: '', constraints: [] },
    { role: 'Player 2', objective: 'Create movement.', winCondition: '', constraints: [] },
  ],
  constraints: [],
  designRationale: '',
  tags: ['turtle'],
  skills: ['connection'],
  progression: null,
  sourceUrl: null,
}

test('returns the existing active draft for the same source game', async () => {
  const store = new D1GameDraftStore(sqliteDatabase().db)
  const created = await store.create(createGameDraftFromGame('draft-1', customGame, 'replace'))
  const existing = await store.findBySourceGameId(customGame.id)

  assert.equal(created?.id, existing?.id)
})

test('rejects a stale revision without overwriting a newer field patch', async () => {
  const store = new D1GameDraftStore(sqliteDatabase().db)
  const draft = await store.create(createBlankGameDraft('draft-1'))
  const first = applyGameDraftPatches(draft!, [{ path: 'title', value: 'First title' }])
  assert.ok(await store.replaceIfRevision(first, 0))

  const stale = applyGameDraftPatches(draft!, [{ path: 'source', value: 'Seminar' }])
  assert.equal(await store.replaceIfRevision(stale, 0), null)
  assert.equal((await store.get(draft!.id))?.game.title, 'First title')
  assert.equal((await store.get(draft!.id))?.game.source, '')
})

test('applies shared constraints independently of player constraints', () => {
  const draft = createGameDraftFromGame('shared-constraints', customGame, 'replace')
  const updated = applyGameDraftPatches(draft, [{ path: 'constraints', value: ['Stay in bounds.', 'Reset after a score.'] }])

  assert.deepEqual(updated.game.constraints, ['Stay in bounds.', 'Reset after a score.'])
  assert.deepEqual(updated.game.players.map(player => player.constraints), [[], []])
})

test('persists a publishing claim at its new revision', async () => {
  const store = new D1GameDraftStore(sqliteDatabase().db)
  const draft = await store.create(createBlankGameDraft('draft-claim'))
  assert.ok(draft)

  const claimed = await store.replaceIfRevision({ ...draft, isPublishing: true }, draft.revision)

  assert.equal(claimed?.isPublishing, true)
  assert.equal((await store.get(draft.id))?.isPublishing, true)
})

test('reads a legacy D1 payload without publishing state as unclaimed', async () => {
  const { db, sqlite } = sqliteDatabase()
  const draft = createBlankGameDraft('legacy-draft')
  const { isPublishing: _, ...legacyDraft } = draft
  sqlite.prepare('INSERT INTO game_drafts (id, source_game_id, payload_json, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(draft.id, draft.sourceGameId, JSON.stringify(legacyDraft), draft.revision, draft.createdAt, draft.updatedAt)

  const stored = await new D1GameDraftStore(db).get(draft.id)

  assert.equal(stored?.isPublishing, false)
  assert.equal(stored?.id, draft.id)
})

test('does not discard a publishing claim through a stale revision', async () => {
  const store = new D1GameDraftStore(sqliteDatabase().db)
  const draft = await store.create(createBlankGameDraft('draft-discard'))
  assert.ok(draft)
  const claimed = await store.replaceIfRevision({ ...draft, isPublishing: true }, draft.revision)
  assert.ok(claimed)

  assert.equal(await store.deleteIfRevision(draft.id, draft.revision), false)
  assert.equal((await store.get(draft.id))?.isPublishing, true)
  assert.equal(await store.deleteIfRevision(draft.id, claimed.revision), true)
})

test('summarizes and retrieves valid active drafts using stored timestamps', async () => {
  const store = new D1GameDraftStore(sqliteDatabase().db)
  const draft = await store.create(createGameDraftFromGame('draft-1', customGame, 'replace'))
  assert.ok(draft)

  assert.deepEqual(await store.list(), [{
    id: 'draft-1',
    sourceGameId: 'custom-turtle',
    title: 'Turtle Circle',
    isEmpty: false,
    updatedAt: draft.updatedAt,
  }])
  assert.deepEqual(await store.get('draft-1'), draft)
  assert.equal(await store.get('missing'), null)
})

test('allows multiple new-game drafts but rejects a second active source-game draft', async () => {
  const store = new D1GameDraftStore(sqliteDatabase().db)

  assert.ok(await store.create(createBlankGameDraft('new-1')))
  assert.ok(await store.create(createBlankGameDraft('new-2')))
  assert.ok(await store.create(createGameDraftFromGame('source-1', customGame, 'replace')))
  assert.equal(await store.create(createGameDraftFromGame('source-2', customGame, 'replace')), null)
})

test('deletes an active draft and reports whether it existed', async () => {
  const store = new D1GameDraftStore(sqliteDatabase().db)
  await store.create(createBlankGameDraft('draft-1'))

  assert.equal(await store.delete('draft-1'), true)
  assert.equal(await store.delete('draft-1'), false)
  assert.equal(await store.get('draft-1'), null)
})

test('automatically discards stale empty game drafts on list while keeping fresh or non-empty drafts', async () => {
  const { db, sqlite } = sqliteDatabase()
  const store = new D1GameDraftStore(db)
  const stale = await store.create(createBlankGameDraft('stale-empty'))
  const fresh = await store.create(createBlankGameDraft('fresh-empty'))
  const edited = await store.create(createGameDraftFromGame('stale-edited', customGame, 'replace'))
  assert.ok(stale && fresh && edited)
  const oldTimestamp = new Date(Date.now() - 20 * 60 * 1000).toISOString()
  sqlite.prepare('UPDATE game_drafts SET updated_at = ? WHERE id IN (?, ?)').run(oldTimestamp, stale.id, edited.id)

  const listed = await store.list()
  assert.deepEqual(listed.map(item => item.id).sort(), ['fresh-empty', 'stale-edited'])
  assert.equal(await store.get('stale-empty'), null)
})

test('stale game cleanup preserves and lists an edit saved after the scan', async () => {
  const { db, sqlite } = sqliteDatabase()
  const store = new D1GameDraftStore(db)
  const draft = await store.create(createBlankGameDraft('race'))
  assert.ok(draft)
  sqlite.prepare('UPDATE game_drafts SET updated_at = ? WHERE id = ?').run('2000-01-01T00:00:00Z', draft.id)
  const listing = store.list()
  assert.ok(await store.replaceIfRevision(applyGameDraftPatches(draft, [{ path: 'title', value: 'New edit' }]), draft.revision))
  assert.equal((await listing)[0]?.title, 'New edit')
  assert.equal((await store.get(draft.id))?.revision, 1)
})
