import type { SessionGame, SessionPlan } from './types'
import { isGame } from './sharedGames'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

export function isSessionGame(value: unknown): value is SessionGame {
  if (!isRecord(value)) return false

  if (value.kind === 'technique') return isNonEmptyString(value.gameId) && isNonNegativeNumber(value.duration) && typeof value.title === 'string' && typeof value.text === 'string' && value.variation === undefined && value.snapshot === undefined && value.parallelWithPrevious === undefined
  if (value.kind !== undefined || value.title !== undefined || value.text !== undefined) return false

  return (
    isNonEmptyString(value.gameId) &&
    isNonNegativeNumber(value.duration) &&
    (value.parallelWithPrevious === undefined || value.parallelWithPrevious === true) &&
    (value.notes === undefined || typeof value.notes === 'string') &&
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
  if (!isRecord(value) || !Array.isArray(value.games)) return false

  return (
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.title) &&
    isNonEmptyString(value.date) &&
    isNonNegativeNumber(value.duration) &&
    isNonEmptyString(value.level) &&
    typeof value.focus === 'string' &&
    typeof value.notes === 'string' &&
    value.games.every(isSessionGame) &&
    hasValidParallelGames(value.games)
  )
}
