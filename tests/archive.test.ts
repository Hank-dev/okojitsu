import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import gamesJson from '../src/data/games.json' with { type: 'json' }
import { buildSimplifiedIndex, placeArchive, withArchive, type ArchiveGame, type SimplifiedIndex } from '../src/finderIndex.ts'
import { FINDER_PLACES, getPickedPlace, withPickedPlace } from '../src/finderPlace.ts'
import { ARCHIVE_GAMES, DUPLICATE_GAMES } from '../src/retiredGames.ts'
import { splitSeedGames } from '../src/seedGames.ts'
import { getSeries } from '../src/seriesPlaces.ts'
import type { Game } from '../src/types.ts'

const { library, archived, removedSeriesGames, archive } = splitSeedGames(gamesJson as Game[])
const viewable = [...library, ...removedSeriesGames]
const placed = placeArchive(library, archive)
const libraryIndex = buildSimplifiedIndex(library, {}, viewable)

const listedIds = (index: SimplifiedIndex) => new Set([...index.sections.values()].flat().flatMap(section => section.items)
  .flatMap(item => item.kind === 'game' ? [item.game.id] : item.steps.filter(step => !step.removed).map(step => step.game.id)))

test('the archive holds games outside the library, without the duplicates and the cleaned-up import', () => {
  assert.equal(archive.length, ARCHIVE_GAMES.length)
  assert.equal(new Set(ARCHIVE_GAMES).size, ARCHIVE_GAMES.length)
  assert.ok(archive.length < archived.length)
  for (const { id } of archive) assert.ok(!Object.hasOwn(DUPLICATE_GAMES, id), id)
})

test('the full archive lists every library game and every archive game', () => {
  const before = listedIds(libraryIndex)
  const all = listedIds(withArchive(libraryIndex, placed))
  assert.deepEqual([...before].sort(), library.map(game => game.id).sort())
  assert.deepEqual([...all].sort(), [...library, ...archive].map(game => game.id).sort())
  assert.deepEqual(listedIds(libraryIndex), before, 'the library itself is unchanged')
})

test('a subcategory shows its own games first, then the archive', () => {
  const archiveIds = new Set(archive.map(game => game.id))
  for (const section of [...withArchive(libraryIndex, placed).sections.values()].flat()) {
    const fromArchive = section.items.map(item => item.kind === 'game' && archiveIds.has(item.game.id))
    assert.ok(!fromArchive.slice(fromArchive.indexOf(true)).includes(false) || !fromArchive.includes(true), section.id)
  }
})

test('a game that the library has taken over is not listed twice', () => {
  const [taken, ...rest] = placed.filter(item => item.sections.length)
  const all = listedIds(withArchive(libraryIndex, rest))
  assert.ok(!all.has(taken.game.id))
})

test('games an admin moves to the archive leave the library, and the archive shows every one of them', () => {
  const series = getSeries('double-under')!
  const single = 'standard-jj-0671-single-leg-make-partner-fall-to-hands-or-hips-terminal'
  for (const ids of [[single], [series.stepIds[0]], [single, ...series.stepIds]]) {
    const moved = new Set(ids)
    const left = library.filter(game => !moved.has(game.id))
    const movedGames = library.filter(game => moved.has(game.id))
    assert.equal(movedGames.length, moved.size)
    const index = buildSimplifiedIndex(left, {}, viewable)
    assert.ok(![...listedIds(index)].some(id => moved.has(id)))
    const all = withArchive(index, [...placeArchive(left, movedGames), ...placed])
    assert.deepEqual([...listedIds(all)].sort(), [...library, ...archive].map(game => game.id).sort())
  }
})

test('the copy made for the library lands in the subcategory where the archive shows the game', () => {
  for (const { game, sections } of placed) {
    if (!sections.length) continue // a step of a series
    const place = FINDER_PLACES.find(item => item.section === sections[0])
    assert.ok(place, `${sections[0]} can be picked in the game editor`)
    const copy = { ...game, id: `custom-${game.id}`, subcategories: withPickedPlace(game.subcategories, place.id) }
    assert.equal(getPickedPlace(copy)?.section, sections[0], game.id)
  }
  const { game, sections } = placed.find(item => item.sections.length)!
  const place = FINDER_PLACES.find(item => item.section === sections[0])!
  const copy = { ...game, id: `custom-${game.id}`, subcategories: withPickedPlace(game.subcategories, place.id) }
  const section = [...buildSimplifiedIndex([...library, copy], {}, viewable).sections.values()].flat()
    .find(item => item.items.some(entry => entry.kind === 'game' && entry.game.id === copy.id))
  assert.equal(section?.id, sections[0])
})

test('the build writes the whole archive to one file', () => {
  const file = JSON.parse(readFileSync('dist/client/archive/all.json', 'utf8')) as ArchiveGame[]
  assert.deepEqual(file.map(({ game, sections }) => ({ game, sections })), JSON.parse(JSON.stringify(placed)))
  assert.ok(file.some(item => item.formerTitle))
})
