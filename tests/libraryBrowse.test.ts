import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import gamesData from '../src/data/games.json' with { type: 'json' }
import { ECO_SAVANT_RETIRED_SEED_GAMES, SEED_GAMES, normalizeLegacyGame } from '../src/gameCatalogue.ts'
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
import * as wrestlingBrowse from '../src/wrestlingBrowse.ts'
import * as gameFinder from '../src/gameFinder.ts'
import * as seriesPlaces from '../src/seriesPlaces.ts'
import { CATEGORY_META, LEVEL_META, TYPE_META, SKILL_ORDER, SKILL_META } from '../src/types.ts'

const ALL_SEED_GAMES: Game[] = (gamesData as Game[]).map(normalizeLegacyGame)

// Evaluate the real LibraryPage with its imports replaced by the bindings below.
const source = readFileSync(new URL('../src/LibraryPage.tsx', import.meta.url), 'utf8')
  .replace(/^import[\s\S]*?from ['"][^'"]+['"]\s*$/gm, '')
  .replace('export default function LibraryPage', 'function LibraryPage')
const compiled = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
}).outputText

type Element = { type: unknown; props: Record<string, any>; children: any[] }

const textOf = (node: any): string => Array.isArray(node)
  ? node.map(textOf).join('')
  : node && typeof node === 'object' && 'children' in node
    ? textOf(node.children)
    : typeof node === 'string' || typeof node === 'number'
      ? String(node)
      : ''

function mount(games = SEED_GAMES) {
  const state: any[] = []
  let cursor = 0
  const bindings = {
    React: {
      createElement: (type: unknown, props: any, ...children: any[]): Element => ({ type, props: props ?? {}, children }),
      Fragment: Symbol.for('react.fragment'),
    },
    useState: (initial: any) => {
      const slot = cursor++
      if (!(slot in state)) state[slot] = typeof initial === 'function' ? initial() : initial
      return [state[slot], (next: any) => { state[slot] = typeof next === 'function' ? next(state[slot]) : next }]
    },
    useMemo: (fn: () => unknown) => fn(), useCallback: (fn: unknown) => fn,
    useRef: (current: unknown) => ({ current }), useEffect: () => {},
    window: { requestAnimationFrame: () => {} },
    ...library,
    LEVEL_META, TYPE_META, SKILL_ORDER, SKILL_META, ECO_SAVANT_RETIRED_SEED_GAMES,
    usePolling: () => {},
    GameFinder: 'GameFinder',
    GameDetailDialog: 'GameDetailDialog',
    GameDetailInline: 'GameDetailInline',
    GameForm: 'GameForm',
    SeriesOverview: 'SeriesOverview',
    ...seriesPlaces,
    getFamilySeriesId: gameFinder.getFamilySeriesId,
    getSeriesFamily: gameFinder.getSeriesFamily,
    buildFinderIndex: () => ({ families: [], problems: new Map(), threads: new Map() }),
    buildSavantIndex: () => ({ families: [], problems: new Map(), threads: new Map() }),
    buildSimplifiedIndex: () => ({ sections: new Map(), threads: new Map(), rolledUsage: {}, gameIds: new Set() }),
    isSavantExtra: gameFinder.isSavantExtra,
    getSavantExtraNote: gameFinder.getSavantExtraNote,
    getSavantReplacedById: gameFinder.getSavantReplacedById,
    familyNeighbours: () => null,
    hasDefaultGame: () => false,
  }
  const component = new Function(...Object.keys(bindings), `${compiled}\nreturn LibraryPage`)(...Object.values(bindings))
  const props = { isAdmin: false, games, customGames: [], sessions: [], categoryMeta: CATEGORY_META, refreshSharedGames: async () => {}, onGamePublished: () => {}, registerExitGuard: () => {} }
  const render = (): Element => { cursor = 0; return component(props) }
  const walk = (node: any): Element[] => {
    if (Array.isArray(node)) return node.flatMap(walk)
    if (!node || typeof node !== 'object' || !('children' in node)) return []
    const slotNodes = node.type === 'GameFinder'
      ? [node.props?.headerTitle, node.props?.headerActions, node.props?.headerSearch, node.props?.headerDrawers].flatMap(walk)
      : []
    return [node, ...slotNodes, ...walk(node.children)]
  }
  const all = () => walk(render())
  const find = (predicate: (node: Element) => boolean) => {
    const node = all().find(predicate)
    assert.ok(node, 'expected element')
    return node
  }
  return { all, find }
}

test('LibraryPage renders GameFinder directly without legacy Subcategories or Series tabs and filters both active and Eco Savant games', () => {
  const ui = mount()
  const nodes = ui.all()
  const finder = nodes.find(node => node.type === 'GameFinder')!
  assert.ok(finder, 'LibraryPage renders GameFinder')
  assert.ok(!nodes.some(node => node.type === 'button' && (textOf(node) === 'Subcategories' || textOf(node) === 'Series' || textOf(node) === 'Ecological finder')))
  assert.equal(finder.props.matchingIds.size, SEED_GAMES.length)
  assert.equal(finder.props.savantMatchingIds.size, SEED_GAMES.length + ECO_SAVANT_RETIRED_SEED_GAMES.length)

  // Search starts collapsed as an icon button, expands when clicked, and finds retired Eco Savant games.
  assert.ok(!nodes.some(node => node.type === 'button' && textOf(node).startsWith('Filters')))
  assert.ok(!nodes.some(node => node.type === 'input' && node.props['aria-label'] === 'Search games'), 'search input is collapsed until opened')
  const searchTrigger = ui.find(node => node.type === 'button' && node.props.className === 'atlas-search-trigger' && node.props['aria-label'] === 'Search games')
  searchTrigger.props.onClick()
  const searchInput = ui.find(node => node.type === 'input' && node.props['aria-label'] === 'Search games')
  assert.equal(searchInput.props.placeholder, undefined)
  searchInput.props.onChange({ target: { value: 'Back-to-Back Standing' } })
  const searchedFinder = ui.find(node => node.type === 'GameFinder')
  assert.equal(searchedFinder.props.searching, true)
  assert.equal(searchedFinder.props.matchingIds.has('standard-jj-0225-back-to-back-standing-game'), false)
  assert.equal(searchedFinder.props.savantMatchingIds.has('standard-jj-0225-back-to-back-standing-game'), true)

  // Opening a retired Eco Savant game displays the Eco Savant banner and comparison button.
  const retiredSavant = ECO_SAVANT_RETIRED_SEED_GAMES.find(game => game.id === 'standard-jj-0225-back-to-back-standing-game')!
  searchedFinder.props.onOpen(retiredSavant, null, null)
  const dialogNodes = ui.all()
  assert.ok(dialogNodes.some(node => node.props.className === 'finder-savant-banner'))
  const compareBtn = dialogNodes.find(node => node.props.className === 'finder-savant-compare')!
  assert.ok(compareBtn)
  compareBtn.props.onClick()
  const switchedDetail = ui.find(node => node.type === 'GameDetailInline')
  assert.equal(switchedDetail.props.game.id, gameFinder.getSavantReplacedById(retiredSavant.id))

  // Clear all resets search and restores full matching sets.
  ui.find(node => node.props.className === 'atlas-clear-all').props.onClick()
  const resetFinder = ui.find(node => node.type === 'GameFinder')
  assert.equal(resetFinder.props.searching, false)
  assert.equal(resetFinder.props.matchingIds.size, SEED_GAMES.length)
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

test('hideArchivedWrestlingDuplicates keeps edited variants and collapses unedited archived copies', () => {
  const holds = [
    'standard-jj-0670-single-leg-stay-connected-and-move-your-partner-continuous',
    'standard-jj-0064-single-leg-connection-game',
    'standard-jj-0123-single-leg-holding-game',
    'standard-jj-0150-single-leg-hold-and-movement-game',
    'standard-jj-0692-single-leg-connection-stay-and-move',
    'standard-jj-0796-single-leg-maintain-and-move',
  ].map(id => ALL_SEED_GAMES.find(game => game.id === id)!)
  const [original, ...variants] = holds
  assert.deepEqual(wrestlingBrowse.hideArchivedWrestlingDuplicates(variants, ''), [variants[0]])
  const edited = { ...variants[0], constraints: ['Only the ankle grip is allowed'] }
  assert.deepEqual(wrestlingBrowse.hideArchivedWrestlingDuplicates([original, edited, ...variants.slice(1)], ''), [original, edited])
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
  const alternate = games.find(game => game.title.startsWith('Pins — Side Control and North-South:'))!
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
  const alternate = ALL_SEED_GAMES.find(game => game.title.startsWith('Guarded — Continuity: Switch Between'))!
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
