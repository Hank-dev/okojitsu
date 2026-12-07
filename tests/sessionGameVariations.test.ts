import assert from 'node:assert/strict'
import test from 'node:test'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { createLibraryGameFromVariation, createSessionGameVariation, replaceSessionVariationWithGame, resolveSessionGame } from '../src/sessionGameVariations.ts'
import { getPresentedGameTaskFocus, getPresentedSharedConstraints, getPresentedTaskFocus, getPresentedTaskObjective, getSourceDocumentRationale } from '../src/sourceDocumentPresentation.ts'
import { applySessionDraftPatches, createBlankSessionDraft, createSessionDraftFromSession, isSessionDraftPatch, mergeRemoteSessionDraft } from '../src/sharedSessionDrafts.ts'
import { isSessionGame, isSessionPlan } from '../src/sharedSessions.ts'
import { buildSessionTimeline, filterSessions } from '../src/sessions.ts'
import { countGameUsage } from '../src/library.ts'
import { applyGameDraftPatches, createGameDraftFromGame, isGameDraftPatch, mergeRemoteDraft } from '../src/sharedGameDrafts.ts'
import type { SessionGame } from '../src/types.ts'
import { D1SessionDraftStore } from '../src/server/sessionDraftStore.ts'
import { D1SessionStore } from '../src/server/sessionStore.ts'
import { sqliteDatabase } from './support/sqlite.ts'

const source = SEED_GAMES.find(game => game.id === 'seminar-segmentation-to-pin')!

function adjustedSlot(): SessionGame {
  const variation = createSessionGameVariation(source)
  variation.title = 'Session only: no grips'
  variation.constraints.push('No sleeve grips')
  variation.players[0].objective = 'Keep both hands on the mat'
  variation.players[0].winCondition = variation.players[0].objective
  return { gameId: source.id, duration: 9, notes: 'Pair by size', variation }
}

test('snapshots every seed game with its effective instructions and independent identity', () => {
  for (const original of SEED_GAMES) {
    const variation = createSessionGameVariation(original)
    assert.ok(isSessionGame({ gameId: original.id, duration: 6, variation }), original.id)
    assert.notEqual(variation.id, original.id)
    assert.equal(variation.progression, null)
    assert.deepEqual(variation.constraints, getPresentedSharedConstraints(original))
    assert.deepEqual(variation.taskFocus, getPresentedGameTaskFocus(original))
    assert.equal(variation.designRationale, getSourceDocumentRationale(original))
    original.players.forEach((player, index) => {
      assert.equal(variation.players[index].objective, getPresentedTaskObjective(original, index))
      assert.deepEqual(variation.players[index].constraints, player.constraints)
      assert.deepEqual(variation.players[index].taskFocus, getPresentedTaskFocus(original, index))
    })
  }
})

test('adjustments resolve in the timeline and search while the library and other sessions stay unchanged', () => {
  const before = structuredClone(source)
  const slot = adjustedSlot()
  const session = applySessionDraftPatches(createBlankSessionDraft('adjustment'), [{ path: 'games', value: [slot] }]).session
  const catalogue = new Map([[source.id, source]])
  assert.equal(resolveSessionGame(slot, catalogue)?.title, 'Session only: no grips')
  assert.equal(resolveSessionGame({ gameId: source.id, duration: 6 }, catalogue), source)
  assert.equal(resolveSessionGame(slot, new Map())?.title, slot.variation!.title)
  assert.equal(resolveSessionGame(buildSessionTimeline(session)[0], catalogue)?.players[0].objective, 'Keep both hands on the mat')
  assert.deepEqual(filterSessions([session], [source], 'session only'), [session])
  assert.deepEqual(source, before)
})

test('saved Seated Handfight slots use the Stay Seated game while preserving explicit adjustments', () => {
  const replacement = SEED_GAMES.find(game => game.id === 'corbe-london-stay-seated')!
  const catalogue = new Map([[replacement.id, replacement]])
  const snapshot = { ...createSessionGameVariation(source), title: 'Seated Handfight' }
  const slot = { gameId: 'seated-handfight', duration: 7, notes: 'Switch roles each round', snapshot }
  const session = applySessionDraftPatches(createBlankSessionDraft('legacy-seated'), [{ path: 'games', value: [slot] }]).session

  assert.equal(resolveSessionGame(slot, catalogue), replacement)
  assert.deepEqual(session.games, [slot])
  assert.deepEqual(filterSessions([session], [replacement], 'Deny the Lock'), [session])
  assert.deepEqual(countGameUsage([session]), { [replacement.id]: 1 })
  assert.equal(resolveSessionGame({ ...slot, variation: adjustedSlot().variation }, catalogue)?.title, 'Session only: no grips')
})

test('session draft patches, remote merges and copies deep-clone the nested variation', () => {
  const slot = adjustedSlot()
  const draft = applySessionDraftPatches(createBlankSessionDraft('adjustment'), [{ path: 'games', value: [slot] }])
  const copy = createSessionDraftFromSession('copy', draft.session)
  const merged = mergeRemoteSessionDraft(draft, { ...copy, revision: 2 }, 'games')
  assert.deepEqual(copy.session.games, draft.session.games)
  assert.deepEqual(merged.session.games, draft.session.games)
  slot.variation!.constraints.push('Input changed')
  copy.session.games[0].variation!.players[0].constraints.push('Copy changed')
  merged.session.games[0].variation!.players[0].objective = 'Merge changed'
  assert.equal(draft.session.games[0].variation!.constraints.includes('Input changed'), false)
  assert.equal(draft.session.games[0].variation!.players[0].constraints.includes('Copy changed'), false)
  assert.equal(draft.session.games[0].variation!.players[0].objective, 'Keep both hands on the mat')
})

test('rejects malformed snapshots without breaking old sessions', () => {
  const slot = adjustedSlot()
  for (const variation of [null, {}, { ...slot.variation, id: source.id }, { ...slot.variation, players: [] }, { ...slot.variation, constraints: [false] }, { ...slot.variation, taskFocus: [false] }, { ...slot.variation, progression: source.progression ?? {} }]) {
    const invalid = { ...slot, variation }
    assert.equal(isSessionGame(invalid), false)
    assert.equal(isSessionDraftPatch({ path: 'games', value: [invalid] }), false)
  }
  assert.equal(isSessionGame({ gameId: source.id, duration: 6 }), true)
  const session = applySessionDraftPatches(createBlankSessionDraft('legacy'), [{ path: 'games', value: [slot] }]).session
  assert.equal(isSessionPlan(JSON.parse(JSON.stringify(session))), true)
})

test('new library drafts create a separate game and replace only the adjusted slot, retaining timing and notes', () => {
  const slot = adjustedSlot()
  const draft = createGameDraftFromGame('new-library-draft', createLibraryGameFromVariation(slot.variation!), 'create', null)
  assert.equal(draft.publishMode, 'create')
  assert.equal(draft.sourceGameId, null)
  assert.notEqual(draft.game.id, source.id)
  assert.notEqual(draft.game.id, slot.variation!.id)
  assert.notEqual(createLibraryGameFromVariation(slot.variation!).id, draft.game.id)
  const focused = applyGameDraftPatches(draft, [{ path: 'taskFocus', value: ['Choose connections together'] }])
  const remote = { ...draft, revision: 1, game: { ...draft.game, taskFocus: [] } }
  const merged = mergeRemoteDraft(focused, remote, 'taskFocus')
  assert.deepEqual(merged.game.taskFocus, ['Choose connections together'])
  focused.game.taskFocus!.push('Local typing')
  assert.deepEqual(merged.game.taskFocus, ['Choose connections together'])
  assert.equal(isGameDraftPatch({ path: 'taskFocus', value: [false] }), false)
  draft.game.players[0].objective = 'Review changed'
  assert.equal(slot.variation!.players[0].objective, 'Keep both hands on the mat')
  const published = { ...draft.game, id: 'custom-new-game' }
  const other = { gameId: 'other', duration: 4 }
  const result = replaceSessionVariationWithGame([slot, other], source.id, published)
  assert.deepEqual(result, [{ gameId: published.id, duration: 9, notes: 'Pair by size' }, other])
  assert.ok(slot.variation)
})

test('explicit reset and role-switch constraints remain visible in session adjustments', () => {
  const variation = createSessionGameVariation(source)
  variation.constraints = ['Switch when either player escapes', 'Reset when someone wins']
  assert.deepEqual(getPresentedSharedConstraints(variation), variation.constraints)
  assert.deepEqual(getPresentedSharedConstraints(createLibraryGameFromVariation(variation)), variation.constraints)
})

test('nested adjustments survive D1 draft reload, publication, session reload and copy', async () => {
  const { db, sqlite } = sqliteDatabase()
  try {
    const drafts = new D1SessionDraftStore(db)
    const sessions = new D1SessionStore(db)
    const draft = applySessionDraftPatches(createBlankSessionDraft('persistent-variation'), [{ path: 'games', value: [adjustedSlot()] }])
    const created = await drafts.create(draft)
    assert.ok(created)
    const reloaded = await drafts.get(draft.id)
    assert.deepEqual(reloaded?.session.games, JSON.parse(JSON.stringify(draft.session.games)))
    const claimed = await drafts.replaceIfRevision({ ...reloaded!, isPublishing: true }, reloaded!.revision)
    assert.ok(claimed)
    assert.equal((await sessions.publishDraft(claimed.session, 'create', claimed.id, claimed.revision)).kind, 'saved')
    const saved = await sessions.get(claimed.session.id)
    assert.ok(saved)
    assert.deepEqual(saved.games, reloaded!.session.games)
    assert.deepEqual((await sessions.list()).find(session => session.id === saved.id)?.games, saved.games)
    const copied = await drafts.create(createSessionDraftFromSession('copy-persistent-variation', saved))
    assert.deepEqual(copied?.session.games, saved.games)
    assert.equal(await drafts.get(claimed.id), null)
  } finally { sqlite.close() }
})
