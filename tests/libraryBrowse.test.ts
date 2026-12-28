import assert from 'node:assert/strict'
import test from 'node:test'
import gamesData from '../src/data/games.json' with { type: 'json' }
import { normalizeLegacyGame } from '../src/legacyCategories.ts'
import { FULL_SEED_GAMES as SEED_GAMES } from './support/fullCatalogue.ts'
import type { Game } from '../src/types.ts'
import * as library from '../src/library.ts'
import * as pinning from '../src/pinningObjectives.ts'
import * as passing from '../src/passingObjectives.ts'
import * as guard from '../src/guardObjectives.ts'
import { PINNING_GROUPS } from '../src/pinningGroups.ts'
import { PASSING_GROUPS } from '../src/passingGroups.ts'
import { GUARD_GROUPS } from '../src/guardGroups.ts'
import * as wrestling from '../src/wrestlingObjectives.ts'
import * as handLocks from '../src/wrestlingHandLocks.ts'
import { buildSimplifiedIndex } from '../src/finderIndex.ts'
import * as seriesPlaces from '../src/seriesPlaces.ts'
import { CATEGORY_META } from '../src/types.ts'
import { renderComponent, textOf } from './support/renderComponent.ts'

const ALL_SEED_GAMES: Game[] = (gamesData as Game[]).map(normalizeLegacyGame)

test('the library shows every game, search narrows them, and a game opens in a dialog with its own address', () => {
  const routes: Array<string | null> = []
  const page = renderComponent('LibraryPage', {
    ...library, ...seriesPlaces, buildSimplifiedIndex,
    usePolling: () => {},
    GameFinder: 'GameFinder', GameSearch: 'GameSearch', FinderGameDialog: 'FinderGameDialog', GameForm: 'GameForm', SeriesOverview: 'SeriesOverview',
  }, {
    isAdmin: false, games: SEED_GAMES, movedToArchive: [], restorableIds: new Set(), viewableGames: SEED_GAMES, customGames: [], sessions: [], categoryMeta: CATEGORY_META,
    onGameRouteChange: (id: string | null) => routes.push(id),
  })
  const finder = () => page.find(element => element.type === 'GameFinder').props
  const search = () => page.find(element => element.type === 'GameSearch').props
  assert.equal(finder().matchingIds.size, SEED_GAMES.length)
  assert.equal(finder().searching, false)
  assert.ok(!page.has('atlas-create'), 'only admins can create a game')

  search().onQuery('Back-to-Back Standing')
  const id = 'standard-jj-0225-back-to-back-standing-game'
  assert.equal(finder().searching, true)
  assert.ok(finder().matchingIds.has(id) && finder().matchingIds.size < SEED_GAMES.length)

  finder().onOpen(SEED_GAMES.find(game => game.id === id), null, null)
  const dialog = page.find(element => element.type === 'FinderGameDialog').props
  assert.equal(dialog.game.id, id)
  assert.equal(dialog.onEdit, undefined, 'only admins can edit')
  assert.equal(search().shortcut, false, 'the / shortcut rests while a game is open')
  dialog.onClose()
  assert.deepEqual(routes, [id, null])
  assert.ok(!page.all().some(element => element.type === 'FinderGameDialog'))

  search().onQuery('')
  assert.equal(finder().matchingIds.size, SEED_GAMES.length)
})

test('the full archive asks first, and only Yes loads it', () => {
  let loads = 0
  const page = renderComponent('LibraryPage', {
    ...library, ...seriesPlaces, buildSimplifiedIndex,
    usePolling: () => {}, loadArchive: () => { loads++; return new Promise(() => {}) },
    GameFinder: 'GameFinder', GameSearch: 'GameSearch', GameDetailDialog: 'GameDetailDialog',
  }, {
    isAdmin: false, games: SEED_GAMES, movedToArchive: [], restorableIds: new Set(), viewableGames: SEED_GAMES, customGames: [], sessions: [], categoryMeta: CATEGORY_META, onGameRouteChange: () => {},
  })
  const warning = () => page.all().find(element => element.type === 'GameDetailDialog')
  page.button('Full archive (Econaut)').props.onClick()
  assert.match(textOf(warning()), /^Warning: You are about to enter Greg Souders’ unconscious\. Do you want to continue\?Yes$/)
  assert.equal(loads, 0)
  warning()!.props.onClose()
  assert.equal(warning(), undefined)
  page.button('Full archive (Econaut)').props.onClick()
  page.button('Yes').props.onClick()
  assert.equal(loads, 1)
  assert.equal(warning(), undefined)
})

test('admins move a game to the full archive from its card, and can undo it', async () => {
  const [moved, kept] = SEED_GAMES
  const calls: unknown[] = []
  const props = { isAdmin: true, games: SEED_GAMES, movedToArchive: [] as Game[], restorableIds: new Set<string>(), viewableGames: SEED_GAMES, customGames: [], sessions: [], categoryMeta: CATEGORY_META, onGameRouteChange: () => {}, onMoveToArchive: async (...call: unknown[]) => { calls.push(call) } }
  const page = renderComponent('LibraryPage', {
    ...library, ...seriesPlaces, buildSimplifiedIndex, usePolling: () => {}, GameFinder: 'GameFinder', GameSearch: 'GameSearch',
  }, props)
  const action = (game: Game) => page.find(element => element.type === 'GameFinder').props.cardAction(game)
  assert.equal(action(kept).props['aria-label'], `Move to the full archive: ${kept.title}`)
  assert.equal(action({ ...kept, id: 'only-in-the-archive' }), null, 'those have Add to library')
  await action(moved).props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  page.setProps({ games: SEED_GAMES.slice(1), movedToArchive: [moved], restorableIds: new Set([moved.id, 'muted-step']) })
  assert.equal(action(moved).props.title, 'Move back to the library')
  assert.equal(action({ ...kept, id: 'muted-step' }).props.title, 'Move back to the library')
  assert.match(textOf(page.find(element => element.props.className === 'finder-moved')), /to the full archive\.Undo$/)
  page.button('Undo').props.onClick()
  assert.deepEqual(calls, [[moved.id, true], [moved.id, false]])
  page.setProps({ isAdmin: false })
  assert.equal(page.find(element => element.type === 'GameFinder').props.cardAction, undefined)
})

test('search is an icon that opens into a plain field; × clears it first and then closes it', () => {
  const queries: string[] = []
  const search = renderComponent('GameSearch', {}, { query: '', onQuery: (query: string) => queries.push(query) })
  search.button('Search games').props.onClick()
  const input = search.find(element => element.type === 'input')
  assert.equal(input.props.placeholder, undefined)
  input.props.onChange({ target: { value: 'guard' } })
  search.setProps({ query: 'guard' })
  search.button('Clear search').props.onClick()
  assert.deepEqual(queries, ['guard', ''])
  search.setProps({ query: '' })
  search.button('Close search').props.onClick()
  assert.equal(textOf(search.button('Search games')), '')
})

test('the reviewed objective moves remove games from the hand-lock bucket and preserve their destinations', () => {
  const seedsById = new Map(ALL_SEED_GAMES.map(game => [game.id, game]))
  for (const [id, destinations] of handLocks.handLockObjectiveMoves) {
    const objectives = wrestling.getWrestlingObjectives(seedsById.get(id)!)
    assert.ok(!objectives.includes(wrestling.LOCK_HANDS_OBJECTIVE), id)
    assert.ok(destinations.every(objective => objectives.includes(objective)), id)
  }
  const seated = seedsById.get('standard-jj-0301-full-integration-game-seated-opponent')!
  assert.equal(seated.category, 'pinning')
  assert.equal(pinning.getPinningObjective(seated), 'Build or complete a pin')
  assert.deepEqual(pinning.getPinningStarts(seated), ['Seated opponent'])
})

test('starting position uses the given setup and supports alternate starts', () => {
  const game = SEED_GAMES.find(game => game.category === 'standing')!
  assert.deepEqual(wrestling.getWrestlingStarts({ ...game, startingPosition: 'Both players stand in neutral, then work to an underhook.' }), ['Standing neutral'])
  assert.deepEqual(wrestling.getWrestlingStarts({ ...game, startingPosition: 'Either front headlock or single leg.' }), ['Front headlock', 'Leg already held'])
  assert.deepEqual(wrestling.getWrestlingStarts({ ...game, startingPosition: 'Both players standing.' }), ['Standing neutral'])
  assert.deepEqual(wrestling.getWrestlingStarts({ ...game, startingPosition: 'Both players standing in front headlock.' }), ['Front headlock'])
})

test('every pinning seed has one objective and one variation', () => {
  const games = SEED_GAMES.filter(game => game.category === 'pinning')
  const seedIds = new Set(games.map(game => game.id))
  const indexed = Object.values(PINNING_GROUPS).flatMap(group => Object.values(group).flat())
  assert.deepEqual(indexed.filter(id => seedIds.has(id)).sort(), [...seedIds].sort())
  assert.ok(games.every(game => pinning.getPinningVariations(game, pinning.getPinningObjective(game)!).length === 1))
  const alternate = games.find(game => game.id.startsWith('standard-jj-0538-'))!
  assert.ok(pinning.getPinningStarts(alternate).includes('Side control'))
  assert.ok(pinning.getPinningStarts(alternate).includes('North–south'))
})

test('Passing covers the seed catalogue without duplicate objective assignments', () => {
  const games = SEED_GAMES.filter(game => game.category === passing.PASSING)
  const seedIds = new Set(games.map(game => game.id))
  const indexed = Object.values(PASSING_GROUPS).flatMap(group => Object.values(group).flat())
  assert.deepEqual(indexed.filter(id => seedIds.has(id)).sort(), [...seedIds].sort())
  for (const game of games) {
    const [objective] = passing.getPassingObjectives(game)
    assert.equal(passing.getPassingVariations(game, objective).length, 1)
    assert.ok(!passing.getPassingStarts(game).includes('Other or unspecified start'))
  }
})

test('Guard covers the seed catalogue and retains alternate starts', () => {
  const games = SEED_GAMES.filter(game => game.category === guard.GUARD)
  const seedIds = new Set(games.map(game => game.id))
  const indexed = Object.values(GUARD_GROUPS).flatMap(group => Object.values(group).flatMap(Object.keys))
  assert.deepEqual(indexed.filter(id => seedIds.has(id)).sort(), [...seedIds].sort())
  for (const game of games) {
    const [objective] = guard.getGuardObjectives(game)
    assert.equal(guard.getGuardVariations(game, objective).length, 1)
    assert.ok(!guard.getGuardStarts(game).includes('Other or unspecified start'))
  }
  const alternate = ALL_SEED_GAMES.find(game => game.id.startsWith('standard-jj-0769-'))!
  assert.ok(guard.getGuardStarts(alternate).includes('Closed guard'))
  assert.ok(guard.getGuardStarts(alternate).includes('Half guard without a specified knee shield'))
})

test('counts consecutive touches as a goal when a player scores them, not when they only unlock a later goal', () => {
  const sequence = ALL_SEED_GAMES.find(game => game.id === 'standard-jj-0749-underhook-to-consecutive-touches-to-closed-hand-connection')!
  const race = ALL_SEED_GAMES.find(game => game.id === 'standard-jj-0048-consecutive-touches-with-clinch-counter')!
  const destabilize = ALL_SEED_GAMES.find(game => game.id === 'standard-jj-0540-all-levels-standing-mutual-underhook-connect-then-destabilize')!
  const touches = 'Score consecutive touches'
  const lock = 'Lock hands around the opponent'
  assert.ok(wrestling.getWrestlingObjectives(sequence).includes(lock))
  assert.ok(!wrestling.getWrestlingObjectives(sequence).includes(touches))
  assert.ok(wrestling.getWrestlingObjectives(race).includes(lock))
  assert.ok(wrestling.getWrestlingObjectives(race).includes(touches))
  assert.ok(!wrestling.getWrestlingObjectives(destabilize).includes(lock))
  assert.ok(wrestling.getWrestlingObjectives(destabilize).includes('Off-balance to hands, knees or hips'))
})
