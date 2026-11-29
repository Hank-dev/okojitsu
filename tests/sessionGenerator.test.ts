import assert from 'node:assert/strict'
import test from 'node:test'
import { SEED_GAMES, normalizeLegacyGame } from '../src/gameCatalogue.ts'
import { generateSession } from '../src/sessionGenerator.ts'

test('every current catalogue category can be selected as a generator focus', () => {
  for (const focus of new Set(SEED_GAMES.map(game => game.category))) {
    const result = generateSession(SEED_GAMES, { duration: 60, level: 'beginner', focus, seed: 1 })
    assert.ok(result.games.some(slot => SEED_GAMES.find(game => game.id === slot.gameId)?.category === focus), focus)
    for (const category of ['standing', 'guard-passing', 'pinning']) {
      assert.ok(result.games.some(slot => slot.phase === category), `${focus}: ${category}`)
    }
    assert.equal(new Set(result.games.map(slot => slot.gameId)).size, result.games.length)
  }
})

test('custom category focus gets a dedicated phase instead of a balanced fallback', () => {
  const custom = { ...SEED_GAMES[0], id: 'custom-focus', category: 'my-category', tags: [] }
  const games = [...SEED_GAMES, custom]
  const options = { duration: 60, level: 'beginner', seed: 1 }
  const focused = generateSession(games, { ...options, focus: custom.category })
  const balanced = generateSession(games, { ...options, focus: 'balanced' })
  assert.ok(focused.games.some(slot => slot.gameId === custom.id && slot.phase === 'focus'))
  assert.notDeepEqual(focused.games, balanced.games)
})

test('a single warm-up-tagged custom focus game is reserved for its focus phase', () => {
  const custom = { ...SEED_GAMES[0], id: 'one-focus-game', category: 'one-game-category', tags: ['warmup'] }
  const result = generateSession([custom], { duration: 60, level: 'beginner', focus: custom.category, seed: 1 })
  assert.deepEqual(result.games.map(slot => [slot.gameId, slot.phase]), [[custom.id, 'focus']])
})

test('missing focus returns an explicit warning instead of generating unrelated games', () => {
  const result = generateSession(SEED_GAMES, { duration: 60, level: 'beginner', focus: 'missing-category', seed: 1 })
  assert.deepEqual(result.games, [])
  assert.match(result.warnings.join(' '), /missing-category/)
})

test('same generator inputs are deterministic even without an explicit seed', () => {
  const options = { duration: 60, level: 'beginner', focus: 'turtle' }
  const originalNow = Date.now
  try {
    Date.now = () => 100
    const first = generateSession(SEED_GAMES, options)
    Date.now = () => 999_999
    assert.deepEqual(generateSession(SEED_GAMES, options), first)
  } finally { Date.now = originalNow }
})

test('legacy taxonomy migration is stable when already canonical records are imported', () => {
  for (const game of SEED_GAMES) assert.deepEqual(normalizeLegacyGame(game), game, game.id)
})
