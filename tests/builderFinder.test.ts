import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import { ECO_SAVANT_RETIRED_SEED_GAMES, SEED_GAMES } from '../src/gameCatalogue.ts'
import * as library from '../src/library.ts'
import * as gameFinder from '../src/gameFinder.ts'
import { gameDetailSubcategories } from '../src/gameObjectives.ts'
import * as sourceDocPresentation from '../src/sourceDocumentPresentation.ts'
import { CATEGORY_META, LEVEL_META, type Game } from '../src/types.ts'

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
    window: { localStorage: { getItem: () => null, setItem: () => {} }, requestAnimationFrame: () => {} },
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

const textOf = (node: any): string => Array.isArray(node)
  ? node.map(textOf).join('')
  : node && typeof node === 'object' && 'children' in node
    ? textOf(node.children)
    : typeof node === 'string' || typeof node === 'number'
      ? String(node)
      : ''

const pickerCompiled = transpileComponent('GamePicker.tsx', 'GamePicker')
const finderCompiled = transpileComponent('GameFinder.tsx', 'GameFinder')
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
  assert.ok(finder.props.savantMatchingIds.size > finder.props.matchingIds.size)
  const sample = SEED_GAMES[0]
  finder.props.onAdd(sample)
  assert.deepEqual(added.map(item => item.id), [sample.id])
  finder.props.onOpen(sample, { key: 'sample-family' })
  assert.equal(opened[0].game.id, sample.id)
  assert.deepEqual(opened[0].family, { key: 'sample-family' })

  // Filtering by difficulty narrows both Advanced and Eco Savant matching IDs.
  const difficultySelect = nodes.find(node => node.type === 'select' && node.props['aria-label'] === 'Difficulty')!
  difficultySelect.props.onChange({ target: { value: 'beginner' } })
  const narrowed = ui.all().find(node => node.type === 'GameFinder')!
  assert.ok(narrowed.props.matchingIds.size > 0 && narrowed.props.matchingIds.size < SEED_GAMES.length)
  assert.ok(narrowed.props.savantMatchingIds.size > narrowed.props.matchingIds.size)
})

test('GameFinder defaults to flat Simplified playbook and supports switching to Advanced with + Add / Added state', () => {
  const index = gameFinder.buildFinderIndex(SEED_GAMES)
  const usageCounts = { 'corbe-london-stay-seated': 4 }
  const simplifiedIndex = gameFinder.buildSimplifiedIndex(SEED_GAMES, index, usageCounts)
  const allIds = new Set(SEED_GAMES.map(item => item.id))
  const added: Game[] = []
  const opened: Array<{ game: Game; family: gameFinder.FinderFamily }> = []

  const builderFinder = createHarness(finderCompiled, 'GameFinder', {
    ...gameFinder,
    LEVEL_META,
  }, {
    index,
    simplifiedIndex,
    matchingIds: allIds,
    searching: false,
    usageCounts,
    addedIds: new Set<string>(),
    onOpen: (game: Game, family: gameFinder.FinderFamily) => opened.push({ game, family }),
    onAdd: (game: Game) => added.push(game),
    storageKey: null,
  })

  // Defaults to Simplified mode.
  const simpleDepthBtn = builderFinder.all().find(node => node.type === 'button' && textOf(node) === 'Simplified')!
  assert.equal(simpleDepthBtn.props['aria-pressed'], true)

  // Pick Guarded in Simplified: goes straight to games/series (1 click, no overview, sidebar, or "+ N variants" buttons).
  builderFinder.all().find(node => node.type === 'button' && textOf(node).startsWith('Guarded'))!.props.onClick()
  assert.ok(builderFinder.all().some(node => node.props.className === 'finder-simple-results'))
  assert.ok(!builderFinder.all().some(node => node.props.className === 'finder-overview'))
  assert.ok(builderFinder.all().some(node => node.props.className === 'finder-series'), 'Simplified shows intact progressions')
  assert.ok(builderFinder.all().some(node => node.type === 'h4' && textOf(node) === 'Seated guard to wrestle-up'))
  assert.ok(!builderFinder.all().some(node => node.props.className === 'finder-variants-toggle'), 'Simplified omits + N variants buttons')

  assert.ok(!builderFinder.all().some(node => node.type === 'button' && textOf(node) === 'Rules'))
  assert.ok(!builderFinder.all().some(node => node.props.className === 'finder-used'))

  // Clicking a series step opens detail with the series family so ← Previous / Next → steps 1 → 2 → 3.
  const staySeated = SEED_GAMES.find(game => game.id === 'corbe-london-stay-seated')!
  const stepTitle = builderFinder.all().find(node => node.props.className === 'finder-step-open' && node.props['aria-label'] === staySeated.title)!
  stepTitle.props.onClick({ currentTarget: null })
  assert.equal(opened.length, 1)
  assert.equal(opened[0].game, staySeated)
  assert.ok(opened[0].family.key.startsWith('simplified-series|'))

  // Direct + Add button works in Simplified builder mode and switches to Added.
  const addBtn = builderFinder.all().find(node => node.type === 'button' && String(node.props.className ?? '').includes('finder-add-btn'))!
  assert.equal(textOf(addBtn), '+ Add')
  assert.equal(addBtn.props.disabled, false)
  addBtn.props.onClick()
  assert.equal(added.length, 1)
  builderFinder.setProps({ addedIds: new Set([added[0].id]) })
  const markedBtn = builderFinder.all().find(node => node.type === 'button' && node.props['aria-label'] === `${added[0].title} is in this session`)!
  assert.equal(textOf(markedBtn), 'Added')
  assert.equal(markedBtn.props.disabled, true)

  // Switch to Advanced: shows problem overview, then sidebar problem switcher + family cards.
  builderFinder.all().find(node => node.type === 'button' && textOf(node) === 'Advanced')!.props.onClick()
  assert.ok(builderFinder.all().some(node => node.props.className === 'finder-overview'))
  assert.ok(!builderFinder.all().some(node => node.props.className === 'finder-problems'), 'overview does not duplicate the problem list in a sidebar')
  builderFinder.all().find(node => node.type === 'button' && node.props.className === 'finder-overview-row')!.props.onClick()
  assert.ok(builderFinder.all().some(node => node.props.className === 'finder-problems'))
  assert.ok(!builderFinder.all().some(node => node.props.className === 'finder-overview'))

  // Expanding "other versions" in Advanced lists only the other versions without repeating the featured pick.
  const firstPickTitle = textOf(builderFinder.all().find(node => node.props.className === 'finder-pick-title'))
  const moreBtn = builderFinder.all().find(node => node.type === 'button' && node.props.className === 'finder-more')!
  assert.match(textOf(moreBtn), /^Show other versions/)
  moreBtn.props.onClick()
  const firstFamilyOpenButtons = builderFinder.all().filter(node => node.props.className === 'finder-ladder-title')
  assert.ok(!firstFamilyOpenButtons.some(node => textOf(node) === firstPickTitle), 'expanded other versions do not repeat the default pick')

  // Library mode (no onAdd) renders no add buttons.
  const libraryFinder = createHarness(finderCompiled, 'GameFinder', {
    ...gameFinder,
    LEVEL_META,
  }, {
    index,
    simplifiedIndex,
    matchingIds: allIds,
    searching: false,
    usageCounts: {},
    onOpen: () => {},
    storageKey: null,
  })
  libraryFinder.all().find(node => node.type === 'button' && textOf(node).startsWith('Guarded'))!.props.onClick()
  assert.ok(!libraryFinder.all().some(node => String(node.props.className ?? '').includes('finder-add-btn')))

  // Switching to By common thread renders all 6 threads in Simplified and opens grouped by engagement.
  libraryFinder.all().find(node => node.type === 'button' && textOf(node) === 'By common thread')!.props.onClick()
  const threadBtn = libraryFinder.all().find(node => node.type === 'button' && textOf(node).startsWith('Segmentation'))!
  assert.ok(threadBtn, 'Common thread cards render')
  threadBtn.props.onClick()
  assert.ok(libraryFinder.all().some(node => node.props.className === 'finder-thread-group'))

  // Eco Savant depth switches cleanly, shows distinct extras directly without a pool toggle, and supports + Add.
  const savantGames = library.mergeSavantGames(SEED_GAMES, ECO_SAVANT_RETIRED_SEED_GAMES)
  const savantIndex = gameFinder.buildSavantIndex(savantGames)
  const savantIds = new Set(savantGames.map(item => item.id))
  const savantAdded: Game[] = []
  const savantFinder = createHarness(finderCompiled, 'GameFinder', {
    ...gameFinder,
    LEVEL_META,
  }, {
    index,
    simplifiedIndex,
    savantIndex,
    matchingIds: allIds,
    savantMatchingIds: savantIds,
    searching: false,
    usageCounts: {},
    addedIds: new Set<string>(),
    onOpen: () => {},
    onAdd: (game: Game) => savantAdded.push(game),
    storageKey: null,
  })
  savantFinder.all().find(node => node.type === 'button' && textOf(node) === 'Eco Savant')!.props.onClick()
  assert.ok(savantFinder.all().some(node => node.props.className === 'finder-savant-bar'))
  assert.equal(savantFinder.all().some(node => node.type === 'button' && textOf(node).startsWith('Distinct extras only')), false)
  savantFinder.all().find(node => node.type === 'button' && textOf(node).startsWith('Standing'))!.props.onClick()
  savantFinder.all().find(node => node.type === 'button' && node.props.className === 'finder-overview-row')!.props.onClick()
  const savantNodes = savantFinder.all()
  assert.ok(
    savantNodes.some(node => node.props.className === 'finder-savant-callout' || String(node.props.className ?? '').includes('finder-tag-savant')),
    'Eco Savant renders distinct-constraint callouts or Savant badges',
  )
  const savantAddBtn = savantNodes.find(node => node.type === 'button' && String(node.props.className ?? '').includes('finder-add-btn'))!
  savantAddBtn.props.onClick()
  assert.equal(savantAdded.length, 1)
  assert.equal(gameFinder.isSavantExtra(savantAdded[0].id), true)
})

test('Advanced search counts a game once across its distinct placements', () => {
  const gameId = 'standard-jj-0486-reverse-x-hip-collection-game'
  const index = gameFinder.buildFinderIndex(SEED_GAMES)
  const ui = createHarness(finderCompiled, 'GameFinder', { ...gameFinder, LEVEL_META }, {
    index, matchingIds: new Set([gameId]), searching: true, usageCounts: {}, onOpen: () => {}, storageKey: null,
  })
  ui.all().find(node => node.type === 'button' && textOf(node) === 'Advanced')!.props.onClick()
  const results = ui.all()
  assert.equal(textOf(results.find(node => node.props.className === 'finder-summary')), '1 game matches the search.')
  assert.ok(results.filter(node => node.props.className === 'finder-hit').length > 1)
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

test('admins can promote Advanced and retired Eco Savant games into Simplified and remove them back out', () => {
  const savantGames = library.mergeSavantGames(SEED_GAMES, ECO_SAVANT_RETIRED_SEED_GAMES)
  const index = gameFinder.buildFinderIndex(SEED_GAMES)
  const savantIndex = gameFinder.buildSavantIndex(savantGames)
  const baseSimplified = gameFinder.buildSimplifiedIndex(SEED_GAMES, index, {}, undefined, savantGames, savantIndex)

  const advPick = SEED_GAMES.find(game => !baseSimplified.gameIds.has(game.id) && index.families.some(f => f.versions.some(v => v.game.id === game.id)))!
  const retiredSavantPick = ECO_SAVANT_RETIRED_SEED_GAMES.find(game => game.id === 'standard-jj-0225-back-to-back-standing-game')!
  assert.ok(advPick, 'found an Advanced-only game')
  assert.ok(retiredSavantPick, 'found a retired Eco Savant game')

  const promoted = new Set([advPick.id, retiredSavantPick.id])
  const promotedSimplified = gameFinder.buildSimplifiedIndex(SEED_GAMES, index, {}, promoted, savantGames, savantIndex)
  assert.equal(promotedSimplified.gameIds.has(advPick.id), true)
  assert.equal(promotedSimplified.gameIds.has(retiredSavantPick.id), true)
  assert.equal(promotedSimplified.promotedIds?.has(advPick.id), true)
  assert.equal(promotedSimplified.promotedIds?.has(retiredSavantPick.id), true)

  // Both promoted games appear in Simplified search results (including the retired Savant game), without inline finder buttons.
  const ui = createHarness(finderCompiled, 'GameFinder', { ...gameFinder, LEVEL_META }, {
    index,
    simplifiedIndex: promotedSimplified,
    savantIndex,
    matchingIds: new Set([advPick.id]),
    savantMatchingIds: new Set([advPick.id, retiredSavantPick.id]),
    searching: true,
    usageCounts: {},
    onOpen: () => {},
    storageKey: null,
  })
  const searchNodes = ui.all()
  assert.equal(textOf(searchNodes.find(node => node.props.className === 'finder-summary')), '2 games match in Simplified.')
  assert.ok(searchNodes.some(node => node.type === 'span' && textOf(node) === 'From Eco Savant'))
  assert.ok(searchNodes.some(node => node.type === 'span' && textOf(node) === 'From Advanced'))
  assert.ok(!searchNodes.some(node => node.type === 'button' && String(node.props.className ?? '').includes('finder-simplify-btn')), 'Simplified finder cards omit inline Simplified toggle buttons')

  // In Eco Savant depth, browse rows omit inline + Simplified buttons; the toggle lives inside the opened game detail.
  ui.setProps({
    matchingIds: new Set(SEED_GAMES.map(game => game.id)),
    savantMatchingIds: new Set(savantGames.map(game => game.id)),
    searching: false,
  })
  ui.all().find(node => node.type === 'button' && textOf(node) === 'Eco Savant')!.props.onClick()
  ui.all().find(node => node.type === 'button' && textOf(node).startsWith('Standing'))!.props.onClick()
  ui.all().find(node => node.type === 'button' && node.props.className === 'finder-overview-row')!.props.onClick()
  const savantNodes = ui.all()
  assert.ok(!savantNodes.some(node => node.type === 'button' && String(node.props.className ?? '').includes('finder-simplify-btn')), 'Eco Savant list rows omit inline + Simplified buttons')

  // Inside an opened game (GameDetailInline), admins see + Simplified / In Simplified × and can toggle it.
  let detailToggles = 0
  const detailUi = createHarness(detailCompiled, 'GameDetailInline', {
    LEVEL_META,
    SEMINAR_RECORDINGS: new Map(),
    gameDetailSubcategories,
    ...sourceDocPresentation,
    getCachedSeminarAppearances: () => new Map(),
    loadSeminarIndex: async () => ({ appearances: new Map() }),
  }, {
    game: retiredSavantPick,
    games: savantGames,
    categoryMeta: CATEGORY_META,
    onClose: () => {},
    seminarAppearances: [],
    simplifiedStatus: 'none' as 'none' | 'promoted' | 'built-in',
    simplifiedPending: false,
    onToggleSimplified: () => { detailToggles++ },
  })
  const promoteBtn = detailUi.all().find(node => node.type === 'button' && String(node.props.className ?? '').includes('detail-simplify-btn') && textOf(node) === '+ Simplified')!
  assert.ok(promoteBtn, 'GameDetailInline exposes + Simplified for admins')
  promoteBtn.props.onClick()
  assert.equal(detailToggles, 1)

  detailUi.setProps({ simplifiedStatus: 'promoted' })
  const removeBtn = detailUi.all().find(node => node.type === 'button' && node.props['aria-label'] === `Remove ${retiredSavantPick.title} from Simplified`)!
  assert.ok(removeBtn, 'GameDetailInline exposes remove toggle for promoted games')
  removeBtn.props.onClick()
  assert.equal(detailToggles, 2)
})
