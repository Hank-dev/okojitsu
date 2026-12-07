import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import gamesData from '../src/data/games.json' with { type: 'json' }
import { SEED_GAMES, normalizeLegacyGame } from '../src/gameCatalogue.ts'
import type { Game } from '../src/types.ts'
import * as library from '../src/library.ts'
import * as subcategories from '../src/gameSubcategories.ts'
import * as series from '../src/gameSeries.ts'
import * as pinning from '../src/pinningObjectives.ts'
import * as passing from '../src/passingObjectives.ts'
import * as guard from '../src/guardObjectives.ts'
import { PINNING_GROUPS } from '../src/pinningGroups.ts'
import { PASSING_GROUPS } from '../src/passingGroups.ts'
import { GUARD_GROUPS } from '../src/guardGroups.ts'
import * as wrestling from '../src/wrestlingObjectives.ts'
import * as handLocks from '../src/wrestlingHandLocks.ts'
import * as wrestlingBrowse from '../src/wrestlingBrowse.ts'
import * as legLocks from '../src/legLockTaxonomy.ts'
import { resolveSessionGame } from '../src/sessionGameVariations.ts'
import { CATEGORY_META, LEVEL_META, TYPE_META, SKILL_ORDER, SKILL_META } from '../src/types.ts'
import * as browseFilters from '../src/browseFilters.ts'
import * as controls from '../src/BrowseControls.tsx'

const ALL_SEED_GAMES: Game[] = (gamesData as Game[]).map(normalizeLegacyGame)

// Evaluate the real LibraryPage with its imports replaced by the bindings below.
const source = readFileSync(new URL('../src/LibraryPage.tsx', import.meta.url), 'utf8')
  .replace(/^import[\s\S]*?from ['"][^'"]+['"]\s*$/gm, '')
  .replace('export default function LibraryPage', 'function LibraryPage')
const compiled = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
}).outputText

type Element = { type: unknown; props: Record<string, any>; children: any[] }

// Exercise the real filter handlers and render branches with controlled hooks.
function mount(games = SEED_GAMES) {
  const state: any[] = []
  let cursor = 0
  const bindings = {
    React: { createElement: (type: unknown, props: any, ...children: any[]): Element => ({ type, props: props ?? {}, children }) },
    useState: (initial: any) => {
      const slot = cursor++
      if (!(slot in state)) state[slot] = typeof initial === 'function' ? initial() : initial
      return [state[slot], (next: any) => { state[slot] = typeof next === 'function' ? next(state[slot]) : next }]
    },
    useMemo: (fn: () => unknown) => fn(), useCallback: (fn: unknown) => fn,
    useRef: (current: unknown) => ({ current }), useEffect: () => {},
    ...library, ...subcategories, ...series, ...wrestling, ...handLocks, ...wrestlingBrowse, ...pinning, ...legLocks, ...passing, ...guard,
    ...browseFilters, ...controls,
    LEVEL_META, TYPE_META, SKILL_ORDER, SKILL_META, SEED_GAMES,
    usePolling: () => {},
    AtlasGameCard: 'GameCard',
    // The position-and-problem finder has its own tests; these cover the category and series views.
    GameFinder: 'GameFinder',
    GameSeriesBrowser: 'GameSeriesBrowser',
    buildFinderIndex: () => ({ families: [], problems: new Map(), threads: new Map() }),
    buildSimplifiedIndex: () => ({ sections: new Map(), threads: new Map(), rolledUsage: {}, gameIds: new Set() }),
    familyNeighbours: () => null,
    hasDefaultGame: () => false,
  }
  const component = new Function(...Object.keys(bindings), `${compiled}\nreturn LibraryPage`)(...Object.values(bindings))
  const props = { isAdmin: false, games, customGames: [], sessions: [], categoryMeta: CATEGORY_META, refreshSharedGames: async () => {}, registerExitGuard: () => {} }
  const render = (): Element => { cursor = 0; return component(props) }
  const walk = (node: any): Element[] => Array.isArray(node) ? node.flatMap(walk) : node && typeof node === 'object' && 'children' in node ? [node, ...walk(node.children)] : []
  const all = () => walk(render())
  const find = (predicate: (node: Element) => boolean) => {
    const node = all().find(predicate)
    assert.ok(node, 'expected filter control')
    return node
  }
  const click = (text: string) => find(node => node.type === 'button' && node.children.includes(text)).props.onClick()
  const cards = () => all().filter(node => node.type === 'GameCard').map(node => node.props.game)
  const groupNodes = () => all().filter(node => typeof node.type === 'function' && node.type.name === 'WrestlingGameGroup')
  const seriesBrowser = () => find(node => node.type === 'GameSeriesBrowser')
  const chooseSeries = (chain: string) => seriesBrowser().props.onSelectSeries(chain)
  const chooseWrestlingObjective = (goal: string) => find(node => typeof node.type === 'function' && node.type.name === 'WrestlingObjectivePicker').props.onChange(goal)
  assert.ok(all().some(node => node.type === 'GameFinder'), 'the library opens on the position-and-problem finder')
  click('Subcategories')
  return { all, find, click, cards, groupNodes, seriesBrowser, chooseSeries, chooseWrestlingObjective }
}

test('Leg Locks combines saved objectives, starting position, and subcategory', () => {
  const seeds = SEED_GAMES.filter(game => game.category === 'leg-locks')
  const groups = { objective: 'Hold position', subcategory: 'No submissions' }
  const ids = ['woj-control-no-submit', 'rob-cole-control-entanglement', 'woj-one-arm-controlled']
  const games = seeds.map(game => {
    if (!ids.includes(game.id)) return game
    return { ...game, subcategory: [groups.objective, game.id === ids[2] ? 'One arm' : groups.subcategory].join(' › ') }
  })
  const ui = mount(games)
  ui.click('Leg Locks')
  ui.click(groups.objective)
  ui.find(node => typeof node.type === 'function' && node.type.name === 'PositionFilter').props.onChange('Woj lock')
  ui.find(node => typeof node.type === 'function' && node.type.name === 'ObjectiveVariation').props.onChange(groups.subcategory)
  assert.deepEqual(ui.cards().map(game => game.id), [ids[0]])
})

test('switching views clears hidden topic filters and finds a complete cross-category sequence', () => {
  const ui = mount()
  ui.click("Wraslin'")
  const goal = 'Lock hands around the opponent'
  ui.chooseWrestlingObjective(goal)
  assert.ok(ui.cards().length > 0)
  assert.ok(ui.cards().every(game => wrestling.getWrestlingObjectives(game).includes(goal)))
  const variation = 'Score touches before locking hands'
  ui.find(node => typeof node.type === 'function' && node.type.name === 'ObjectiveVariation').props.onChange(variation)
  assert.ok(ui.cards().length > 0)
  assert.ok(ui.cards().every(game => wrestling.getHandLockGroup(game) === variation))
  ui.click('Series')
  ui.chooseSeries('corbe-singapore-short-offense')
  const { groups, matchingGames, selectedId } = ui.seriesBrowser().props
  const chain = groups.flatMap((group: series.GameSeriesGroup) => group.series).find((item: series.GameSeries) => item.id === selectedId)
  assert.deepEqual(chain.games.map((game: Game) => game.progression?.step), [1, 2, 3, 4, 5])
  assert.equal(matchingGames.length, chain.games.length)
  assert.ok(new Set(matchingGames.map((game: Game) => game.category)).size > 1)
  assert.equal(ui.cards().length, 0)
  assert.ok(!ui.all().some(node => node.props.className === 'atlas-categories'))
  ui.click('Subcategories')
  assert.ok(ui.cards().length > 5)
  assert.ok(!ui.all().some(node => node.type === 'GameSeriesBrowser'))
})

test('library result counts appear only after narrowing the catalogue', () => {
  const ui = mount()
  const showsMatchCount = () => ui.all().some(node => node.type === 'span' && node.children.includes(' matching '))
  const showsTotal = () => ui.all().some(node => node.type === 'p' && node.children.includes('Showing '))
  const search = (value: string) => ui.find(node => node.type === 'input' && node.props.placeholder === 'Title, position, rationale or source').props.onChange({ target: { value } })

  assert.ok(ui.cards().length > 0)
  assert.equal(showsMatchCount(), false)
  assert.equal(showsTotal(), false)
  search('  ')
  assert.equal(showsMatchCount(), false)
  search('underhook')
  assert.equal(showsMatchCount(), true)
  search('')
  assert.equal(showsMatchCount(), false)
  ui.click('Guard')
  assert.equal(showsMatchCount(), true)
})

test('switching wrestling end goals keeps the starting position and resets the variation', () => {
  const ui = mount()
  ui.click("Wraslin'")
  const objective = 'Off-balance to hands, knees or hips'
  ui.chooseWrestlingObjective(objective)
  const positionFilter = () => ui.find(node => typeof node.type === 'function' && node.type.name === 'PositionFilter')
  const variationFilter = () => ui.find(node => typeof node.type === 'function' && node.type.name === 'ObjectiveVariation')
  const start = 'Front headlock'
  positionFilter().props.onChange(start)
  const variation = 'Hands to the mat'
  variationFilter().props.onChange(variation)
  assert.ok(ui.cards().length > 0)
  assert.ok(ui.cards().every(game => wrestling.getWrestlingStarts(game).includes(start) &&
    wrestling.getWrestlingObjectives(game).includes(objective) &&
    wrestling.getWrestlingVariations(game, objective).includes(variation)))
  ui.chooseWrestlingObjective(wrestlingBrowse.WRESTLING_CONNECTION_GOAL)
  assert.equal(positionFilter().props.value, start)
  assert.equal(variationFilter().props.value, 'all')
  assert.ok(ui.cards().length > 0)
  assert.ok(ui.cards().every(game => wrestling.getWrestlingStarts(game).includes(start) &&
    wrestling.getWrestlingObjectives(game).includes(wrestlingBrowse.WRESTLING_CONNECTION_GOAL)))
  ui.click('Passing')
  ui.click("Wraslin'")
  ui.click('Browse all wrestling games')
  assert.equal(positionFilter().props.value, 'all')
})

test('keeping and escaping the same connection share one end goal and variation', () => {
  const base = SEED_GAMES.find(game => game.category === 'standing')!
  const keep = { role: 'Holder', objective: 'Keep the connection.', winCondition: '', constraints: [] }
  const breakFree = { role: 'Defender', objective: 'Break free of the connection.', winCondition: '', constraints: [] }
  const games = [[keep], [breakFree], [keep, breakFree]].map((players, index) => ({
    ...base, id: `connection-contest-${index}`, title: 'Clinch game', roundOutcome: undefined, players,
  }))
  const goal = wrestlingBrowse.WRESTLING_CONNECTION_GOAL
  for (const game of games) {
    assert.deepEqual(wrestling.getWrestlingObjectives(game), [goal])
    assert.deepEqual(wrestling.getWrestlingVariations(game, goal), ['Hold or break the connection'])
  }
  const ui = mount(games)
  ui.click("Wraslin'")
  ui.chooseWrestlingObjective(goal)
  assert.deepEqual(new Set(ui.cards().map(game => game.id)), new Set(games.map(game => game.id)))
})

test('the hand-lock filters preserve meaningful variants and saved game IDs', () => {
  const original = ALL_SEED_GAMES.find(game => game.id === 'standard-jj-0654-over-under-hand-fight-to-connection')!
  const duplicate = ALL_SEED_GAMES.find(game => game.id === 'standard-jj-0663-over-under-to-close-hand-connection')!
  const variant = ALL_SEED_GAMES.find(game => game.id === 'standard-jj-0176-standing-hand-connection-game')!
  const games = [variant, original, duplicate]
  const catalogue = new Map(games.map(game => [game.id, game]))
  const ui = mount(games)
  ui.click("Wraslin'")
  ui.chooseWrestlingObjective(wrestling.LOCK_HANDS_OBJECTIVE)
  assert.deepEqual(new Set(ui.cards()), new Set([original, variant]))
  assert.deepEqual(ui.groupNodes(), [])

  const search = () => ui.find(node => node.type === 'input' && node.props.placeholder === 'Title, position, rationale or source')
  search().props.onChange({ target: { value: variant.title } })
  assert.deepEqual(ui.cards(), [variant])
  search().props.onChange({ target: { value: duplicate.title } })
  assert.deepEqual(ui.cards(), [duplicate])
  assert.equal(resolveSessionGame({ gameId: duplicate.id, duration: 6 }, catalogue), duplicate)
  const edited = { ...duplicate, constraints: ['Score twice before resetting'] }
  assert.deepEqual(wrestlingBrowse.hideArchivedWrestlingDuplicates([original, edited], ''), [original, edited])
})

test('Wraslin starts with broad position cards and keeps the unfiltered list available on demand', () => {
  const ui = mount()
  ui.click("Wraslin'")
  assert.equal(ui.cards().length, 0)
  const positionCards = () => ui.all().filter(node => node.props.className === 'wrestling-start-card')
  assert.deepEqual(positionCards().map(node => node.children[0]), [
    'Standing neutral', 'Clinch and ties', 'Leg already held', 'Body locks', 'Front headlock', 'Scrambles and other starts',
  ])
  assert.deepEqual(wrestling.WRESTLING_START_GROUPS.flatMap(group => group.starts).sort(), [...wrestling.WRESTLING_START_LABELS].sort())
  assert.ok(ui.all().some(node => typeof node.type === 'function' && node.type.name === 'WrestlingObjectivePicker'))
  assert.ok(!ui.all().some(node => node.props.className === 'atlas-results-copy'))
  ui.click('Clinch and ties')
  const picker = () => ui.find(node => typeof node.type === 'function' && node.type.name === 'PositionFilter')
  assert.equal(picker().props.value, 'Clinch and ties')
  assert.equal(picker().props.startGroupLabel, 'Clinch and ties')
  assert.equal(picker().props.showCounts, false)
  assert.ok(ui.cards().length > 2)
  assert.deepEqual(positionCards().map(node => node.children[0]), [
    'All clinch and ties games', 'Underhook / overhook', 'Over-under', 'Mutual or double underhooks', 'Inside elbow, wrist or head position',
  ])
  ui.click('Underhook / overhook')
  assert.equal(picker().props.value, 'Underhook / overhook')
  assert.equal(positionCards().find(node => node.children[0] === 'Underhook / overhook')?.props['aria-pressed'], true)
  assert.ok(ui.cards().length > 0)
  assert.ok(ui.cards().every(game => wrestling.getWrestlingStarts(game).includes('Underhook / overhook')))
  ui.chooseWrestlingObjective(wrestling.LOCK_HANDS_OBJECTIVE)
  assert.ok(ui.cards().length > 2)
  assert.ok(ui.cards().every(game => wrestling.getWrestlingObjectives(game).includes(wrestling.LOCK_HANDS_OBJECTIVE) &&
    wrestling.getWrestlingStarts(game).includes('Underhook / overhook')))
  ui.click('Over-under')
  assert.equal(picker().props.value, 'Over-under')
  assert.ok(ui.cards().length > 0)
  assert.ok(ui.cards().every(game => wrestling.getWrestlingObjectives(game).includes(wrestling.LOCK_HANDS_OBJECTIVE) &&
    wrestling.getWrestlingStarts(game).includes('Over-under')))
  ui.click('All clinch and ties games')
  assert.equal(picker().props.value, 'Clinch and ties')
  assert.ok(ui.cards().every(game => wrestling.getWrestlingObjectives(game).includes(wrestling.LOCK_HANDS_OBJECTIVE) &&
    wrestling.getWrestlingStarts(game).some(start => wrestling.WRESTLING_START_GROUPS[1].starts.includes(start))))
  ui.click('Back to starting positions')
  assert.equal(positionCards().length, 6)
  ui.click('Browse all wrestling games')
  assert.equal(ui.cards().length, 12)
  assert.deepEqual(ui.groupNodes(), [])
  assert.ok(!ui.all().some(node => node.props.className === 'atlas-subcategory-options'))
  ui.click('Show more games')
  assert.equal(ui.cards().length, 24)
  ui.click('Passing')
  ui.click("Wraslin'")
  assert.equal(ui.cards().length, 0)
})

test('both single-leg finishes are available within the leg-held category', () => {
  const findGame = (id: string) => ALL_SEED_GAMES.find(game => game.id === id)!
  const putDown = findGame('standard-jj-0671-single-leg-make-partner-fall-to-hands-or-hips-terminal')
  const coverHips = findGame('standard-jj-0677-single-leg-destabilize-and-cover-the-hips-terminal')
  const rearWaist = findGame('standard-jj-0213-rear-body-lock-continuous-destabilization')
  const original = findGame('standard-jj-0728-2v1-hand-fight-to-underhook')
  const duplicate = findGame('standard-jj-0093-hand-fight-to-underhook-game')
  const ui = mount([putDown, coverHips, rearWaist, original, duplicate])
  ui.click("Wraslin'")
  ui.click('Leg already held')
  ui.chooseWrestlingObjective('Finish a leg attack')
  assert.deepEqual(new Set(ui.cards()), new Set([putDown, coverHips]))
  ui.click('Back to starting positions')
  ui.find(node => node.type === 'input' && node.props.placeholder === 'Title, position, rationale or source').props.onChange({ target: { value: duplicate.title } })
  assert.deepEqual(ui.cards(), [duplicate])
  assert.deepEqual(wrestlingBrowse.hideArchivedWrestlingDuplicates([duplicate], ''), [duplicate])
})

test('single-leg hold games use one listing while their existing records stay reachable', () => {
  const holds = [
    'standard-jj-0670-single-leg-stay-connected-and-move-your-partner-continuous',
    'standard-jj-0064-single-leg-connection-game',
    'standard-jj-0123-single-leg-holding-game',
    'standard-jj-0150-single-leg-hold-and-movement-game',
    'standard-jj-0692-single-leg-connection-stay-and-move',
    'standard-jj-0796-single-leg-maintain-and-move',
  ].map(id => ALL_SEED_GAMES.find(game => game.id === id)!)
  const [original, ...variants] = holds
  const ui = mount(holds)
  ui.click("Wraslin'")
  ui.click('Leg already held')
  assert.deepEqual(ui.cards(), [original])
  const search = (value: string) => ui.find(node => node.type === 'input' && node.props.placeholder === 'Title, position, rationale or source').props.onChange({ target: { value } })
  search('single leg')
  assert.deepEqual(ui.cards(), [original])
  const catalogue = new Map(holds.map(game => [game.id, game]))
  for (const variant of variants) {
    search(variant.title)
    assert.deepEqual(ui.cards(), [variant])
    assert.equal(resolveSessionGame({ gameId: variant.id, duration: 6 }, catalogue), variant)
  }
  assert.deepEqual(wrestlingBrowse.hideArchivedWrestlingDuplicates(variants, ''), [variants[0]])
  const edited = { ...variants[0], constraints: ['Only the ankle grip is allowed'] }
  assert.deepEqual(wrestlingBrowse.hideArchivedWrestlingDuplicates([original, edited, ...variants.slice(1)], ''), [original, edited])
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

test('starting position counts follow the selected wrestling objective', () => {
  const ui = mount()
  const start = 'Leg already held'
  const getPicker = () => ui.find(node => typeof node.type === 'function' && node.type.name === 'PositionFilter')
  const legStartCount = () => getPicker().props.games.filter((game: typeof SEED_GAMES[number]) => wrestling.getWrestlingStarts(game).includes(start)).length
  ui.click("Wraslin'")
  ui.click('Browse all wrestling games')
  const total = legStartCount()
  const objective = 'Finish a leg attack'
  ui.chooseWrestlingObjective(objective)
  const count = legStartCount()
  assert.ok(count > 0 && count < total)
  getPicker().props.onChange(start)
  const matches = ui.cards()
  assert.equal(matches.length, count)
  assert.ok(matches.every(game => wrestling.getWrestlingObjectives(game).includes(objective)))
})

test('changing the starting position after opening a wrestling position card keeps the end goal', () => {
  const ui = mount()
  const goal = 'Off-balance to hands, knees or hips'
  const picker = (name: string) => ui.find(node => typeof node.type === 'function' && node.type.name === name)
  ui.click("Wraslin'")
  ui.click('Front headlock')
  ui.chooseWrestlingObjective(goal)
  assert.equal(picker('PositionFilter').props.value, 'Front headlock')
  assert.ok(ui.cards().length > 0)
  assert.ok(ui.cards().every(game => wrestling.getWrestlingStarts(game).includes('Front headlock')))

  picker('PositionFilter').props.onChange('Leg already held')
  assert.equal(picker('WrestlingObjectivePicker').props.value, goal)
  assert.equal(picker('PositionFilter').props.value, 'Leg already held')
  assert.ok(ui.cards().length > 0)
  assert.ok(ui.cards().every(game => wrestling.getWrestlingStarts(game).includes('Leg already held') &&
    wrestling.getWrestlingObjectives(game).includes(goal)))

  picker('PositionFilter').props.onChange('all')
  assert.equal(picker('PositionFilter').props.value, 'all')
  assert.equal(picker('WrestlingObjectivePicker').props.value, goal)
  assert.ok(ui.cards().some(game => !wrestling.getWrestlingStarts(game).includes('Leg already held')))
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

test('pinning combines objective, position, grip, and variation in the library', () => {
  const ui = mount()
  ui.click('Pinning')
  const objective = 'Build or hold a submission setup'
  ui.click(objective)
  const named = (name: string) => ui.find(node => typeof node.type === 'function' && node.type.name === name && !node.props.mountGrip)
  named('PositionFilter').props.onChange('Mount')
  ui.find(node => typeof node.type === 'function' && node.type.name === 'PositionFilter' && node.props.mountGrip).props.onChange('Wrist control')
  const variation = 'Head-and-arm or chest-to-back'
  named('ObjectiveVariation').props.onChange(variation)
  assert.ok(ui.cards().length > 0)
  assert.ok(ui.cards().every(game => pinning.getPinningObjective(game) === objective &&
    pinning.getPinningStarts(game).includes('Mount') && pinning.getMountGrip(game) === 'Wrist control' &&
    pinning.getPinningVariations(game, objective).includes(variation)))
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

test('Passing separates scoring touches from earning a body lock and resets filters across categories', () => {
  const ui = mount()
  const picker = (name: string) => ui.find(node => typeof node.type === 'function' && node.type.name === name)
  ui.click('Passing')
  ui.click('Score passing touches')
  picker('PositionFilter').props.onChange('Supine open guard')
  picker('ObjectiveVariation').props.onChange('Touch both knee pits')
  assert.deepEqual(ui.cards().map(game => game.title).sort(), ['Both Knee Pit Touches', 'Knee Pit Touchdown Game'])
  ui.click('Connect past the legs')
  picker('ObjectiveVariation').props.onChange('Earn the lock with passing touches')
  assert.ok(ui.cards().some(game => game.title === 'Open Guard: Pass the Insides'))
  assert.ok(ui.cards().every(game => game.title !== 'Knee Pit Touchdown Game'))
  picker('PositionFilter').props.onChange('Supine open guard')
  ui.click("Wraslin'")
  ui.click('Browse all wrestling games')
  assert.equal(picker('PositionFilter').props.value, 'all')
  assert.equal(picker('ObjectiveVariation').props.value, 'all')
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

test('Guard separates scoring a post from using it to connect to the shoulders', () => {
  const ui = mount()
  const picker = (name: string) => ui.find(node => typeof node.type === 'function' && node.type.name === name)
  ui.click('Guard')
  ui.click('Force posts or put the passer down')
  picker('PositionFilter').props.onChange('Closed guard')
  picker('ObjectiveVariation').props.onChange('Score hand-to-mat posts')
  assert.ok(ui.cards().some(game => game.title === 'Closed Guard — Cause Three Postings'))
  assert.ok(ui.cards().every(game => game.title !== 'Closed Guard — Post to Underhook to Locked Hands'))
  ui.click('Connect to the shoulders')
  assert.equal(picker('PositionFilter').props.value, 'all')
  picker('PositionFilter').props.onChange('Closed guard')
  picker('ObjectiveVariation').props.onChange('Force a post, then lock hands under an elbow')
  assert.ok(ui.cards().some(game => game.title === 'Closed Guard — Post to Underhook to Locked Hands'))
  assert.ok(ui.cards().every(game => game.title !== 'Closed Guard — Cause Three Postings'))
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

test('search stays active in series view while only manual memberships enter the topic picker', () => {
  const ui = mount()
  ui.find(node => node.type === 'input' && node.props.placeholder === 'Title, position, rationale or source').props.onChange({ target: { value: 'false grip' } })
  ui.click('Series')
  const { matchingGames, searching } = ui.seriesBrowser().props
  assert.ok(searching)
  assert.ok(matchingGames.length > 0)
  assert.ok(matchingGames.every((game: Game) => game.progression && library.gameMatchesSearch(game, 'false grip')))
  ui.click('Subcategories')
  ui.click('Filters')
  const options = ui.all().filter(node => node.type === 'option').flatMap(node => node.children)
  assert.ok(options.every(value => typeof value !== 'string' || !value.startsWith('Series:')))
})
