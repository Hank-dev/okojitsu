import test from 'node:test'
import assert from 'node:assert/strict'
import gamesJson from '../src/data/games.json' with { type: 'json' }
import { ECO_SAVANT_RETIRED_SEED_GAMES, SEED_GAMES } from '../src/gameCatalogue.ts'
import { FINDER_GROUPS } from '../src/finderGroups.ts'
import { ADVANCED_CURATED_BUNDLES, ADVANCED_EXCLUDED_IDS, ECO_SAVANT_EXTRAS, ECO_SAVANT_EXTRA_IDS } from '../src/finderCuration.ts'
import { K_GUARD_ALIGNMENT, K_GUARD_START, getGuardStarts } from '../src/guardObjectives.ts'
import { gameMatchesSearch, mergeSavantGames } from '../src/library.ts'
import {
  COMMON_THREADS, DEFAULT_GAME_COHESION, FINDER_POSITIONS, buildFinderIndex, buildSavantIndex, buildSimplifiedIndex, familyNeighbours, filterFamily,
  getFinderPlacements, getGameScope, getPrimaryFinderPosition, getRoundShape, hasDefaultGame, levelRank, pickRepresentative, playerGoal, simplifiedSeriesAsFamily, type FinderVersion,
} from '../src/gameFinder.ts'
import { getPrimaryPositionLabel } from '../src/primaryPosition.ts'
import type { Game } from '../src/types.ts'

const index = buildFinderIndex(SEED_GAMES)
const allJsonIds = new Set((gamesJson as Game[]).map(game => game.id))
const family = (title: string) => index.families.find(item => item.title === title)!

function game(overrides: Partial<Game>): Game {
  return {
    id: 'test', title: 'Test', category: 'guard', source: 'Test', level: 'beginner', type: 'terminal',
    startingPosition: '', players: [], constraints: [], tags: [], skills: [], progression: null,
    ...overrides,
  }
}

test('every non-excluded seed game can be found under one of the four ecological engagements and a Common Thread', () => {
  assert.deepEqual(FINDER_POSITIONS.map(item => item.id), ['standing', 'guarded', 'pinning-finishing', 'legs', 'whole-space'])
  const active = SEED_GAMES.filter(item => !ADVANCED_EXCLUDED_IDS.has(item.id) || ECO_SAVANT_EXTRA_IDS.has(item.id))
  const hiddenOnlyClones = new Set([...ADVANCED_EXCLUDED_IDS].filter(id => !ECO_SAVANT_EXTRA_IDS.has(id)))
  const placed = new Set(index.families.flatMap(item => item.versions.map(version => version.game.id)))
  assert.deepEqual(active.filter(item => !placed.has(item.id)).map(item => item.id), [])
  assert.deepEqual([...placed].filter(id => hiddenOnlyClones.has(id)), [])

  const inThreads = new Set(
    COMMON_THREADS.flatMap(thread => (index.threads.get(thread.id) ?? []).flatMap(group => group.families.flatMap(f => f.versions.map(v => v.game.id)))),
  )
  assert.deepEqual(active.filter(item => !inThreads.has(item.id)).map(item => item.id), [])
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
    const families = index.problems.get(position)?.find(item => item.label === problem)?.families ?? []
    const found = families.find(item => item.versions.some(({ game }) => game.id === prefix + id))
    assert.ok(found, `${position} › ${problem} is missing ${id}`)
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

test('K-guard and De La Riva entries appear in Guarded and Legs', () => {
  const simplified = buildSimplifiedIndex(SEED_GAMES, index)
  const section = simplified.sections.get('guarded')?.find(item => item.id === 'guarded-bottom-destabilize')
  assert.ok(section)
  assert.equal(section.side, 'bottom')

  for (const id of ['kguard-inside-position', 'dlr-vs-standing', 'standard-jj-0486-reverse-x-hip-collection-game']) {
    const entry = section.items.find(item => item.kind === 'game' && item.game.id === id)
    assert.ok(entry?.kind === 'game', id)
    assert.equal(entry.game.category, 'guard')
    assert.equal(getPrimaryFinderPosition(entry.game)?.label, 'Guarded')
    assert.deepEqual(getGuardStarts(entry.game), [K_GUARD_START])
    assert.equal(entry.alignment, K_GUARD_ALIGNMENT)
    assert.equal(entry.advancedFamily?.position, 'guarded')
    assert.ok(entry.advancedFamily?.versions.some(version => version.game.id === id && version.alignment === K_GUARD_ALIGNMENT))
    assert.ok(index.families.some(family => family.position === 'legs' && family.versions.some(version => version.game.id === id)))
  }

  const legEntries = simplified.sections.get('legs')?.find(item => item.id === 'ws-enter')?.items
  for (const id of ['kguard-inside-position', 'dlr-vs-standing']) {
    const entry = legEntries?.find(item => item.kind === 'game' && item.game.id === id)
    assert.ok(entry?.kind === 'game')
    assert.equal(entry.advancedFamily?.position, 'legs')
  }
})

test('primary Finder positions use curated engagements and classify uncurated games', () => {
  const example = SEED_GAMES.find(game => game.id === 'sjj-all-levels-0921-legs-to-mount-back-or-submit')!
  assert.equal(getPrimaryFinderPosition(example)?.label, 'Legs')
  assert.equal(getPrimaryFinderPosition(game({ category: 'standing' }))?.label, 'Standing')
  assert.equal(getPrimaryFinderPosition(game({ category: 'turtle' }))?.label, 'Pinning & Finishing')
})

test('games without a category get their own Other games group, never Constrained sparring', () => {
  const uncategorised = game({ id: 'custom-no-category', category: '' })
  assert.deepEqual(getFinderPlacements(uncategorised).map(item => [item.position, item.problem]), [['whole-space', 'Other games']])
  assert.equal(getPrimaryPositionLabel(uncategorised), 'Other')

  const games = [...SEED_GAMES, uncategorised]
  const withOther = buildFinderIndex(games)
  assert.deepEqual(withOther.problems.get('whole-space')!.map(problem => problem.label), ['Control across heights', 'Constrained sparring', 'Other games'])
  const sections = buildSimplifiedIndex(games, withOther, { 'custom-no-category': 1 }).sections.get('whole-space')!
  assert.deepEqual(sections.map(section => section.id), ['ws-across', 'ws-open', 'ws-other'])
})

test('pinning & finishing, legs and whole space are flat single-side engagements', () => {
  const pinning = index.problems.get('pinning-finishing')!
  assert.deepEqual(pinning.map(problem => problem.label), [
    'Breaking base & taking the back',
    'Complete & hold the pin',
    'Isolate & trap limbs',
    'Finish strangles & breaks',
    'Base up & stand up',
  ])
  assert.ok(pinning.every(problem => problem.side === 'any'))

  const legs = index.problems.get('legs')!
  assert.deepEqual(legs.map(problem => problem.label), [
    'Enter an entanglement',
    'Keep & upgrade the entanglement',
    'Come up or take the back',
    'Secure a finishing grip',
    'Finish a leg break',
  ])
  const wholeSpace = index.problems.get('whole-space')!
  assert.deepEqual(wholeSpace.map(problem => problem.label), ['Control across heights', 'Constrained sparring'])
  assert.ok([...legs, ...wholeSpace].every(problem => problem.side === 'any'))

  const simplified = buildSimplifiedIndex(SEED_GAMES, index)
  for (const [posId, sectionCount] of [['pinning-finishing', 4], ['legs', 3], ['whole-space', 2]] as const) {
    const sections = simplified.sections.get(posId) ?? []
    assert.equal(sections.length, sectionCount, `${posId} has ${sectionCount} flat simplified sections`)
    assert.ok(sections.every(section => section.side === 'any'))
  }
  assert.deepEqual(
    (simplified.sections.get('legs') ?? []).map(section => section.id),
    ['ws-enter', 'ws-control', 'ws-finish'],
  )
  assert.deepEqual((simplified.sections.get('whole-space') ?? []).map(section => section.id), ['ws-across', 'ws-open'])
})

test('versions run from beginner to advanced and carry round-shape and scope tags', () => {
  for (const item of index.families) {
    // A step of a series waits for the earlier steps, even when it is marked easier than them.
    const ranks = item.versions
      .filter(({ game }) => !item.versions.some(({ game: earlier }) => game.progression && earlier.progression?.chain === game.progression.chain
        && earlier.progression.step < game.progression.step && levelRank(earlier.level) > levelRank(game.level)))
      .map(version => levelRank(version.game.level))
    assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b), item.key)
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

test('each Econaut game has one home, apart from the K-guard entries and the leg games also played across the whole space', () => {
  const kGuard = ['kguard-inside-position', 'dlr-vs-standing', 'standard-jj-0486-reverse-x-hip-collection-game']
  const wholeSpace = ['diego-pato-inside-vs-standing', 'diego-pato-cross-leg-top', 'diego-pato-cross-leg-hip', 'leglock-finish-or-backtake', 'alllevels-leg-entanglements']
  const homes = new Map<string, string[]>()
  for (const [position, problems] of index.problems) for (const problem of problems) for (const item of problem.families) for (const { game } of item.versions) {
    homes.set(game.id, [...(homes.get(game.id) ?? []), `${position} › ${problem.label}`])
  }
  const twice = [...homes].filter(([, places]) => places.length > 1).map(([id]) => id)
  assert.deepEqual(twice.filter(id => ADVANCED_CURATED_BUNDLES.some(bundle => bundle.gameIds.includes(id))).sort(), [...kGuard, ...wholeSpace].sort())
  for (const id of wholeSpace) assert.ok(homes.get(id)!.includes('whole-space › Control across heights'), id)
  assert.deepEqual(index.problems.get('guarded')!.map(problem => `${problem.side}: ${problem.label}`), [
    'bottom: Keep connection & inside space',
    'bottom: Destabilize the passer',
    'bottom: Build height & wrestle up',
    'bottom: Attach to upper body & attack',
    'top: Clear feet & hold the knee line',
    'top: Advance past legs to hips',
    'top: Beat frames & complete the pass',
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

test('curated families keep their hand-set order, and every game matches a filter of its engagement', () => {
  const rank = new Map(ADVANCED_CURATED_BUNDLES.map((bundle, i) => [bundle.title, i]))
  for (const position of FINDER_POSITIONS) for (const problem of index.problems.get(position.id) ?? []) {
    const ranks = problem.families.map(item => rank.get(item.title) ?? Infinity)
    assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b), problem.key)
    for (const item of problem.families) for (const version of item.versions) {
      if (position.alignments) assert.ok(position.alignments.includes(version.alignment!), `${version.game.id}: ${version.alignment}`)
    }
  }
  const legs = index.problems.get('standing')!.find(problem => problem.label === 'Attack & finish legs')!
  assert.equal(legs.families[0].title, 'Hold a single leg and move your partner')
})

test('the default game is the curated one, else the first version at the most common level', () => {
  for (const item of index.families) assert.ok(item.versions.some(version => version.game.id === item.representative), item.key)
  assert.equal(family('Hold a single leg and move your partner').representative, 'sjj-queretaro-day2-single-leg-hold-and-move')
  const version = (id: string, level: string): FinderVersion => ({ game: game({ id, level }), starts: [], roundShape: 'terminal', scope: 'general' })
  const versions = [version('core', 'beginner'), version('easy', 'beginner'), version('mid', 'intermediate'), version('hard', 'advanced')]
  assert.equal(pickRepresentative(versions), 'core')
  assert.equal(pickRepresentative(versions, ['missing', 'hard']), 'hard')
})

test('only families of close variants get a default; different games are listed side by side', () => {
  const multi = index.families.filter(item => item.versions.length > 1)
  assert.ok(multi.filter(item => item.cohesion < DEFAULT_GAME_COHESION).every(item => !hasDefaultGame(item) || item.title === 'Continuous round'))
  assert.ok(hasDefaultGame(family('Supine guard: stay connected with hooks & hands')))
})

test('Simplified index keeps intact progressions, rolls up aliased session usage, and auto-surfaces new session games', () => {
  const simplified = buildSimplifiedIndex(SEED_GAMES, index, {
    'beginner-get-under-elbows': 2,
    'bteam-get-under-elbow': 1,
    'greg-hands-down-knee-touch': 3,
    'sjj-foundations-pt2-w3-double-knees-down-lift-to-entangle': 1,
  })
  // All 5 engagements & all 6 common threads populated.
  for (const pos of FINDER_POSITIONS) {
    assert.ok((simplified.sections.get(pos.id) ?? []).length >= (pos.id === 'whole-space' ? 2 : 3), `${pos.id} has simplified sections`)
  }
  for (const thread of COMMON_THREADS) {
    assert.ok((simplified.threads.get(thread.id) ?? []).length >= 2, `${thread.id} spans engagements in Simplified`)
  }

  // Alias usage rolls up (beginner-get-under-elbows 2 + bteam-get-under-elbow 1 = 3) without duplicating.
  assert.equal(simplified.rolledUsage['bteam-get-under-elbow'], 3)
  assert.equal(simplified.gameIds.has('beginner-get-under-elbows'), false)
  // Excluded session games stay out of Simplified.
  assert.equal(simplified.gameIds.has('greg-hands-down-knee-touch'), false)
  // Unlisted session-used games automatically surface in Simplified.
  assert.equal(simplified.gameIds.has('sjj-foundations-pt2-w3-double-knees-down-lift-to-entangle'), true)

  // Standing has strictly 1 single-leg hold game (Querétaro Day 2) and Kimura is formally linked.
  assert.equal(simplified.gameIds.has('sjj-queretaro-day2-single-leg-hold-and-move'), true)
  assert.equal(simplified.gameIds.has('standard-jj-0670-single-leg-stay-connected-and-move-your-partner-continuous'), false)
  const kimura1 = SEED_GAMES.find(g => g.id === 'kimura-keeping-arm-bent')!
  const kimura2 = SEED_GAMES.find(g => g.id === 'kimura-attack-from-grip')!
  assert.equal(kimura1.progression?.chain, 'kimura-prog')
  assert.equal(kimura2.progression?.prevId, kimura1.id)

  // Triangle role labels and okojitsu-submit-from-chest-to-back title/placement are fixed.
  const tri = SEED_GAMES.find(g => g.id === 'triangle-threat-lock')!
  assert.match(tri.players[0].role, /Bottom/i)
  assert.match(tri.players[1].role, /Top/i)
  const standEnt = SEED_GAMES.find(g => g.id === 'okojitsu-submit-from-chest-to-back')!
  assert.equal(standEnt.title, 'Clear Standing Entanglement to Closed Connection')

  // Series helper yields step-by-step dialog neighbours.
  const pinningSeries = simplified.sections.get('pinning-finishing')!
    .flatMap(sec => sec.items)
    .find(item => item.kind === 'series' && item.id === 'kimura-prog')
  assert.ok(pinningSeries && pinningSeries.kind === 'series')
  const asFamily = simplifiedSeriesAsFamily(pinningSeries, 'pinning-finishing', 'any', 'Isolate limbs & arm traps')
  assert.equal(familyNeighbours(asFamily, kimura1.id)?.harder?.id, kimura2.id)
})

test('Econaut index folds all 78 distinct-constraint variants into their parent curated families without spawning extra families', () => {
  const econautGames = mergeSavantGames(SEED_GAMES, ECO_SAVANT_RETIRED_SEED_GAMES)
  const econaut = buildFinderIndex(econautGames)
  assert.equal(buildSavantIndex(econautGames), econaut, 'buildSavantIndex aliases unified Econaut index')

  // Folding the 66 retired distinct-constraint games adds zero new top-level families.
  const baseFamilies = index.families.length
  const econautFamilies = econaut.families.length
  assert.equal(econautFamilies, baseFamilies, 'folded distinct-constraint games sit inside existing curated families')

  // Every declared distinct-constraint extra exists, has a meaningful note, and is marked inside Econaut.
  assert.equal(ECO_SAVANT_EXTRA_IDS.size, ECO_SAVANT_EXTRAS.length, 'distinct-constraint extra IDs are unique')
  for (const spec of ECO_SAVANT_EXTRAS) {
    assert.ok(allJsonIds.has(spec.gameId), `${spec.gameId} exists in games.json`)
    assert.ok(spec.distinctConstraint.trim().length >= 20, `${spec.gameId} has a meaningful distinct constraint note`)
  }

  const markedExtras = new Set(econaut.families.flatMap(item => item.versions.filter(v => v.savantExtra).map(v => v.game.id)))
  assert.deepEqual([...markedExtras].sort(), [...ECO_SAVANT_EXTRA_IDS].sort())
  assert.deepEqual(econaut.families.filter(item => /unspecified/i.test(item.title)).map(item => item.title), [])

  const keys = econaut.families.map(item => item.key)
  assert.equal(new Set(keys).size, keys.length, 'Econaut family keys are unique')

  for (const pos of FINDER_POSITIONS) {
    const extrasInPos = new Set(
      (econaut.problems.get(pos.id) ?? []).flatMap(problem =>
        problem.families.flatMap(f => f.versions.filter(v => v.savantExtra).map(v => v.game.id)),
      ),
    )
    // Whole Space is a small category of its own; the leg variants live under Legs.
    assert.ok(extrasInPos.size >= (pos.id === 'whole-space' ? 1 : 10), `${pos.id} has substantial distinct-constraint variants`)
  }
  for (const thread of COMMON_THREADS) {
    const extrasInThread = new Set(
      (econaut.threads.get(thread.id) ?? []).flatMap(group =>
        group.families.flatMap(f => f.versions.filter(v => v.savantExtra).map(v => v.game.id)),
      ),
    )
    assert.ok(extrasInThread.size >= 1, `${thread.id} has distinct-constraint variants`)
  }
})

test('Simplified series list every step in place instead of sending the reader to another engagement', () => {
  const sections = buildSimplifiedIndex(SEED_GAMES, index).sections.get('guarded') ?? []
  const series = sections.flatMap(section => section.items).flatMap(item => item.kind === 'series' ? [item] : [])
  for (const id of ['supine-guard-series', 'halfguard-knee-shield']) {
    const entry = series.find(item => item.id === id)!
    const chain = SEED_GAMES.filter(game => game.progression?.chain === id).sort((a, b) => a.progression!.step - b.progression!.step)
    assert.deepEqual(entry.steps.map(step => step.game.id), chain.map(game => game.id), id)
  }
})

test('a family never lists a step of a series before the step it builds on', () => {
  for (const family of index.families) {
    const furthest = new Map<string, number>()
    for (const { game } of family.versions) {
      if (!game.progression) continue
      const { chain, step } = game.progression
      assert.ok(step >= (furthest.get(chain) ?? 0), `${family.title}: ${game.title}`)
      furthest.set(chain, step)
    }
  }
})

test('a card states the goal itself instead of "Any of the three."', () => {
  const vague = /^(?:first to )?(?:either|any of|all|both) (?:option|win condition|the|three|conditions)\b.{0,30}$|^complete (?:all|either|current|on both)\b/i
  const shown = index.families.flatMap(item => item.versions.flatMap(({ game }) => game.players.map(player => `${game.id}: ${playerGoal(player)}`)))
  assert.deepEqual(shown.filter(text => vague.test(text.slice(text.indexOf(': ') + 2))), [])
  assert.equal(playerGoal({ role: 'A', objective: 'Stand up or sweep.', winCondition: 'Either option.', constraints: [] }), 'Stand up or sweep.')
  assert.equal(playerGoal({ role: 'A', objective: 'Work to the hips.', winCondition: 'Lock hands.', constraints: [] }), 'Lock hands.')
})

test('a shown variant is listed after the game it follows', () => {
  const econaut = buildSavantIndex(mergeSavantGames(SEED_GAMES, ECO_SAVANT_RETIRED_SEED_GAMES))
  const following = ECO_SAVANT_EXTRAS.filter(spec => spec.follows)
  assert.ok(following.length)
  for (const { gameId, follows } of following) {
    const ids = econaut.families.find(item => item.versions.some(version => version.game.id === gameId))!.versions.map(version => version.game.id)
    assert.ok(ids.includes(follows!) && ids.indexOf(follows!) < ids.indexOf(gameId), gameId)
  }
})

test('the arm lock from closed guard and the seated warm-up sit under their own alignment', () => {
  const alignmentOf = (id: string) => index.families
    .filter(item => item.position === 'guarded')
    .flatMap(item => item.versions)
    .find(version => version.game.id.startsWith(`standard-jj-${id}-`))?.alignment
  for (const id of ['0817', '0818', '0831', '0832']) assert.equal(alignmentOf(id), 'Closed guard', id)
  assert.equal(alignmentOf('0445'), 'Open / Supine & Seated')
})

test('a card never sends the coach to another game for its start or a task', () => {
  const pointer = /\b(?:previous|prior) game\b|\b(?:games?|version|progression) \d|\bas before\b/i
  // The source gives no rules of its own for this Woj variation yet.
  const unfinished = new Set(['woj-one-arm-controlled'])
  const shown = [...new Set(index.families.flatMap(item => item.versions.map(version => version.game)))]
  assert.deepEqual(shown
    .filter(({ id }) => !unfinished.has(id))
    .filter(({ startingPosition, players }) => /^same\b/i.test(startingPosition)
      || [startingPosition, ...players.map(player => player.objective)].some(text => pointer.test(text)))
    .map(({ id }) => id), [])
})
