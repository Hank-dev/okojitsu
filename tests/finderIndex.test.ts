import test from 'node:test'
import assert from 'node:assert/strict'
import gamesJson from '../src/data/games.json' with { type: 'json' }
import { FULL_SEED_GAMES as SEED_GAMES } from './support/fullCatalogue.ts'
import { FINDER_GROUPS } from '../src/finderGroups.ts'
import { ADVANCED_CURATED_BUNDLES, DISTINCT_CONSTRAINTS, SIMPLIFIED_SECTIONS } from '../src/finderCuration.ts'
import { K_GUARD_ALIGNMENT, K_GUARD_START, getGuardStarts } from '../src/guardObjectives.ts'
import { DUPLICATE_GAMES } from '../src/retiredGames.ts'
import { gameMatchesSearch } from './support/search.ts'
import {
  COMMON_THREADS, DEFAULT_GAME_COHESION, FINDER_POSITIONS, buildFinderIndex, buildSimplifiedIndex, familyNeighbours,
  defaultSectionFor, getFinderPlacements, getGameScope, getPrimaryFinderPosition, getRoundShape, hasDefaultGame, levelRank, simplifiedSeriesAsFamily,
  type FinderPositionId,
} from '../src/finderIndex.ts'
import { getPrimaryPositionLabel } from '../src/primaryPosition.ts'
import type { Game } from '../src/types.ts'

const index = buildFinderIndex(SEED_GAMES)
const allJsonIds = new Set((gamesJson as Game[]).map(game => game.id))
const family = (title: string) => index.families.find(item => item.title === title)!
const problemsIn = (position: FinderPositionId, families = index.families) =>
  [...new Set(families.filter(item => item.position === position).map(item => `${item.side}: ${item.problem}`))].sort()

function game(overrides: Partial<Game>): Game {
  return {
    id: 'test', title: 'Test', category: 'guard', source: 'Test', level: 'beginner', type: 'terminal',
    startingPosition: '', players: [], constraints: [], tags: [], skills: [], progression: null,
    ...overrides,
  }
}

test('every active seed game can be found under one of the four ecological engagements and a Common Thread', () => {
  assert.deepEqual(FINDER_POSITIONS.map(item => item.id), ['standing', 'guarded', 'pinning-finishing', 'legs', 'whole-space'])
  const active = SEED_GAMES
  const placed = new Set(index.families.flatMap(item => item.versions.map(version => version.game.id)))
  assert.deepEqual(active.filter(item => !placed.has(item.id)).map(item => item.id), [])
  assert.deepEqual([...placed].filter(id => Object.hasOwn(DUPLICATE_GAMES, id)), [])

  const threads = new Set(COMMON_THREADS.map(thread => thread.id))
  assert.deepEqual(index.families.filter(item => !threads.has(item.thread)).map(item => item.key), [])
  assert.deepEqual(index.families.filter(item => /unspecified/i.test(item.title)).map(item => item.title), [])
})

test('the September 21 class is searchable and placed cleanly across the ecological engagements', () => {
  const prefix = 'sjj-all-levels-0921-'
  const paths = [
    ['chest-to-back-before-they-stand', 'pinning-finishing', 'Breaking base & taking the back'],
    ['legs-to-mount-back-or-submit', 'legs', 'Come up or take the back'],
    ['north-south-to-mount-back-or-submit', 'pinning-finishing', 'Complete & hold the pin'],
    ['round-mount-back-or-submit', 'whole-space', 'Constrained sparring'],
    ['score-then-finish', 'whole-space', 'Constrained sparring'],
  ] as const
  const matches = SEED_GAMES.filter(game => gameMatchesSearch(game, 'All Levels 9/21/2026'))
  assert.deepEqual(matches.map(game => game.id).sort(), paths.map(([id]) => prefix + id).sort())
  for (const [id, position, problem] of paths) {
    const found = index.families.find(item => item.position === position && item.problem === problem && item.versions.some(({ game }) => game.id === prefix + id))
    assert.ok(found, `${position} › ${problem} is missing ${id}`)
  }
})

test('every engagement has families on its own sides, every thread spans engagements, and family keys are unique', () => {
  for (const position of FINDER_POSITIONS) {
    const families = index.families.filter(item => item.position === position.id)
    assert.ok(families.length > 0, position.id)
    for (const item of families) assert.ok(position.sides.some(side => side.id === item.side), `${item.title} uses a side of ${position.id}`)
  }
  for (const thread of COMMON_THREADS) {
    assert.ok(new Set(index.families.filter(item => item.thread === thread.id).map(item => item.position)).size >= 2, `${thread.id} spans multiple engagements`)
  }
  const keys = index.families.map(item => item.key)
  assert.equal(new Set(keys).size, keys.length, 'family keys are unique')
})

test('reviewed finder groups refer to existing catalogue games and list each game once', () => {
  const ids: string[] = []
  for (const sides of Object.values(FINDER_GROUPS)) for (const problems of Object.values(sides)) for (const families of Object.values(problems)) for (const list of Object.values(families)) ids.push(...list)
  assert.deepEqual(ids.filter(id => !allJsonIds.has(id) && !id.startsWith('custom-')), [])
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

test('K-guard and De La Riva are Outside Guards, Reverse X is in Supine Guard, and none are listed in Legs', () => {
  const simplified = buildSimplifiedIndex(SEED_GAMES)

  for (const id of ['kguard-inside-position', 'dlr-vs-standing', 'standard-jj-0486-reverse-x-hip-collection-game']) {
    const section = simplified.sections.get('guarded')!.find(item => item.label === (id.includes('reverse-x') ? 'Supine Guard' : 'Outside Guards'))!
    assert.equal(section.side, 'bottom')
    const entry = section.items.find(item => item.kind === 'game' && item.game.id === id)
    assert.ok(entry?.kind === 'game', id)
    assert.equal(entry.game.category, 'guard')
    assert.equal(getPrimaryFinderPosition(entry.game)?.label, 'Guarded')
    assert.deepEqual(getGuardStarts(entry.game), [K_GUARD_START])
    assert.equal(entry.family.position, 'guarded')
    assert.ok(entry.family.versions.some(version => version.game.id === id && version.alignment === K_GUARD_ALIGNMENT))
    assert.ok(!index.families.some(family => family.position === 'legs' && family.versions.some(version => version.game.id === id)))
    assert.ok(!simplified.sections.get('legs')!.flatMap(item => item.items).some(item => item.kind === 'game' && item.game.id === id))
  }
})

test('primary Finder positions use curated engagements and classify uncurated games', () => {
  const example = SEED_GAMES.find(game => game.id === 'sjj-all-levels-0921-legs-to-mount-back-or-submit')!
  assert.equal(getPrimaryFinderPosition(example)?.label, 'Legs')
  assert.equal(getPrimaryFinderPosition(game({ category: 'standing' }))?.label, 'Standing')
  assert.equal(getPrimaryFinderPosition(game({ category: 'turtle' }))?.label, 'Pinning')
})

test('games without a category get their own Other games group, never Constrained sparring', () => {
  const uncategorised = game({ id: 'custom-no-category', category: '' })
  assert.deepEqual(getFinderPlacements(uncategorised).map(item => [item.position, item.problem]), [['whole-space', 'Other games']])
  assert.equal(getPrimaryPositionLabel(uncategorised), 'Other')

  const games = [...SEED_GAMES, uncategorised]
  const withOther = buildFinderIndex(games)
  assert.deepEqual(problemsIn('whole-space', withOther.families), ['any: Constrained sparring', 'any: Control across heights', 'any: Other games'])
  const sections = buildSimplifiedIndex(games, { 'custom-no-category': 1 }).sections.get('whole-space')!
  assert.deepEqual(sections.map(section => section.id), ['ws-across', 'ws-other'])
})

test('pinning & finishing, legs and whole space are flat single-side engagements', () => {
  assert.deepEqual(problemsIn('pinning-finishing'), [
    'any: Base up & stand up',
    'any: Breaking base & taking the back',
    'any: Complete & hold the pin',
    'any: Finish strangles & breaks',
    'any: Isolate & trap limbs',
  ])
  assert.deepEqual(problemsIn('legs'), [
    'any: Come up or take the back',
    'any: Enter an entanglement',
    'any: Finish a leg break',
    'any: Keep & upgrade the entanglement',
    'any: Secure a finishing grip',
  ])
  assert.deepEqual(problemsIn('whole-space'), ['any: Constrained sparring', 'any: Control across heights'])

  const simplified = buildSimplifiedIndex(SEED_GAMES)
  for (const [posId, sectionCount] of [['pinning-finishing', 4], ['legs', 4], ['whole-space', 1]] as const) {
    const sections = simplified.sections.get(posId) ?? []
    assert.equal(sections.length, sectionCount, `${posId} has ${sectionCount} flat simplified sections`)
    assert.ok(sections.every(section => section.side === 'any'))
  }
  assert.deepEqual(
    (simplified.sections.get('legs') ?? []).map(section => section.id),
    ['ws-enter', 'ws-control', 'ws-comeup', 'ws-finish'],
  )
  assert.deepEqual((simplified.sections.get('whole-space') ?? []).map(section => section.id), ['ws-across'])
})

test('versions run from beginner to advanced (while keeping progression steps in order) and carry round-shape and scope tags', () => {
  for (const item of index.families) {
    const chains = new Set(item.versions.map(version => version.game.progression?.chain).filter(Boolean))
    if (chains.size === 0) {
      const ranks = item.versions.map(version => levelRank(version.game.level))
      assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b), item.key)
    } else {
      const furthest = new Map<string, number>()
      for (const { game } of item.versions) {
        if (!game.progression) continue
        const { chain, step } = game.progression
        assert.ok(step >= (furthest.get(chain) ?? 0), `${item.key}: ${game.title}`)
        furthest.set(chain, step)
      }
    }
  }
  const feetOff = SEED_GAMES.find(item => item.id === 'beginner-feet-off')!
  assert.equal(getRoundShape(feetOff), 'cont-term')
  assert.ok(['general', 'narrow', 'expanded', 'self-scaled'].includes(getGameScope(feetOff)))
})

test('new custom games without a review still land in a sensible ecological engagement', () => {
  assert.deepEqual(getFinderPlacements(game({ id: 'custom-x', category: 'back-control', title: 'Rear strangle race' }))
    .map(place => [place.position, place.side, place.problem]), [['pinning-finishing', 'any', 'Finish strangles & breaks']])
  assert.deepEqual(getFinderPlacements(game({ id: 'custom-y', category: 'submissions', startingPosition: 'Front headlock, defender on all fours.' }))
    .map(place => [place.position, place.alignment]), [['pinning-finishing', 'Turtle & Front headlock']])
  assert.deepEqual(getFinderPlacements(game({ id: 'custom-z', category: 'my-new-category' }))
    .map(place => [place.position, place.problem]), [['whole-space', 'Other games']])
})

test('stepping moves through the ladder of a family', () => {
  const ladder = index.families.find(item => item.versions.length >= 3)!
  const [first, second, third] = ladder.versions
  const middle = familyNeighbours(ladder, second.game.id)!
  assert.equal(middle.simpler?.id, first.game.id)
  assert.equal(middle.harder?.id, third.game.id)
  assert.equal(familyNeighbours(ladder, 'not-in-family'), null)
})

test('each game has one home, apart from the leg games also played across the whole space', () => {
  const wholeSpace = ['diego-pato-inside-vs-standing', 'diego-pato-cross-leg-top', 'diego-pato-cross-leg-hip', 'leglock-finish-or-backtake', 'alllevels-leg-entanglements']
  const homes = new Map<string, string[]>()
  for (const item of index.families) for (const { game } of item.versions) {
    homes.set(game.id, [...(homes.get(game.id) ?? []), `${item.position} › ${item.problem}`])
  }
  const twice = [...homes].filter(([, places]) => places.length > 1).map(([id]) => id)
  assert.deepEqual(twice.filter(id => ADVANCED_CURATED_BUNDLES.some(bundle => bundle.gameIds.includes(id))).sort(), [...wholeSpace].sort())
  for (const id of wholeSpace) assert.ok(homes.get(id)!.includes('whole-space › Control across heights'), id)
  assert.deepEqual(problemsIn('guarded'), [
    'bottom: Attach to upper body & attack',
    'bottom: Build height & wrestle up',
    'bottom: Destabilize the passer',
    'bottom: Keep connection & inside space',
    'top: Advance past legs to hips',
    'top: Beat frames & complete the pass',
    'top: Clear feet & hold the knee line',
  ])
})

test('games are placed by what the lead player must do to win, not by source category', () => {
  const homeOf = (part: string) => {
    const item = index.families.find(entry => entry.versions.some(version => version.game.id.includes(part)))!
    return [item.position, item.side, item.problem]
  }
  // Leg-lock category, but the shoulders or a wrestle-up win just as well.
  assert.deepEqual(homeOf('-0689-'), ['guarded', 'bottom', 'Attach to upper body & attack'])
  assert.deepEqual(homeOf('-0325-'), ['guarded', 'bottom', 'Build height & wrestle up'])
  assert.deepEqual(homeOf('-0509-'), ['whole-space', 'any', 'Constrained sparring'])
  // Guard category, but standing, dogfight or a pass.
  assert.deepEqual(homeOf('-0498-'), ['standing', 'any', 'Win grips & inside space'])
  assert.deepEqual(homeOf('-0248-'), ['pinning-finishing', 'any', 'Breaking base & taking the back'])
  assert.deepEqual(homeOf('halfguard-segmenting-to-pin'), ['guarded', 'top', 'Beat frames & complete the pass'])
  // Guarded games belong to the player with the more developed goal.
  assert.deepEqual(homeOf('-0246-'), ['guarded', 'bottom', 'Destabilize the passer'])
  assert.deepEqual(homeOf('-0501-'), ['guarded', 'top', 'Advance past legs to hips'])
  // Defence is the other side of the same fight, so it sits with the attack.
  assert.deepEqual(homeOf('carvalho-heel-hip-false-grip'), ['legs', 'any', 'Secure a finishing grip'])
  assert.deepEqual(homeOf('-0174-'), ['legs', 'any', 'Finish a leg break'])
  assert.deepEqual(homeOf('-0253-'), ['legs', 'any', 'Keep & upgrade the entanglement'])
})

test('every game has one of the starting shapes of its engagement', () => {
  for (const { position, versions } of index.families) {
    const { alignments } = FINDER_POSITIONS.find(item => item.id === position)!
    if (alignments) for (const version of versions) assert.ok(alignments.includes(version.alignment!), `${version.game.id}: ${version.alignment}`)
  }
})

test('only families of close variants get a default; different games are listed side by side', () => {
  const multi = index.families.filter(item => item.versions.length > 1)
  assert.ok(multi.filter(item => item.cohesion < DEFAULT_GAME_COHESION).every(item => !hasDefaultGame(item) || item.title === 'Continuous round'))
  assert.ok(hasDefaultGame(family('Supine guard: stay connected with hooks & hands')))
})

test('the library keeps intact progressions and lists every game', () => {
  const simplified = buildSimplifiedIndex(SEED_GAMES)
  for (const pos of FINDER_POSITIONS) {
    assert.ok((simplified.sections.get(pos.id) ?? []).length >= (pos.id === 'whole-space' ? 1 : 3), `${pos.id} has simplified sections`)
  }
  // This is the only view, so every game is listed whether or not a session has used it.
  assert.deepEqual([...simplified.gameIds].sort(), SEED_GAMES.map(game => game.id).sort())

  // Kimura is formally linked.
  const kimura1 = SEED_GAMES.find(g => g.id === 'kimura-keeping-arm-bent')!
  const kimura2 = SEED_GAMES.find(g => g.id === 'kimura-attack-from-grip')!
  assert.equal(kimura1.progression?.chain, 'kimura-prog')
  assert.equal(kimura2.progression?.prevId, kimura1.id)

  // Triangle role labels and okojitsu-submit-from-chest-to-back title/placement are fixed.
  const tri = SEED_GAMES.find(g => g.id === 'triangle-threat-lock')!
  assert.match(tri.players[0].role, /Bottom/i)
  assert.match(tri.players[1].role, /Top/i)
  const standEnt = SEED_GAMES.find(g => g.id === 'okojitsu-submit-from-chest-to-back')!
  assert.equal(standEnt.title, 'Outside Ashi — Clear It and Connect Around the Body')

  // Series helper yields step-by-step dialog neighbours.
  const section = simplified.sections.get('pinning-finishing')!.find(item => item.items.some(entry => entry.kind === 'series' && entry.id === 'kimura-prog'))!
  const pinningSeries = section.items.find(item => item.kind === 'series' && item.id === 'kimura-prog')
  assert.ok(pinningSeries && pinningSeries.kind === 'series')
  const asFamily = simplifiedSeriesAsFamily(pinningSeries, section)
  assert.equal(familyNeighbours(asFamily, kimura1.id)?.harder?.id, kimura2.id)
})

test('every note on what sets a game apart belongs to a library game and says something', () => {
  for (const [id, note] of Object.entries(DISTINCT_CONSTRAINTS)) {
    assert.ok(SEED_GAMES.some(game => game.id === id), `${id} is in the library`)
    assert.ok(note.trim().length >= 20, id)
  }
})

test('a new game lands in the subcategory of the position its title starts with', () => {
  const cases = [
    ['standing', 'Rear Body Lock — Test', 'standing-behind'],
    ['standing', 'Standing Over/Under — Test', 'standing-clinch'],
    ['standing', 'Single Leg — Test', 'standing-legs'],
    ['guard', 'K-Guard — Test', 'guarded-bottom-outside'],
    ['guard', 'De La Riva — Test', 'guarded-bottom-outside'],
    ['guard', 'Reverse X — Test', 'guarded-bottom-supine'],
    ['guard', 'Butterfly Guard — Test', 'guarded-bottom-seated'],
    ['guard', 'Half Guard, Knee Shield — Test', 'guarded-bottom-half'],
    ['guard', 'Closed Guard — Test', 'guarded-bottom-closed'],
    ['guard', 'Supine Guard — Test', 'guarded-bottom-supine'],
    ['guard-passing', 'Double Under — Test', 'guarded-top-under'],
    ['guard-passing', 'Passing Half Guard — Test', 'guarded-top-half'],
    ['turtle', 'Turtle — Test', 'pinning-turtle'],
    ['back-control', 'Back Taking — Test', 'pinning-back'],
    ['pinning', 'Mount — Test', 'pinning-hold'],
    ['submissions', 'Front Headlock — Test', 'pinning-submissions'],
    ['submissions', 'Kimura — Test', 'pinning-submissions'],
    ['leg-locks', 'Leg Drag — Test', 'ws-comeup'],
    ['leg-locks', 'Knee Bar — Test', 'ws-finish'],
    ['whole-space', 'Open Round — Test', 'ws-across'],
    ['', 'Turtle — Test', 'ws-other'],
  ]
  for (const [category, title, section] of cases) {
    const item = game({ category, title })
    assert.equal(defaultSectionFor(title, getFinderPlacements(item)[0]), section, `${category}: ${title}`)
  }
  // Every section a rule can pick exists, or the game would vanish from the library.
  const ids = new Set(SIMPLIFIED_SECTIONS.map(section => section.id))
  for (const item of SEED_GAMES) for (const place of getFinderPlacements(item)) {
    assert.ok(ids.has(defaultSectionFor(item.title, place)), item.id)
  }
})

test('Simplified series list every step in place instead of sending the reader to another engagement', () => {
  const sections = buildSimplifiedIndex(SEED_GAMES).sections.get('guarded') ?? []
  const series = sections.flatMap(section => section.items).flatMap(item => item.kind === 'series' ? [item] : [])
  for (const id of ['supine-guard-series', 'halfguard-knee-shield']) {
    const entry = series.find(item => item.id === id)!
    const chain = SEED_GAMES.filter(game => game.progression?.chain === id).sort((a, b) => a.progression!.step - b.progression!.step)
    assert.deepEqual(entry.steps.map(step => step.game.id), chain.map(game => game.id), id)
  }
})
