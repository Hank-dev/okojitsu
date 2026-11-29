import assert from 'node:assert/strict'
import test from 'node:test'
import type { CategoryMeta, Game } from '../src/types.ts'
import { createWorker, type CategoryStore, type CustomGameStore, type DeletedSeedGameStore } from '../src/server/worker.ts'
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
  let isAdmin = false
  const storedGames = new Map<string, Game>()
  const storedCategories: Record<string, CategoryMeta> = {}
  const deletedSeedGameIds = new Set<string>()
  const deletedCategoryIds = new Set<string>()
  const worker = createWorker({
    store: { ensureSeedSessions: async () => {}, list: async () => [], get: async () => null, publishDraft: async () => { throw new Error('Unused draft publishing fixture.') }, create: async () => null, replace: async () => null, delete: async () => false, importMissing: async () => 0 },
    gameStore: {
      async list() { return [...storedGames.values()] },
      async create(value) { if (storedGames.has(value.id)) return null; storedGames.set(value.id, value); return value },
      async replace(id, value) { if (!storedGames.has(id)) return null; storedGames.set(id, value); return value },
      async updateFromSession() { throw new Error('Unused session update fixture.') },
      async publishWithCategory(value, pendingCategory, mode) {
        if (Object.hasOwn(storedCategories, pendingCategory.key)) return { kind: 'category-conflict' as const }
        if (mode === 'create' && storedGames.has(value.id)) return { kind: 'game-conflict' as const }
        if (mode === 'replace' && !storedGames.has(value.id)) return { kind: 'game-conflict' as const }
        storedCategories[pendingCategory.key] = pendingCategory.category
        storedGames.set(value.id, value)
        return { kind: 'saved' as const, game: value }
      },
      async publishWithoutCategory(value, mode) {
        if (mode === 'create' && storedGames.has(value.id)) return { kind: 'game-conflict' as const }
        if (mode === 'replace' && !storedGames.has(value.id)) return { kind: 'game-conflict' as const }
        storedGames.set(value.id, value)
        return { kind: 'saved' as const, game: value }
      },
      async delete(id, options) {
        if (options?.seed) deletedSeedGameIds.add(id)
        return storedGames.delete(id) || Boolean(options?.seed)
      },
      async importMissing(values) { let count = 0; for (const value of values) if (!storedGames.has(value.id)) { storedGames.set(value.id, value); count += 1 }; return count },
      async upsertMany(values) { for (const value of values) storedGames.set(value.id, value); return values.length },
    } satisfies CustomGameStore,
    categoryStore: {
      async snapshot() { return { categories: storedCategories, deletedCategoryIds: [...deletedCategoryIds] } },
      async upsert(key, value) { storedCategories[key] = value; deletedCategoryIds.delete(key); return value },
      async createIfAbsent(key, value) {
        if (Object.hasOwn(storedCategories, key)) return null
        storedCategories[key] = value
        return value
      },
      async delete(key) { delete storedCategories[key]; deletedCategoryIds.add(key) },
    } satisfies CategoryStore,
    deletedSeedGameStore: {
      async list() { return [...deletedSeedGameIds] },
    } satisfies DeletedSeedGameStore,
    seedSessions: [],
    isAdmin: async () => isAdmin,
    fetchAsset: async () => new Response('asset'),
  })

  const initial = await worker.fetch(request('/api/games'))
  assert.equal(initial.status, 200)
  assert.deepEqual(await initial.json(), { games: [], categories: {}, deletedSeedGameIds: [], deletedCategoryIds: [] })

  const forbidden = await worker.fetch(request('/api/games', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(game),
  }))
  assert.equal(forbidden.status, 401)
  const forbiddenBulk = await worker.fetch(request('/api/games/bulk', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ games: [game] }),
  }))
  assert.equal(forbiddenBulk.status, 401)
  const forbiddenCategoryDelete = await worker.fetch(request('/api/categories/turtle', { method: 'DELETE' }))
  assert.equal(forbiddenCategoryDelete.status, 401)

  isAdmin = true
  const created = await worker.fetch(request('/api/games', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(game),
  }))
  assert.equal(created.status, 201)

  const categoryResponse = await worker.fetch(request('/api/categories', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: 'turtle', category }),
  }))
  assert.equal(categoryResponse.status, 201)
  assert.deepEqual(await (await worker.fetch(request('/api/games'))).json(), { games: [game], categories: { turtle: category }, deletedSeedGameIds: [], deletedCategoryIds: [] })

  const deletedSeed = await worker.fetch(request('/api/games/beginner-feet-off', { method: 'DELETE' }))
  assert.equal(deletedSeed.status, 204)
  assert.deepEqual(await (await worker.fetch(request('/api/games'))).json(), {
    games: [game], categories: { turtle: category }, deletedSeedGameIds: ['beginner-feet-off'], deletedCategoryIds: [],
  })
})

function databaseWorker(isAdmin = async () => true) {
  const { db, sqlite } = sqliteDatabase()
  const worker = createWorker({
    store: new D1SessionStore(db), gameStore: new D1CustomGameStore(db),
    categoryStore: new D1CustomCategoryStore(db), deletedSeedGameStore: new D1DeletedSeedGameStore(db),
    seedSessions: [], isAdmin, fetchAsset: async () => new Response('asset'),
  })
  async function bulk(games: Game[]) {
    const response = await worker.fetch(request('/api/games/bulk', {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ games }),
    }))
    assert.equal(response.status, 200)
  }
  async function catalogue() {
    const response = await worker.fetch(request('/api/games'))
    assert.equal(response.status, 200)
    return await response.json() as { games: Game[]; deletedSeedGameIds: string[]; deletionCandidateGameIds?: string[] }
  }
  return { worker, sqlite, bulk, catalogue }
}

test('admins can mark and unmark built-in and custom games without modifying the games', async () => {
  let isAdmin = true
  const { worker, sqlite, bulk, catalogue } = databaseWorker(async () => isAdmin)
  const seedId = 'beginner-feet-off'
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

test('deleting an edited seed removes it from the effective catalogue on reload', async () => {
  const { worker, sqlite, bulk, catalogue } = databaseWorker()
  try {
    const seed = SEED_GAMES.find(game => game.id === 'beginner-feet-off')!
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
    await bulk(SEED_GAMES.filter(game => game.category === 'turtle' && game.id !== 'alllevels-allfours-rear').map(game => ({ ...game, category: 'standing' })))
    assert.equal((await worker.fetch(request('/api/categories/turtle', { method: 'DELETE' }))).status, 409)
    const lastTurtle = SEED_GAMES.find(game => game.id === 'alllevels-allfours-rear')!
    await bulk([{ ...lastTurtle, category: 'standing', subcategory: '' }])
    const shared = await catalogue()
    assert.equal(shared.games.find(game => game.id === lastTurtle.id)?.category, 'standing')
    assert.equal((await worker.fetch(request('/api/categories/turtle', { method: 'DELETE' }))).status, 204)
  } finally { sqlite.close() }
})

test('published guard membership remains explicitly empty after reload', async () => {
  const { sqlite, bulk, catalogue } = databaseWorker()
  try {
    const guard = SEED_GAMES.find(game => game.category === 'guard')!
    await bulk([{ ...guard, subcategory: '', subcategories: [] }])
    const shared = await catalogue()
    assert.equal(mergeGamesWithOverrides(SEED_GAMES, shared.games).find(game => game.id === guard.id)?.subcategory, '')
  } finally { sqlite.close() }
})
