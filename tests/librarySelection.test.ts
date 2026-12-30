import assert from 'node:assert/strict'
import test from 'node:test'
import seminarsData from '../src/data/seminars.json' with { type: 'json' }
import { ARCHIVED_SEED_GAMES } from './support/fullCatalogue.ts'
import { REMOVED_SERIES_GAMES } from '../src/data/seedCatalogueData.ts'
import { SIMPLIFIED_SECTIONS } from '../src/finderCuration.ts'
import { buildFinderIndex, buildSimplifiedIndex } from '../src/finderIndex.ts'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { getSeriesStep } from '../src/seriesSteps.ts'
import { embedArchivedGames, resolveSessionGame } from '../src/sessionGameVariations.ts'
import { generateSession } from '../src/sessionGenerator.ts'
import { isSessionGame } from '../src/sharedSessions.ts'

const library = new Map(SEED_GAMES.map(game => [game.id, game]))
const archived = new Map(ARCHIVED_SEED_GAMES.map(game => [game.id, game]))

test('the library has only the hand-picked games from the large Standard JJ import, and the Querétaro Day 2 games', () => {
  assert.deepEqual([...library.keys()].flatMap(id => id.match(/^standard-jj-(\d{4})/)?.[1] ?? []).sort(), [
    '0253', '0369', '0390', '0392', '0470', '0482', '0486', '0548', '0580', '0613',
    '0621', '0671', '0677', '0728', '0756', '0757', '0758', '0807', '0831', '0832',
  ])
  assert.equal([...library.keys()].filter(id => id.startsWith('sjj-queretaro-day2-')).length, 9)
  assert.ok(![...archived.keys()].some(id => library.has(id)))
})

test('the finder shows exactly the selected games', () => {
  const index = buildFinderIndex(SEED_GAMES)
  const shown = new Set(index.families.flatMap(family => family.versions.map(version => version.game.id)))
  assert.deepEqual([...shown].sort(), [...library.keys()].sort())
  const simplified = buildSimplifiedIndex(SEED_GAMES)
  const listed = [...simplified.sections.values()].flat().flatMap(section => section.items)
    .flatMap(item => item.kind === 'series' ? item.steps.map(step => step.game.id) : [item.game.id])
  assert.deepEqual([...new Set(listed)].sort(), [...library.keys()].sort())
})

test('the subcategories hold every library game, and series games also stand where they belong on their own', () => {
  const simplified = buildSimplifiedIndex(SEED_GAMES)
  const sections = [...simplified.sections.values()].flat()
  assert.deepEqual(sections.map(section => section.label), [
    'Hand Fighting', 'Clinch', 'Single Leg & Takedowns', 'Getting Behind',
    'Supine Guard', 'Outside Guards', 'Seated & Butterfly Guard', 'Half Guard', 'Closed Guard',
    'Open the Guard & Clear the Feet', 'Pass to the Hips or Shoulders', 'Under-the-Legs Passing', 'Passing Half Guard',
    'Turtle', 'Back Taking & Back Control', 'Pins & Mount', 'Upper Body Submissions',
    'Entering', 'Holding & Switching', 'Leg Drag & Coming Up', 'Grips & Finishes',
    'Across Positions',
  ])
  for (const { label, items } of sections) {
    // No game shows twice in the same subcategory.
    const ids = items.flatMap(item => item.kind === 'series' ? item.steps.map(step => step.game.id) : [item.game.id])
    assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], label)
  }
  // Nothing is left to the fallback rules.
  const curated = new Set(SIMPLIFIED_SECTIONS.flatMap(section => section.items.flatMap(item => item.kind === 'series' ? item.stepIds : [item.gameId])))
  assert.deepEqual([...library.keys()].filter(id => !curated.has(id)), [])
  const listedIn = (id: string) => sections.filter(section => section.items.some(item => item.kind === 'series' ? item.steps.some(step => step.game.id === id) : item.game.id === id)).map(section => section.label)
  assert.deepEqual(listedIn('triangle-threat-lock'), ['Closed Guard', 'Upper Body Submissions'])
  assert.deepEqual(listedIn('standard-jj-0831-unlock-breaking-position-direct-finish'), ['Closed Guard', 'Upper Body Submissions'])
  assert.deepEqual(listedIn('corbe-cebu-back-even-scramble'), ['Turtle', 'Across Positions'])
  assert.deepEqual(listedIn('just-stand-up-chest-no-hands'), ['Turtle', 'Pins & Mount'])
  assert.deepEqual(listedIn('corbe-london-stand-to-neutral'), ['Supine Guard', 'Seated & Butterfly Guard'])
  assert.deepEqual(listedIn('corbe-cebu-youth-guard-stay-connected'), ['Supine Guard'])
  assert.deepEqual(listedIn('corbe-vietnam-lock-hands-before-stand-or-entangle'), ['Pass to the Hips or Shoulders'])
  assert.deepEqual(listedIn('corbe-vietnam-half-guard-flat-shoulders-pass'), ['Passing Half Guard'])
  assert.deepEqual(listedIn('dlr-vs-standing'), ['Outside Guards'])
  assert.deepEqual(listedIn('diego-pato-inside-vs-standing'), ['Supine Guard'])
  assert.deepEqual(listedIn('standard-jj-0486-reverse-x-hip-collection-game'), ['Supine Guard'])
  for (const id of ['10p-submitting-under-elbows', 'mount-under-elbow-submission', 'armbar-full-process-mount']) {
    assert.deepEqual(listedIn(id), ['Pins & Mount', 'Upper Body Submissions'], id)
  }
})

test('the game window counts the same steps as the series in the library', () => {
  const viewable = [...SEED_GAMES, ...REMOVED_SERIES_GAMES]
  const simplified = buildSimplifiedIndex(SEED_GAMES, {}, viewable)
  const listed = new Set<string>()
  for (const item of [...simplified.sections.values()].flat().flatMap(section => section.items)) {
    if (item.kind !== 'series' || item.steps.length < 2) continue
    for (const [i, { game }] of item.steps.entries()) {
      listed.add(game.id)
      const { label, step, total, previous, next } = getSeriesStep(game, viewable)!
      assert.deepEqual([label, step, total, previous?.id, next?.id], [item.label, i + 1, item.steps.length, item.steps[i - 1]?.game.id, item.steps[i + 1]?.game.id], game.id)
    }
  }
  // A series the library does not show as one still counts by the numbers stored on its games.
  const butterfly = viewable.filter(game => game.progression?.chain === 'seated-upper-body')
  assert.ok(butterfly.length > 1 && butterfly.every(game => !listed.has(game.id)))
  for (const game of butterfly) assert.equal(getSeriesStep(game, viewable)!.step, game.progression!.step)
  assert.equal(getSeriesStep({ ...SEED_GAMES[0], id: 'custom-alone', progression: null }, viewable), null)
  // A game taken out of a series the library shows is not a step, even if the game still says so.
  assert.equal(getSeriesStep(library.get('diego-pato-inside-vs-standing')!, viewable), null)
})

test('a series still shows its removed games, but they are not library games', () => {
  const viewable = [...SEED_GAMES, ...REMOVED_SERIES_GAMES]
  const simplified = buildSimplifiedIndex(SEED_GAMES, {}, viewable)
  const series = [...simplified.sections.values()].flat().flatMap(section => section.items).flatMap(item => item.kind === 'series' ? [item] : [])
  for (const { label, steps } of series) {
    assert.ok(steps.some(step => !step.removed), label)
    for (const [i, step] of steps.entries()) {
      assert.equal(Boolean(step.removed), !library.has(step.game.id), step.game.id)
      assert.equal(step.stepNumber, i + 1, step.game.id)
    }
  }
  const camping = series.find(item => item.id === 'outside-camping')!
  assert.deepEqual(camping.steps.map(step => [step.game.id, Boolean(step.removed)]), [
    ['outside-camping-knee-line', false], ['outside-camping-outside-knee', false], ['outside-camping-line-holding', true],
  ])
  assert.deepEqual([...simplified.gameIds].sort(), [...library.keys()].sort())
  // Previous and next in game details also open, whether or not that game is in the library.
  const viewableIds = new Set(viewable.map(game => game.id))
  for (const game of SEED_GAMES) for (const id of [game.progression?.prevId, game.progression?.nextId]) assert.ok(!id || viewableIds.has(id), `${game.id} → ${id}`)
})

test('the generator fills a class from the selected games alone', () => {
  for (let seed = 0; seed < 10; seed++) {
    const { games } = generateSession(SEED_GAMES, { duration: 60, level: 'all-levels', focus: 'balanced', seed })
    assert.ok(games.length >= 3, String(seed))
    assert.ok(games.every(slot => library.has(slot.gameId)))
  }
})

test('seminar games outside the library still resolve, and carry their own copy into a class', () => {
  const ids = seminarsData.flatMap(seminar => seminar.blocks.flatMap(block => 'gameId' in block && block.gameId ? [block.gameId] : []))
  assert.deepEqual(ids.filter(id => !library.has(id) && !archived.has(id)), [])
  const outside = ids.find(id => !library.has(id))!
  const slots = embedArchivedGames([{ gameId: outside, duration: 8 }, { gameId: SEED_GAMES[0].id, duration: 8 }], archived)
  assert.ok(slots.every(isSessionGame))
  assert.equal(resolveSessionGame(slots[0], library)?.title, archived.get(outside)!.title)
  assert.equal(slots[1].variation, undefined)
})

test('a saved Seated Handfight slot resolves to the game, which is still in this library', () => {
  assert.equal(resolveSessionGame({ gameId: 'seated-handfight', duration: 8 }, library)?.id, 'seated-handfight')
})
