import assert from 'node:assert/strict'
import test from 'node:test'

import games from '../src/data/games.json' with { type: 'json' }

const byId = new Map(games.map(game => [game.id, game]))
const stayOnTop = byId.get('ttbjj-eirik-1124-stay-on-top-keep-them-down')
const bothSides = byId.get('ttbjj-eirik-1124-touch-both-sides-then-connect')

test('adds the two passing games from the TTBJJ session text blocks', () => {
  for (const game of [stayOnTop, bothSides]) {
    assert.ok(game)
    assert.equal(game.category, 'guard-passing')
    assert.equal(game.level, 'beginner')
    assert.equal(game.source, 'TTBJJ Tirsdag — Eirik (session 24 Nov 2026)')
    assert.match(game.startingPosition, /on their back with legs up.*standing/i)
    assert.match(game.players[1].winCondition, /hips touch the mat/i)
    assert.match(game.players[1].winCondition, /stand up/i)
  }
})

test('stay on top: the passer survives on top without both knees down or chest-to-chest', () => {
  const [top] = stayOnTop.players
  assert.match(top.winCondition, /no win condition/i)
  assert.match(top.constraints.join(' '), /never both knees down/i)
  assert.match(top.constraints.join(' '), /no chest-to-chest/i)
  assert.match(top.constraints.join(' '), /no hooks/i)
  assert.match(top.taskFocus.join(' '), /off the ground/i)
})

test('touch both sides: two shin touches come before connecting past a leg; closed guard also wins for the bottom', () => {
  const [top, bottom] = bothSides.players
  assert.match(top.objective, /both sides.*shin/i)
  assert.match(top.winCondition, /hips or shoulders past at least one leg/i)
  assert.match(bottom.winCondition, /close guard/i)
})
