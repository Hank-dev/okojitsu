import assert from 'node:assert/strict'
import test from 'node:test'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { groupGameSeries, sortSeriesGames } from '../src/gameSeries.ts'
import { getGameSubcategories } from '../src/gameSubcategories.ts'

test('cross-category series remain complete, distinct and in teaching order', () => {
  const original = SEED_GAMES.filter(game => game.progression?.chain === 'corbe-singapore-short-offense')
  assert.ok(new Set(original.map(game => game.category)).size > 1)
  const shuffled = [...original].reverse()
  const groups = groupGameSeries(shuffled)
  assert.equal(groups.length, 1)
  assert.equal(groups[0].series[0].count, original.length)
  assert.equal(groups[0].series[0].id, 'corbe-singapore-short-offense')
  assert.deepEqual(groups[0].series[0].games.map(game => game.progression?.step), [1, 2, 3, 4, 5])
  assert.deepEqual(sortSeriesGames(shuffled).map(game => game.progression?.step), [1, 2, 3, 4, 5])
  assert.deepEqual(shuffled, [...original].reverse())
})

test('equally named sequences do not merge or interleave their steps', () => {
  const base = SEED_GAMES.find(game => game.progression)!
  const make = (chain: string, step: number, category: string) => ({ ...base, id: `${chain}-${step}`, category, progression: { ...base.progression!, chain, chainLabel: 'Connection to finish', step } })
  const games = [make('second', 2, 'guard'), make('first', 2, 'standing'), make('second', 1, 'guard'), make('first', 1, 'standing')]
  const groups = groupGameSeries(games, { guard: 'Guard', standing: 'Wrestling' })
  assert.deepEqual(groups.map(group => group.label), ['Guard', 'Wrestling'])
  assert.equal(groups.flatMap(group => group.series).length, 2)
  assert.deepEqual(sortSeriesGames(games).map(game => game.id), ['first-1', 'first-2', 'second-1', 'second-2'])
})

test('every catalogue series is discoverable exactly once without appearing as a topic', () => {
  const expected = new Set(SEED_GAMES.flatMap(game => game.progression ? [game.progression.chain] : []))
  const listed = groupGameSeries(SEED_GAMES).flatMap(group => group.series)
  assert.equal(listed.length, expected.size)
  assert.deepEqual(new Set(listed.map(series => series.id)), expected)
  assert.equal(listed.reduce((total, series) => total + series.count, 0), SEED_GAMES.filter(game => game.progression).length)
  for (const game of SEED_GAMES) assert.ok(getGameSubcategories(game).every(value => !value.startsWith('Series:')))
  for (const series of listed) {
    assert.ok(series.label.length <= 55, series.label)
    assert.doesNotMatch(series.label, /Standard JJ|WEEK\d|YOUTUBE\d|SEMINAR\d|Coach sequence|Greg Souders/i)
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
