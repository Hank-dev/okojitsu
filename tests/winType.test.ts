import assert from 'node:assert/strict'
import test from 'node:test'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { applyGameDraftPatches, createBlankGameDraft, isEmptyGameDraft, isGameDraft, isGameDraftPatch } from '../src/sharedGameDrafts.ts'
import { isGame } from '../src/sharedGames.ts'
import type { Game } from '../src/types.ts'
import { getWinType, winLabel, winSentence, withWinType } from '../src/winType.ts'

const game = (type: string, ...wins: string[]): Game => ({
  ...structuredClone(SEED_GAMES[0]), type,
  players: wins.map((winCondition, index) => ({ role: `Player ${index + 1}`, objective: 'Task.', winCondition, constraints: [] })),
})

test('a player has their own win type, and older games fall back on the round and the text', () => {
  const mixed = game('mixed', 'Keeping the leg until the round ends.', 'Getting free.')
  assert.deepEqual([getWinType(mixed, 0), getWinType(mixed, 1)], ['continuous', null], 'mixed alone does not say who is who')
  const terminal = game('terminal', 'Getting free.', '')
  assert.deepEqual([getWinType(terminal, 0), getWinType(terminal, 1)], ['terminal', null], 'no win line, nothing to call terminal')
  assert.equal(getWinType(game('terminal', 'Continuous task.'), 0), 'continuous')
  assert.equal(getWinType(game('continuous', ''), 0), 'continuous')
  assert.equal(getWinType(game('terminal', 'Getting free.'), 1), null)
})

test('a win line reads cleanly, and the label shows whether it is terminal or continuous', () => {
  assert.deepEqual([winLabel('terminal'), winLabel('continuous'), winLabel(null)], ['Wins by', 'Task', 'Wins by'])
  assert.deepEqual(winSentence('continuous', 'Stay behind both elbows.'), { label: 'Task:', text: 'Stay behind both elbows.' })
  assert.deepEqual(winSentence('terminal', 'Standing with both hands off the mat.'), { label: 'Wins by', text: 'standing with both hands off the mat.' })
  assert.deepEqual(winSentence('terminal', 'First to three.'), { label: 'Wins by:', text: 'First to three.' })
})

test('changing one player keeps the other and makes the round mixed only when they differ', () => {
  const terminal = game('terminal', 'Keeping the leg.', 'Getting free.')
  const mixed = withWinType(terminal, 0, 'continuous')
  assert.equal(mixed.type, 'mixed')
  assert.deepEqual(mixed.players.map(player => player.winType), ['continuous', 'terminal'])
  assert.equal(withWinType(mixed, 0, 'terminal').type, 'terminal')
  assert.equal(terminal.players[0].winType, undefined, 'the original is not changed')
  assert.equal(withWinType(game('mixed', 'Keeping the leg.', 'Getting free.'), 0, 'continuous').type, 'mixed', 'the other player is not chosen yet')
})

test('the win type survives live drafts and publishing, and only the two types are accepted', () => {
  const blank = createBlankGameDraft('draft-win-type')
  const draft = applyGameDraftPatches(blank, [{ path: 'players.1.winType', value: 'continuous' }])
  assert.equal(draft.game.players[1].winType, 'continuous')
  assert.equal(isGameDraft(draft), true)
  assert.equal(isEmptyGameDraft(draft), false)
  assert.equal('winType' in applyGameDraftPatches(draft, [{ path: 'players.1.winType', value: '' }]).game.players[1], false)
  assert.equal(isGameDraftPatch({ path: 'players.0.winType', value: 'mixed' }), false)
  assert.equal(isGame(SEED_GAMES[0]), true)
  const wrong = structuredClone(SEED_GAMES[0]) as Game
  assert.equal(isGame({ ...wrong, players: wrong.players.map(player => ({ ...player, winType: 'mixed' })) }), false)
})
