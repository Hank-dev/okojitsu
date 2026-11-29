import type { CategoryMeta, CategoryMetaMap, Game } from './types'
import type { LegLockMove } from './legLockTaxonomy'

export class GameApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'GameApiError'
    this.status = status
  }
}

async function responseJson<T>(response: Response): Promise<T> {
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const message = typeof body === 'object' && body !== null && typeof (body as { error?: unknown }).error === 'string'
      ? (body as { error: string }).error
      : 'Unable to update shared games.'
    throw new GameApiError(message, response.status)
  }
  return body as T
}

export async function fetchSharedGames() {
  const response = await fetch('/api/games', { credentials: 'same-origin' })
  return responseJson<{ games: Game[]; categories: CategoryMetaMap; deletedSeedGameIds: string[]; deletedCategoryIds: string[]; deletionCandidateGameIds?: string[] }>(response)
}

export async function setSharedGameDeletionCandidate(id: string, deletionCandidate: boolean) {
  const response = await fetch(`/api/games/${encodeURIComponent(id)}`, {
    method: 'PATCH', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ deletionCandidate }),
  })
  if (!response.ok) await responseJson<never>(response)
}

export async function bulkUpdateSharedGames(games: Game[]) {
  const response = await fetch('/api/games/bulk', {
    method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ games }),
  })
  return responseJson<{ updated: number }>(response)
}

export async function organizeSharedLegLocks(moves: LegLockMove[]) {
  const response = await fetch('/api/games/leg-locks/organize', {
    method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(moves),
  })
  return responseJson<{ updated: number }>(response)
}

export async function createSharedGame(game: Game) {
  const response = await fetch('/api/games', {
    method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(game),
  })
  const body = await responseJson<{ game: Game }>(response)
  return body.game
}

export async function replaceSharedGame(game: Game) {
  const response = await fetch(`/api/games/${encodeURIComponent(game.id)}`, {
    method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(game),
  })
  const body = await responseJson<{ game: Game }>(response)
  return body.game
}

export async function updateSharedGameFromSession(expectedGame: Game, variation: Game) {
  const response = await fetch(`/api/games/${encodeURIComponent(expectedGame.id)}/session-update`, {
    method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedGame, variation }),
  })
  return (await responseJson<{ game: Game }>(response)).game
}

export async function deleteSharedGame(id: string) {
  const response = await fetch(`/api/games/${encodeURIComponent(id)}`, {
    method: 'DELETE', credentials: 'same-origin',
  })
  if (!response.ok) await responseJson<never>(response)
}

export async function importSharedGames(games: Game[], categories: CategoryMetaMap) {
  const response = await fetch('/api/games/import', {
    method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ games, categories }),
  })
  return responseJson<{ imported: number }>(response)
}

export async function createSharedCategory(key: string, category: CategoryMeta) {
  const response = await fetch('/api/categories', {
    method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ key, category }),
  })
  const body = await responseJson<{ category: CategoryMeta }>(response)
  return body.category
}


export async function deleteSharedCategory(key: string) {
  const response = await fetch(`/api/categories/${encodeURIComponent(key)}`, {
    method: 'DELETE', credentials: 'same-origin',
  })
  if (!response.ok) await responseJson<never>(response)
}
