import assert from 'node:assert/strict'
import test from 'node:test'
import { DISTINCT_CONSTRAINTS } from '../src/finderCuration.ts'
import * as finderIndex from '../src/finderIndex.ts'
import { SEED_GAMES as LIBRARY_GAMES } from '../src/gameCatalogue.ts'
import { splitGroup } from '../src/gameGroups.ts'
import { REMOVED_SERIES_GAMES } from '../src/data/seedCatalogueData.ts'
import * as library from '../src/library.ts'
import type { Game } from '../src/types.ts'
import { withPositionNames } from '../src/positionNames.ts'
import * as winType from '../src/winType.ts'
import { FULL_SEED_GAMES as SEED_GAMES } from './support/fullCatalogue.ts'
import { elementsIn, renderComponent, textOf } from './support/renderComponent.ts'

const { buildSimplifiedIndex } = finderIndex
type Opened = { game: Game; family: finderIndex.FinderFamily }
const idsOf = (games: readonly Game[]) => new Set(games.map(game => game.id))

function renderFinder(props: Record<string, unknown> = {}, bindings: Record<string, unknown> = {}) {
  const opened: Opened[] = []
  const finder = renderComponent('GameFinder', { ...finderIndex, ...winType, splitGroup, usePositionNames: () => 'ashi', withPositionNames, ...bindings }, {
    simplifiedIndex: buildSimplifiedIndex(SEED_GAMES),
    matchingIds: idsOf(SEED_GAMES),
    searching: false,
    onOpen: (game: Game, family: finderIndex.FinderFamily) => opened.push({ game, family }),
    onOpenSeries: () => {},
    ...props,
  })
  const sections = () => finder.all().filter(element => element.props.className === 'finder-simple-section')
  const railButtons = () => elementsIn(finder.find(element => element.props.className === 'finder-section-links').children).filter(element => element.type === 'button')
  return { ...finder, opened, sections, railButtons }
}

test('the Class Builder picker shows the finder, and its search narrows the games', () => {
  const added: string[] = []
  const opened: Opened[] = []
  const picker = renderComponent('GamePicker', { ...library, buildSimplifiedIndex, GameFinder: 'GameFinder', GameSearch: 'GameSearch' }, {
    games: SEED_GAMES,
    viewableGames: SEED_GAMES,
    sessions: [],
    addedGameIds: new Set(['beginner-feet-off']),
    isAdmin: false,
    draftError: '',
    inert: false,
    onSelect: (game: Game, family: finderIndex.FinderFamily) => opened.push({ game, family }),
    onAdd: (game: Game) => added.push(game.id),
  })
  const finder = () => picker.find(element => element.type === 'GameFinder').props
  assert.equal(finder().storageKey, 'okojitsu:builder-finder')
  assert.equal(finder().resultsId, 'builder-finder-results')
  assert.ok(finder().addedIds.has('beginner-feet-off'))
  assert.equal(finder().matchingIds.size, SEED_GAMES.length)
  assert.equal(finder().searching, false)
  assert.ok(!picker.has('atlas-create'), 'only admins can create a game')
  assert.ok(!picker.all().some(element => element.type === 'select'), 'no filter dropdowns')

  finder().onAdd(SEED_GAMES[0])
  finder().onOpen(SEED_GAMES[0], { key: 'family' })
  assert.deepEqual(added, [SEED_GAMES[0].id])
  assert.deepEqual(opened, [{ game: SEED_GAMES[0], family: { key: 'family' } }])

  picker.find(element => element.type === 'GameSearch').props.onQuery('guard')
  assert.equal(finder().searching, true)
  assert.ok(finder().matchingIds.size > 0 && finder().matchingIds.size < SEED_GAMES.length)
})

test('a category goes straight to its games and series, which can be opened and added', () => {
  const added: Game[] = []
  const openedSeries: string[] = []
  const ui = renderFinder({ onAdd: (game: Game) => added.push(game), addedIds: new Set(), onOpenSeries: (id: string) => openedSeries.push(id) })
  assert.ok(!ui.all().some(element => /Econaut/.test(textOf(element))), 'the finder has one view')
  ui.button('Guarded').props.onClick()
  assert.ok(ui.has('finder-simple-results') && ui.has('finder-series'))

  ui.button('Seated guard to wrestle-up').props.onClick({ currentTarget: null })
  assert.deepEqual(openedSeries, ['corbe-london-guard'])

  // A step opens with its series, so Previous and Next follow the steps.
  const staySeated = SEED_GAMES.find(game => game.id === 'corbe-london-stay-seated')!
  ui.button(staySeated.title).props.onClick({ currentTarget: null })
  assert.equal(ui.opened[0].game, staySeated)
  assert.equal(finderIndex.getFamilySeriesId(ui.opened[0].family), 'corbe-london-guard')

  const addButton = ui.find(element => element.props.className === 'finder-add-btn' && !element.props.disabled)
  assert.match(addButton.props['aria-label'], /^Add /)
  addButton.props.onClick()
  ui.setProps({ addedIds: new Set([added[0].id]) })
  const marked = ui.button(`${added[0].title} is in this session`)
  assert.deepEqual([marked.props.title, marked.props.disabled], ['In this session', true])

  // Get-ups live under Turtle.
  const turtle = buildSimplifiedIndex(SEED_GAMES).sections.get('pinning-finishing')!.find(section => section.id === 'pinning-turtle')!
  assert.ok(turtle.items.some(entry => entry.kind === 'series' && entry.id === 'just-stand-up-getup'))
})

test('the library finder has no add buttons, only Guarded has two sides, and the rail scrolls without filtering', () => {
  const ui = renderFinder()
  ui.button('Guarded').props.onClick()
  assert.ok(!ui.has('finder-add-btn'))
  assert.ok(ui.has('finder-simple-rail') && ui.has('finder-simple-mobile-bar'))
  assert.ok(ui.has('finder-simple-sides'), 'Guard player | Passer')
  for (const label of ['Pinning', 'Legs', 'Whole Space', 'Standing']) {
    ui.button(label).props.onClick()
    assert.ok(!ui.has('finder-simple-sides'), label)
  }

  // Nothing but names: no counts, level tags, or buttons for "all".
  for (const className of ['finder-tab-home', 'finder-rail-all', 'finder-rail-eyebrow', 'finder-side-count', 'finder-level', 'finder-used']) assert.ok(!ui.has(className), className)

  assert.deepEqual(ui.railButtons().map(button => button.props['aria-pressed']), ui.railButtons().map((_, at) => at === 0), 'a category starts in its uppermost subcategory')
  const before = ui.sections().length
  assert.equal(before, ui.railButtons().length)
  ui.railButtons().find(button => textOf(button) === 'Clinch')!.props.onClick()
  assert.equal(textOf(ui.railButtons().find(button => button.props['aria-pressed'])), 'Clinch')
  assert.equal(ui.sections().length, before)
})

test('the finder starts on the category cards and returns to the last category only within a browser session', () => {
  const cards = (place: string | null) => renderFinder({}, {
    window: { requestAnimationFrame: () => {}, sessionStorage: { getItem: () => place, setItem: () => {} } },
  }).all().filter(element => element.props.className === 'finder-position-card').length
  assert.equal(cards(null), 5)
  assert.equal(cards('not json'), 5)
  assert.equal(cards(JSON.stringify({ position: 'gone', side: null })), 5)
  assert.equal(cards(JSON.stringify({ position: 'guarded', side: 'top' })), 0)
  assert.equal(cards(JSON.stringify({ position: 'guarded', problem: null, simpleSide: null })), 0, 'saved by an earlier version')
})

test('the games about finishing a single leg share one card, which opens to them; search shows them directly', () => {
  const finishes = LIBRARY_GAMES.filter(game => ['standard-jj-0671-', 'standard-jj-0677-', 'standard-jj-0482-'].some(prefix => game.id.startsWith(prefix)))
  const base = finishes[0]
  const own = { ...base, id: 'custom-own-finish', title: 'Single Leg — Run the Pipe', progression: null }
  const holding = { ...own, id: 'custom-holding', title: 'Single Leg — Hold On', players: base.players.map((player, at) => at ? player : { ...player, winType: 'continuous' as const }) }
  const games = [...LIBRARY_GAMES, own, holding]
  const ui = renderFinder({ simplifiedIndex: buildSimplifiedIndex(games), matchingIds: idsOf(games), onAdd: () => {}, addedIds: new Set() })
  const shows = (title: string) => ui.all().some(element => element.type === 'button' && element.props['aria-label'] === title)
  const grouped = [...finishes, own]
  assert.equal(grouped.length, 4)

  ui.button('Standing').props.onClick()
  assert.ok(grouped.every(game => !shows(game.title)), 'closed at first')
  assert.ok(shows(holding.title), 'holding on is not finishing')
  assert.ok(shows('Standing — Two-on-One to Single Leg'), 'getting to the leg is not finishing')

  const toggle = () => ui.button('Finish the Single Leg').props
  assert.equal(toggle()['aria-expanded'], false)
  toggle().onClick()
  assert.equal(toggle()['aria-expanded'], true)
  assert.ok(grouped.every(game => shows(game.title) && shows(`Add ${game.title}`)))
  toggle().onClick()
  assert.ok(grouped.every(game => !shows(game.title)))

  ui.setProps({ searching: true })
  assert.ok(!ui.has('finder-group') && grouped.every(game => shows(game.title)))
  ui.setProps({ searching: false, matchingIds: new Set([own.id]) })
  assert.ok(!ui.has('finder-group') && shows(own.title), 'one game needs no card around it')
})

test('removed games show in their series, but never as a search hit', () => {
  const removed = REMOVED_SERIES_GAMES.find(game => game.id === 'outside-camping-line-holding')!
  const simplifiedIndex = buildSimplifiedIndex(LIBRARY_GAMES, {}, [...LIBRARY_GAMES, ...REMOVED_SERIES_GAMES])
  const search = (...ids: string[]) => renderFinder({ simplifiedIndex, matchingIds: new Set(ids), searching: true })

  const whole = search('outside-camping-knee-line', 'outside-camping-outside-knee')
  assert.equal(textOf(whole.find(element => element.props.className === 'finder-summary')), '2 games match in the library.')
  whole.button(removed.title).props.onClick({ currentTarget: null })
  assert.equal(whole.opened[0].game.id, removed.id)
  assert.deepEqual(whole.opened[0].family.versions.map(version => version.game.id), ['outside-camping-knee-line', 'outside-camping-outside-knee', removed.id])

  const part = search('outside-camping-knee-line')
  assert.equal(textOf(part.find(element => element.props.className === 'finder-summary')), '1 game matches in the library.')
  assert.ok(!part.all().some(element => element.props['aria-label'] === removed.title))
})

test('an opened game steps through its series, says what sets it apart, and can be added to a class', () => {
  const byId = new Map(SEED_GAMES.map(game => [game.id, game]))
  const steps = ['corbe-london-stay-seated', 'corbe-london-guard-to-knees'].flatMap(id => byId.get(id) ?? [])
  const section = buildSimplifiedIndex(SEED_GAMES).sections.get('guarded')!.find(item => item.items.some(entry => entry.kind === 'series' && entry.id === 'corbe-london-guard'))!
  const series = section.items.find(entry => entry.kind === 'series' && entry.id === 'corbe-london-guard')
  assert.ok(series?.kind === 'series' && steps.length > 0)
  const family = finderIndex.simplifiedSeriesAsFamily(series, section)
  const opened: string[] = []
  const openedSeries: string[] = []
  const dialog = renderComponent('FinderGameDialog', { ...finderIndex, DISTINCT_CONSTRAINTS, GameDetailDialog: 'GameDetailDialog', GameDetailInline: 'GameDetailInline' }, {
    game: series.steps[0].game,
    family: family as finderIndex.FinderFamily | null,
    games: SEED_GAMES,
    action: null as unknown,
    onOpen: (id: string) => opened.push(id),
    onOpenSeries: (id: string) => openedSeries.push(id),
    onClose: () => {},
  })
  assert.equal(dialog.button('← Previous').props.disabled, true)
  dialog.button('Next →').props.onClick()
  assert.deepEqual(opened, [series.steps[1].game.id])
  dialog.button(series.label).props.onClick()
  assert.deepEqual(openedSeries, ['corbe-london-guard'])
  assert.ok(!dialog.has('finder-savant-banner'))

  const noted = byId.get('leglock-supine-entry-vs-standing')!
  dialog.setProps({ game: noted, family: null })
  assert.equal(textOf(dialog.find(element => element.props.className === 'finder-savant-banner-copy')), DISTINCT_CONSTRAINTS[noted.id])
  assert.ok(!dialog.has('finder-dialog-ladder'))
  dialog.setProps({ action: 'Add' })
  assert.ok(dialog.has('finder-dialog-ladder'), 'the Class Builder can add a game that stands alone')
})
