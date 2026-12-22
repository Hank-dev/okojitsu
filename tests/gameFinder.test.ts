import test from 'node:test'
import assert from 'node:assert/strict'
import gamesJson from '../src/data/games.json' with { type: 'json' }
import { ECO_SAVANT_RETIRED_SEED_GAMES, SEED_GAMES } from '../src/gameCatalogue.ts'
import { FINDER_GROUPS } from '../src/finderGroups.ts'
import { ADVANCED_EXCLUDED_IDS, ECO_SAVANT_EXTRAS, ECO_SAVANT_EXTRA_IDS } from '../src/finderCuration.ts'
import { K_GUARD_ALIGNMENT, K_GUARD_START, getGuardStarts } from '../src/guardObjectives.ts'
import { gameMatchesSearch, mergeSavantGames } from '../src/library.ts'
import {
  COMMON_THREADS, DEFAULT_GAME_COHESION, FINDER_POSITIONS, buildFinderIndex, buildSavantIndex, buildSimplifiedIndex, familyNeighbours, filterFamily,
  getFinderPlacements, getGameScope, getPrimaryFinderPosition, getRoundShape, hasDefaultGame, levelRank, pickRepresentative, simplifiedSeriesAsFamily, type FinderVersion,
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
    ['chest-to-back-before-they-stand', 'pinning-finishing', 'Break down base & ride'],
    ['legs-to-mount-back-or-submit', 'legs', 'Defend & clear legs'],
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
    if (id === 'legs-to-mount-back-or-submit') assert.equal(found.representative, prefix + id)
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

test('pinning & finishing, legs and whole space are flat single-side engagements with zero mirrored duplicates', () => {
  const pinning = index.problems.get('pinning-finishing')!
  assert.deepEqual(pinning.map(problem => problem.label), [
    'Break down base & ride',
    'Complete & hold the pin',
    'Isolate & trap limbs',
    'Finish strangles',
    'Finish joint breaks',
    'Base up & stand up',
  ])
  assert.ok(pinning.every(problem => problem.side === 'any' && problem.families.every(f => !f.mirror)))

  const legs = index.problems.get('legs')!
  assert.deepEqual(legs.map(problem => problem.label), [
    'Enter an entanglement',
    'Keep & upgrade the entanglement',
    'Come up or take the back',
    'Secure a finishing grip',
    'Finish a leg break',
    'Defend & clear legs',
  ])
  const wholeSpace = index.problems.get('whole-space')!
  assert.deepEqual(wholeSpace.map(problem => problem.label), ['Control across heights', 'Constrained sparring'])
  assert.ok([...legs, ...wholeSpace].every(problem => problem.side === 'any' && problem.families.every(f => !f.mirror)))

  const simplified = buildSimplifiedIndex(SEED_GAMES, index)
  for (const [posId, sectionCount] of [['pinning-finishing', 4], ['legs', 4], ['whole-space', 2]] as const) {
    const sections = simplified.sections.get(posId) ?? []
    assert.equal(sections.length, sectionCount, `${posId} has ${sectionCount} flat simplified sections`)
    assert.ok(sections.every(section => section.side === 'any' && section.items.every(item => item.kind === 'series' || !item.mirrored)))
  }
  assert.deepEqual(
    (simplified.sections.get('legs') ?? []).map(section => section.id),
    ['ws-enter', 'ws-control', 'ws-finish', 'ws-defend'],
  )
  assert.deepEqual((simplified.sections.get('whole-space') ?? []).map(section => section.id), ['ws-across', 'ws-open'])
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
    .map(place => [place.position, place.side, place.problem]), [['pinning-finishing', 'any', 'Finish strangles']])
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
  const baseFamilies = index.families.filter(item => !item.mirror).length
  const econautFamilies = econaut.families.filter(item => !item.mirror).length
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
        problem.families.filter(f => !f.mirror).flatMap(f => f.versions.filter(v => v.savantExtra).map(v => v.game.id)),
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
    assert.ok(extrasInThread.size >= 2, `${thread.id} has distinct-constraint variants`)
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
