import test from 'node:test'
import assert from 'node:assert/strict'
import games from '../src/data/games.json' with { type: 'json' }
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { DUPLICATE_GAMES, RETIRED_SEED_GAMES } from '../src/retiredGames.ts'

const seedIds = new Set(SEED_GAMES.map(game => game.id))
const allIds = new Set(games.map(game => game.id))

test('retired duplicates stay in the data file but leave the library', () => {
  for (const [retired, kept] of Object.entries(DUPLICATE_GAMES)) assert.ok(allIds.has(kept), `${kept} replaces ${retired}`)
  for (const retired of Object.keys(RETIRED_SEED_GAMES)) {
    assert.ok(allIds.has(retired), `${retired} is still in games.json for restoring`)
    assert.ok(!seedIds.has(retired), `${retired} is out of the library`)
  }
  assert.equal(SEED_GAMES.length, games.length - Object.keys(RETIRED_SEED_GAMES).length)
})

test('no retired duplicate is part of a series', () => {
  for (const retired of Object.keys(DUPLICATE_GAMES)) {
    assert.equal(games.find(game => game.id === retired)?.progression ?? null, null)
  }
})
