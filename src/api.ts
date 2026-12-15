// Same-origin JSON client for the Worker API (src/server/worker.ts).
import type { CategoryMetaMap, Game, SessionPlan } from './types'
import type { GameDraft, GameDraftPatch, GameDraftSummary } from './sharedGameDrafts'
import type { SessionDraft, SessionDraftPatch, SessionDraftSummary } from './sharedSessionDrafts'

const DEFAULT_TIMEOUT_MS = 15_000

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
    this.name = 'ApiError'
  }
}

type ConditionalCacheEntry<T> = { etag: string; value: T }
const conditionalCache = new Map<string, ConditionalCacheEntry<unknown>>()

export function resetApiCache(): void {
  conditionalCache.clear()
}

async function fetchWithTimeout(path: string, init: RequestInit, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Response> {
  if (typeof AbortController === 'undefined' || timeoutMs <= 0) {
    return fetch(path, init)
  }
  const controller = new AbortController()
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(path, { ...init, signal: controller.signal })
  } catch (cause) {
    if (cause instanceof Error && cause.name === 'AbortError') {
      throw new ApiError('The request timed out. Check your connection and try again.', 0)
    }
    throw cause
  } finally {
    globalThis.clearTimeout(timer)
  }
}

/** Sends `body` as JSON and returns the parsed reply; a failed request throws an ApiError with the server's message. */
export async function api<T = void>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetchWithTimeout(path, {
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

/**
 * Conditional GET backed by ETag / If-None-Match. Returns the exact previous
 * cached value reference on 304 Not Modified so React state and memoized
 * indexes bail out with zero recomputation when server data is unchanged.
 */
async function apiConditional<T>(path: string, extract: (data: unknown) => T): Promise<T> {
  const cached = conditionalCache.get(path) as ConditionalCacheEntry<T> | undefined
  const response = await fetchWithTimeout(path, {
    method: 'GET',
    credentials: 'same-origin',
    ...(cached ? { headers: { 'if-none-match': cached.etag } } : {}),
  })
  if (response.status === 304 && cached) {
    return cached.value
  }
  let data: unknown
  let validJson = false
  try {
    data = await response.json()
    validJson = true
  } catch {
    validJson = false
  }
  if (!response.ok) {
    const message = (data as { error?: unknown } | undefined)?.error
    throw new ApiError(typeof message === 'string' ? message : 'Unable to reach ØkoJitsu. Please try again.', response.status)
  }
  if (!validJson) {
    throw new ApiError('Unable to reach the ØkoJitsu API. Seed data is still available locally.', response.status)
  }
  const value = extract(data)
  const etag = response.headers.get('etag')
  if (etag) conditionalCache.set(path, { etag, value })
  else conditionalCache.delete(path)
  return value
}

export const errorMessage = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback

const at = (base: string, id: string, suffix = '') => `${base}/${encodeURIComponent(id)}${suffix}`

export type SharedGames = {
  games: Game[]
  categories: CategoryMetaMap
  deletedSeedGameIds: string[]
  deletedCategoryIds: string[]
  simplifiedGameIds?: string[]
  deletionCandidateGameIds?: string[]
}

export const fetchSharedGames = () => apiConditional<SharedGames>('/api/games', data => data as SharedGames)
export const setSharedGameSimplified = async (gameId: string, simplified: boolean) => {
  conditionalCache.delete('/api/games')
  await api(at('/api/games', gameId), 'PATCH', { simplified })
}
export const updateSharedGameFromSession = async (expectedGame: Game, variation: Game) =>
  (await api<{ game: Game }>(at('/api/games', expectedGame.id, '/session-update'), 'POST', { expectedGame, variation })).game

export const fetchSharedSessions = () => apiConditional<SessionPlan[]>('/api/sessions', data => (data as { sessions: SessionPlan[] }).sessions)
export const deleteSharedSession = (id: string) => {
  conditionalCache.delete('/api/sessions')
  return api(at('/api/sessions', id), 'DELETE')
}

/** Endpoints of one kind of live draft; `publish` returns what the draft became. */
export type DraftApi<Draft, Patch, Summary, Published> = {
  list(): Promise<Summary[]>
  create(draft: Draft): Promise<Draft>
  get(id: string): Promise<Draft>
  patch(id: string, patches: Patch[]): Promise<Draft>
  publish(id: string): Promise<Published>
  remove(id: string, options?: { onlyIfEmpty: boolean }): Promise<void>
}

function draftApi<Draft, Patch, Summary, Published>(base: string, publishedKey: string): DraftApi<Draft, Patch, Summary, Published> {
  return {
    list: async () => (await api<{ drafts: Summary[] }>(base)).drafts,
    create: async draft => (await api<{ draft: Draft }>(base, 'POST', draft)).draft,
    get: async id => (await api<{ draft: Draft }>(at(base, id))).draft,
    patch: async (id, patches) => (await api<{ draft: Draft }>(at(base, id), 'PATCH', { patches })).draft,
    publish: async id => {
      conditionalCache.delete('/api/games')
      conditionalCache.delete('/api/sessions')
      return (await api<Record<string, Published>>(at(base, id, '/publish'), 'POST'))[publishedKey]
    },
    remove: (id, options) => api(at(base, id, options?.onlyIfEmpty ? '?onlyIfEmpty=1' : ''), 'DELETE'),
  }
}

export const gameDrafts = draftApi<GameDraft, GameDraftPatch, GameDraftSummary, Game>('/api/game-drafts', 'game')
export const sessionDrafts = draftApi<SessionDraft, SessionDraftPatch, SessionDraftSummary, SessionPlan>('/api/session-drafts', 'session')
