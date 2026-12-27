import assert from 'node:assert/strict'
import test from 'node:test'

import { FULL_SEED_GAMES as SEED_GAMES } from './support/fullCatalogue.ts'
import { buildFinderIndex, getFinderPlacements } from '../src/finderIndex.ts'
import { gameMatchesSearch } from '../src/library.ts'

const ids = [
  'sjj-foundations-pt2-w3-standard-to-outside-false-grip',
  'sjj-foundations-pt2-w3-outside-heel-hook-breaking-pressure',
  'sjj-foundations-pt2-w3-even-hooks-race-to-outside-false-grip',
  'sjj-foundations-pt2-w3-double-knees-down-lift-to-entangle',
  'sjj-foundations-pt2-w3-knee-shield-lift-to-entangle',
  'sjj-foundations-pt2-w3-regular-round-upper-sub-or-entangle',
] as const

const byId = new Map(SEED_GAMES.map(game => [game.id, game]))

test('adds all six beginner games from Phase Transitions 2 Week 3 in one progression chain', () => {
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i]
    const game = byId.get(id)
    assert.ok(game, `missing ${id}`)
    assert.equal(game.source, 'Standard Jiu-Jitsu — Foundations Class: Phase Transitions 2 Week 3')
    assert.equal(game.sourceUrl, 'https://youtu.be/hN2TiFBqHyg')
    assert.equal(game.level, 'beginner')
    assert.doesNotMatch(JSON.stringify(game), /\b\d{1,2}:\d{2}\b/)
    assert.deepEqual(game.progression, {
      chain: 'sjj-foundations-pt2-w3',
      chainLabel: 'Foundations: phase transitions',
      step: i + 1,
      totalSteps: 6,
      prevId: ids[i - 1] ?? null,
      nextId: ids[i + 1] ?? null,
    })
  }
  const matches = SEED_GAMES.filter(game => gameMatchesSearch(game, 'Phase Transitions 2 Week 3'))
  assert.deepEqual(matches.map(game => game.id).sort(), [...ids].sort())
})

test('spells out win conditions and key constraints for each player', () => {
  const g1 = byId.get(ids[0])!
  assert.match(g1.players[0].winCondition, /outside entanglement.*false grip/i)
  assert.match(g1.players[0].constraints.join(' '), /no breaking pressure or submissions/i)
  assert.match(g1.players[1].winCondition, /ankle completely free/i)
  assert.match(g1.players[1].constraints.join(' '), /grounded/i)

  const g2 = byId.get(ids[1])!
  assert.match(g2.players[0].winCondition, /tap.*slow, controlled.*palm-to-palm/i)
  assert.match(g2.players[1].constraints.join(' '), /no standing and no kneeling/i)

  const g3 = byId.get(ids[2])!
  assert.match(g3.startingPosition, /one hook inside/i)
  assert.match(g3.players[0].winCondition, /both feet on the outside and a false grip/i)

  const g4 = byId.get(ids[3])!
  assert.match(g4.players[0].winCondition, /straight or outside entanglement.*lifting your partner's knees off the mat/i)
  assert.match(g4.players[1].winCondition, /driving that knee.*touch the mat/i)

  const g5 = byId.get(ids[4])!
  assert.match(g5.players[0].winCondition, /entanglement.*both feet inside.*underhooks/i)
  assert.match(g5.players[1].winCondition, /touch the mat.*your chest on your partner's chest/i)

  const g6 = byId.get(ids[5])!
  assert.match(g6.players[0].winCondition, /upper-body submission.*entanglement against a grounded opponent/i)
  assert.match(g6.constraints.join(' '), /do not finish heel hooks/i)
})

test('places all six games in sensible ecological Finder engagements, problems and starts', () => {
  const index = buildFinderIndex(SEED_GAMES)
  const expected = [
    [ids[0], 'legs', 'Keep & upgrade the entanglement', ['SLX / standard ashi']],
    [ids[1], 'legs', 'Finish a leg break', ['SLX / standard ashi']],
    [ids[2], 'legs', 'Secure a finishing grip', ['Even / double seated']],
    [ids[3], 'legs', 'Enter an entanglement', ['Inside position (no entanglement yet)']],
    [ids[4], 'legs', 'Enter an entanglement', ['Knee-shield half guard']],
    [ids[5], 'whole-space', 'Constrained sparring', []],
  ] as const

  for (const [id, position, problem, starts] of expected) {
    const game = byId.get(id)!
    const placements = getFinderPlacements(game)
    assert.ok(placements.some(p => p.position === position && p.problem === problem), `${id}: got ${JSON.stringify(placements)}`)
    const placement = placements.find(p => p.position === position && p.problem === problem)!
    assert.deepEqual(placement.starts, starts)
    // Curated home: this game is won with a false grip, so Econaut lists it with the finishing grips.
    const home = id === ids[0] ? 'Secure a finishing grip' : problem
    const problemEntry = index.problems.get(position)?.find(p => p.label === home)
    assert.ok(problemEntry?.families.some(f => f.versions.some(v => v.game.id === id)), `${id} missing from index`)
  }
})
