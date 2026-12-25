import assert from 'node:assert/strict'
import test from 'node:test'
import seminarsData from '../src/data/seminars.json' with { type: 'json' }
import { ARCHIVED_SEED_GAMES } from '../src/data/archivedSeedData.ts'
import { REMOVED_SERIES_GAMES } from '../src/data/coreSeedData.ts'
import { buildFinderIndex, buildSimplifiedIndex } from '../src/finderIndex.ts'
import { ECO_SAVANT_RETIRED_SEED_GAMES, SEED_GAMES } from '../src/gameCatalogue.ts'
import { embedArchivedGames, resolveSessionGame } from '../src/sessionGameVariations.ts'
import { generateSession } from '../src/sessionGenerator.ts'
import { isSessionGame } from '../src/sharedSessions.ts'

const library = new Map(SEED_GAMES.map(game => [game.id, game]))
const archived = new Map(ARCHIVED_SEED_GAMES.map(game => [game.id, game]))

test('the library has only the hand-picked games from the large Standard JJ import, and the Querétaro Day 2 games', () => {
  assert.deepEqual([...library.keys()].flatMap(id => id.match(/^standard-jj-(\d{4})/)?.[1] ?? []).sort(), [
    '0253', '0369', '0390', '0392', '0470', '0482', '0486', '0548', '0580', '0613',
    '0621', '0671', '0677', '0728', '0756', '0757', '0758', '0807', '0831', '0832',
  ])
  assert.equal([...library.keys()].filter(id => id.startsWith('sjj-queretaro-day2-')).length, 9)
  assert.deepEqual(ECO_SAVANT_RETIRED_SEED_GAMES, [])
  assert.ok(![...archived.keys()].some(id => library.has(id)))
})

test('the finder shows exactly the selected games', () => {
  const index = buildFinderIndex(SEED_GAMES)
  const shown = new Set(index.families.flatMap(family => family.versions.map(version => version.game.id)))
  assert.deepEqual([...shown].sort(), [...library.keys()].sort())
  const simplified = buildSimplifiedIndex(SEED_GAMES, index)
  const listed = [...simplified.sections.values()].flat().flatMap(section => section.items)
    .flatMap(item => item.kind === 'series' ? item.steps.map(step => step.game.id) : [item.game.id])
  assert.deepEqual([...new Set(listed)].sort(), [...library.keys()].sort())
})

test('a series still shows its removed games, but they are not library games', () => {
  const viewable = [...SEED_GAMES, ...REMOVED_SERIES_GAMES]
  const index = buildFinderIndex(SEED_GAMES)
  const simplified = buildSimplifiedIndex(SEED_GAMES, index, {}, undefined, SEED_GAMES, index, viewable)
  const series = [...simplified.sections.values()].flat().flatMap(section => section.items).flatMap(item => item.kind === 'series' ? [item] : [])
  for (const { label, steps } of series) {
    assert.ok(steps.some(step => !step.removed), label)
    for (const [i, step] of steps.entries()) {
      assert.equal(Boolean(step.removed), !library.has(step.game.id), step.game.id)
      assert.deepEqual([step.stepNumber, step.totalSteps], [i + 1, steps.length], step.game.id)
    }
  }
  const camping = series.find(item => item.id === 'outside-camping')!
  assert.deepEqual(camping.steps.map(step => [step.game.id, Boolean(step.removed)]), [
    ['outside-camping-knee-line', false], ['outside-camping-outside-knee', false], ['outside-camping-line-holding', true],
  ])
  assert.deepEqual([...simplified.gameIds].sort(), [...library.keys()].sort())
  // Previous and next in game details also open, whether or not that game is in the library.
  const viewableIds = new Set(viewable.map(game => game.id))
  for (const game of SEED_GAMES) for (const id of [game.progression?.prevId, game.progression?.nextId]) assert.ok(!id || viewableIds.has(id), `${game.id} → ${id}`)
})

test('the generator fills a class from the selected games alone', () => {
  for (const pool of ['simplified'] as const) for (let seed = 0; seed < 10; seed++) {
    const { games } = generateSession(SEED_GAMES, { duration: 60, level: 'all-levels', focus: 'balanced', pool, seed })
    assert.ok(games.length >= 3, `${pool} ${seed}`)
    assert.ok(games.every(slot => library.has(slot.gameId)))
  }
})

test('seminar games outside the library still resolve, and carry their own copy into a class', () => {
  const ids = seminarsData.flatMap(seminar => seminar.blocks.flatMap(block => 'gameId' in block && block.gameId ? [block.gameId] : []))
  assert.deepEqual(ids.filter(id => !library.has(id) && !archived.has(id)), [])
  const outside = ids.find(id => !library.has(id))!
  const slots = embedArchivedGames([{ gameId: outside, duration: 8 }, { gameId: SEED_GAMES[0].id, duration: 8 }], new Set(library.keys()), archived)
  assert.ok(slots.every(isSessionGame))
  assert.equal(resolveSessionGame(slots[0], library)?.title, archived.get(outside)!.title)
  assert.equal(slots[1].variation, undefined)
})

test('a saved Seated Handfight slot resolves to the game, which is still in this library', () => {
  assert.equal(resolveSessionGame({ gameId: 'seated-handfight', duration: 8 }, library)?.id, 'seated-handfight')
})
