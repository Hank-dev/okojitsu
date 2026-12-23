import assert from 'node:assert/strict'
import test from 'node:test'
import seminarsData from '../src/data/seminars.json' with { type: 'json' }
import { ARCHIVED_SEED_GAMES } from '../src/data/archivedSeedData.ts'
import { buildFinderIndex, buildSimplifiedIndex } from '../src/finderIndex.ts'
import { ECO_SAVANT_RETIRED_SEED_GAMES, SEED_GAMES } from '../src/gameCatalogue.ts'
import { embedArchivedGames, resolveSessionGame } from '../src/sessionGameVariations.ts'
import { generateSession } from '../src/sessionGenerator.ts'
import { isSessionGame } from '../src/sharedSessions.ts'

const library = new Map(SEED_GAMES.map(game => [game.id, game]))
const archived = new Map(ARCHIVED_SEED_GAMES.map(game => [game.id, game]))

test('the library leaves out the large Standard JJ import but keeps the Querétaro Day 2 games', () => {
  assert.ok(![...library.keys()].some(id => id.startsWith('standard-jj-')))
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
