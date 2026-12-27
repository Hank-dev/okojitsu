import assert from 'node:assert/strict'
import test from 'node:test'
import { FULL_SEED_GAMES as SEED_GAMES } from './support/fullCatalogue.ts'
import { getLegLockStart, suggestLegLockGroup } from '../src/legLockTaxonomy.ts'

test('distinguishes the starting position, finishing objective, and explicit no-submission rule', () => {
  const get = (id: string) => SEED_GAMES.find(game => game.id === id)!
  const noSub = get('woj-control-no-submit')
  assert.equal(getLegLockStart(noSub), 'Woj lock')
  assert.deepEqual(suggestLegLockGroup(noSub), { objective: 'Keep the entanglement', subcategory: 'No submissions' })
  const switchGame = get('bteam-day2-entanglement-flow')
  assert.equal(getLegLockStart(switchGame), 'SLX / standard ashi')
  assert.equal(suggestLegLockGroup(switchGame)?.objective, 'Switch or upgrade the entanglement')
  const finish = get('session-inside-ankle-lock')
  assert.equal(getLegLockStart(finish), 'Inside position (no entanglement yet)')
  assert.deepEqual(suggestLegLockGroup(finish), { objective: 'Finish a submission', subcategory: 'Ankle lock' })
})
