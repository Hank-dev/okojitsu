import assert from 'node:assert/strict'
import test from 'node:test'
import { applySessionDraftPatches, createBlankSessionDraft, createSessionDraftFromSession, isSessionDraft } from '../src/sharedSessionDrafts.ts'
import { isSessionPlan, isSessionGame } from '../src/sharedSessions.ts'
import { buildSessionTimeline, filterSessions, reorderSessionGames } from '../src/sessions.ts'
import { resolveSessionGame } from '../src/sessionGameVariations.ts'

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
