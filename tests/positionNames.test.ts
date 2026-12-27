import assert from 'node:assert/strict'
import test from 'node:test'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { hasPositionNames, withPositionNames } from '../src/positionNames.ts'

const game = (id: string) => SEED_GAMES.find(item => item.id === id)!
const textOf = (item: ReturnType<typeof game>) => [item.startingPosition, ...item.constraints, item.designRationale ?? '', ...item.players.flatMap(player => [player.winCondition, player.objective, ...player.constraints])].join('\n')

test('ashi names are used through the whole game', () => {
  const flow = withPositionNames(game('bteam-day2-entanglement-flow'), 'ashi')
  assert.equal(flow.startingPosition, 'Both players seated. The attacker has a straight ashi.')
  assert.equal(flow.players[0].winCondition, 'Switching to outside ashi and back on both legs, without losing the connection.')
  for (const item of SEED_GAMES) assert.doesNotMatch(textOf(withPositionNames(item, 'ashi')), /\b(?:straight|outside|inside|cross) entanglement\b/i, item.id)
})

test('the order of the parts is only mentioned where the position is explained', () => {
  const focus = (names: 'ashi' | 'eco') => withPositionNames(game('bteam-day2-three-condition'), names).players[0].objective
  assert.match(focus('ashi'), /^Get to cross ashi and control their second leg\. Then switch/)
  assert.match(focus('eco'), /control their second leg, in any order\. Then switch/)
})

test('without ashi names every position is explained once, where it is first mentioned', () => {
  const flow = withPositionNames(game('bteam-day2-entanglement-flow'), 'eco')
  assert.match(flow.startingPosition, /straight entanglement \(a foot and a knee on the hip\)/)
  assert.match(flow.players[0].winCondition, /outside entanglement \(both feet outside the hip\) and back/)
  const entry = withPositionNames(game('leglock-supine-entry-vs-standing'), 'eco')
  assert.match(entry.players[0].objective, /straight or outside entanglement \(a foot and a knee on the hip, or both feet outside the hip\)/)
  const inside = withPositionNames({ ...game('bteam-day2-entanglement-flow'), startingPosition: 'The attacker has an inside entanglement.' }, 'eco')
  assert.match(inside.startingPosition, /inside entanglement \(both feet between the knees and the caught leg reaped hard across\)/)
  for (const item of SEED_GAMES) {
    const text = textOf(withPositionNames(item, 'eco'))
    assert.doesNotMatch(text, /\bashi\b/i, item.id)
    assert.ok(text.split('(a foot and a knee on the hip)').length <= 2, item.id)
  }
})

test('a coach who writes the ashi name gets the same choice, and other games are left alone', () => {
  const custom = { ...game('bteam-day2-entanglement-flow'), startingPosition: 'Attacker in Cross Ashi.' }
  assert.match(withPositionNames(custom, 'eco').startingPosition, /^Attacker in Cross entanglement \(/)
  assert.ok(hasPositionNames(custom))
  assert.equal(hasPositionNames(game('fundamentals-make-inside')), false)
  assert.deepEqual(withPositionNames(game('fundamentals-make-inside'), 'eco'), game('fundamentals-make-inside'))
})
