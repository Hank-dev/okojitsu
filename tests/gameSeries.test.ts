import assert from 'node:assert/strict'
import test from 'node:test'
import { FULL_SEED_GAMES as SEED_GAMES } from './support/fullCatalogue.ts'
import { getGameSubcategories } from '../src/gameSubcategories.ts'

test('series labels stay readable and separate from game topics', () => {
  for (const game of SEED_GAMES) {
    assert.ok(getGameSubcategories(game).every(value => !value.startsWith('Series:')))
    if (game.progression) {
      assert.ok(game.progression.chainLabel.length <= 55)
      assert.doesNotMatch(game.progression.chainLabel, /Standard JJ|WEEK\d|YOUTUBE\d|SEMINAR\d|Coach sequence|Greg Souders/i)
    }
  }
})

test('standing topics distinguish collecting connections, entering shots, finishing and back access', () => {
  const topic = (prefix: string) => SEED_GAMES.find(game => game.id.startsWith(prefix))!.subcategory
  assert.equal(topic('standard-jj-0047-'), 'Hand fighting')
  assert.equal(topic('standard-jj-0663-'), 'Clinch control')
  assert.equal(topic('standard-jj-0816-'), 'Takedown entries')
  assert.equal(topic('standard-jj-0369-'), 'Finishing shots')
  assert.equal(topic('standard-jj-0228-'), 'Getting behind')
  assert.ok(SEED_GAMES.every(game => game.subcategory !== 'Clinch & takedowns'))
})

test('source-free titles retain meaningful differences between consecutive-touch variants', () => {
  const games = SEED_GAMES.filter(game => ['standard-jj-0047-', 'standard-jj-0742-'].some(prefix => game.id.startsWith(prefix)))
  assert.equal(new Set(games.map(game => game.title)).size, 2)
  for (const game of games) {
    assert.doesNotMatch(game.title, /Skool|Corbe|Souders|B-Team|Team Carvalho/)
    assert.match(game.source, /Standard JJ/)
  }
})
