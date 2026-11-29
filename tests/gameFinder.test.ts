import test from 'node:test'
import assert from 'node:assert/strict'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { FINDER_GROUPS } from '../src/finderGroups.ts'
import {
  FINDER_POSITIONS, SAME_RULES_SIMILARITY, buildFinderIndex, familyGameCount, familyNeighbours,
  DEFAULT_GAME_COHESION, filterFamily, getFinderPlacements, hasDefaultGame, levelRank, pickRepresentative, type FinderVersion,
} from '../src/gameFinder.ts'
import type { Game } from '../src/types.ts'

const index = buildFinderIndex(SEED_GAMES)
const seedIds = new Set(SEED_GAMES.map(game => game.id))

function game(overrides: Partial<Game>): Game {
  return {
    id: 'test', title: 'Test', category: 'guard', source: 'Test', level: 'beginner', type: 'terminal',
    startingPosition: '', players: [], constraints: [], tags: [], skills: [], progression: null,
    ...overrides,
  }
}

test('every seed game can be found under a position and a problem', () => {
  const placed = new Set(index.families.flatMap(family => family.versions.flatMap(version => [version.game.id, ...version.sameRules.map(item => item.id)])))
  assert.deepEqual(SEED_GAMES.filter(item => !placed.has(item.id)).map(item => item.id), [])
  for (const item of SEED_GAMES) assert.ok(getFinderPlacements(item).length > 0, item.id)
})

test('every position offers problems and no family is empty', () => {
  for (const position of FINDER_POSITIONS) {
    const problems = index.problems.get(position.id) ?? []
    assert.ok(problems.length > 0, position.id)
    for (const problem of problems) {
      assert.ok(problem.families.length > 0, `${position.id} › ${problem.label}`)
      assert.ok(position.sides.some(side => side.id === problem.side), `${problem.label} uses a side of ${position.id}`)
    }
  }
  assert.ok(index.families.every(family => family.versions.length > 0))
  const keys = index.families.map(family => family.key)
  assert.equal(new Set(keys).size, keys.length, 'family keys are unique')
})

test('collapsing families leaves far fewer things to scan than games', () => {
  const families = index.families.filter(family => !family.mirror)
  assert.ok(families.length * 2 < SEED_GAMES.length, `${families.length} families for ${SEED_GAMES.length} games`)
})

test('reviewed finder groups refer to existing games and list each game once', () => {
  const ids: string[] = []
  for (const sides of Object.values(FINDER_GROUPS)) for (const problems of Object.values(sides)) for (const families of Object.values(problems)) for (const list of Object.values(families)) ids.push(...list)
  assert.deepEqual(ids.filter(id => !seedIds.has(id) && !id.startsWith('custom-')), [])
  assert.equal(new Set(ids).size, ids.length)
})

test('guard games are placed by their starting position and problem side', () => {
  const closed = SEED_GAMES.find(item => item.category === 'guard' && /closed guard/i.test(item.startingPosition) && getFinderPlacements(item).some(place => place.position === 'closed-guard'))
  assert.ok(closed, 'a closed-guard game exists')
  assert.ok(getFinderPlacements(closed).every(place => place.side === 'bottom'))
  const passing = SEED_GAMES.find(item => item.id === 'beginner-feet-off')!
  assert.deepEqual(getFinderPlacements(passing).map(place => [place.position, place.side, place.problem, place.family]),
    [['open-guard', 'top', 'Deny the feet or hold the knee line', 'Keep the feet off']])
})

test('pins, turtle and back offer the escaping player the same games', () => {
  for (const id of ['pins', 'turtle', 'back'] as const) {
    const problems = index.problems.get(id)!
    const mirror = problems.find(problem => problem.mirror)
    assert.ok(mirror, `${id} has an escape problem`)
    const attackGames = problems.filter(problem => !problem.mirror && problem.side !== mirror.side).flatMap(problem => problem.families).reduce((sum, family) => sum + familyGameCount(family), 0)
    assert.equal(mirror.families.reduce((sum, family) => sum + familyGameCount(family), 0), attackGames)
  }
})

test('versions run from beginner to advanced and near-identical rules are listed once', () => {
  for (const family of index.families) {
    const ranks = family.versions.map(version => levelRank(version.game.level))
    assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b), family.key)
  }
  const rules = { startingPosition: 'Both players standing in an over-under tie.', players: [
    { role: 'Player 1', objective: 'Get under the elbows and lock hands anywhere from armpits to ankles.', winCondition: 'Lock hands from armpits to ankles.', constraints: [] },
    { role: 'Player 2', objective: 'Same as player 1.', winCondition: 'Lock hands from armpits to ankles.', constraints: [] },
  ] }
  const twins = buildFinderIndex([
    game({ id: 'a', title: 'Over-Under Lock', category: 'whole-space', ...rules }),
    game({ id: 'b', title: 'Over-Under Lock (Week 3)', category: 'whole-space', ...rules }),
  ])
  const family = twins.families.find(item => !item.mirror)!
  assert.equal(family.versions.length, 1)
  assert.deepEqual(family.versions[0].sameRules.map(item => item.id), ['b'])
  assert.ok(SAME_RULES_SIMILARITY < 1)
})

test('new custom games without a review still land somewhere sensible', () => {
  assert.deepEqual(getFinderPlacements(game({ id: 'custom-x', category: 'back-control', title: 'Rear strangle race' }))
    .map(place => [place.position, place.side, place.problem]), [['back', 'attack', 'Finish the rear strangle']])
  assert.deepEqual(getFinderPlacements(game({ id: 'custom-y', category: 'submissions', startingPosition: 'Front headlock, defender on all fours.' }))
    .map(place => place.position), ['turtle'])
  assert.deepEqual(getFinderPlacements(game({ id: 'custom-z', category: 'my-new-category' }))
    .map(place => [place.position, place.problem]), [['open', 'Other games']])
})

test('filtering keeps family order and stepping moves through the ladder', () => {
  const family = index.families.find(item => !item.mirror && item.versions.length >= 3)!
  const [first, second, third] = family.versions
  const filtered = filterFamily(family, item => item.id !== second.game.id && !second.sameRules.includes(item))
  assert.deepEqual(filtered?.versions.map(version => version.game.id), family.versions.filter(version => version !== second).map(version => version.game.id))
  assert.equal(filterFamily(family, () => false), null)
  const middle = familyNeighbours(family, second.game.id)!
  assert.equal(middle.simpler?.id, first.game.id)
  assert.equal(middle.harder?.id, third.game.id)
  assert.equal(familyNeighbours(family, 'not-in-family'), null)
})

test('the passer can look for staying on top: own games first, then the guard player\'s put-down and wrestle-up games', () => {
  const problem = index.problems.get('open-guard')!.find(item => item.side === 'top' && item.label === 'Stay on top and keep them down')!
  assert.ok(problem, 'open guard has the passer problem')
  assert.equal(problem.families[0].versions[0].game.id, 'ttbjj-eirik-1124-stay-on-top-keep-them-down')
  const borrowed = problem.families.filter(family => family.mirror)
  assert.ok(borrowed.length > 5)
  assert.ok(borrowed.every(family => ['Force posts or put the passer down', 'Wrestle up or come on top'].some(label => family.key.includes(`|${label} › `))))
  for (const id of ['closed-guard', 'half-guard'] as const) {
    assert.ok(index.problems.get(id)!.some(item => item.side === 'top' && item.label === 'Stay on top and keep them down'), id)
  }
})

test('every family has one representative game to run by default', () => {
  for (const family of index.families) {
    assert.ok(family.versions.some(version => version.game.id === family.representative), family.key)
  }
  const singleLeg = index.families.find(family => !family.mirror && family.title === 'Keep a single leg and move your partner')!
  assert.equal(singleLeg.representative, 'standard-jj-0670-single-leg-stay-connected-and-move-your-partner-continuous', 'curated wrestling default wins')
})

test('the representative is the most typical version at the family\'s most common level', () => {
  const version = (id: string, level: string, typicality: number): FinderVersion => ({ game: game({ id, level }), starts: [], sameRules: [], typicality })
  const versions = [version('easy', 'beginner', 0.5), version('core', 'beginner', 0.7), version('mid', 'intermediate', 0.8), version('hard', 'advanced', 0.9)]
  assert.equal(pickRepresentative(versions), 'core')
  assert.equal(pickRepresentative(versions, ['missing', 'hard']), 'hard')
  const family = { ...index.families.find(item => !item.mirror && item.versions.length >= 3)! }
  const without = filterFamily(family, item => item.id !== family.representative)!
  assert.notEqual(without.representative, family.representative)
  assert.ok(without.versions.some(item => item.game.id === without.representative))
})

test('only families of close variants get a default; different games are listed side by side', () => {
  const multi = index.families.filter(family => !family.mirror && family.versions.length > 1)
  assert.ok(multi.some(hasDefaultGame) && multi.some(family => !hasDefaultGame(family)))
  assert.ok(multi.filter(family => family.cohesion < DEFAULT_GAME_COHESION).every(family => !hasDefaultGame(family) || family.title === 'Continuous round'))
  assert.ok(hasDefaultGame(index.families.find(family => !family.mirror && family.title === 'Keep hooks and hands connected')!))
  const variants = index.families.find(family => !family.mirror && family.title === 'Keep the knee bent')
  if (variants) assert.ok(hasDefaultGame(variants))
  const different = index.families.find(family => !family.mirror && family.title === 'Rotation and student-designed rounds')!
  assert.equal(hasDefaultGame(different), false)
})
