import assert from 'node:assert/strict'
import test from 'node:test'

import games from '../src/data/games.json' with { type: 'json' }

const ids = [
  'sjj-all-levels-0921-chest-to-back-before-they-stand',
  'sjj-all-levels-0921-legs-to-mount-back-or-submit',
  'sjj-all-levels-0921-north-south-to-mount-back-or-submit',
  'sjj-all-levels-0921-round-mount-back-or-submit',
  'sjj-all-levels-0921-score-then-finish',
]
const byId = new Map(games.map(game => [game.id, game]))

test('adds the five games from All Levels 9/21/2026 as intermediate games', () => {
  for (const id of ids) {
    const game = byId.get(id)
    assert.ok(game, `missing ${id}`)
    assert.equal(game.source, 'Standard Jiu-Jitsu — All Levels 9/21/2026')
    assert.equal(game.sourceUrl, 'https://youtu.be/RQUJHUHLWVY')
    assert.equal(game.level, 'intermediate')
    assert.doesNotMatch(JSON.stringify(game), /\b\d{1,2}:\d{2}\b/)
  }
})

test('the defender wins every hold-down game by standing up with hands off the mat', () => {
  for (const id of ids.slice(0, 3)) {
    const defender = byId.get(id).players[1]
    assert.match(defender.winCondition, /hands off (?:the mat|it)/i)
  }
  assert.match(JSON.stringify(byId.get(ids[0]).players[0].constraints), /no hooks at the start/i)
  assert.match(byId.get(ids[1]).startingPosition, /ankle.*armpit/i)
  assert.match(byId.get(ids[2]).startingPosition, /north–south/i)
})

test('the score game makes the first scorer finish without conceding a score', () => {
  const game = byId.get(ids[4])
  assert.match(game.players[0].winCondition, /submitting your partner before they score/i)
  assert.match(game.players[1].winCondition, /any score/i)
  assert.match(game.startingPosition, /takedown.*sweep.*pass.*knee on belly.*mount.*back mount/i)
})
