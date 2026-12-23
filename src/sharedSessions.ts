import type { SessionGame, SessionPlan } from './types'
import { isGame } from './sharedGames'

const SESSION_GAME_KEYS: ReadonlySet<string> = new Set([
  'gameId', 'duration', 'kind', 'title', 'text', 'notes', 'variation', 'snapshot', 'parallelWithPrevious',
])
const SESSION_PLAN_KEYS: ReadonlySet<string> = new Set([
  'ownerId', 'ownerName', 'id', 'title', 'date', 'duration', 'level', 'focus', 'games', 'notes',
])

const MAX_SHORT_TEXT = 300
const MAX_LONG_TEXT = 10_000
const MAX_SESSION_GAMES = 100

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: ReadonlySet<string>): boolean {
  return Object.keys(value).every(key => allowed.has(key))
}

function isNonEmptyString(value: unknown, maxLength = MAX_SHORT_TEXT): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength
}

function isBoundedString(value: unknown, maxLength = MAX_LONG_TEXT): value is string {
  return typeof value === 'string' && value.length <= maxLength
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1440
}

export function isSessionGame(value: unknown): value is SessionGame {
  if (!isRecord(value) || !hasOnlyKeys(value, SESSION_GAME_KEYS)) return false

  if (value.kind === 'technique') {
    return isNonEmptyString(value.gameId)
      && isNonNegativeNumber(value.duration)
      && isBoundedString(value.title, MAX_SHORT_TEXT)
      && isBoundedString(value.text)
      && value.notes === undefined
      && value.variation === undefined
      && value.snapshot === undefined
      && value.parallelWithPrevious === undefined
  }
  if (value.kind !== undefined || value.title !== undefined || value.text !== undefined) return false

  return (
    isNonEmptyString(value.gameId) &&
    isNonNegativeNumber(value.duration) &&
    (value.parallelWithPrevious === undefined || value.parallelWithPrevious === true) &&
    (value.notes === undefined || isBoundedString(value.notes)) &&
    (value.variation === undefined || (isGame(value.variation) && value.variation.id !== value.gameId && value.variation.progression === null)) &&
    (value.snapshot === undefined || (isGame(value.snapshot) && value.snapshot.id !== value.gameId && value.snapshot.progression === null))
  )
}

export function hasValidParallelGames(games: SessionGame[]) {
  return games.every((game, index) => {
    if (!game.parallelWithPrevious) return true
    const previous = games[index - 1]
    return previous && previous.kind !== 'technique' && !previous.parallelWithPrevious && previous.gameId !== game.gameId
  })
}

export function isSessionPlan(value: unknown): value is SessionPlan {
  if (!isRecord(value) || !hasOnlyKeys(value, SESSION_PLAN_KEYS) || !Array.isArray(value.games)) return false

  return (
    (value.ownerId === undefined || value.ownerId === null || isBoundedString(value.ownerId, MAX_SHORT_TEXT)) &&
    (value.ownerName === undefined || value.ownerName === null || isBoundedString(value.ownerName, MAX_SHORT_TEXT)) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.title) &&
    isNonEmptyString(value.date, 64) &&
    isNonNegativeNumber(value.duration) &&
    isNonEmptyString(value.level, 64) &&
    isBoundedString(value.focus, MAX_SHORT_TEXT) &&
    isBoundedString(value.notes) &&
    value.games.length <= MAX_SESSION_GAMES &&
    value.games.every(isSessionGame) &&
    hasValidParallelGames(value.games)
  )
}
