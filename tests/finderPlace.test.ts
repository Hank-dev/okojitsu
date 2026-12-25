import assert from 'node:assert/strict'
import test from 'node:test'
import { ADVANCED_CURATED_BUNDLES, SIMPLIFIED_SECTIONS } from '../src/finderCuration.ts'
import { categoryForPlace, FINDER_PLACES, findPlace, getPickedPlace, placeOptionLabel, withPickedPlace } from '../src/finderPlace.ts'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { buildFinderIndex, buildSimplifiedIndex, getAutomaticPlace, getFinderPlacements, getPrimaryFinderPosition, placeForCategory } from '../src/gameFinder.ts'
import { gameDetailSubcategories } from '../src/gameObjectives.ts'
import { getManualGameSubcategories } from '../src/gameSubcategories.ts'
import { getPrimaryPositionId } from '../src/primaryPosition.ts'
import { parseGamePayload } from '../src/sharedGames.ts'
import type { Game } from '../src/types.ts'

const pick = (game: Game, id: string | null): Game => ({ ...game, subcategories: withPickedPlace(game.subcategories, id) })
const withGame = (game: Game) => SEED_GAMES.map(item => item.id === game.id ? game : item)
const seed = (id: string) => SEED_GAMES.find(game => game.id === id)!

function sectionsOf(games: Game[], id: string, eager = true) {
  const index = eager ? buildFinderIndex(games) : null
  const simplified = buildSimplifiedIndex(games, index)
  return [...simplified.sections.values()].flat()
    .filter(section => section.items.some(item => item.kind === 'game' ? item.game.id === id : item.steps.some(step => step.game.id === id)))
    .map(section => section.id)
}
const problemsOf = (games: Game[], id: string) => buildFinderIndex(games).families
  .filter(family => family.versions.some(version => version.game.id === id)).map(family => family.problem)

test('the places match the sections and problems of the finder', () => {
  assert.equal(new Set(FINDER_PLACES.map(item => item.id)).size, FINDER_PLACES.length)
  assert.equal(new Set(FINDER_PLACES.map(item => placeOptionLabel(item) + item.position + item.side)).size, FINDER_PLACES.length, 'no two choices look the same')
  for (const spec of SIMPLIFIED_SECTIONS) {
    const places = FINDER_PLACES.filter(item => item.section === spec.id)
    assert.ok(places.length, `${spec.id} can be picked`)
    for (const item of places) assert.deepEqual([item.label, item.position, item.side], [spec.label, spec.position, spec.side])
  }
  for (const bundle of ADVANCED_CURATED_BUNDLES) assert.ok(findPlace(bundle.position, bundle.side, bundle.problem), bundle.problem)
  for (const game of SEED_GAMES) {
    for (const item of getFinderPlacements(game)) assert.ok(findPlace(item.position, item.side, item.problem), `${game.id}: ${item.problem}`)
    assert.ok(getAutomaticPlace(game), game.id)
  }
})

test('a picked subcategory moves any Simplified game, in both depths', () => {
  const ids = SIMPLIFIED_SECTIONS.flatMap(spec => spec.items.flatMap(item => item.kind === 'series' ? item.stepIds : [item.gameId]))
  // A single game, a series step and one that is listed twice are all in here.
  for (const id of new Set(ids)) {
    const original = seed(id)
    if (!original || !sectionsOf(SEED_GAMES, id).length) continue
    const before = getAutomaticPlace(original)!
    const target = FINDER_PLACES.find(item => item.position !== before.position)!
    const moved = pick(original, target.id)
    const games = withGame(moved)
    assert.deepEqual(sectionsOf(games, id), [target.section], id)
    assert.deepEqual(problemsOf(games, id).filter(problem => problem !== target.problem), [], id)
    assert.equal(getPrimaryFinderPosition(moved)?.id, target.position)
    assert.equal(getPrimaryPositionId(moved), target.position)
  }
})

test('every subcategory can be picked, before and after the full catalogue has loaded', () => {
  const game = seed(SIMPLIFIED_SECTIONS[0].items.flatMap(item => item.kind === 'game' ? [item.gameId] : [])[0])
  for (const target of FINDER_PLACES) {
    const games = withGame(pick(game, target.id))
    assert.deepEqual(sectionsOf(games, game.id), [target.section], target.id)
    assert.deepEqual(sectionsOf(games, game.id, false), [target.section], target.id)
    assert.deepEqual(problemsOf(games, game.id), [target.problem], target.id)
  }
})

test('going back to automatic restores the curated place and keeps other labels', () => {
  const game = { ...seed(ADVANCED_CURATED_BUNDLES[0].gameIds[0]), subcategories: ['Hand fighting', 'Series: Old'] }
  const moved = pick(pick(game, 'legs/enter'), 'pinning/hold')
  assert.deepEqual(moved.subcategories, ['Hand fighting', 'Series: Old', 'Place: pinning/hold'])
  assert.deepEqual(getManualGameSubcategories(moved), getManualGameSubcategories(game), 'the picked place is not a topic label')
  assert.deepEqual(gameDetailSubcategories(moved), ['Hold & complete the pin'])
  assert.equal(getAutomaticPlace(moved), getAutomaticPlace(game))
  const restored = pick(moved, null)
  assert.deepEqual(restored.subcategories, game.subcategories)
  assert.deepEqual(problemsOf(withGame(restored), game.id), problemsOf(SEED_GAMES, game.id))
  assert.equal(getPickedPlace(pick(game, 'gone/away')), undefined, 'an unknown place falls back to automatic')
  assert.ok(parseGamePayload(JSON.stringify(moved)), 'the saved game is valid without new fields')
})

test('category and subcategory follow each other', () => {
  const hold = FINDER_PLACES.find(item => item.id === 'pinning/hold')!
  const grips = FINDER_PLACES.find(item => item.id === 'standing/grips')!
  assert.equal(categoryForPlace('standing', hold, grips), 'pinning')
  assert.equal(categoryForPlace('', hold, undefined), 'pinning')
  assert.equal(categoryForPlace('turtle', hold, undefined), 'turtle', 'already fits')
  assert.equal(categoryForPlace('my-own', hold, grips), 'my-own', 'a custom category stays')
  assert.equal(categoryForPlace('submissions', findPlace('guarded', 'bottom', 'Destabilize the passer')!, findPlace('guarded', 'bottom', 'Attach to upper body & attack')), 'submissions')

  // The curated tables go by id, so a new category has to come with a picked place.
  const curated = seed(ADVANCED_CURATED_BUNDLES.find(bundle => bundle.position === 'standing')!.gameIds[0])
  assert.equal(placeForCategory(curated, 'pinning')?.position, 'pinning-finishing')
  assert.equal(placeForCategory(pick(curated, 'pinning/hold'), 'standing'), null)
  assert.equal(placeForCategory({ ...curated, id: 'custom-new' }, 'pinning'), null, 'a new game stays automatic')
})
