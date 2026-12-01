// Same-origin JSON client for the Worker API (src/server/worker.ts).
import type { CategoryMeta, CategoryMetaMap, Game, SessionPlan } from './types'
import type { GameDraft, GameDraftPatch, GameDraftSummary } from './sharedGameDrafts'
import type { SessionDraft, SessionDraftPatch, SessionDraftSummary } from './sharedSessionDrafts'

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
    this.name = 'ApiError'
  }
}

/** Sends `body` as JSON and returns the parsed reply; a failed request throws an ApiError with the server's message. */
export async function api<T = void>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  })
  let data: unknown
  let validJson = response.status === 204
  if (response.status !== 204) {
    try {
      data = await response.json()
      validJson = true
    } catch {
      validJson = false
    }
  }
  if (!response.ok) {
    const message = (data as { error?: unknown } | undefined)?.error
    throw new ApiError(typeof message === 'string' ? message : 'Unable to reach ØkoJitsu. Please try again.', response.status)
  }
  if (!validJson) {
    throw new ApiError('Unable to reach the ØkoJitsu API. Seed data is still available locally.', response.status)
  }
  return data as T
}

export const errorMessage = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback

const at = (base: string, id: string, suffix = '') => `${base}/${encodeURIComponent(id)}${suffix}`

export type SharedGames = {
  games: Game[]
  categories: CategoryMetaMap
  deletedSeedGameIds: string[]
  deletedCategoryIds: string[]
  deletionCandidateGameIds?: string[]
}

export const fetchSharedGames = () => api<SharedGames>('/api/games')
export const bulkUpdateSharedGames = (games: Game[]) => api<{ updated: number }>('/api/games/bulk', 'PUT', { games })
export const deleteSharedGame = (id: string) => api(at('/api/games', id), 'DELETE')
export const setSharedGameDeletionCandidate = (id: string, deletionCandidate: boolean) => api(at('/api/games', id), 'PATCH', { deletionCandidate })
export const updateSharedGameFromSession = async (expectedGame: Game, variation: Game) =>
  (await api<{ game: Game }>(at('/api/games', expectedGame.id, '/session-update'), 'POST', { expectedGame, variation })).game
export const createSharedCategory = async (key: string, category: CategoryMeta) =>
  (await api<{ category: CategoryMeta }>('/api/categories', 'POST', { key, category })).category
export const deleteSharedCategory = (key: string) => api(at('/api/categories', key), 'DELETE')

export const fetchSharedSessions = async () => (await api<{ sessions: SessionPlan[] }>('/api/sessions')).sessions
export const deleteSharedSession = (id: string) => api(at('/api/sessions', id), 'DELETE')

/** Endpoints of one kind of live draft; `publish` returns what the draft became. */
export type DraftApi<Draft, Patch, Summary, Published> = {
  list(): Promise<Summary[]>
  create(draft: Draft): Promise<Draft>
  get(id: string): Promise<Draft>
  patch(id: string, patches: Patch[]): Promise<Draft>
  publish(id: string): Promise<Published>
  remove(id: string): Promise<void>
}

function draftApi<Draft, Patch, Summary, Published>(base: string, publishedKey: string): DraftApi<Draft, Patch, Summary, Published> {
  return {
    list: async () => (await api<{ drafts: Summary[] }>(base)).drafts,
    create: async draft => (await api<{ draft: Draft }>(base, 'POST', draft)).draft,
    get: async id => (await api<{ draft: Draft }>(at(base, id))).draft,
    patch: async (id, patches) => (await api<{ draft: Draft }>(at(base, id), 'PATCH', { patches })).draft,
    publish: async id => (await api<Record<string, Published>>(at(base, id, '/publish'), 'POST'))[publishedKey],
    remove: id => api(at(base, id), 'DELETE'),
  }
}

export const gameDrafts = draftApi<GameDraft, GameDraftPatch, GameDraftSummary, Game>('/api/game-drafts', 'game')
export const sessionDrafts = draftApi<SessionDraft, SessionDraftPatch, SessionDraftSummary, SessionPlan>('/api/session-drafts', 'session')
