import assert from 'node:assert/strict'
import test from 'node:test'
import type { CategoryMeta, Game } from '../src/types.ts'
import { createWorker } from '../src/server/worker.ts'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { mergeGamesWithOverrides } from '../src/library.ts'
import { D1CustomCategoryStore, D1CustomGameStore, D1DeletedSeedGameStore } from '../src/server/customGameStore.ts'
import { D1SessionStore } from '../src/server/sessionStore.ts'
import { sqliteDatabase } from './support/sqlite.ts'

const game: Game = {
  id: 'custom-turtle', title: 'Turtle Circle', category: 'turtle', source: 'custom', level: 'beginner', type: 'mixed',
  startingPosition: 'Start seated.',
  players: [
    { role: 'Player 1', objective: 'Stay compact.', winCondition: '', constraints: [] },
    { role: 'Player 2', objective: 'Create movement.', winCondition: '', constraints: [] },
  ],
  constraints: [], tags: ['turtle'], skills: ['connection'], progression: null, sourceUrl: null,
}
const category = { label: 'Turtle', emoji: '🐢', color: '#00ff88', description: 'Turtle games' } as CategoryMeta

function request(path: string, init?: RequestInit) {
  return new Request(`https://okojitsu.test${path}`, init)
}

test('serves custom games and categories publicly while protecting writes', async () => {
  let admin = false
  const { worker, sqlite, bulk, catalogue } = databaseWorker(async () => admin)
  try {
    assert.deepEqual(await catalogue(), { games: [], categories: {}, deletedSeedGameIds: [], deletedCategoryIds: [], simplifiedGameIds: [], reviewGameIds: [], seriesPlaces: {} })
    const writes: [string, string, unknown?][] = [
      ['/api/games/bulk', 'PUT', { games: [game] }],
      ['/api/categories', 'POST', { key: 'turtle', category }],
      ['/api/categories/turtle', 'DELETE'],
      ['/api/games/beginner-inside-position', 'DELETE'],
    ]
    for (const [path, method, body] of writes) {
      const response = await worker.fetch(request(path, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }))
      assert.equal(response.status, 401, `${method} ${path}`)
    }

    admin = true
    await bulk([game])
    const categoryResponse = await worker.fetch(request('/api/categories', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: 'turtle', category }),
    }))
    assert.equal(categoryResponse.status, 201)
    assert.equal((await worker.fetch(request('/api/games/beginner-inside-position', { method: 'DELETE' }))).status, 204)
    assert.deepEqual(await catalogue(), {
      games: [game], categories: { turtle: category }, deletedSeedGameIds: ['beginner-inside-position'], deletedCategoryIds: [], simplifiedGameIds: [], reviewGameIds: [], seriesPlaces: {}, deletionCandidateGameIds: [],
    })
  } finally { sqlite.close() }
})

function databaseWorker(isAdmin = async () => true) {
  const { db, sqlite } = sqliteDatabase()
  const worker = createWorker({
    store: new D1SessionStore(db), gameStore: new D1CustomGameStore(db),
    categoryStore: new D1CustomCategoryStore(db), deletedSeedGameStore: new D1DeletedSeedGameStore(db),
    isAdmin,
  } as Parameters<typeof createWorker>[0])
  async function bulk(games: Game[]) {
    const response = await worker.fetch(request('/api/games/bulk', {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ games }),
    }))
    assert.equal(response.status, 200)
  }
  async function catalogue() {
    const response = await worker.fetch(request('/api/games'))
    assert.equal(response.status, 200)
    return await response.json() as { games: Game[]; deletedSeedGameIds: string[]; simplifiedGameIds?: string[]; deletionCandidateGameIds?: string[] }
  }
  return { worker, sqlite, bulk, catalogue }
}

test('admins can mark and unmark built-in and custom games without modifying the games', async () => {
  let isAdmin = true
  const { worker, sqlite, bulk, catalogue } = databaseWorker(async () => isAdmin)
  const seedId = 'beginner-inside-position'
  const mark = (id: string, deletionCandidate: unknown) => worker.fetch(request(`/api/games/${id}`, {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ deletionCandidate }),
  }))

  try {
    await bulk([game])
    assert.equal((await mark(seedId, 'yes')).status, 400)
    assert.equal((await mark('missing-game', true)).status, 404)
    assert.equal((await mark(seedId, true)).status, 204)
    assert.equal((await mark(seedId, true)).status, 204)
    assert.equal((await mark(game.id, true)).status, 204)
    const marked = await catalogue()
    assert.deepEqual(new Set(marked.deletionCandidateGameIds), new Set([seedId, game.id]))
    assert.deepEqual(marked.games, [game])
    assert.deepEqual(marked.deletedSeedGameIds, [])
    isAdmin = false
    assert.equal((await catalogue()).deletionCandidateGameIds, undefined)
    assert.equal((await mark(seedId, false)).status, 401)
    isAdmin = true
    assert.equal((await mark(seedId, false)).status, 204)
    assert.equal((await mark(seedId, false)).status, 204)
    assert.deepEqual((await catalogue()).deletionCandidateGameIds, [game.id])
    assert.equal((await worker.fetch(request(`/api/games/${game.id}`, { method: 'DELETE' }))).status, 204)
    assert.deepEqual((await catalogue()).deletionCandidateGameIds, [])
    assert.equal((await worker.fetch(request(`/api/games/${seedId}`, { method: 'DELETE' }))).status, 204)
    assert.equal((await mark(seedId, true)).status, 404)
  } finally { sqlite.close() }
})

test('admins can add and remove Advanced, retired Eco Savant, and custom games in Simplified with ETag updates', async () => {
  let isAdmin = true
  const { worker, sqlite, bulk, catalogue } = databaseWorker(async () => isAdmin)
  const advancedId = 'beginner-inside-position'
  const retiredSavantId = 'standard-jj-0225-back-to-back-standing-game'
  const setSimplified = (id: string, simplified: unknown) => worker.fetch(request(`/api/games/${id}`, {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ simplified }),
  }))

  try {
    await bulk([game])
    const initialRes = await worker.fetch(request('/api/games'))
    const initialEtag = initialRes.headers.get('etag')
    assert.ok(initialEtag)

    assert.equal((await setSimplified(advancedId, 'yes')).status, 400)
    assert.equal((await setSimplified('missing-game', true)).status, 404)
    assert.equal((await setSimplified(advancedId, true)).status, 204)
    assert.equal((await setSimplified(advancedId, true)).status, 204)
    assert.equal((await setSimplified(retiredSavantId, true)).status, 204)
    assert.equal((await setSimplified(game.id, true)).status, 204)

    // ETag changes after promoting games, and simplifiedGameIds is publicly visible.
    isAdmin = false
    const publicRes = await worker.fetch(request('/api/games', { headers: { 'if-none-match': initialEtag } }))
    assert.equal(publicRes.status, 200)
    assert.notEqual(publicRes.headers.get('etag'), initialEtag)
    const publicData = await publicRes.json() as { simplifiedGameIds?: string[] }
    assert.deepEqual(new Set(publicData.simplifiedGameIds), new Set([advancedId, retiredSavantId, game.id]))
    assert.equal((await setSimplified(advancedId, false)).status, 401)

    // A game from Eirik's collection is marked for review until an admin keeps or removes it.
    isAdmin = true
    sqlite.prepare("UPDATE simplified_games SET review = 'E' WHERE game_id IN (?, ?)").run(advancedId, retiredSavantId)
    const reviewIds = async () => (await catalogue() as { reviewGameIds?: string[] }).reviewGameIds
    assert.deepEqual(new Set(await reviewIds()), new Set([advancedId, retiredSavantId]))
    assert.equal((await setSimplified(advancedId, true)).status, 204)
    assert.deepEqual(await reviewIds(), [retiredSavantId], 'keeping a game clears the mark')
    assert.ok((await catalogue()).simplifiedGameIds?.includes(advancedId), 'and leaves it in Simplified')

    // Admin can remove games from Simplified; deleting a game also clears its Simplified row.
    isAdmin = true
    assert.equal((await setSimplified(retiredSavantId, false)).status, 204)
    assert.equal((await setSimplified(retiredSavantId, false)).status, 204)
    assert.deepEqual(new Set((await catalogue()).simplifiedGameIds), new Set([advancedId, game.id]))

    assert.equal((await worker.fetch(request(`/api/games/${game.id}`, { method: 'DELETE' }))).status, 204)
    assert.deepEqual((await catalogue()).simplifiedGameIds, [advancedId])

    assert.equal((await worker.fetch(request(`/api/games/${advancedId}`, { method: 'DELETE' }))).status, 204)
    assert.deepEqual((await catalogue()).simplifiedGameIds, [])
    assert.equal((await setSimplified(advancedId, true)).status, 404)
  } finally { sqlite.close() }
})

test('admins can move a series to another subcategory and back', async () => {
  let isAdmin = true
  const { worker, sqlite, catalogue } = databaseWorker(async () => isAdmin)
  const move = async (id: string, place: unknown) => (await worker.fetch(request(`/api/series/${id}`, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ place }),
  }))).status
  const places = async () => (await catalogue() as { seriesPlaces?: Record<string, string> }).seriesPlaces
  try {
    assert.equal(await move('double-under', 'pinning/hold'), 204)
    assert.equal(await move('double-under', 'legs/enter'), 204)
    assert.deepEqual(await places(), { 'double-under': 'legs/enter' })
    assert.equal(await move('double-under', 'no/such-place'), 400)
    assert.equal(await move('double-under', undefined), 400)
    assert.equal(await move('Not a key', 'legs/enter'), 400)
    isAdmin = false
    assert.equal(await move('double-under', null), 401)
    assert.deepEqual(await places(), { 'double-under': 'legs/enter' }, 'everyone sees where it is')
    isAdmin = true
    assert.equal(await move('double-under', null), 204)
    assert.deepEqual(await places(), {})
  } finally { sqlite.close() }
})

test('deleting an edited seed removes it from the effective catalogue on reload', async () => {
  const { worker, sqlite, bulk, catalogue } = databaseWorker()
  try {
    const seed = SEED_GAMES.find(game => game.id === 'beginner-inside-position')!
    await bulk([{ ...seed, title: 'Edited seed' }])
    assert.equal((await worker.fetch(request(`/api/games/${seed.id}`, { method: 'DELETE' }))).status, 204)
    const shared = await catalogue()
    assert.ok(!mergeGamesWithOverrides(SEED_GAMES, shared.games, shared.deletedSeedGameIds).some(game => game.id === seed.id))
    assert.deepEqual(shared.deletedSeedGameIds, [seed.id])
  } finally { sqlite.close() }
})

test('category deletion checks normalized seeds and respects saved category changes', async () => {
  const { worker, sqlite, bulk, catalogue } = databaseWorker()
  try {
    await bulk(SEED_GAMES.filter(game => game.category === 'turtle' && game.id !== 'turtle-stay-behind').map(game => ({ ...game, category: 'standing' })))
    assert.equal((await worker.fetch(request('/api/categories/turtle', { method: 'DELETE' }))).status, 409)
    const lastTurtle = SEED_GAMES.find(game => game.id === 'turtle-stay-behind')!
    await bulk([{ ...lastTurtle, category: 'standing' }])
    const shared = await catalogue()
    assert.equal(shared.games.find(game => game.id === lastTurtle.id)?.category, 'standing')
    assert.equal((await worker.fetch(request('/api/categories/turtle', { method: 'DELETE' }))).status, 204)
  } finally { sqlite.close() }
})

test('saved games that still have the old topic labels load like before', async () => {
  const { sqlite, bulk, catalogue } = databaseWorker()
  try {
    const guard = SEED_GAMES.find(game => game.category === 'guard')!
    await bulk([{ ...guard, title: 'Edited', subcategory: 'Closed guard', subcategories: ['Armbar'] } as typeof guard])
    const shared = await catalogue()
    assert.equal(mergeGamesWithOverrides(SEED_GAMES, shared.games).find(game => game.id === guard.id)?.title, 'Edited')
  } finally { sqlite.close() }
})
