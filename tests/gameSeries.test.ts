import assert from 'node:assert/strict'
import test from 'node:test'
import { FULL_SEED_GAMES as SEED_GAMES } from './support/fullCatalogue.ts'

test('series labels stay readable', () => {
  for (const game of SEED_GAMES) {
    if (game.progression) {
      assert.ok(game.progression.chainLabel.length <= 55)
      assert.doesNotMatch(game.progression.chainLabel, /Standard JJ|WEEK\d|YOUTUBE\d|SEMINAR\d|Coach sequence|Greg Souders/i)
    }
  }
})

test('source-free titles retain meaningful differences between consecutive-touch variants', () => {
  const games = SEED_GAMES.filter(game => ['standard-jj-0047-', 'standard-jj-0742-'].some(prefix => game.id.startsWith(prefix)))
  assert.equal(new Set(games.map(game => game.title)).size, 2)
  for (const game of games) {
    assert.doesNotMatch(game.title, /Skool|Corbe|Souders|B-Team|Team Carvalho/)
    assert.match(game.source, /Standard JJ/)
  }
})
