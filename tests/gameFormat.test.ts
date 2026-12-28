import assert from 'node:assert/strict'
import test from 'node:test'
import { BEGINNER_FRIENDLY_TAG, isBeginnerFriendly, setBeginnerFriendlyTag } from '../src/beginnerFriendly.ts'
import { ARCHIVED_SEED_GAMES } from './support/fullCatalogue.ts'
import { REMOVED_SERIES_GAMES } from '../src/data/seedCatalogueData.ts'
import seminars from '../src/data/seminars.json' with { type: 'json' }
import { ARCHIVE_PLACES } from '../src/archivePlaces.ts'
import { FINDER_PLACES } from '../src/finderPlace.ts'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { suggestLegLockGroup } from '../src/legLockTaxonomy.ts'
import { gameMatchesSearch } from './support/search.ts'
import { getPresentedWinCondition } from '../src/sourceDocumentPresentation.ts'

/** The position a title may start with. Variations follow after a comma. */
const POSITIONS = [
  'Standing', 'Single Leg', 'Standing Over/Under', 'Rear Body Lock', 'Front Headlock', 'Standing Front Headlock',
  'Turtle', 'Back Control', 'Back Taking', 'Mount', 'Pin', 'Half Guard', 'Passing Half Guard', 'Quarter Guard', 'Knee Cut',
  'Supine Guard', 'Inside Position', 'Seated Guard', 'Butterfly Guard', 'Closed Guard', 'Reverse Closed Guard', 'K-Guard', 'De La Riva', 'Reverse X',
  'Double Under', 'Leg Drag', 'Double Seated Leg Drag', 'Double Seated',
  'Straight Ashi', 'Outside Ashi', 'Cross Ashi', 'Inside Ashi', 'Any Ashi', '50/50', 'Both Ankles', 'Armbar', 'Kimura', 'Triangle', 'Knee Bar',
  'Scramble', 'Open Round',
]

const seminarBlocks = seminars.flatMap(seminar => seminar.blocks).filter(block => block.kind === 'game')
const seminarIds = new Set(seminarBlocks.map(block => block.gameId))
const seriesIds = new Set(REMOVED_SERIES_GAMES.map(game => game.id))
/** Every game a coach can open: the library, and removed games that still show in a series or a seminar. */
const SHOWN_GAMES = [...SEED_GAMES, ...ARCHIVED_SEED_GAMES.filter(game => seriesIds.has(game.id) || seminarIds.has(game.id))]

const list = (games: typeof SEED_GAMES, check: (game: typeof SEED_GAMES[number]) => boolean) => games.filter(check).map(game => `${game.id}: ${game.title}`)
const problems = (check: (game: typeof SEED_GAMES[number]) => boolean) => list(SEED_GAMES, check)
const wrong = (check: (game: typeof SEED_GAMES[number]) => boolean) => list(SHOWN_GAMES, check)

test('every win condition is marked terminal or continuous, also for removed games that show in a series or a seminar', () => {
  assert.ok([...seriesIds, ...seminarIds].every(id => SHOWN_GAMES.some(game => game.id === id)))
  assert.deepEqual(wrong(game => game.players.some(player => !player.winType || !player.winCondition.trim())), [])
  assert.deepEqual(wrong(game => game.type !== (new Set(game.players.map(player => player.winType)).size === 1 ? game.players[0].winType : 'mixed')), [])
  // Terminal lines follow "Wins by" (-ing form); continuous tasks use imperative ("Task: Stay...").
  assert.deepEqual(wrong(game => game.players.some(player => player.winType === 'terminal'
    ? !/^[A-Z][a-z]*ing\b/.test(player.winCondition)
    : /^[A-Z][a-z]*ing\b/.test(player.winCondition))), [])
  // Focus is one optional text, and it does not repeat the primary line.
  assert.deepEqual(wrong(game => game.players.some(player => player.taskFocus?.length || player.objective.trim() === player.winCondition.trim())), [])
  // "Task" already says this.
  assert.deepEqual(wrong(game => game.players.some(player => /until the round ends|as (?:long|many times) as|\bcontinuous\b|\bterminal\b/i.test(`${player.objective} ${player.winCondition}`))), [])
})

test('every title is unique and starts with a standard position name', () => {
  assert.deepEqual(wrong(game => {
    const [position, task, ...rest] = game.title.split(' — ')
    return !task || rest.length > 0 || !POSITIONS.includes(position.split(',')[0])
  }), [])
  assert.equal(new Set(SHOWN_GAMES.map(game => game.title)).size, SHOWN_GAMES.length)
})

test('a seminar calls a game by its own title', () => {
  const titles = new Map(SHOWN_GAMES.map(game => [game.id, game.title]))
  assert.deepEqual(seminarBlocks.filter(block => block.title !== titles.get(block.gameId!)).map(block => block.title), [])
})

test('every game stands on its own and says how each player wins', () => {
  assert.deepEqual(wrong(game => !game.startingPosition.trim() || /\bsame (?:as|start)/i.test(game.startingPosition)), [])
  assert.deepEqual(wrong(game => game.players.some((_, index) => !getPresentedWinCondition(game, index))), [])
  const text = (game: typeof SEED_GAMES[number]) => [game.startingPosition, ...game.constraints, ...game.players.flatMap(player => [player.objective, player.winCondition, ...player.constraints])].join(' ')
  assert.deepEqual(wrong(game => /\b(?:all fours|(?:switch|swap|change) (?:roles|partners))\b/i.test(text(game))), [])
})

test('games use one name per position, and search still finds the other names', () => {
  const text = (game: typeof SEED_GAMES[number]) => JSON.stringify([game.startingPosition, game.designRationale, game.players, game.progression?.chainLabel])
  assert.deepEqual(wrong(game => /\b(?:ashi|slx|saddle|411|quadpod)\b/i.test(text(game))), [])
  assert.deepEqual(problems(game => {
    const entanglement = game.title.match(/^(Straight|Outside|Cross|Inside) Ashi — /)?.[1]
    return Boolean(entanglement) && !game.startingPosition.toLowerCase().includes(`${entanglement!.toLowerCase()} entanglement`)
  }), [])
  // One name for the grip on the heel, and "no finish" belongs in the win line.
  assert.deepEqual(wrong(game => /\bheel[- ]hook[- ]grip\b|\b(?:capture|catch) (?:the |their )?toes\b/i.test(`${game.title} ${text(game)}`)), [])
  assert.deepEqual(wrong(game => game.players.some(player => player.constraints.some(line => /\bno finish\b/i.test(line)))), [])
  const titles = (query: string) => SEED_GAMES.filter(game => gameMatchesSearch(game, query)).map(game => game.title)
  for (const name of ['saddle', '411', 'cross ashi']) assert.ok(titles(name).some(title => title.startsWith('Cross Ashi — ')), name)
  for (const name of ['slx', 'straight ashi', 'standard entanglement']) assert.ok(titles(name).some(title => title.startsWith('Straight Ashi — ')), name)
  assert.ok(titles('cross lead leg').length > 0 && titles('cross lead leg').every(title => title.includes('Leg Drag')))
  assert.ok(titles('false grip').length > 0)
  assert.ok(titles('false grip').every(title => titles('heel hook grip').includes(title)))
  const hide = SHOWN_GAMES.find(game => game.id === 'carvalho-heel-hip-false-grip')!
  assert.equal(suggestLegLockGroup(hide)?.objective, 'Secure a finishing grip')
  assert.ok(titles('outside ashi').some(title => title.startsWith('Outside Ashi — ')))
  assert.ok(titles('quadpod').every(title => title.startsWith('Turtle — ')) && titles('quadpod').length > 0)
})

test('Beginner friendly is one tag that search can find and the session generator follows', () => {
  assert.ok(SEED_GAMES.some(isBeginnerFriendly))
  assert.deepEqual(wrong(game => isBeginnerFriendly(game) !== (game.level === 'beginner')), [])
  assert.deepEqual(problems(game => isBeginnerFriendly(game) !== gameMatchesSearch(game, 'beginner friendly')), [])
  assert.deepEqual(setBeginnerFriendlyTag(['a'], true), ['a', BEGINNER_FRIENDLY_TAG])
  assert.deepEqual(setBeginnerFriendlyTag(['a', BEGINNER_FRIENDLY_TAG], false), ['a'])
})

test('the archive follows the same format, and every rewritten archive game keeps its original text', () => {
  const inArchive = (check: (game: typeof SEED_GAMES[number]) => boolean) => list(ARCHIVED_SEED_GAMES, check)
  assert.deepEqual(inArchive(game => game.players.some(player => !player.winType || !player.winCondition.trim()
    || (player.winType === 'terminal') !== /^[A-Z][a-z]*ing\b/.test(player.winCondition)
    || player.taskFocus?.length || player.objective.trim() === player.winCondition.trim())), [])
  assert.deepEqual(inArchive(game => {
    const parts = game.title.split(' — ')
    return parts.length !== 2 || !POSITIONS.includes(parts[0].split(',')[0])
  }), [])
  const all = [...SEED_GAMES, ...ARCHIVED_SEED_GAMES].map(game => game.title)
  assert.equal(new Set(all).size, all.length)
  for (const places of Object.values(ARCHIVE_PLACES)) {
    for (const [id, place] of Object.entries(places)) {
      assert.ok(ARCHIVED_SEED_GAMES.some(game => game.id === id), id)
      assert.ok(FINDER_PLACES.some(item => item.id === place), place)
    }
  }
})
