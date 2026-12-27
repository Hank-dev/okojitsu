import assert from 'node:assert/strict'
import test from 'node:test'
import { applySessionDraftPatches, createBlankSessionDraft, createSessionDraftFromSession, isSessionDraft, isSessionDraftPatch } from '../src/sharedSessionDrafts.ts'
import { isSessionPlan, isSessionGame } from '../src/sharedSessions.ts'
import { filterSessions } from '../src/library.ts'
import { buildSessionTimeline, removeSessionGame, reorderSessionGames, sessionDuration } from '../src/sessions.ts'
import { resolveSessionGame } from '../src/sessionGameVariations.ts'
import type { SessionGame } from '../src/types.ts'

test('hybrid content survives draft updates, copying and session validation in order', () => {
  const draft = createBlankSessionDraft('draft-hybrid')
  const blocks = [
    { gameId: 'game-a', duration: 6 },
    { gameId: 'technique-1', kind: 'technique' as const, title: 'Armbar', text: 'Control the wrist\nTurn the hips', duration: 4 },
    { gameId: 'game-b', duration: 7 },
  ]
  const saved = applySessionDraftPatches(draft, [{ path: 'games', value: blocks }])
  const roundTrip = JSON.parse(JSON.stringify(saved))
  assert.ok(isSessionDraft(roundTrip))
  assert.ok(isSessionPlan(roundTrip.session))
  assert.deepEqual(roundTrip.session.games, blocks)
  assert.equal(roundTrip.session.duration, 17)
  assert.deepEqual(buildSessionTimeline(roundTrip.session).map(({ startMinute, endMinute }) => [startMinute, endMinute]), [[0, 6], [6, 10], [10, 17]])
  assert.deepEqual(reorderSessionGames(blocks, 1, 0).map(block => block.gameId), ['technique-1', 'game-a', 'game-b'])
  assert.equal(createSessionDraftFromSession('copy', roundTrip.session).session.games[1].text, blocks[1].text)
  assert.equal(filterSessions([roundTrip.session], [], 'turn the hips').length, 1)
  assert.equal(resolveSessionGame(blocks[1], new Map()), undefined)
})

test('legacy games remain valid and malformed technique blocks are rejected', () => {
  assert.ok(isSessionGame({ gameId: 'old-game', duration: 6, notes: 'Keep moving' }))
  assert.ok(!isSessionGame({ gameId: 'technique-1', kind: 'technique', title: 'Armbar', duration: 4 }))
  assert.ok(!isSessionGame({ gameId: 'technique-1', kind: 'technique', title: '', text: '', duration: -1 }))
  assert.ok(!isSessionGame({ gameId: 'game-a', kind: 'unknown', duration: 4 }))
})

const solo: SessionGame = { gameId: 'solo', duration: 4 }
const first: SessionGame = { gameId: 'first', duration: 6 }
const second: SessionGame = { gameId: 'second', duration: 9, parallelWithPrevious: true }
const technique: SessionGame = { gameId: 'technique', kind: 'technique', title: 'Demo', text: '', duration: 2 }

test('parallel games survive draft and session round trips and take the longer duration', () => {
  const games = [solo, first, second, technique]
  const saved = applySessionDraftPatches(createBlankSessionDraft('draft-parallel'), [{ path: 'games', value: games }])
  const roundTrip = JSON.parse(JSON.stringify(saved))
  assert.ok(isSessionDraft(roundTrip))
  assert.ok(isSessionPlan(roundTrip.session))
  assert.equal(roundTrip.session.duration, 15)
  assert.deepEqual(createSessionDraftFromSession('copy-parallel', roundTrip.session).session.games, games)
  assert.deepEqual(buildSessionTimeline(roundTrip.session).map(({ gameId, parallelGame, gameIndex, startMinute, endMinute }) =>
    [gameId, parallelGame?.gameId, gameIndex, startMinute, endMinute]), [
    ['solo', undefined, 0, 0, 4], ['first', 'second', 1, 4, 13], ['technique', undefined, 3, 13, 15],
  ])
  assert.equal(sessionDuration([{ ...first, duration: 12 }, second]), 12)
})

test('parallel games reorder together and either game can be removed independently', () => {
  const games = [solo, first, second, technique]
  assert.deepEqual(reorderSessionGames(games, 1, 3), [solo, technique, first, second])
  assert.deepEqual(reorderSessionGames(games, 3, 1), [solo, technique, first, second])
  assert.deepEqual(removeSessionGame(games, 'second'), [solo, first, technique])
  assert.deepEqual(removeSessionGame(games, 'first'), [solo, { gameId: 'second', duration: 9 }, technique])
})

test('rejects orphaned, chained, duplicate, and technique pairings', () => {
  const session = createBlankSessionDraft('invalid-parallel').session
  for (const games of [
    [second],
    [technique, second],
    [first, { ...technique, parallelWithPrevious: true }],
    [first, second, { ...solo, parallelWithPrevious: true }],
    [first, { ...second, gameId: first.gameId }],
  ]) {
    assert.equal(isSessionDraftPatch({ path: 'games', value: games }), false)
    assert.equal(isSessionPlan({ ...session, games }), false)
  }
})
