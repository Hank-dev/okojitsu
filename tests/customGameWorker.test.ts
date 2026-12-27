import assert from 'node:assert/strict'
import test from 'node:test'
import type { CategoryMeta, Game } from '../src/types.ts'
import { createWorker, loadGames } from '../src/server/worker.ts'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { mergeGamesWithOverrides } from '../src/sharedGames.ts'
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
const emptyCatalogue = { games: [], categories: {}, deletedSeedGameIds: [], deletedCategoryIds: [], seriesPlaces: {} }
const category = { label: 'Turtle', emoji: '🐢', color: '#00ff88', description: 'Turtle games' } as CategoryMeta

function request(path: string, init?: RequestInit) {
  return new Request(`https://okojitsu.test${path}`, init)
}

test('serves custom games and categories publicly while protecting writes', async () => {
  let admin = false
  const { worker, sqlite, bulk, catalogue } = databaseWorker(async () => admin)
  try {
    assert.deepEqual(await catalogue(), emptyCatalogue)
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
    assert.deepEqual(await catalogue(), { ...emptyCatalogue, games: [game], categories: { turtle: category }, deletedSeedGameIds: ['beginner-inside-position'] })
  } finally { sqlite.close() }
})

function databaseWorker(isAdmin = async () => true) {
  const { db, sqlite } = sqliteDatabase()
  const worker = createWorker({
    store: new D1SessionStore(db), gameStore: new D1CustomGameStore(db),
    categoryStore: new D1CustomCategoryStore(db), deletedSeedGameStore: new D1DeletedSeedGameStore(db),
    loadGames: () => loadGames(db), isAdmin,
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
    return await response.json() as { games: Game[]; deletedSeedGameIds: string[]; seriesPlaces: Record<string, string> }
  }
  return { worker, sqlite, bulk, catalogue }
}

test('admins can move a series to another subcategory and back', async () => {
  let isAdmin = true
  const { worker, sqlite, catalogue } = databaseWorker(async () => isAdmin)
  const move = async (id: string, place: unknown) => (await worker.fetch(request(`/api/series/${id}`, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ place }),
  }))).status
  const places = async () => (await catalogue()).seriesPlaces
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
