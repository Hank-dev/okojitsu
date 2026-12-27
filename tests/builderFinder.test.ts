import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { withPositionNames } from '../src/positionNames.ts'
import ts from 'typescript'
import { ECO_SAVANT_RETIRED_SEED_GAMES, SEED_GAMES as LIBRARY_GAMES } from '../src/gameCatalogue.ts'
import { getSeriesStep } from '../src/seriesSteps.ts'
import { REMOVED_SERIES_GAMES } from '../src/data/coreSeedData.ts'
import { FULL_SEED_GAMES as SEED_GAMES } from './support/fullCatalogue.ts'
import * as library from '../src/library.ts'
import * as beginnerFriendly from '../src/beginnerFriendly.ts'
import { categoryForPlace, gameDetailSubcategories } from '../src/finderPlace.ts'
import * as gameFinder from '../src/finderIndex.ts'
import * as winType from '../src/winType.ts'
import * as sourceDocPresentation from '../src/sourceDocumentPresentation.ts'
import { CATEGORY_META, LEVEL_META, REVIEW_LABEL, type Game } from '../src/types.ts'

type Element = { type: unknown; props: Record<string, any>; children: any[] }

function transpileComponent(file: string, name: string) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
    .replace(/^import[\s\S]*?from ['"][^'"]+['"]\s*$/gm, '')
    .replace(`export default function ${name}`, `function ${name}`)
    .replace(`export function ${name}`, `function ${name}`)
    .replace(/^export type /gm, 'type ')
  return ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  }).outputText
}

function createHarness<P>(compiled: string, name: string, extraBindings: Record<string, unknown>, initialProps: P) {
  const state: any[] = []
  let cursor = 0
  let props = initialProps
  const bindings = {
    React: {
      createElement: (type: unknown, elementProps: any, ...children: any[]): Element => ({ type, props: elementProps ?? {}, children }),
      Fragment: Symbol.for('react.fragment'),
    },
    useState: (initial: any) => {
      const slot = cursor++
      if (!(slot in state)) state[slot] = typeof initial === 'function' ? initial() : initial
      return [state[slot], (next: any) => { state[slot] = typeof next === 'function' ? next(state[slot]) : next }]
    },
    useMemo: (fn: () => unknown) => fn(),
    useEffect: () => {},
    useRef: (initial: unknown) => {
      const slot = cursor++
      if (!(slot in state)) state[slot] = { current: initial }
      return state[slot]
    },
    window: { localStorage: { getItem: () => null, setItem: () => {} }, requestAnimationFrame: () => {} },
    ...winType,
    usePositionNames: () => 'ashi',
    withPositionNames,
    AshiNamesToggle: 'AshiNamesToggle',
    ...extraBindings,
  }
  const component = new Function(...Object.keys(bindings), `${compiled}\nreturn ${name}`)(...Object.values(bindings))
  const walk = (node: any): Element[] => Array.isArray(node)
    ? node.flatMap(walk)
    : node && typeof node === 'object' && 'children' in node
      ? [node, ...walk(node.children)]
      : []
  const all = () => { cursor = 0; return walk(component(props)) }
  const setProps = (next: Partial<P>) => { props = { ...props, ...next } }
  return { all, setProps }
}

const elementsIn = (node: any): Element[] => Array.isArray(node)
  ? node.flatMap(elementsIn)
  : node && typeof node === 'object' && 'children' in node
    ? [node, ...elementsIn(node.children)]
    : []
/** The subcategories shown under each other, and the links to them in the Econaut rail. */
const stack = (nodes: Element[]) => nodes.filter(node => node.props.className === 'finder-simple-section')
const railButtons = (nodes: Element[]) => nodes.filter(node => node.props.className === 'finder-side').flatMap(elementsIn).filter(node => node.type === 'button')

const textOf = (node: any): string => Array.isArray(node)
  ? node.map(textOf).join('')
  : node && typeof node === 'object' && 'children' in node
    ? textOf(node.children)
    : typeof node === 'string' || typeof node === 'number'
      ? String(node)
      : ''

const pickerCompiled = transpileComponent('GamePicker.tsx', 'GamePicker')
const singleViewCompiled = transpileComponent('GameFinder.tsx', 'GameFinder')
// The Econaut view from main is switched off in this library; these tests keep it working.
const finderCompiled = singleViewCompiled.replace('const SHOW_ECONAUT = false', 'const SHOW_ECONAUT = true')
const detailCompiled = transpileComponent('GameDetail.tsx', 'GameDetailInline')

test('Class Builder GamePicker renders the ecological finder directly without legacy Categories or Series views', () => {
  const added: Game[] = []
  const opened: Array<{ game: Game; family: unknown }> = []
  const savantGames = library.mergeSavantGames(SEED_GAMES, ECO_SAVANT_RETIRED_SEED_GAMES)
  const ui = createHarness(pickerCompiled, 'GamePicker', {
    ...library,
    LEVEL_META,
    GameFinder: 'GameFinder',
    buildFinderIndex: gameFinder.buildFinderIndex,
    buildSavantIndex: gameFinder.buildSavantIndex,
    buildSimplifiedIndex: gameFinder.buildSimplifiedIndex,
  }, {
    games: SEED_GAMES,
    savantGames,
    sessions: [],
    addedGameIds: new Set(['beginner-feet-off']),
    isAdmin: false,
    draftError: '',
    inert: false,
    onSelect: (game: Game, family?: unknown) => opened.push({ game, family }),
    onAdd: (game: Game) => added.push(game),
    onCreateGame: () => {},
  })

  const nodes = ui.all()
  const finder = nodes.find(node => node.type === 'GameFinder')
  assert.ok(finder, 'GamePicker renders GameFinder directly')
  assert.ok(!nodes.some(node => node.type === 'button' && (textOf(node) === 'Categories' || textOf(node) === 'Series')))
  assert.equal(finder.props.storageKey, 'okojitsu:builder-finder')
  assert.equal(finder.props.resultsId, 'builder-finder-results')
  assert.equal(finder.props.addedIds.has('beginner-feet-off'), true)
  assert.equal(finder.props.savantMatchingIds.size, SEED_GAMES.length + ECO_SAVANT_RETIRED_SEED_GAMES.length)
  const sample = SEED_GAMES[0]
  finder.props.onAdd(sample)
  assert.deepEqual(added.map(item => item.id), [sample.id])
  finder.props.onOpen(sample, { key: 'sample-family' })
  assert.equal(opened[0].game.id, sample.id)
  assert.deepEqual(opened[0].family, { key: 'sample-family' })

  // Searching narrows both Advanced and Eco Savant matching IDs; there are no difficulty or type filters.
  assert.ok(!nodes.some(node => node.type === 'select'), 'the builder picker has no filter dropdowns')
  const flat = (node: any): any[] => Array.isArray(node) ? node.flatMap(flat) : node && typeof node === 'object' && 'children' in node ? [node, ...flat(node.children)] : []
  const headerNodes = () => flat(ui.all().find(node => node.type === 'GameFinder')!.props.headerSearch)
  assert.ok(!headerNodes().some(node => node.type === 'input'), 'search is an icon until opened')
  headerNodes().find(node => node.type === 'button' && node.props['aria-label'] === 'Search games')!.props.onClick()
  const searchInput = headerNodes().find(node => node.type === 'input')!
  searchInput.props.onChange({ target: { value: 'guard' } })
  const narrowed = ui.all().find(node => node.type === 'GameFinder')!
  assert.ok(narrowed.props.matchingIds.size > 0 && narrowed.props.matchingIds.size < SEED_GAMES.length)
  assert.ok([...narrowed.props.matchingIds].every(id => narrowed.props.savantMatchingIds.has(id)))
})

test('GameFinder defaults to flat Simplified playbook and supports intuitive Econaut navigation with + Add / Added state', () => {
  const econautGames = library.mergeSavantGames(SEED_GAMES, ECO_SAVANT_RETIRED_SEED_GAMES)
  const index = gameFinder.buildFinderIndex(econautGames)
  const usageCounts = { 'corbe-london-stay-seated': 4 }
  const simplifiedIndex = gameFinder.buildSimplifiedIndex(SEED_GAMES, index, usageCounts, undefined, econautGames, index)
  const allIds = new Set(SEED_GAMES.map(item => item.id))
  const econautIds = new Set(econautGames.map(item => item.id))
  const added: Game[] = []
  const opened: Array<{ game: Game; family: gameFinder.FinderFamily }> = []

  const builderFinder = createHarness(finderCompiled, 'GameFinder', {
    ...gameFinder,
    LEVEL_META,
  }, {
    index,
    simplifiedIndex,
    savantGames: econautGames,
    matchingIds: allIds,
    savantMatchingIds: econautIds,
    searching: false,
    usageCounts,
    addedIds: new Set<string>(),
    onOpen: (game: Game, family: gameFinder.FinderFamily) => opened.push({ game, family }),
    onAdd: (game: Game) => added.push(game),
    storageKey: null,
  })

  // Defaults to Simplified mode, without a prominent Simplified | Econaut header toggle; Econaut is tucked into the quiet footer.
  const initialNodes = builderFinder.all()
  assert.ok(!initialNodes.some(node => node.props.className === 'finder-depth-switch'), 'omits prominent Simplified | Econaut header toggle')
  assert.ok(!initialNodes.some(node => node.props.className === 'finder-depth-guide'), 'omits mode comparison guide')
  assert.ok(initialNodes.some(node => node.type === 'button' && node.props.className === 'finder-depth-link' && textOf(node) === 'Full archive (Econaut)'))
  assert.ok(!initialNodes.some(node => node.type === 'button' && (textOf(node) === 'Advanced' || textOf(node) === 'Eco Savant')))

  // Pick Guarded in Simplified: goes straight to games/series (1 click, no overview, sidebar, or "+ N variants" buttons).
  builderFinder.all().find(node => node.type === 'button' && textOf(node).startsWith('Guarded'))!.props.onClick()
  assert.ok(builderFinder.all().some(node => node.props.className === 'finder-simple-results'))
  assert.ok(!builderFinder.all().some(node => node.props.className === 'finder-overview'))
  assert.ok(builderFinder.all().some(node => node.props.className === 'finder-series'), 'Simplified shows intact progressions')
  assert.ok(builderFinder.all().some(node => node.type === 'h4' && textOf(node) === 'Seated guard to wrestle-up'))
  assert.ok(!builderFinder.all().some(node => node.props.className === 'finder-variants-toggle'), 'Simplified omits + N variants buttons')

  assert.ok(!builderFinder.all().some(node => node.type === 'button' && textOf(node) === 'Rules'))
  assert.ok(!builderFinder.all().some(node => node.props.className === 'finder-used'))

  // Simplified has no alignment dropdown, and get-ups live under Turtle.
  assert.ok(!builderFinder.all().some(node => node.type === 'select' && node.props['aria-label'] === 'Alignment'))
  builderFinder.all().find(node => node.type === 'button' && textOf(node).startsWith('Pinning'))!.props.onClick()
  assert.ok(!builderFinder.all().some(node => node.type === 'select' && node.props['aria-label'] === 'Alignment'))
  assert.ok(!builderFinder.all().some(node => node.type === 'h3' && textOf(node) === 'Get-ups & pin escapes'))
  const turtleSection = simplifiedIndex.sections.get('pinning-finishing')!.find(section => section.id === 'pinning-turtle')!
  assert.ok(turtleSection.items.some(entry => entry.kind === 'series' && entry.id === 'just-stand-up-getup'))
  builderFinder.all().find(node => node.type === 'button' && textOf(node).startsWith('Guarded'))!.props.onClick()

  // The title of a series opens its overview.
  const openedSeries: string[] = []
  builderFinder.setProps({ onOpenSeries: (id: string) => openedSeries.push(id) })
  builderFinder.all().find(node => node.props.className === 'finder-series-open' && textOf(node) === 'Seated guard to wrestle-up')!.props.onClick({ currentTarget: null })
  assert.deepEqual(openedSeries, ['corbe-london-guard'])

  // Clicking a series step opens detail with the series family so ← Previous / Next → steps 1 → 2 → 3.
  const staySeated = SEED_GAMES.find(game => game.id === 'corbe-london-stay-seated')!
  const stepTitle = builderFinder.all().find(node => node.props.className === 'finder-step-open' && node.props['aria-label'] === staySeated.title)!
  stepTitle.props.onClick({ currentTarget: null })
  assert.equal(opened.length, 1)
  assert.equal(opened[0].game, staySeated)
  assert.ok(opened[0].family.key.startsWith('simplified-series|'))

  // Direct add button works in Simplified builder mode and then marks the game as added.
  const addBtn = builderFinder.all().find(node => node.type === 'button' && String(node.props.className ?? '').includes('finder-add-btn'))!
  assert.equal(addBtn.props['aria-label'].startsWith('Add '), true)
  assert.equal(addBtn.props.disabled, false)
  addBtn.props.onClick()
  assert.equal(added.length, 1)
  builderFinder.setProps({ addedIds: new Set([added[0].id]) })
  const markedBtn = builderFinder.all().find(node => node.type === 'button' && node.props['aria-label'] === `${added[0].title} is in this session`)!
  assert.equal(markedBtn.props.title, 'In this session')
  assert.equal(markedBtn.props.disabled, true)

  // Switch to Econaut via the quiet footer link: opens in the first subcategory, with rail, mobile picker and persistent alignment bar.
  builderFinder.all().find(node => node.type === 'button' && node.props.className === 'finder-depth-link' && textOf(node) === 'Full archive (Econaut)')!.props.onClick()
  const econautNodes = builderFinder.all()
  assert.ok(!econautNodes.some(node => node.props.className === 'finder-overview'), 'no list of subcategories to click through first')
  assert.deepEqual(railButtons(econautNodes).map(node => node.props['aria-pressed']), railButtons(econautNodes).map((_, at) => at === 0), 'the uppermost subcategory is the current one')
  assert.equal(stack(econautNodes).length, railButtons(econautNodes).length, 'every subcategory lies in the stack')
  assert.ok(econautNodes.some(node => node.props.className === 'finder-econaut-bar'), 'engagement-level alignment bar renders')
  assert.ok(econautNodes.some(node => node.props.className === 'finder-mobile-problem-bar'), 'mobile problem picker renders')

  // Selecting an engagement-level alignment narrows the stack and persists when one subcategory is shown alone.
  const closedGuardBtn = econautNodes.find(node => node.type === 'button' && textOf(node).startsWith('Closed guard'))!
  closedGuardBtn.props.onClick()
  assert.equal(builderFinder.all().find(node => node.type === 'button' && textOf(node).startsWith('Closed guard'))!.props['aria-pressed'], true)

  // The rail scrolls to a subcategory and keeps the others; its heading shows it alone.
  const narrowed = stack(builderFinder.all()).length
  railButtons(builderFinder.all())[1].props.onClick()
  assert.equal(railButtons(builderFinder.all())[1].props['aria-pressed'], true)
  assert.equal(stack(builderFinder.all()).length, narrowed, 'the rail does not filter')
  builderFinder.all().find(node => node.type === 'button' && node.props.title === 'Show only this subcategory')!.props.onClick()
  const problemNodes = builderFinder.all()
  assert.equal(stack(problemNodes).length, 0)
  assert.ok(problemNodes.some(node => node.props.className === 'finder-back'))
  assert.equal(problemNodes.find(node => node.type === 'button' && textOf(node).startsWith('Closed guard'))!.props['aria-pressed'], true, 'alignment persists in a single subcategory')

  // Clear alignment, open a multi-version family, and verify expanded other versions do not repeat the default pick.
  problemNodes.find(node => node.type === 'button' && textOf(node) === 'All alignments')!.props.onClick()
  const firstPickTitle = textOf(builderFinder.all().find(node => node.props.className === 'finder-pick-title'))
  const moreBtn = builderFinder.all().find(node => node.type === 'button' && node.props.className === 'finder-more')!
  assert.match(textOf(moreBtn), /^Show \d+ other version/)
  moreBtn.props.onClick()
  const firstFamilyOpenButtons = builderFinder.all().filter(node => node.props.className === 'finder-ladder-title')
  assert.ok(!firstFamilyOpenButtons.some(node => textOf(node) === firstPickTitle), 'expanded other versions do not repeat the default pick')
  assert.ok(!builderFinder.all().some(node => node.props.className === 'finder-ladder-note'), 'ladder rows omit descriptive notes under titles')

  // Switching to List view flattens all families into scannable rows with zero hidden versions.
  builderFinder.all().find(node => node.type === 'button' && textOf(node) === 'List')!.props.onClick()
  const listNodes = builderFinder.all()
  assert.ok(listNodes.some(node => node.props.className === 'finder-list-view'))
  assert.ok(!listNodes.some(node => node.props.className === 'finder-more'))

  // Collapsible Refine panel exposes Distinct only filter for the folded distinct-constraint variants.
  builderFinder.all().find(node => node.type === 'button' && textOf(node).startsWith('Refine'))!.props.onClick()
  const distinctFilterBtn = builderFinder.all().find(node => node.type === 'button' && textOf(node).startsWith('Distinct only'))!
  distinctFilterBtn.props.onClick()
  const distinctNodes = builderFinder.all()
  assert.ok(distinctNodes.some(node => String(node.props.className ?? '').includes('finder-tag-savant')), 'Distinct only shows distinct-constraint variants')
  // Collapsing Refine keeps an active chip visible.
  distinctNodes.find(node => node.type === 'button' && textOf(node).startsWith('Refine'))!.props.onClick()
  assert.ok(builderFinder.all().some(node => node.props.className === 'finder-active-chips'))

  // Choosing another subcategory in the mobile picker goes back to the stack.
  const mobileSelect = builderFinder.all().find(node => node.type === 'select' && node.props['aria-label'] === 'Problem')!
  mobileSelect.props.onChange({ target: { value: index.problems.get('guarded')!.at(-1)!.key } })
  assert.equal(stack(builderFinder.all()).length, railButtons(builderFinder.all()).length)
  assert.equal(railButtons(builderFinder.all()).at(-1)!.props['aria-pressed'], true)

  // Library mode (no onAdd) renders no add buttons.
  const libraryFinder = createHarness(finderCompiled, 'GameFinder', {
    ...gameFinder,
    LEVEL_META,
  }, {
    index,
    simplifiedIndex,
    matchingIds: allIds,
    savantMatchingIds: econautIds,
    searching: false,
    usageCounts: {},
    onOpen: () => {},
    storageKey: null,
  })
  libraryFinder.all().find(node => node.type === 'button' && textOf(node).startsWith('Guarded'))!.props.onClick()
  assert.ok(!libraryFinder.all().some(node => String(node.props.className ?? '').includes('finder-add-btn')))

  // Guarded keeps its Guard player | Passer split in the left focus rail + mobile focus bar, while Pinning, Legs and Whole Space omit side switchers.
  assert.ok(libraryFinder.all().some(node => node.props.className === 'finder-simple-rail'), 'Simplified engagement renders left focus rail')
  assert.ok(libraryFinder.all().some(node => node.props.className === 'finder-simple-mobile-bar'), 'Simplified engagement renders mobile/builder focus bar')
  assert.ok(libraryFinder.all().some(node => node.props.className === 'finder-simple-sides'), 'Guarded shows Guard player | Passer switch')
  for (const label of ['Pinning', 'Legs', 'Whole Space']) {
    libraryFinder.all().find(node => node.type === 'button' && textOf(node) === label)!.props.onClick()
    assert.ok(!libraryFinder.all().some(node => node.props.className === 'finder-simple-sides'), `${label} omits side switch in Simplified`)
  }
  libraryFinder.all().find(node => node.type === 'button' && textOf(node) === 'Standing')!.props.onClick()
  const standingNodes = libraryFinder.all()
  assert.ok(!standingNodes.some(node => node.props.className === 'finder-tab-home'), 'engagement tabs omit the ← All button')
  assert.ok(!standingNodes.some(node => node.props.className === 'finder-rail-all'), 'focus rail omits All standing button')
  assert.ok(!standingNodes.some(node => node.props.className === 'finder-rail-eyebrow'), 'focus rail omits Standing focus / Alignment eyebrows')
  assert.ok(!standingNodes.some(node => node.props.className === 'finder-side-count'), 'focus rail omits per-subcategory game counts')
  assert.ok(!standingNodes.some(node => node.props.className === 'finder-level'), 'finder cards omit BEG/INT/ADV/ALL level tags')
  const focusLinks = () => {
    const nav = libraryFinder.all().find(node => node.props.className === 'finder-section-links')!
    return elementsIn(nav.children).filter(node => node.type === 'button')
  }
  assert.deepEqual(focusLinks().map(node => node.props['aria-pressed']), focusLinks().map((_, at) => at === 0), 'a category starts in its uppermost subcategory')
  const sectionsBefore = stack(standingNodes).length
  focusLinks().find(node => textOf(node) === 'Clinch')!.props.onClick()
  assert.equal(textOf(focusLinks().find(node => node.props['aria-pressed'])), 'Clinch', 'Standing focus rail lists Clinch without count')
  assert.equal(stack(libraryFinder.all()).length, sectionsBefore, 'the rail scrolls to a subcategory and does not filter')
  libraryFinder.all().find(node => node.type === 'button' && node.props.className === 'finder-depth-link' && textOf(node) === 'Full archive (Econaut)')!.props.onClick()
  for (const label of ['Pinning', 'Legs']) {
    libraryFinder.all().find(node => node.type === 'button' && textOf(node) === label)!.props.onClick()
    assert.ok(stack(libraryFinder.all()).length > 1, `${label} opens on its stacked subcategories in Econaut`)
    assert.ok(libraryFinder.all().some(node => node.type === 'article'), `${label} shows games without another click`)
  }
  libraryFinder.all().find(node => node.type === 'button' && textOf(node) === 'Whole Space')!.props.onClick()
  const wholeSpaceNodes = libraryFinder.all()
  assert.equal(stack(wholeSpaceNodes).length, 2)
  assert.ok(wholeSpaceNodes.some(node => node.type === 'article'), 'Whole Space shows games without another click')
  libraryFinder.all().find(node => node.type === 'button' && node.props.className === 'finder-depth-link' && textOf(node) === '← Back to Simplified')!.props.onClick()

  // By common thread toggle is hidden in the finder UI (underlying thread index stays intact).
  assert.equal(libraryFinder.all().find(node => node.type === 'button' && textOf(node) === 'By common thread'), undefined)
})

test('the finder starts on the category cards and returns to the last category only within a browser session', () => {
  const index = gameFinder.buildFinderIndex(SEED_GAMES)
  const open = (kept: string | null, place: string | null) => createHarness(finderCompiled, 'GameFinder', {
    ...gameFinder,
    LEVEL_META,
    window: {
      localStorage: { getItem: () => kept, setItem: () => {} },
      sessionStorage: { getItem: () => place, setItem: () => {} },
      requestAnimationFrame: () => {},
    },
  }, {
    index, matchingIds: new Set(SEED_GAMES.map(g => g.id)), searching: false, usageCounts: {}, onOpen: () => {}, storageKey: 'okojitsu:test',
  }).all()
  const cards = (nodes: ReturnType<typeof open>) => nodes.filter(node => node.props.className === 'finder-position-card').length

  // A place left in long-term storage by an earlier visit is ignored.
  assert.equal(cards(open(JSON.stringify({ depth: 'simplified', position: 'standing' }), null)), 5)
  assert.equal(cards(open(null, JSON.stringify({ position: 'guarded', problem: null, simpleSide: null }))), 0)
})

test('Econaut search counts a game once across its distinct placements and migrates legacy saved depths', () => {
  const gameId = 'leglock-finish-or-backtake'
  const index = gameFinder.buildFinderIndex(SEED_GAMES)
  const ui = createHarness(finderCompiled, 'GameFinder', { ...gameFinder, LEVEL_META, REVIEW_LABEL }, {
    index, matchingIds: new Set([gameId]), searching: true, usageCounts: {}, onOpen: () => {}, storageKey: null,
  })
  ui.all().find(node => node.type === 'button' && node.props.className === 'finder-depth-link' && textOf(node) === 'Full archive (Econaut)')!.props.onClick()
  const results = ui.all()
  assert.equal(textOf(results.find(node => node.props.className === 'finder-summary')), '1 game matches the search.')
  assert.ok(results.filter(node => node.props.className === 'finder-hit').length > 1)

  // Legacy saved depth 'savant' or 'advanced' in localStorage migrates cleanly to Econaut.
  for (const legacyDepth of ['advanced', 'savant']) {
    const migrated = createHarness(finderCompiled, 'GameFinder', {
      ...gameFinder,
      LEVEL_META,
      window: {
        localStorage: {
          getItem: () => JSON.stringify({ depth: legacyDepth, mode: 'engagement', position: null, problem: null }),
          setItem: () => {},
        },
        requestAnimationFrame: () => {},
      },
    }, {
      index, matchingIds: new Set(SEED_GAMES.map(g => g.id)), searching: false, usageCounts: {}, onOpen: () => {}, storageKey: 'okojitsu:test',
    })
    assert.ok(migrated.all().some(node => node.type === 'button' && node.props.className === 'finder-econaut-exit'))
  }
})

test('BuilderPage wires added game state and version-ladder detail dialog for GamePicker', () => {
  const builderSource = readFileSync(new URL('../src/BuilderPage.tsx', import.meta.url), 'utf8')
  assert.match(builderSource, /addedGameIds=\{addedGameIds\}/)
  assert.match(builderSource, /familyNeighbours\(pickerDetail\.family, pickerGame\.id\)/)
  assert.match(builderSource, /Added to session/)
  assert.match(builderSource, /\+ Add to session/)
})

test('GameDetail omits the Mark as deletion candidate UI button', () => {
  const detailSource = readFileSync(new URL('../src/GameDetail.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(detailSource, /Mark as deletion candidate/)
  assert.doesNotMatch(detailSource, /onToggleDeletionCandidate/)
})

test('the finder has one view: no Econaut link, badge or saved Econaut depth', () => {
  const index = gameFinder.buildFinderIndex(SEED_GAMES)
  const simplifiedIndex = gameFinder.buildSimplifiedIndex(SEED_GAMES, index)
  const ids = new Set(SEED_GAMES.map(game => game.id))
  for (const searching of [false, true]) {
    const ui = createHarness(singleViewCompiled, 'GameFinder', {
      ...gameFinder,
      LEVEL_META,
      window: {
        localStorage: { getItem: () => JSON.stringify({ depth: 'econaut' }), setItem: () => {} },
        sessionStorage: { getItem: () => null, setItem: () => {} },
        requestAnimationFrame: () => {},
      },
    }, { index, simplifiedIndex, savantGames: SEED_GAMES, matchingIds: ids, savantMatchingIds: ids, searching, usageCounts: {}, onOpen: () => {}, storageKey: 'finder' })
    const nodes = ui.all()
    assert.ok(nodes.some(node => node.props.className === 'finder'))
    assert.ok(!nodes.some(node => /Econaut/.test(textOf(node))))
    if (searching) assert.equal(textOf(nodes.find(node => node.props.className === 'finder-summary')), `${SEED_GAMES.length} games match in Simplified.`)
  }
})

test('removed games show in their series, but never as a search hit', () => {
  const viewable = [...LIBRARY_GAMES, ...REMOVED_SERIES_GAMES]
  const index = gameFinder.buildFinderIndex(LIBRARY_GAMES)
  const simplifiedIndex = gameFinder.buildSimplifiedIndex(LIBRARY_GAMES, index, {}, undefined, LIBRARY_GAMES, index, viewable)
  const removed = REMOVED_SERIES_GAMES.find(game => game.id === 'outside-camping-line-holding')!
  const opened: Array<{ game: Game; family: any }> = []
  const search = (ids: string[]) => createHarness(singleViewCompiled, 'GameFinder', { ...gameFinder, LEVEL_META }, {
    index, simplifiedIndex, savantGames: LIBRARY_GAMES, matchingIds: new Set(ids), searching: true, usageCounts: {}, storageKey: null,
    onOpen: (game: Game, family: unknown) => opened.push({ game, family }),
  }).all()

  const whole = search(['outside-camping-knee-line', 'outside-camping-outside-knee'])
  assert.equal(textOf(whole.find(node => node.props.className === 'finder-summary')), '2 games match in Simplified.')
  whole.find(node => node.type === 'button' && node.props['aria-label'] === removed.title)!.props.onClick({ currentTarget: null })
  assert.equal(opened[0].game.id, removed.id)
  assert.deepEqual(opened[0].family.versions.map((version: { game: Game }) => version.game.id), ['outside-camping-knee-line', 'outside-camping-outside-knee', removed.id])

  assert.ok(!search(['outside-camping-knee-line']).some(node => node.props['aria-label'] === removed.title))
})

test('admins can promote Econaut (including distinct-constraint) games into Simplified and remove them back out', () => {
  const econautGames = library.mergeSavantGames(SEED_GAMES, ECO_SAVANT_RETIRED_SEED_GAMES)
  const index = gameFinder.buildFinderIndex(econautGames)
  const baseSimplified = gameFinder.buildSimplifiedIndex(SEED_GAMES, index, {}, undefined, econautGames, index)

  const uncurated = [...baseSimplified.sections.values()].flat().flatMap(section => section.items).find(item => item.key.includes('|more|'))
  const advPick = SEED_GAMES.find(game => uncurated?.kind === 'game' && game.id === uncurated.game.id)!
  const extraPick = econautGames.find(game => game.id === 'standard-jj-0225-back-to-back-standing-game')!
  assert.ok(advPick, 'found a game outside the curated sections')
  assert.ok(extraPick, 'found a distinct-constraint Econaut game')

  const promoted = new Set([advPick.id, extraPick.id])
  const promotedSimplified = gameFinder.buildSimplifiedIndex(SEED_GAMES, index, {}, promoted, econautGames, index)
  assert.equal(promotedSimplified.gameIds.has(advPick.id), true)
  assert.equal(promotedSimplified.gameIds.has(extraPick.id), true)
  assert.equal(promotedSimplified.promotedIds?.has(advPick.id), true)
  assert.equal(promotedSimplified.promotedIds?.has(extraPick.id), true)

  // Both promoted games appear in Simplified search results with unified From Econaut badge, without inline finder buttons.
  const ui = createHarness(finderCompiled, 'GameFinder', { ...gameFinder, LEVEL_META, REVIEW_LABEL }, {
    index,
    simplifiedIndex: promotedSimplified,
    savantGames: econautGames,
    matchingIds: new Set([advPick.id]),
    savantMatchingIds: new Set([advPick.id, extraPick.id]),
    searching: true,
    usageCounts: {},
    onOpen: () => {},
    storageKey: null,
  })
  const searchNodes = ui.all()
  assert.equal(textOf(searchNodes.find(node => node.props.className === 'finder-summary')), '2 games match in Simplified.')
  assert.equal(searchNodes.filter(node => node.type === 'span' && !node.props.className && textOf(node) === 'From Econaut').length, 2)
  assert.ok(!searchNodes.some(node => node.type === 'button' && String(node.props.className ?? '').includes('finder-simplify-btn')), 'Simplified finder cards omit inline Simplified toggle buttons')

  // A game from Eirik's collection carries the E tag instead, until an admin keeps or removes it.
  ui.setProps({ reviewIds: new Set([advPick.id]) })
  assert.equal(ui.all().filter(node => node.props.className === 'review-tag').length, 1)
  assert.equal(ui.all().filter(node => node.type === 'span' && !node.props.className && textOf(node) === 'From Econaut').length, 1)

  // In Econaut depth, browse rows omit inline + Simplified buttons; the toggle lives inside the opened game detail.
  ui.setProps({
    matchingIds: new Set(SEED_GAMES.map(game => game.id)),
    savantMatchingIds: new Set(econautGames.map(game => game.id)),
    searching: false,
  })
  ui.all().find(node => node.type === 'button' && node.props.className === 'finder-depth-link' && textOf(node) === 'Full archive (Econaut)')!.props.onClick()
  ui.all().find(node => node.type === 'button' && textOf(node).startsWith('Standing'))!.props.onClick()
  const econautNodes = ui.all()
  assert.ok(!econautNodes.some(node => node.type === 'button' && String(node.props.className ?? '').includes('finder-simplify-btn')), 'Econaut list rows omit inline + Simplified buttons')

  // Inside an opened game (GameDetailInline), admins see + Simplified / In Simplified × and can toggle it.
  let detailToggles = 0, lastToggle: boolean | null = null
  const detailUi = createHarness(detailCompiled, 'GameDetailInline', {
    OriginalGameText: 'OriginalGameText',
    REVIEW_LABEL,
    categoryForPlace,
    gameDetailSubcategories,
    ...beginnerFriendly,
    SEMINAR_RECORDINGS: new Map(),
    getSeriesStep,
    ...sourceDocPresentation,
    getCachedSeminarAppearances: () => new Map(),
    loadSeminarIndex: async () => ({ appearances: new Map() }),
  }, {
    game: extraPick,
    games: econautGames,
    categoryMeta: CATEGORY_META,
    onClose: () => {},
    seminarAppearances: [],
    inReview: false,
    simplifiedStatus: 'none' as 'none' | 'promoted' | 'review' | 'built-in',
    simplifiedPending: false,
    onToggleSimplified: (included: boolean) => { detailToggles++; lastToggle = included },
  })
  const promoteBtn = detailUi.all().find(node => node.type === 'button' && String(node.props.className ?? '').includes('detail-simplify-btn') && textOf(node) === '+ Simplified')!
  assert.ok(promoteBtn, 'GameDetailInline exposes + Simplified for admins')
  promoteBtn.props.onClick()
  assert.equal(detailToggles, 1)

  detailUi.setProps({ simplifiedStatus: 'promoted' })
  const removeBtn = detailUi.all().find(node => node.type === 'button' && node.props['aria-label'] === `Remove ${extraPick.title} from Simplified`)!
  assert.ok(removeBtn, 'GameDetailInline exposes remove toggle for promoted games')

  detailUi.setProps({ simplifiedStatus: 'built-in' })
  assert.ok(!detailUi.all().some(node => node.type === 'button' && String(node.props.className ?? '').includes('detail-simplify-btn')), 'GameDetailInline omits disabled In Simplified tag for built-in Simplified games')
  removeBtn.props.onClick()
  assert.equal(detailToggles, 2)
  assert.equal(lastToggle, false)

  detailUi.setProps({ inReview: true, simplifiedStatus: 'review' })
  const reviewBtn = (label: string) => detailUi.all().find(node => node.type === 'button' && textOf(node) === label)!
  reviewBtn('Keep').props.onClick()
  assert.equal(lastToggle, true)
  reviewBtn('Remove').props.onClick()
  assert.equal(lastToggle, false)
})
