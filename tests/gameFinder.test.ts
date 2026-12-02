import test from 'node:test'
import assert from 'node:assert/strict'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { FINDER_GROUPS } from '../src/finderGroups.ts'
import { gameMatchesSearch } from '../src/library.ts'
import {
  COMMON_THREADS, DEFAULT_GAME_COHESION, FINDER_POSITIONS, buildFinderIndex, familyNeighbours, filterFamily,
  getFinderPlacements, getGameScope, getRoundShape, hasDefaultGame, levelRank, pickRepresentative, type FinderVersion,
} from '../src/gameFinder.ts'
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

test('every seed game can be found under one of the four ecological engagements and a Common Thread', () => {
  assert.deepEqual(FINDER_POSITIONS.map(item => item.id), ['standing', 'guarded', 'pinning-finishing', 'whole-space'])
  const placed = new Set(index.families.flatMap(item => item.versions.map(version => version.game.id)))
  assert.deepEqual(SEED_GAMES.filter(item => !placed.has(item.id)).map(item => item.id), [])

  const inThreads = new Set(
    COMMON_THREADS.flatMap(thread => (index.threads.get(thread.id) ?? []).flatMap(group => group.families.flatMap(f => f.versions.map(v => v.game.id)))),
  )
  assert.deepEqual(SEED_GAMES.filter(item => !inThreads.has(item.id)).map(item => item.id), [])
  assert.deepEqual(index.families.filter(item => /unspecified/i.test(item.title)).map(item => item.title), [])
})

test('the September 21 class is searchable and placed cleanly across the ecological engagements', () => {
  const prefix = 'sjj-all-levels-0921-'
  const paths = [
    ['chest-to-back-before-they-stand', 'pinning-finishing', 'Complete & hold the pin'],
    ['legs-to-mount-back-or-submit', 'whole-space', 'Stay on top & deny entries'],
    ['north-south-to-mount-back-or-submit', 'pinning-finishing', 'Complete & hold the pin'],
    ['round-mount-back-or-submit', 'whole-space', 'Control across heights'],
    ['score-then-finish', 'whole-space', 'Constrained sparring'],
  ] as const
  const matches = SEED_GAMES.filter(game => gameMatchesSearch(game, 'All Levels 9/21/2026'))
  assert.deepEqual(matches.map(game => game.id).sort(), paths.map(([id]) => prefix + id).sort())
  for (const [id, position, problem] of paths) {
    const families = index.problems.get(position)?.find(item => item.label === problem)?.families ?? []
    const found = families.find(item => item.versions.some(({ game }) => game.id === prefix + id))
    assert.ok(found, `${position} › ${problem} is missing ${id}`)
    if (id !== 'score-then-finish') assert.equal(found.representative, prefix + id)
    if (id === 'legs-to-mount-back-or-submit') assert.deepEqual(found.versions[0].starts, ['Both ankles controlled'])
  }
})

test('every engagement and common thread offers non-empty groups and unique family keys', () => {
  for (const position of FINDER_POSITIONS) {
    const problems = index.problems.get(position.id) ?? []
    assert.ok(problems.length > 0, position.id)
    for (const problem of problems) {
      assert.ok(problem.families.length > 0, `${position.id} › ${problem.label}`)
      assert.ok(position.sides.some(side => side.id === problem.side), `${problem.label} uses a side of ${position.id}`)
    }
  }
  for (const thread of COMMON_THREADS) {
    const groups = index.threads.get(thread.id) ?? []
    assert.ok(groups.length >= 2, `${thread.id} spans multiple engagements`)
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

test('guarded games preserve alignment tags and side placement', () => {
  const closed = SEED_GAMES.find(item => item.category === 'guard' && /closed guard/i.test(item.startingPosition) && getFinderPlacements(item).some(place => place.alignment === 'Closed guard'))
  assert.ok(closed, 'a closed-guard game exists')
  assert.ok(getFinderPlacements(closed).every(place => place.position === 'guarded' && place.side === 'bottom'))
  const passing = SEED_GAMES.find(item => item.id === 'beginner-feet-off')!
  assert.deepEqual(
    getFinderPlacements(passing).map(place => [place.position, place.side, place.problem, place.family, place.alignment]),
    [['guarded', 'top', 'Clear feet & hold the knee line', 'Keep the feet off', 'Open / Supine & Seated']],
  )
})

test('pinning & finishing splits escaping into four ecological defensive problems instead of one dump', () => {
  const problems = index.problems.get('pinning-finishing')!
  const bottom = problems.filter(problem => problem.side === 'bottom')
  assert.deepEqual(bottom.map(problem => problem.label), [
    'Create space & recover guard',
    'Turn, rotate & reverse',
    'Base up & stand up',
    'Defend & escape submissions',
  ])
  for (const problem of bottom) {
    assert.ok(problem.families.length >= 10, `${problem.label} has meaningful coverage`)
  }
})

test('versions run from beginner to advanced and carry round-shape and scope tags', () => {
  for (const item of index.families) {
    const ranks = item.versions.map(version => levelRank(version.game.level))
    assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b), item.key)
  }
  const feetOff = SEED_GAMES.find(item => item.id === 'beginner-feet-off')!
  assert.equal(getRoundShape(feetOff), 'cont-term')
  assert.ok(['general', 'narrow', 'expanded', 'self-scaled'].includes(getGameScope(feetOff)))
})

test('new custom games without a review still land in a sensible ecological engagement', () => {
  assert.deepEqual(getFinderPlacements(game({ id: 'custom-x', category: 'back-control', title: 'Rear strangle race' }))
    .map(place => [place.position, place.side, place.problem]), [['pinning-finishing', 'top', 'Finish strangles']])
  assert.deepEqual(getFinderPlacements(game({ id: 'custom-y', category: 'submissions', startingPosition: 'Front headlock, defender on all fours.' }))
    .map(place => [place.position, place.alignment]), [['pinning-finishing', 'Turtle & Front headlock']])
  assert.deepEqual(getFinderPlacements(game({ id: 'custom-z', category: 'my-new-category' }))
    .map(place => [place.position, place.problem]), [['whole-space', 'Constrained sparring']])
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

test('guarded passer can look for staying on top: own games first, then guard player destabilize and wrestle-up families', () => {
  const problem = index.problems.get('guarded')!.find(item => item.side === 'top' && item.label === 'Stay on top & keep them down')!
  assert.ok(problem, 'guarded has the passer stay-on-top problem')
  assert.equal(problem.families[0].versions[0].game.id, 'ttbjj-eirik-1124-stay-on-top-keep-them-down')
  const borrowed = problem.families.filter(item => item.mirror)
  assert.ok(borrowed.length > 10)
  assert.ok(borrowed.every(item => ['Destabilize the passer', 'Build height & wrestle up'].some(label => item.key.includes(`|${label} › `))))
})

test('the default game is the curated one, else the first version at the most common level', () => {
  for (const item of index.families) assert.ok(item.versions.some(version => version.game.id === item.representative), item.key)
  assert.equal(family('Keep a single leg and move your partner').representative, 'standard-jj-0670-single-leg-stay-connected-and-move-your-partner-continuous')
  const version = (id: string, level: string): FinderVersion => ({ game: game({ id, level }), starts: [], roundShape: 'terminal', scope: 'general' })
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
