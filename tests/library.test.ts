import test from 'node:test'
import assert from 'node:assert/strict'
import type { Game } from '../src/types.ts'
import {
  countGameUsage,
  countRealSessionUsage,
  filterGames,
  gameMatchesSearch,
  mergeGamesWithOverrides,
  sortGames,
} from '../src/library.ts'
import { RETIRED_SEED_GAMES } from '../src/retiredGames.ts'
import { cleanGameTitle } from '../src/gameTitles.ts'
import { gameHasSubcategory, getGameSubcategories, inferGameSubcategory, normalizeGameTaxonomy } from '../src/gameSubcategories.ts'

const mixed: Game = {
  id: 'mixed',
  title: 'Feet Off',
  category: 'guard-passing',
  source: 'Test',
  level: 'beginner',
  type: 'mixed',
  startingPosition: 'Top stands over supine guard',
  players: [
    { role: 'Passer', objective: 'Keep the feet away', winCondition: 'Continuous - maintain posture.', constraints: ['No knees down'] },
    { role: 'Guard', objective: 'Make the passer sit', winCondition: 'Passer touches their butt to the mat.', constraints: [] },
  ],
  constraints: ['Reset after a score'],
  designRationale: 'Trains connection and balance.',
  tags: ['warmup'],
  skills: ['connection'],
  progression: null,
}

test('cleans source and catalogue annotations while keeping game names and rule qualifiers', () => {
  const examples = [
    ['Stay Behind (Club)', 'Stay Behind'],
    ['London Seminar — Hips to Shoulders (No Chest-to-Chest) — Day 2', 'Hips to Shoulders (No Chest-to-Chest)'],
    ['Inside Guard (vs. Standing) (Beginner)', 'Inside Guard (vs. Standing)'],
    ['Triangle Setup Game 1 - Lock the Bend (Guard)', 'Triangle Setup - Lock the Bend (Guard)'],
    ['False Grip Capture — Game 2 (Three Conditions)', 'False Grip Capture (Three Conditions)'],
    ['Rear Hip Control (All-Fours Game, All-Levels)', 'Rear Hip Control (All-Fours Game)'],
    ['Keep the Club Grip', 'Keep the Club Grip'],
    ['Game 2', 'Game 2'],
  ]
  for (const [original, expected] of examples) {
    assert.equal(cleanGameTitle(original), expected)
    assert.equal(cleanGameTitle(expected), expected)
  }
  const override = { ...mixed, title: 'Feet Off (Club)', source: 'London Seminar', sourceUrl: 'https://example.test/seminar' }
  const [game] = mergeGamesWithOverrides([mixed], [override])
  assert.deepEqual(game, { ...override, title: 'Feet Off' })
  assert.ok(gameMatchesSearch(game, 'London Seminar'))
})

test('searches only title, source, starting position, and rationale', () => {
  for (const query of ['feet off', 'test', 'supine', 'balance']) {
    assert.equal(gameMatchesSearch(mixed, query), true)
  }
  for (const query of ['keep the feet', 'touches their butt', 'passer', 'no knees', 'guard-passing', 'warmup', 'after a score']) {
    assert.equal(gameMatchesSearch(mixed, query), false)
  }
})

test('does not search category labels or subcategories', () => {
  const standingGame: Game = { ...mixed, category: 'standing' }
  assert.deepEqual(filterGames([{ ...standingGame, subcategory: 'Turtle' }], {
    category: 'all',
    level: 'all',
    type: 'all',
    skill: 'all',
    query: "Wraslin'",
  }), [])
  assert.equal(gameMatchesSearch({ ...standingGame, subcategory: 'Turtle' }, 'turtle'), false)
})

test('combines category, level, type, skill, and query filters', () => {
  assert.deepEqual(filterGames([mixed], {
    category: 'guard-passing',
    level: 'beginner',
    type: 'mixed',
    skill: 'connection',
    query: 'balance',
  }), [mixed])
  assert.deepEqual(filterGames([mixed], {
    category: 'guard',
    level: 'beginner',
    type: 'mixed',
    skill: 'connection',
    query: '',
  }), [])
})

test('uses same-id custom games as overrides instead of showing duplicate seed games', () => {
  const edited = { ...mixed, title: 'Edited Feet Off', designRationale: 'Updated rationale.' }
  const customOnly = { ...mixed, id: 'custom-only', title: 'Custom only' }
  const retiredId = Object.keys(RETIRED_SEED_GAMES)[0]
  const retiredOverride = { ...mixed, id: retiredId, title: 'Historical D1 Taxonomy Override' }

  assert.deepEqual(mergeGamesWithOverrides(
    [mixed, { ...mixed, id: 'deleted-seed' }],
    [edited, customOnly, retiredOverride],
    ['deleted-seed'],
  ), [edited, customOnly])
})

test('counts only real club sessions separately from seed template sessions', () => {
  assert.deepEqual(countRealSessionUsage([
    { id: 'session-1', title: 'Monday', date: '2026-12-07', duration: 12, level: 'beginner', focus: '', notes: '', games: [{ gameId: 'mixed', duration: 6 }] },
    { id: 'seed-fundamentals', title: 'Template', date: '2026-07-06', duration: 12, level: 'beginner', focus: '', notes: '', games: [{ gameId: 'mixed', duration: 6 }, { gameId: 'template-only', duration: 6 }] },
  ]), { mixed: 1 })
})

test('sorts recommended games by session-plan use, then by title', () => {
  const passing = { ...mixed, id: 'passing', title: 'Beta', category: 'guard-passing' }
  const back = { ...mixed, id: 'back', title: 'Zulu', category: 'back-control' }
  const guard = { ...mixed, id: 'guard', title: 'Alpha', category: 'guard' }
  const games = [passing, back, guard]
  const labels = { 'guard-passing': 'Passing', 'back-control': 'Back Control', guard: 'Guard' }

  assert.deepEqual(sortGames(games, 'recommended', labels, { back: 3, guard: 3, passing: 1 }).map(game => game.id), ['guard', 'back', 'passing'])
  assert.deepEqual(sortGames(games, 'title', labels).map(game => game.id), ['guard', 'passing', 'back'])
  assert.deepEqual(sortGames(games, 'category', labels).map(game => game.id), ['back', 'guard', 'passing'])
  assert.deepEqual(games.map(game => game.id), ['passing', 'back', 'guard'])
})

test('counts every game use across published session plans', () => {
  assert.deepEqual(countGameUsage([
    { id: 'one', title: 'One', date: '2026-08-29', duration: 12, level: 'beginner', focus: '', notes: '', games: [{ gameId: 'mixed', duration: 6 }, { gameId: 'second', duration: 6 }] },
    { id: 'two', title: 'Two', date: '2026-08-30', duration: 6, level: 'beginner', focus: '', notes: '', games: [{ gameId: 'mixed', duration: 6 }] },
  ]), { mixed: 2, second: 1 })
})

test('classifies standing games into meaningful browse subcategories', () => {
  assert.equal(inferGameSubcategory({ ...mixed, id: 'greg-bteam-hand-fight-collect', category: 'standing' }), 'Hand fighting')
  assert.equal(inferGameSubcategory({ ...mixed, id: 'greg-single-leg-finish', category: 'standing' }), 'Finishing shots')
  assert.equal(inferGameSubcategory({ ...mixed, id: 'scott-catch-release-wrestling', category: 'standing' }), 'Open wrestling rounds')
})

test('keeps topic memberships separate from ordered series and ignores old generated labels', () => {
  const seriesGame: Game = {
    ...mixed,
    subcategory: 'Butterfly guard',
    subcategories: ['Wrestle-up', 'Series: Guard Flow'],
    progression: { chain: 'guard-flow', chainLabel: 'Guard Flow', step: 2, totalSteps: 4, prevId: 'one', nextId: 'three' },
  }

  assert.deepEqual(getGameSubcategories(seriesGame), ['Wrestle-up', 'Butterfly guard'])
  assert.equal(gameHasSubcategory(seriesGame, 'Butterfly guard'), true)
  assert.equal(gameHasSubcategory(seriesGame, 'Series: Guard Flow'), false)
  assert.deepEqual(getGameSubcategories({ ...seriesGame, subcategory: '', subcategories: [] }), [])
})

test('normalizes the revised library taxonomy without deleting games', () => {
  assert.deepEqual(
    normalizeGameTaxonomy({ ...mixed, category: 'armbar' }),
    { ...mixed, category: 'submissions', subcategory: 'Armbar' },
  )
  assert.deepEqual(
    normalizeGameTaxonomy({ ...mixed, category: 'seated-guard' }),
    { ...mixed, category: 'guard', subcategory: 'Seated open guard' },
  )
  assert.equal(normalizeGameTaxonomy({ ...mixed, category: 'guard' }).subcategory, 'Supine open guard')
  assert.equal(normalizeGameTaxonomy({ ...mixed, id: 'crab-ride-hips-shoulders', category: 'pinning' }).subcategory, 'Inside position')
  assert.equal(normalizeGameTaxonomy({ ...mixed, id: 'alllevels-allfours-rear', category: 'back-control' }).category, 'turtle')
})
