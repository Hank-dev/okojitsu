import assert from 'node:assert/strict'
import test from 'node:test'

import games from '../src/data/games.json' with { type: 'json' }

const gamesById = new Map(games.map((game) => [game.id, game]))

test('preserves the original Diego Pato inside-position game conditions', () => {
  const game = gamesById.get('diego-pato-inside-vs-standing')

  assert.match(game.players[0].objective, /ankle to hip/i)
  assert.match(game.players[0].objective, /keep a hand on each leg/i)
  assert.match(game.players[1].constraints.join(' '), /one is fine, two is bad/i)
  assert.match(game.players[1].objective, /step inside or outside/i)
  assert.match(game.players[1].objective, /stay right in front/i)
})

test('preserves the original Diego Pato cross-leg game conditions', () => {
  const game = gamesById.get('diego-pato-cross-leg-top')

  assert.match(game.players[0].objective, /keep both feet hidden inside your partner's legs and a hand on each leg/i)
  assert.match(game.players[0].objective, /keep switching between cross leg and straight leg/i)
  assert.match(game.players[0].objective, /full space/i)
  assert.match(game.players[1].objective, /in any order/i)
})

test('preserves the original B-Team day 2 game conditions', () => {
  const threeCondition = gamesById.get('bteam-day2-three-condition')
  const toeCapture = gamesById.get('bteam-day2-toe-capture')
  const progressiveFinishing = gamesById.get('bteam-day2-progressive-finishing')
  const keepThemDown = gamesById.get('bteam-day2-keep-them-down')

  assert.match(threeCondition.players[0].objective, /any order/i)
  assert.match(threeCondition.players[0].winCondition, /on both sides, without losing the connection/i)
  assert.match(toeCapture.players[0].winCondition, /on both legs, without losing the connection/i)
  assert.match(progressiveFinishing.players[0].constraints.join(' '), /first from a straight entanglement: get to cross-leg with your feet inside/i)
  assert.match(progressiveFinishing.players[0].constraints.join(' '), /next from inside position: entangle, get your feet inside, cross the leg/i)
  assert.match(keepThemDown.players[0].objective, /stand up if you need to/i)
})

test('allows the Just Stand Up hand-denial attacker to connect their hands', () => {
  const game = gamesById.get('just-stand-up-hand-denial')

  assert.equal(game.players[0].constraints.length, 0)
  assert.match(game.players[0].objective, /connect your hands/i)
})

test('keeps the documented Fundamentals and All Levels task details', () => {
  const destabilize = gamesById.get('fundamentals-destabilize-knee-line')
  const rearMount = gamesById.get('fundamentals-rear-mount')
  const figureFour = gamesById.get('alllevels-arm-figure-four')
  const allFours = gamesById.get('alllevels-allfours-rear')

  assert.match(destabilize.players[0].objective, /let them stand up and start again/i)
  assert.match(destabilize.players[0].objective, /keep them there/i)
  assert.match(rearMount.players[1].objective, /legs.*arm trapping/i)
  assert.match(figureFour.players[0].objective, /at all times/i)
  assert.match(figureFour.players[0].objective, /no lag time/i)
  assert.match(allFours.players[0].taskFocus.join(' '), /never drop below their hips/i)
})

test('preserves the safety and foot-use rules for beginner leg entanglements', () => {
  const learning = gamesById.get('leglock-beginner-learning-entanglements')
  const destabilising = gamesById.get('leglock-beginner-destabilising-entangle')

  for (const game of [learning, destabilising]) {
    assert.match(game.players[1].constraints.join(' '), /do not rotate to free your leg\. separate the feet first, then pull straight back/i, game.id)
  }
  assert.match(destabilising.players[0].objective, /use only the tops and soles of your feet/i)
})

test('assigns the PJ takedown-to-back-control continuation to the top player', () => {
  const game = gamesById.get('pj-takedown-to-back-control')

  assert.match(game.players[0].winCondition, /both hooks, a body triangle or a guard pass/i)
  assert.match(game.players[1].winCondition, /getting to your feet or on top/i)
})

test('preserves the initiator and ordering rules in the guard games', () => {
  const destabilizations = gamesById.get('supine-competing-destabilizations')
  const kGuard = gamesById.get('kguard-inside-position')
  const dlr = gamesById.get('dlr-vs-standing')

  assert.match(destabilizations.players[0].objective, /only count if you caused it/i)
  assert.match(kGuard.players[0].objective, /any order/i)
  assert.match(dlr.players[0].objective, /any order/i)
})

test('preserves the Rob Cole and scaling game details', () => {
  const getUp = gamesById.get('rob-cole-get-up')
  const heelHide = gamesById.get('rob-cole-saddle-heel-hide')
  const finishing = gamesById.get('scaling-finishing')

  assert.match(getUp.players[0].constraints.join(' '), /your partner can also get up/i)
  assert.match(heelHide.players[0].objective, /control of both legs/i)
  assert.match(heelHide.players[1].winCondition, /spinning or pulling your leg out/i)
  assert.match(finishing.players[0].objective, /any body part.*legs.*under the elbows/i)
})

test('back control defenders break chest-to-back contact', () => {
  for (const id of ['back-control-no-subs', 'back-control-with-subs']) {
    assert.match(gamesById.get(id).players[1].winCondition, /breaking the chest-to-back contact/i, id)
  }
})

test('the arm lock attacker closes guard from the bottom while the top player stays on their knees', () => {
  const [top, bottom] = games.find((game) => game.id.startsWith('standard-jj-0818-')).players
  assert.match(top.role, /top/i)
  assert.match(top.objective, /double knees down/i)
  assert.match(bottom.objective, /extend it until tap/i)
})
