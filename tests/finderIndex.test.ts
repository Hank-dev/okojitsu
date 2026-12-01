import test from 'node:test'
import assert from 'node:assert/strict'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { FINDER_GROUPS } from '../src/finderGroups.ts'
import { gameMatchesSearch } from '../src/library.ts'
import {
  DEFAULT_GAME_COHESION, FINDER_POSITIONS, buildFinderIndex, familyNeighbours, filterFamily,
  getFinderPlacements, hasDefaultGame, levelRank, pickRepresentative, type FinderVersion,
} from '../src/finderIndex.ts'
import type { Game } from '../src/types.ts'

const index = buildFinderIndex(SEED_GAMES)
const seedIds = new Set(SEED_GAMES.map(game => game.id))
const family = (title: string) => index.families.find(item => item.title === title)!

function game(overrides: Partial<Game>): Game {
  return {
    id: 'test', title: 'Test', category: 'guard', source: 'Test', level: 'beginner', type: 'terminal',
    startingPosition: '', players: [], constraints: [], tags: [], skills: [], progression: null,
    ...overrides,
  }
}

test('every seed game can be found under a position and a problem', () => {
  const placed = new Set(index.families.flatMap(item => item.versions.map(version => version.game.id)))
  assert.deepEqual(SEED_GAMES.filter(item => !placed.has(item.id)).map(item => item.id), [])
})

test('the September 21 class is searchable and its hold-down and mount rounds are easy to browse', () => {
  const prefix = 'sjj-all-levels-0921-'
  const paths = [
    ['chest-to-back-before-they-stand', 'back', 'Take the back'],
    ['legs-to-mount-back-or-submit', 'legs', 'Keep them down'],
    ['north-south-to-mount-back-or-submit', 'pins', 'Advance through pins'],
    ['round-mount-back-or-submit', 'open', 'Reach mount, back mount or a submission'],
    ['score-then-finish', 'open', 'Spar with a task focus'],
  ] as const
  const matches = SEED_GAMES.filter(game => gameMatchesSearch(game, 'All Levels 9/21/2026'))
  assert.deepEqual(matches.map(game => game.id).sort(), paths.map(([id]) => prefix + id).sort())
  for (const [id, position, problem] of paths) {
    const families = index.problems.get(position)?.find(item => item.label === problem)?.families ?? []
    const found = families.find(item => item.versions.some(({ game }) => game.id === prefix + id))
    assert.ok(found, `${position} › ${problem} is missing ${id}`)
    if (id !== 'score-then-finish') assert.equal(found.representative, prefix + id)
    if (position === 'legs') assert.deepEqual(found.versions[0].starts, ['Both ankles controlled'])
  }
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
  const keys = index.families.map(item => item.key)
  assert.equal(new Set(keys).size, keys.length, 'family keys are unique')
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
    const count = (list: typeof problems) => list.flatMap(problem => problem.families).reduce((sum, item) => sum + item.versions.length, 0)
    assert.equal(count([mirror]), count(problems.filter(problem => problem.side !== mirror.side)))
  }
})

test('versions run from beginner to advanced', () => {
  for (const item of index.families) {
    const ranks = item.versions.map(version => levelRank(version.game.level))
    assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b), item.key)
  }
})

test('new custom games without a review still land somewhere sensible', () => {
  assert.deepEqual(getFinderPlacements(game({ id: 'custom-x', category: 'back-control', title: 'Rear strangle race' }))
    .map(place => [place.position, place.side, place.problem]), [['back', 'attack', 'Finish the rear strangle']])
  assert.deepEqual(getFinderPlacements(game({ id: 'custom-y', category: 'submissions', startingPosition: 'Front headlock, defender on all fours.' }))
    .map(place => place.position), ['turtle'])
  assert.deepEqual(getFinderPlacements(game({ id: 'custom-z', category: 'my-new-category' }))
    .map(place => [place.position, place.problem]), [['open', 'Other games']])
})

test('filtering keeps family order, re-picks a filtered-out default, and stepping moves through the ladder', () => {
  const ladder = index.families.find(item => item.versions.length >= 3)!
  const [first, second, third] = ladder.versions
  const filtered = filterFamily(ladder, item => item.id !== second.game.id)
  assert.deepEqual(filtered?.versions.map(version => version.game.id), ladder.versions.filter(version => version !== second).map(version => version.game.id))
  assert.equal(filterFamily(ladder, () => false), null)
  const withoutDefault = filterFamily(ladder, item => item.id !== ladder.representative)!
  assert.ok(withoutDefault.versions.some(item => item.game.id === withoutDefault.representative))
  const middle = familyNeighbours(ladder, second.game.id)!
  assert.equal(middle.simpler?.id, first.game.id)
  assert.equal(middle.harder?.id, third.game.id)
  assert.equal(familyNeighbours(ladder, 'not-in-family'), null)
})

test('the passer can look for staying on top: own games first, then the guard player\'s put-down and wrestle-up games', () => {
  const problem = index.problems.get('open-guard')!.find(item => item.side === 'top' && item.label === 'Stay on top and keep them down')!
  assert.ok(problem, 'open guard has the passer problem')
  assert.equal(problem.families[0].versions[0].game.id, 'ttbjj-eirik-1124-stay-on-top-keep-them-down')
  const borrowed = problem.families.filter(item => item.mirror)
  assert.ok(borrowed.length > 5)
  assert.ok(borrowed.every(item => ['Force posts or put the passer down', 'Wrestle up or come on top'].some(label => item.key.includes(`|${label} › `))))
  for (const id of ['closed-guard', 'half-guard'] as const) {
    assert.ok(index.problems.get(id)!.some(item => item.side === 'top' && item.label === 'Stay on top and keep them down'), id)
  }
})

test('the default game is the curated one, else the first version at the most common level', () => {
  for (const item of index.families) assert.ok(item.versions.some(version => version.game.id === item.representative), item.key)
  assert.equal(family('Keep a single leg and move your partner').representative, 'standard-jj-0670-single-leg-stay-connected-and-move-your-partner-continuous')
  // Versions arrive ordered by level, then typicality.
  const version = (id: string, level: string): FinderVersion => ({ game: game({ id, level }), starts: [] })
  const versions = [version('core', 'beginner'), version('easy', 'beginner'), version('mid', 'intermediate'), version('hard', 'advanced')]
  assert.equal(pickRepresentative(versions), 'core')
  assert.equal(pickRepresentative(versions, ['missing', 'hard']), 'hard')
})

test('only families of close variants get a default; different games are listed side by side', () => {
  const multi = index.families.filter(item => item.versions.length > 1)
  assert.ok(multi.filter(item => item.cohesion < DEFAULT_GAME_COHESION).every(item => !hasDefaultGame(item) || item.title === 'Continuous round'))
  assert.ok(hasDefaultGame(family('Keep hooks and hands connected')))
  assert.equal(hasDefaultGame(family('Rotation and student-designed rounds')), false)
})
