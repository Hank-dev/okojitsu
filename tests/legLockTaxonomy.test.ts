import assert from 'node:assert/strict'
import test from 'node:test'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { getLegLockStart, legLockMembership, savedLegLockGroup, suggestLegLockGroup } from '../src/legLockTaxonomy.ts'
import { mergeGamesWithOverrides } from '../src/library.ts'
import { D1CustomCategoryStore, D1CustomGameStore, D1DeletedSeedGameStore } from '../src/server/customGameStore.ts'
import { D1SessionStore } from '../src/server/sessionStore.ts'
import { createWorker } from '../src/server/worker.ts'
import { sqliteDatabase } from './support/sqlite.ts'
import rollout from '../src/server/legLockTaxonomyRollout.json'

test('distinguishes the starting position, finishing objective, and explicit no-submission rule', () => {
  const get = (id: string) => SEED_GAMES.find(game => game.id === id)!
  const noSub = get('woj-control-no-submit')
  assert.equal(getLegLockStart(noSub), 'Woj lock')
  assert.deepEqual(suggestLegLockGroup(noSub), { objective: 'Keep the entanglement', subcategory: 'No submissions' })
  const switchGame = get('bteam-day2-entanglement-flow')
  assert.equal(getLegLockStart(switchGame), 'SLX / standard ashi')
  assert.equal(suggestLegLockGroup(switchGame)?.objective, 'Switch or upgrade the entanglement')
  const finish = get('session-inside-ankle-lock')
  assert.equal(getLegLockStart(finish), 'Inside position (no entanglement yet)')
  assert.deepEqual(suggestLegLockGroup(finish), { objective: 'Finish a submission', subcategory: 'Ankle lock' })
})

test('an authorized batch updates only taxonomy and rejects every move if any preview row is stale', async () => {
  const { db, sqlite } = sqliteDatabase()
  try {
    const games = new D1CustomGameStore(db)
    const sessions = new D1SessionStore(db)
    const seed = SEED_GAMES.find(game => game.category === 'leg-locks' && game.progression)!
    const custom = { ...seed, id: 'fixture-existing-game', title: 'My game', subcategories: ['Old group'] }
    const session = { id: 'fixture-session', title: 'Existing session', focus: 'Leg Locks', date: '2026-11-27',
      duration: 11, level: 'all-levels', notes: 'Existing plan',
      games: [{ gameId: seed.id, duration: 5, notes: 'Seed' }, { gameId: custom.id, duration: 6, notes: 'Custom' }] }
    await games.create(custom)
    await sessions.create(session)
    const sessionBefore = await sessions.get(session.id)
    assert.deepEqual(sessionBefore?.games, session.games)
    let admin = false
    const worker = createWorker({
      store: sessions, gameStore: games, categoryStore: new D1CustomCategoryStore(db),
      deletedSeedGameStore: new D1DeletedSeedGameStore(db), seedSessions: [],
      isAdmin: async () => admin, fetchAsset: async () => new Response(''),
    })
    const to = { objective: 'Hold the position', subcategory: 'No submissions' }
    const moves = [seed, custom].map(game => ({ id: game.id, from: legLockMembership(game), to }))
    const send = (body: unknown) => worker.fetch(new Request('https://example.test/api/games/leg-locks/organize', {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    }))
    assert.equal((await send(moves)).status, 401)
    admin = true
    assert.equal((await send([moves[0], moves[0]])).status, 400)
    assert.equal((await send([moves[0], { ...moves[1], from: { ...moves[1].from, subcategories: [] } }])).status, 409)
    assert.deepEqual(await games.list(), [custom])
    const updatedCustom = { ...custom, title: 'Edited after preview' }
    await games.replace(custom.id, updatedCustom)
    const result = await send(moves)
    assert.equal(result.status, 200)
    assert.deepEqual(await result.json(), { updated: 2 })
    const overrides = await games.list()
    const catalog = mergeGamesWithOverrides(SEED_GAMES, overrides)
    assert.equal(catalog.filter(game => game.id === seed.id).length, 1)
    for (const original of [seed, updatedCustom]) {
      const updated = catalog.find(game => game.id === original.id)!
      assert.deepEqual(savedLegLockGroup(updated), to)
      const { subcategory: _previous, subcategories: _extra, ...originalContent } = original
      const { subcategory: _next, subcategories: _removed, ...updatedContent } = updated
      assert.deepEqual(updatedContent, originalContent)
    }
    assert.deepEqual(await sessions.get(session.id), sessionBefore)
    assert.equal((await send(moves)).status, 409)
  } finally {
    sqlite.close()
  }
})

test('the one-time rollout applies its full reviewed batch and keeps subsequent edits', async () => {
  const { db, sqlite } = sqliteDatabase()
  try {
    const store = new D1CustomGameStore(db)
    const seeds = new Map(SEED_GAMES.map(game => [game.id, game]))
    const example = SEED_GAMES.find(game => game.category === 'leg-locks')!
    for (const move of rollout) {
      if (seeds.has(move.id)) continue
      await store.create({
        ...example, id: move.id,
        subcategory: move.from.subcategory ?? undefined,
        subcategories: move.from.subcategories ?? undefined,
      })
    }
    await Promise.all([store.applyInitialLegLockTaxonomy(), store.applyInitialLegLockTaxonomy()])
    const games = await store.list()
    assert.equal(games.length, rollout.length)
    const byId = new Map(games.map(game => [game.id, game]))
    for (const move of rollout) assert.deepEqual(savedLegLockGroup(byId.get(move.id)!), move.to)
    const first = byId.get(rollout[0].id)!
    const edited = { ...first, subcategory: '' }
    await store.replace(edited.id, edited)
    await store.applyInitialLegLockTaxonomy()
    assert.deepEqual((await store.list()).find(game => game.id === edited.id), edited)
  } finally {
    sqlite.close()
  }
})
