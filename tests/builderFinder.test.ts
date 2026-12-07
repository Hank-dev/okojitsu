import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import * as library from '../src/library.ts'
import * as series from '../src/gameSeries.ts'
import * as wrestlingBrowse from '../src/wrestlingBrowse.ts'
import * as pinning from '../src/pinningObjectives.ts'
import * as legLocks from '../src/legLockTaxonomy.ts'
import * as sourceDoc from '../src/sourceDocumentPresentation.ts'
import * as controls from '../src/BrowseControls.tsx'
import * as browseFilters from '../src/browseFilters.ts'
import * as gameFinder from '../src/gameFinder.ts'
import { CATEGORY_META, LEVEL_META, type Game } from '../src/types.ts'

type Element = { type: unknown; props: Record<string, any>; children: any[] }

function transpileComponent(file: string, name: string) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
    .replace(/^import[\s\S]*?from ['"][^'"]+['"]\s*$/gm, '')
    .replace(`export default function ${name}`, `function ${name}`)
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

test('Class Builder GamePicker opens on Ecological finder and switches cleanly to Categories and Series', () => {
  const added: Game[] = []
  const opened: Array<{ game: Game; family: unknown }> = []
  const categories = Object.entries(CATEGORY_META)
  const ui = createHarness(pickerCompiled, 'GamePicker', {
    ...library, ...series, ...wrestlingBrowse, ...pinning, ...legLocks, ...sourceDoc, ...controls, ...browseFilters,
    LEVEL_META,
    GameFinder: 'GameFinder',
    GameSeriesBrowser: 'GameSeriesBrowser',
    buildFinderIndex: gameFinder.buildFinderIndex,
    buildSimplifiedIndex: gameFinder.buildSimplifiedIndex,
  }, {
    games: SEED_GAMES,
    sessions: [],
    categoryMeta: CATEGORY_META,
    categories,
    addedGameIds: new Set(['beginner-feet-off']),
    isAdmin: false,
    draftError: '',
    inert: false,
    onSelect: (game: Game, family?: unknown) => opened.push({ game, family }),
    onAdd: (game: Game) => added.push(game),
    onCreateGame: () => {},
  })

  const finder = ui.all().find(node => node.type === 'GameFinder')
  assert.ok(finder, 'GamePicker opens on Ecological finder')
  assert.equal(finder.props.storageKey, 'okojitsu:builder-finder')
  assert.equal(finder.props.resultsId, 'builder-finder-results')
  assert.equal(finder.props.addedIds.has('beginner-feet-off'), true)
  const sample = SEED_GAMES[0]
  finder.props.onAdd(sample)
  assert.deepEqual(added.map(item => item.id), [sample.id])
  finder.props.onOpen(sample, { key: 'sample-family' })
  assert.equal(opened[0].game.id, sample.id)
  assert.deepEqual(opened[0].family, { key: 'sample-family' })

  // Switching to Categories shows the category selector and game list, then back to Position & problem.
  const categoriesBtn = ui.all().find(node => node.type === 'button' && textOf(node) === 'Categories')!
  categoriesBtn.props.onClick()
  assert.ok(!ui.all().some(node => node.type === 'GameFinder'))
  assert.ok(ui.all().some(node => node.props.className === 'builder-games-list'))
  const addedBtn = ui.all().find(node => node.type === 'button' && node.props['aria-label']?.includes('is in this session'))
  assert.ok(addedBtn?.props.disabled)

  const seriesBtn = ui.all().find(node => node.type === 'button' && textOf(node) === 'Series')!
  seriesBtn.props.onClick()
  const browser = ui.all().find(node => node.type === 'GameSeriesBrowser')!
  browser.props.onSelectSeries('corbe-singapore-short-offense')
  assert.ok(ui.all().find(node => node.type === 'GameSeriesBrowser')?.props.matchingGames.every((game: Game) => game.progression?.chain === 'corbe-singapore-short-offense'))

  const finderBtn = ui.all().find(node => node.type === 'button' && textOf(node) === 'Ecological finder')!
  finderBtn.props.onClick()
  assert.ok(ui.all().some(node => node.type === 'GameFinder'))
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
