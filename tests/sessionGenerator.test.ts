import assert from 'node:assert/strict'
import test from 'node:test'
import { ADVANCED_EXCLUDED_IDS, GRIPFIGHT_OPENER_IDS } from '../src/finderCuration.ts'
import { normalizeLegacyGame } from '../src/gameCatalogue.ts'
import { FULL_SEED_GAMES as SEED_GAMES } from './support/fullCatalogue.ts'
import { COMMON_THREADS, FINDER_POSITIONS, getPrimaryFinderPosition } from '../src/finderIndex.ts'
import { CORE_ENGAGEMENTS, generateSession, getSwapAlternatives } from '../src/sessionGenerator.ts'
import { getSuggestions } from '../src/suggestionEngine.ts'

const byId = new Map(SEED_GAMES.map(game => [game.id, game]))

test('default 60-minute balanced generation builds the ecological 2-2-2 structure without hidden duplicates or false warnings', () => {
  const result = generateSession(SEED_GAMES, { duration: 60, level: 'beginner', focus: 'balanced', seed: 1 })
  assert.equal(result.games.length, 6)
  assert.deepEqual(
    CORE_ENGAGEMENTS.map(phase => result.games.filter(slot => slot.phase === phase).length),
    [2, 2, 2],
  )
  assert.equal(new Set(result.games.map(slot => slot.gameId)).size, 6)
  assert.ok(result.totalDuration >= 46 && result.totalDuration <= 56, `expected ~48-54 min live for 60 min class, got ${result.totalDuration}`)
  assert.equal(result.totalDuration + result.bufferMinutes, 60)
  assert.deepEqual(result.warnings, [])
  for (const slot of result.games) {
    const game = byId.get(slot.gameId)!
    assert.ok(!ADVANCED_EXCLUDED_IDS.has(game.id), `hidden clone leaked: ${game.id}`)
    assert.ok(!game.tags.includes('source-review'), `source-review leaked: ${game.id}`)
    assert.ok(['beginner', 'all-levels'].includes(game.level), `level exceeded beginner: ${game.level}`)
    assert.doesNotMatch(slot.reason, /\bundefined\b/)
  }
})

test('longer classes scale live duration past the old 42-minute cap and add a Whole Space integration closer', () => {
  const ninety = generateSession(SEED_GAMES, { duration: 90, level: 'intermediate', focus: 'balanced', seed: 12 })
  assert.ok(ninety.totalDuration >= 68 && ninety.totalDuration <= 84, `expected realistic 90m live total, got ${ninety.totalDuration}`)
  assert.ok(ninety.games.some(slot => slot.phase === 'whole-space'), '90m balanced class should include a Whole Space closer')
  assert.equal(new Set(ninety.games.map(slot => slot.gameId)).size, ninety.games.length)

  const twoHour = generateSession(SEED_GAMES, { duration: 120, level: 'all-levels', focus: 'balanced', seed: 5 })
  assert.ok(twoHour.totalDuration >= 85 && twoHour.totalDuration <= 110, `expected realistic 120m live total, got ${twoHour.totalDuration}`)
})

test('every ecological engagement, common thread, and current catalogue category can be selected as focus', () => {
  for (const pos of FINDER_POSITIONS) {
    const result = generateSession(SEED_GAMES, { duration: 60, level: 'all-levels', focus: pos.id, seed: 3 })
    assert.ok(result.games.some(slot => slot.phase === pos.id), pos.id)
    for (const core of CORE_ENGAGEMENTS) {
      assert.ok(result.games.some(slot => slot.phase === core), `${pos.id}: ${core}`)
    }
    assert.equal(new Set(result.games.map(slot => slot.gameId)).size, result.games.length)
  }

  for (const thread of COMMON_THREADS) {
    const result = generateSession(SEED_GAMES, { duration: 60, level: 'all-levels', focus: `thread:${thread.id}`, seed: 2 })
    assert.equal(result.thread, thread.id)
    assert.ok(result.games.some(slot => slot.thread === thread.id), `expected games anchored to ${thread.id}`)
    for (const core of CORE_ENGAGEMENTS) {
      assert.ok(result.games.some(slot => slot.phase === core), `thread:${thread.id}: ${core}`)
    }
  }

  for (const focus of new Set(SEED_GAMES.map(game => game.category))) {
    const result = generateSession(SEED_GAMES, { duration: 60, level: 'beginner', focus, seed: 1 })
    assert.ok(result.games.some(slot => byId.get(slot.gameId)?.category === focus || slot.phase === focus), focus)
    for (const core of CORE_ENGAGEMENTS) {
      assert.ok(result.games.some(slot => slot.phase === core), `${focus}: ${core}`)
    }
    assert.equal(new Set(result.games.map(slot => slot.gameId)).size, result.games.length)
  }
})

test('getSwapAlternatives respects level ceilings, engagement boundaries, and excludes hidden clones and review games', () => {
  const beginnerSession = generateSession(SEED_GAMES, { duration: 60, level: 'beginner', focus: 'balanced', seed: 1 })
  const used = new Set(beginnerSession.games.map(slot => slot.gameId))
  for (let i = 0; i < beginnerSession.games.length; i += 1) {
    const slot = beginnerSession.games[i]
    const alts = getSwapAlternatives(SEED_GAMES, beginnerSession.games, i, { level: 'beginner', focus: 'balanced', pool: 'simplified' })
    // The opener only swaps among the other low-variability gripfights.
    const expected = i === 0 ? GRIPFIGHT_OPENER_IDS.size - 1 : 5
    assert.ok(alts.length >= expected, `expected rich swap alternatives for ${slot.phase}, got ${alts.length}`)
    for (const alt of alts) {
      assert.ok(!used.has(alt.id), `duplicate swap candidate: ${alt.id}`)
      assert.ok(['beginner', 'all-levels'].includes(alt.level), `swap exceeded beginner level: ${alt.level}`)
      assert.ok(!alt.tags.includes('source-review'))
      assert.ok(!ADVANCED_EXCLUDED_IDS.has(alt.id))
    }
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

test('GameSuggestions balances across ecological engagements including guard games and excludes hidden clones', () => {
  const standingGame = SEED_GAMES.find(game => getPrimaryFinderPosition(game)?.id === 'standing' && !ADVANCED_EXCLUDED_IDS.has(game.id))!
  const suggestions = getSuggestions([standingGame.id], SEED_GAMES)
  assert.ok(suggestions.some(s => s.type === 'balance' && /Guarded/i.test(s.reason)))
  assert.ok(suggestions.some(s => s.type === 'balance' && /Pinning & Finishing/i.test(s.reason)))
  assert.ok(suggestions.every(s => !ADVANCED_EXCLUDED_IDS.has(s.gameId)))
})

test('legacy taxonomy migration is stable when already canonical records are imported', () => {
  for (const game of SEED_GAMES) assert.deepEqual(normalizeLegacyGame(game), game, game.id)
})

test('every generated session opens with a low-variability gripfight, and Swap keeps it one', () => {
  const focuses = ['balanced', ...FINDER_POSITIONS.map(pos => pos.id), ...COMMON_THREADS.map(thread => `thread:${thread.id}`), ...new Set(SEED_GAMES.map(game => game.category))]
  for (const level of ['beginner', 'intermediate', 'advanced', 'all-levels']) {
    for (const focus of focuses) {
      for (const pool of ['simplified', 'advanced'] as const) {
        const result = generateSession(SEED_GAMES, { duration: 60, level, focus, pool, seed: 4 })
        if (!result.games.length) continue
        assert.equal(result.games[0].phase, 'standing', `${level} ${focus} ${pool}`)
        assert.ok(GRIPFIGHT_OPENER_IDS.has(result.games[0].gameId), `${level} ${focus} ${pool}: ${result.games[0].gameId}`)
        assert.ok(!GRIPFIGHT_OPENER_IDS.has(result.games[1].gameId), `${level} ${focus} ${pool}: two gripfights`)
      }
    }
  }

  const options = { level: 'beginner', focus: 'balanced', pool: 'advanced' as const }
  const session = generateSession(SEED_GAMES, { duration: 60, seed: 1, ...options })
  const alternatives = getSwapAlternatives(SEED_GAMES, session.games, 0, options)
  assert.equal(alternatives.length, GRIPFIGHT_OPENER_IDS.size - 1)
  assert.ok(alternatives.every(game => GRIPFIGHT_OPENER_IDS.has(game.id)))
})

test('regenerating varies both the gripfight opener and the standing game after it', () => {
  const results = Array.from({ length: 24 }, (_, seed) => generateSession(SEED_GAMES, { duration: 60, level: 'all-levels', focus: 'balanced', pool: 'advanced', seed }))
  assert.equal(new Set(results.map(result => result.games[0].gameId)).size, GRIPFIGHT_OPENER_IDS.size)
  assert.ok(new Set(results.map(result => result.games[1].gameId)).size >= 4)
})
