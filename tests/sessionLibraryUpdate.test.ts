import assert from 'node:assert/strict'
import test from 'node:test'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { normalizeGameTitles } from '../src/gameTitles.ts'
import { createWorker } from '../src/server/worker.ts'
import { D1CustomCategoryStore, D1CustomGameStore, D1DeletedSeedGameStore } from '../src/server/customGameStore.ts'
import { D1SessionStore } from '../src/server/sessionStore.ts'
import { D1GameDraftStore } from '../src/server/gameDraftStore.ts'
import { createGameDraftFromGame, isGameDraft } from '../src/sharedGameDrafts.ts'
import { createBlankSessionDraft, createSessionDraftFromSession, isSessionDraft } from '../src/sharedSessionDrafts.ts'
import { isSessionGame } from '../src/sharedSessions.ts'
import { cloneSessionGame, createSessionGameVariation, resolveSessionGame, sameGameContent, updateLibraryGameFromVariation } from '../src/sessionGameVariations.ts'
import { getPresentedSharedConstraints, getPresentedTaskObjective, getPresentedTaskFocus, getSourceDocumentRationale } from '../src/sourceDocumentPresentation.ts'
import type { Game, SessionPlan } from '../src/types.ts'
import { sqliteDatabase } from './support/sqlite.ts'

const source = SEED_GAMES.find(game => game.id === 'seminar-completing-full-pin-side')!
function variation() {
  const result = createSessionGameVariation(source)
  result.title = 'Improved game'
  result.players[0].objective = result.players[0].winCondition = 'Keep both hands on the mat'
  result.players[0].taskFocus = ['My new focus']
  result.constraints = ['Reset when someone wins', 'No sleeve grips']
  result.designRationale = 'My improved rationale'
  return result
}
function fixture() {
  const { db, sqlite } = sqliteDatabase()
  const games = new D1CustomGameStore(db), sessions = new D1SessionStore(db)
  let admin = true
  const worker = createWorker({ store: sessions, gameStore: games,
    categoryStore: new D1CustomCategoryStore(db), deletedSeedGameStore: new D1DeletedSeedGameStore(db),
    draftStore: new D1GameDraftStore(db), seedSessions: [], isAdmin: async () => admin,
    fetchAsset: async () => new Response('asset'),
  })
  const update = (expectedGame = source, adjustment = variation()) => worker.fetch(new Request(`https://okojitsu.test/api/games/${source.id}/session-update`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expectedGame, variation: adjustment }),
  }))
  return { db, sqlite, games, sessions, update, setAdmin: (next: boolean) => { admin = next } }
}
function plan(id: string): SessionPlan {
  return { ...createBlankSessionDraft(id).session, id, title: 'Existing class', date: '2026-10-01', duration: 17,
    ownerId: 'coach-1', ownerName: 'Coach One', notes: 'Session note',
    games: [{ gameId: 'other', duration: 3 }, { gameId: source.id, duration: 9, notes: 'Pair by size' }, { gameId: 'last', duration: 5 }],
  }
}

test('updates the original seed game while retaining taxonomy, provenance and progression', async () => {
  const f = fixture()
  try {
    const adjustment = variation()
    adjustment.category = 'tampered-category'
    adjustment.source = 'tampered-source'
    adjustment.tags = ['tampered-tag']
    const response = await f.update(source, adjustment)
    assert.equal(response.status, 200)
    const { game } = await response.json() as { game: Game }
    assert.equal(game.id, source.id)
    assert.equal(game.category, source.category)
    assert.equal(game.source, source.source)
    assert.deepEqual(game.tags, source.tags)
    assert.deepEqual(game.progression, source.progression)
    assert.equal(game.title, 'Improved game')
    assert.equal(getPresentedTaskObjective(game, 0), 'Keep both hands on the mat')
    assert.deepEqual(getPresentedTaskFocus(game, 0), ['My new focus'])
    assert.deepEqual(getPresentedSharedConstraints(game), adjustment.constraints)
    assert.equal(getSourceDocumentRationale(game), 'My improved rationale')
    assert.deepEqual(await f.games.list(), [game])
    const editDraft = createGameDraftFromGame('edit-improved', game, 'replace', source.id)
    assert.equal(isGameDraft(editDraft), true)
    assert.equal(editDraft.game.instructionsEdited, true)
  } finally { f.sqlite.close() }
})

test('preserves previous saved sessions, variations, slot order, ownership, timing and notes', async () => {
  const f = fixture()
  try {
    const saved = plan('existing')
    const adjusted = plan('already-adjusted')
    adjusted.games[1].variation = { ...variation(), title: 'Existing session adjustment' }
    await f.sessions.create(saved); await f.sessions.create(adjusted)
    const response = await f.update()
    assert.equal(response.status, 200)
    const { game } = await response.json() as { game: Game }
    const reload = (await f.sessions.get(saved.id))!
    const catalogue = new Map([[game.id, game]])
    assert.equal(resolveSessionGame(reload.games[1], catalogue)?.title, source.title)
    assert.equal(getPresentedTaskObjective(resolveSessionGame(reload.games[1], catalogue)!, 0), getPresentedTaskObjective(source, 0))
    assert.equal(resolveSessionGame({ gameId: source.id, duration: 6 }, catalogue)?.title, 'Improved game')
    const { snapshot, ...slot } = reload.games[1]
    assert.ok(snapshot)
    assert.equal(reload.games[1].variation, undefined)
    assert.deepEqual(slot, saved.games[1])
    assert.deepEqual({ ...reload, games: reload.games.map(item => { const { snapshot: _snapshot, ...rest } = item; return rest }) }, saved)
    assert.deepEqual(await f.sessions.get(adjusted.id), adjusted)
    assert.equal(isSessionDraft(createSessionDraftFromSession('copy', reload)), true)
    const copied = cloneSessionGame(reload.games[1])
    copied.snapshot!.title = 'Changed copy'
    assert.equal(reload.games[1].snapshot!.title, source.title)
    assert.equal(isSessionGame({ ...reload.games[1], snapshot: {} }), false)

    await f.sessions.create(plan('after-first-update'))
    assert.equal((await f.update(game, { ...variation(), title: 'Second improvement' })).status, 200)
    assert.equal((await f.sessions.get(saved.id))!.games[1].snapshot!.title, source.title)
    assert.equal((await f.sessions.get('after-first-update'))!.games[1].snapshot!.title, 'Improved game')
  } finally { f.sqlite.close() }
})

test('requires administrative permission and complete matching inputs', async () => {
  const f = fixture()
  try {
    f.setAdmin(false)
    assert.equal((await f.update()).status, 401)
    assert.deepEqual(await f.games.list(), [])
    f.setAdmin(true)
    assert.equal((await f.update({ ...source, id: 'another-game' })).status, 400)
    assert.equal((await f.update(source, { ...variation(), startingPosition: ' ' })).status, 400)
    assert.equal((await f.update(source, { ...variation(), id: source.id })).status, 400)
    assert.deepEqual(await f.games.list(), [])
  } finally { f.sqlite.close() }
})

test('updates an existing library override from its cleaned title and keeps saved session instructions', async () => {
  const f = fixture()
  try {
    const stored = { ...source, title: `${source.title} (Club)` }
    await f.games.create(stored)
    const saved = plan('source-label-session')
    await f.sessions.create(saved)
    const response = await f.update(normalizeGameTitles(stored))
    assert.equal(response.status, 200)
    const { game } = await response.json() as { game: Game }
    const { games } = (await f.sessions.get(saved.id))!
    assert.equal(resolveSessionGame(games[1], new Map([[game.id, game]]))?.title, source.title)
    const oldSnapshot = createSessionGameVariation(stored)
    assert.equal(resolveSessionGame({ ...games[1], snapshot: oldSnapshot }, new Map())?.title, source.title)
    assert.equal(oldSnapshot.title, stored.title)
  } finally { f.sqlite.close() }
})

test('rejects stale edits, deleted originals and open library drafts without changing saved sessions', async () => {
  const f = fixture()
  try {
    const saved = plan('untouched')
    await f.sessions.create(saved)
    assert.equal((await f.update({ ...source, title: 'Stale title' })).status, 409)
    assert.deepEqual(await f.sessions.get(saved.id), saved)
    const draft = createGameDraftFromGame('pending-library-edit', source, 'create', source.id)
    await new D1GameDraftStore(f.db).create(draft)
    assert.equal((await f.update()).status, 409)
    assert.deepEqual(await f.sessions.get(saved.id), saved)
    assert.deepEqual(await f.games.list(), [])
    await new D1GameDraftStore(f.db).delete(draft.id)
    await f.games.delete(source.id, { seed: true })
    assert.equal((await f.update()).status, 404)
    assert.deepEqual(await f.sessions.get(saved.id), saved)
  } finally { f.sqlite.close() }
})

test('a concurrent library edit fails the write fence and leaves saved sessions untouched', async () => {
  const f = fixture()
  try {
    await f.games.create(source)
    const saved = plan('race-session')
    await f.sessions.create(saved)
    const originalBatch = f.db.batch.bind(f.db)
    f.db.batch = async statements => {
      await f.games.replace(source.id, { ...source, title: 'Concurrent edit' })
      return originalBatch(statements)
    }
    assert.equal(await f.games.updateFromSession(source, updateLibraryGameFromVariation(source, variation())), null)
    assert.deepEqual(await f.sessions.get(saved.id), saved)
    assert.equal((await f.games.list())[0].title, 'Concurrent edit')
  } finally { f.sqlite.close() }
})

test('a failed library write rolls back the session snapshots', async () => {
  const f = fixture()
  try {
    const saved = plan('rollback-session')
    await f.sessions.create(saved)
    f.sqlite.exec("CREATE TRIGGER fail_game_update BEFORE INSERT ON custom_games BEGIN SELECT RAISE(ABORT, 'simulated failure'); END")
    assert.equal((await f.update()).status, 500)
    assert.deepEqual(await f.sessions.get(saved.id), saved)
    assert.deepEqual(await f.games.list(), [])
  } finally { f.sqlite.close() }
})

test('content revision checks ignore JSON key order and preserve changed fields', () => {
  assert.equal(sameGameContent(source, Object.fromEntries(Object.entries(source).reverse()) as unknown as Game), true)
  assert.equal(sameGameContent(source, { ...source, title: 'Changed' }), false)
})
