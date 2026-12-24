import assert from 'node:assert/strict'
import test from 'node:test'
import formerTitles from '../src/data/formerGameTitles.json' with { type: 'json' }
import originalTexts from '../src/data/originalGameTexts.json' with { type: 'json' }
import { SIMPLIFIED_SECTIONS } from '../src/finderCuration.ts'
import { ECO_SAVANT_RETIRED_SEED_GAMES, SEED_GAMES } from '../src/gameCatalogue.ts'
import { gameMatchesSearch } from '../src/library.ts'
import { getPresentedWinCondition } from '../src/sourceDocumentPresentation.ts'

/** The position a title may start with (docs/game-format.md). Variations follow after a comma. */
const POSITIONS = [
  'Standing', 'Single Leg', 'Standing Over/Under', 'Rear Body Lock', 'Front Headlock', 'Standing Front Headlock',
  'Turtle', 'Back Control', 'Back Taking', 'Mount', 'Pin', 'Half Guard', 'Quarter Guard', 'Knee Cut',
  'Supine Guard', 'Inside Position', 'Seated Guard', 'Butterfly Guard', 'Closed Guard', 'K-Guard', 'De La Riva',
  'Double Under', 'Leg Drag', 'Double Seated Leg Drag', 'Double Seated', 'Reverse X',
  'Straight Ashi', 'Outside Ashi', 'Cross Ashi', 'Inside Ashi', '50/50', 'Leg Entanglement',
  'Armbar', 'Kimura', 'Triangle', 'Open Round',
]

/** The source has no win here, but the coaches chose the win Eirik wrote. */
const CHOSEN_WINS = new Set(['pj-hand-fighting-inside-position', 'tournament-pinning'])

type SeedGame = typeof SEED_GAMES[number]
const defaultIds = new Set<string>(SIMPLIFIED_SECTIONS.flatMap(section => section.items.flatMap(item => item.kind === 'series' ? [...item.stepIds] : [item.gameId])))
/** Default games, plus the rewritten games from Eirik's collection. */
const ALL_GAMES = [...SEED_GAMES, ...ECO_SAVANT_RETIRED_SEED_GAMES]
const defaultGames = ALL_GAMES.filter(game => defaultIds.has(game.id) || Object.hasOwn(originalTexts, game.id))
const problems = (check: (game: SeedGame) => boolean) => defaultGames.filter(check).map(game => `${game.id}: ${game.title}`)

test('every default title is unique and starts with a standard position name', () => {
  assert.ok(defaultGames.length > 0)
  assert.deepEqual(problems(game => {
    const [position, task, ...rest] = game.title.split(' — ')
    return !task || rest.length > 0 || !POSITIONS.includes(position.split(',')[0])
  }), [])
  const titles = ALL_GAMES.map(game => game.title)
  assert.deepEqual(problems(game => titles.filter(title => title === game.title).length > 1), [])
})

test('every default game stands on its own, and only players who can win get a win line', () => {
  assert.deepEqual(problems(game => !game.startingPosition.trim() || /\bsame (?:as|start)/i.test(game.startingPosition)), [])
  const wins = (game: SeedGame) => game.players.map((_, index) => getPresentedWinCondition(game, index))
  assert.deepEqual(problems(game => game.players.some(player => !player.objective.trim()) || wins(game).some(win => win && !/^[A-Z][a-z]+ing\b/.test(win))), [])
  assert.deepEqual(problems(game => wins(game).some(win => /until the round ends|as (?:long|many times) as you can/i.test(win))), [])
  const originals = originalTexts as Record<string, { players: { win?: string }[] }>
  assert.deepEqual(problems(game => !CHOSEN_WINS.has(game.id) && originals[game.id].players.length === game.players.length
    && originals[game.id].players.some((player, index) => /\bno (?:terminal )?win/i.test(player.win ?? '') && wins(game)[index])), [])
  const text = (game: SeedGame) => [game.startingPosition, ...game.constraints, ...game.players.flatMap(player => [player.objective, player.winCondition, ...player.constraints])].join(' ')
  assert.deepEqual(problems(game => /\b(?:all fours|(?:switch|swap|change) (?:roles|partners))\b/i.test(text(game))), [])
})

test('default games use one name per position, and search still finds the other names', () => {
  const text = (game: SeedGame) => JSON.stringify([game.startingPosition, game.designRationale, game.constraints, game.players])
  assert.deepEqual(problems(game => /\b(?:ashi|slx|saddle|411|quadpod)\b/i.test(text(game))), [])
  assert.deepEqual(problems(game => {
    const entanglement = game.title.match(/^(Straight|Outside|Cross|Inside) Ashi — /)?.[1]
    return Boolean(entanglement) && !game.startingPosition.toLowerCase().includes(`${entanglement!.toLowerCase()} entanglement`)
  }), [])
  const titles = (query: string) => defaultGames.filter(game => gameMatchesSearch(game, query)).map(game => game.title)
  for (const name of ['saddle', '411', 'cross ashi']) assert.ok(titles(name).some(title => title.startsWith('Cross Ashi — ')), name)
  for (const name of ['slx', 'straight ashi', 'standard entanglement']) assert.ok(titles(name).some(title => title.startsWith('Straight Ashi — ')), name)
  assert.ok(titles('outside ashi').some(title => title.startsWith('Outside Ashi — ')))
  assert.ok(titles('all fours').some(title => title.startsWith('Turtle — ')))
})

test('every rewritten game keeps its original text, and its former title still finds it', () => {
  const originals = originalTexts as Record<string, { title: string; start: string; players: unknown[] }>
  const former = formerTitles as Record<string, string>
  assert.deepEqual(Object.keys(former).sort(), Object.keys(originals).sort())
  for (const [id, title] of Object.entries(former)) {
    assert.equal(originals[id].title, title)
    assert.ok(originals[id].start && originals[id].players.length, id)
  }
  assert.deepEqual(problems(game => !originals[game.id] || !gameMatchesSearch(game, former[game.id])), [])
})
