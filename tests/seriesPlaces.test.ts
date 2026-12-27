import assert from 'node:assert/strict'
import test from 'node:test'
import { FINDER_PLACES, gameDetailSubcategories, getPlace, withPickedPlace } from '../src/finderPlace.ts'
import { ECO_SAVANT_RETIRED_SEED_GAMES, SEED_GAMES } from '../src/gameCatalogue.ts'
import { buildFinderIndex, buildSimplifiedIndex, familyNeighbours, getFamilySeriesId, getSeriesFamily, placeForCategory } from '../src/finderIndex.ts'
import { mergeSavantGames } from '../src/library.ts'
import { getPrimaryPositionLabel } from '../src/primaryPosition.ts'
import { generateSession } from '../src/sessionGenerator.ts'
import { ALL_SERIES, getMovedSeries, getPlaceFromSeries, getSeries, getSeriesSteps, type SeriesPlaces } from '../src/seriesPlaces.ts'
import type { Game } from '../src/types.ts'

const byId = (games: readonly Game[]) => new Map(games.map(game => [game.id, game]))
const seedById = byId(SEED_GAMES)

function finder(games: readonly Game[], places: SeriesPlaces, eager = true) {
  const all = mergeSavantGames(games, ECO_SAVANT_RETIRED_SEED_GAMES)
  const index = buildFinderIndex(all, places)
  const simplified = buildSimplifiedIndex(games, eager ? index : null, {}, undefined, all, eager ? index : undefined, [], places)
  return { index, sections: [...simplified.sections.values()].flat() }
}
const sectionsWith = (sections: ReturnType<typeof finder>['sections'], id: string) => sections
  .filter(section => section.items.some(item => item.kind === 'series' && item.id === id)).map(section => section.id)

test('series ids are unique, and safe to use in the address of the API', () => {
  assert.equal(new Set(ALL_SERIES.map(series => series.id)).size, ALL_SERIES.length)
  for (const series of ALL_SERIES) assert.match(series.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/)
})

test('every series can move as a whole, in both depths, and nothing else moves', () => {
  const before = finder(SEED_GAMES, {})
  for (const series of ALL_SERIES) {
    const steps = getSeriesSteps(series, seedById)
    if (!steps.length) continue
    const homeSections = sectionsWith(before.sections, series.id)
    assert.ok(homeSections.includes(series.home.section), series.id)
    const target = FINDER_PLACES.find(place => !homeSections.includes(place.section) && place.position !== series.home.position && place.id !== 'whole-space/other')!
    const after = finder(SEED_GAMES, { [series.id]: target.id })
    assert.deepEqual(sectionsWith(after.sections, series.id), [target.section], series.id)
    const entry = after.sections.find(section => section.id === target.section)!.items.find(item => item.kind === 'series' && item.id === series.id)!
    assert.deepEqual(entry.kind === 'series' && entry.steps.map(step => step.game.id), steps.map(game => game.id))

    // Econaut keeps the series together, in step order.
    const family = after.index.families.find(item => item.problem === target.problem && item.position === target.position && item.title === series.label)
    const shown = new Set(before.index.families.flatMap(item => item.versions.map(version => version.game.id)))
    const visible = steps.map(game => game.id).filter(id => shown.has(id))
    if (visible.length) assert.deepEqual(family?.versions.map(version => version.game.id).filter(id => visible.includes(id)), visible, series.id)
    const rest = (result: typeof before) => result.sections.flatMap(section => section.items.filter(item => item.kind !== 'series' || item.id !== series.id).map(item => `${section.id} ${item.key}`))
    assert.deepEqual(rest(after), rest(before), series.id)
  }
})

test('every subcategory can hold a series, before and after the full catalogue has loaded', () => {
  for (const target of FINDER_PLACES) {
    for (const eager of [true, false]) assert.deepEqual(sectionsWith(finder(SEED_GAMES, { 'double-under': target.id }, eager).sections, 'double-under'), [target.section], target.id)
  }
  assert.deepEqual(sectionsWith(finder(SEED_GAMES, { 'double-under': 'gone/away', 'gone-series': 'legs/enter' }).sections, 'double-under'), ['guarded-top-under'], 'unknown ids are ignored')
})

test('a step with its own subcategory stays out of the moved series', () => {
  const series = getSeries('double-under')!
  const own = { ...seedById.get(series.stepIds[1])!, subcategories: withPickedPlace([], 'legs/finish') }
  const games = SEED_GAMES.map(game => game.id === own.id ? own : game)
  const places = { [series.id]: 'pinning/hold' }
  assert.deepEqual(getSeriesSteps(series, byId(games), places).map(game => game.id), series.stepIds.filter(id => id !== own.id))
  const { sections } = finder(games, places)
  assert.ok(sections.find(section => section.id === 'ws-finish')!.items.some(item => item.kind === 'game' && item.game.id === own.id))
  assert.equal(getPlaceFromSeries(own, getMovedSeries(places)), undefined)
})

test('the steps of a moved series are labelled and edited where the series is', () => {
  const series = getSeries('double-under')!
  const game = seedById.get(series.stepIds[0])!
  const hold = getPlace('pinning/hold')!
  assert.equal(getPlaceFromSeries(game, getMovedSeries({ [series.id]: 'pinning/hold' })), hold)
  assert.equal(getMovedSeries({ [series.id]: series.home.id }).size, 0)
  assert.deepEqual(gameDetailSubcategories(game, hold), ['Pins & Mount'])
  assert.equal(getPrimaryPositionLabel(game, hold), 'Pinning')
  assert.equal(placeForCategory(game, 'pinning', hold), null, 'the category of the series needs no place of its own')
  assert.equal(placeForCategory(game, 'standing', hold)?.position, 'standing')

  const family = getSeriesFamily(series, seedById, { [series.id]: 'pinning/hold' })
  assert.equal(getFamilySeriesId(family), series.id)
  assert.equal(family.position, 'pinning-finishing')
  assert.equal(familyNeighbours(family, series.stepIds[0])?.harder?.id, series.stepIds[1])
})

test('the session generator uses a moved series where it is now', () => {
  const series = getSeries('double-under')!
  /** How often its steps are picked for a class with this focus. */
  const picked = (focus: string, seriesPlaces?: SeriesPlaces) => Array.from({ length: 25 }, (_, seed) => generateSession(SEED_GAMES, { duration: 60, level: 'all-levels', focus, seed: seed + 1, seriesPlaces }).games)
    .filter(slots => slots.some(slot => series.stepIds.includes(slot.gameId))).length
  const places = { [series.id]: 'legs/enter' }
  assert.ok(picked('legs', places) > picked('legs'), 'more often where it moved to')
  assert.ok(picked('guard-passing', places) < picked('guard-passing'), 'less often where it was')
})
