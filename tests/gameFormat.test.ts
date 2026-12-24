import assert from 'node:assert/strict'
import test from 'node:test'
import { BEGINNER_FRIENDLY_TAG, isBeginnerFriendly, setBeginnerFriendlyTag } from '../src/beginnerFriendly.ts'
import { SEED_GAMES } from '../src/gameCatalogue.ts'
import { gameMatchesSearch } from '../src/library.ts'
import { getPresentedWinCondition } from '../src/sourceDocumentPresentation.ts'

/** The position a title may start with. Variations follow after a comma. */
const POSITIONS = [
  'Standing', 'Single Leg', 'Standing Over/Under', 'Rear Body Lock', 'Front Headlock', 'Standing Front Headlock',
  'Turtle', 'Back Control', 'Back Taking', 'Mount', 'Pin', 'Half Guard', 'Quarter Guard', 'Knee Cut',
  'Supine Guard', 'Inside Position', 'Seated Guard', 'Butterfly Guard', 'Closed Guard', 'K-Guard', 'De La Riva',
  'Double Under', 'Leg Drag', 'Double Seated Leg Drag', 'Double Seated',
  'Straight Ashi', 'Outside Ashi', 'Cross Ashi', 'Inside Ashi', '50/50', 'Armbar', 'Kimura', 'Triangle',
]

const problems = (check: (game: typeof SEED_GAMES[number]) => boolean) => SEED_GAMES.filter(check).map(game => `${game.id}: ${game.title}`)

test('every library title is unique and starts with a standard position name', () => {
  assert.deepEqual(problems(game => {
    const [position, task, ...rest] = game.title.split(' — ')
    return !task || rest.length > 0 || !POSITIONS.includes(position.split(',')[0])
  }), [])
  assert.equal(new Set(SEED_GAMES.map(game => game.title)).size, SEED_GAMES.length)
})

test('every library game stands on its own and says how each player wins', () => {
  assert.deepEqual(problems(game => !game.startingPosition.trim() || /\bsame (?:as|start)/i.test(game.startingPosition)), [])
  assert.deepEqual(problems(game => game.players.some((_, index) => !getPresentedWinCondition(game, index))), [])
  const text = (game: typeof SEED_GAMES[number]) => [game.startingPosition, ...game.constraints, ...game.players.flatMap(player => [player.objective, player.winCondition, ...player.constraints])].join(' ')
  assert.deepEqual(problems(game => /\b(?:all fours|(?:switch|swap|change) (?:roles|partners))\b/i.test(text(game))), [])
})

test('games use one name per position, and search still finds the other names', () => {
  const text = (game: typeof SEED_GAMES[number]) => JSON.stringify([game.startingPosition, game.designRationale, game.players, game.progression?.chainLabel])
  assert.deepEqual(problems(game => /\b(?:ashi|slx|saddle|411|quadpod)\b/i.test(text(game))), [])
  assert.deepEqual(problems(game => {
    const entanglement = game.title.match(/^(Straight|Outside|Cross|Inside) Ashi — /)?.[1]
    return Boolean(entanglement) && !game.startingPosition.toLowerCase().includes(`${entanglement!.toLowerCase()} entanglement`)
  }), [])
  const titles = (query: string) => SEED_GAMES.filter(game => gameMatchesSearch(game, query)).map(game => game.title)
  for (const name of ['saddle', '411', 'cross ashi']) assert.ok(titles(name).some(title => title.startsWith('Cross Ashi — ')), name)
  for (const name of ['slx', 'straight ashi', 'standard entanglement']) assert.ok(titles(name).some(title => title.startsWith('Straight Ashi — ')), name)
  assert.ok(titles('outside ashi').some(title => title.startsWith('Outside Ashi — ')))
  assert.ok(titles('quadpod').every(title => title.startsWith('Turtle — ')) && titles('quadpod').length > 0)
})

test('Beginner friendly is one tag that search can find and the session generator follows', () => {
  assert.ok(SEED_GAMES.some(isBeginnerFriendly))
  assert.deepEqual(problems(game => isBeginnerFriendly(game) !== (game.level === 'beginner')), [])
  assert.deepEqual(problems(game => isBeginnerFriendly(game) !== gameMatchesSearch(game, 'beginner friendly')), [])
  assert.deepEqual(setBeginnerFriendlyTag(['a'], true), ['a', BEGINNER_FRIENDLY_TAG])
  assert.deepEqual(setBeginnerFriendlyTag(['a', BEGINNER_FRIENDLY_TAG], false), ['a'])
})
