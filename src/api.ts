// Same-origin JSON client for the Worker API (src/server/worker.ts).
import type { CategoryMetaMap, Game, SessionPlan } from './types'
import type { GameDraft, GameDraftPatch, GameDraftSummary } from './sharedGameDrafts'
import type { SessionDraft, SessionDraftPatch, SessionDraftSummary } from './sharedSessionDrafts'
import type { ClassReview, ClassReviewText } from './classReviews'

const DEFAULT_TIMEOUT_MS = 15_000

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
    this.name = 'ApiError'
  }
}

type ConditionalCacheEntry<T> = { etag: string; value: T }
const conditionalCache = new Map<string, ConditionalCacheEntry<unknown>>()
const inFlightConditional = new Map<string, Promise<unknown>>()
const prefetchedOnce = new Map<string, Promise<unknown>>()
const SWR_STORAGE_PREFIX = 'okojitsu:swr:v1:'
const PERSISTED_PATHS = new Set(['/api/games', '/api/sessions'])

function readStorageEntry<T>(path: string): ConditionalCacheEntry<T> | undefined {
  if (!PERSISTED_PATHS.has(path) || typeof window === 'undefined') return undefined
  try {
    const raw = window.localStorage.getItem(`${SWR_STORAGE_PREFIX}${path}`)
    if (!raw) return undefined
    const parsed = JSON.parse(raw) as unknown
    if (typeof parsed !== 'object' || parsed === null) return undefined
    const { etag, value } = parsed as { etag?: unknown; value?: unknown }
    if (typeof etag !== 'string' || !etag || value === undefined) return undefined
    const entry: ConditionalCacheEntry<T> = { etag, value: value as T }
    conditionalCache.set(path, entry)
    return entry
  } catch {
    return undefined
  }
}

function writeStorageEntry(path: string, entry: ConditionalCacheEntry<unknown>): void {
  if (!PERSISTED_PATHS.has(path) || typeof window === 'undefined') return
  try {
    window.localStorage.setItem(`${SWR_STORAGE_PREFIX}${path}`, JSON.stringify(entry))
  } catch {
    // Ignore quota or restricted storage errors.
  }
}

function deleteConditionalCache(path: string): void {
  conditionalCache.delete(path)
  inFlightConditional.delete(path)
  prefetchedOnce.delete(path)
  if (typeof window !== 'undefined') {
    try { window.localStorage.removeItem(`${SWR_STORAGE_PREFIX}${path}`) } catch { /* ignore */ }
  }
}

export function resetApiCache(): void {
  conditionalCache.clear()
  inFlightConditional.clear()
  prefetchedOnce.clear()
  if (typeof window !== 'undefined') {
    try {
      for (const path of PERSISTED_PATHS) window.localStorage.removeItem(`${SWR_STORAGE_PREFIX}${path}`)
    } catch { /* ignore */ }
  }
}

export function readCachedSharedGames(): SharedGames | null {
  const entry = (conditionalCache.get('/api/games') as ConditionalCacheEntry<SharedGames> | undefined)
    ?? readStorageEntry<SharedGames>('/api/games')
  if (!entry || typeof entry.value !== 'object' || entry.value === null || !Array.isArray(entry.value.games)) return null
  return entry.value
}

export function readCachedSharedSessions(): SessionPlan[] | null {
  const entry = (conditionalCache.get('/api/sessions') as ConditionalCacheEntry<SessionPlan[]> | undefined)
    ?? readStorageEntry<SessionPlan[]>('/api/sessions')
  if (!entry || !Array.isArray(entry.value)) return null
  return entry.value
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
 * Conditional GET backed by ETag / If-None-Match (with optional localStorage SWR
 * persistence and in-flight deduplication). Returns the exact previous cached
 * value reference on 304 Not Modified so React state and memoized indexes bail
 * out with zero recomputation when server data is unchanged.
 */
async function apiConditional<T>(path: string, extract: (data: unknown) => T, isPrefetch = false): Promise<T> {
  if (!isPrefetch) {
    const prefetched = prefetchedOnce.get(path) as Promise<T> | undefined
    if (prefetched) {
      prefetchedOnce.delete(path)
      return prefetched
    }
  }
  const existingInFlight = inFlightConditional.get(path) as Promise<T> | undefined
  if (existingInFlight) return existingInFlight
  const cached = (conditionalCache.get(path) as ConditionalCacheEntry<T> | undefined)
    ?? readStorageEntry<T>(path)
  const request = (async (): Promise<T> => {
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
    if (etag) {
      const entry = { etag, value }
      conditionalCache.set(path, entry)
      writeStorageEntry(path, entry)
    } else {
      deleteConditionalCache(path)
    }
    return value
  })()
  inFlightConditional.set(path, request)
  try {
    return await request
  } finally {
    if (inFlightConditional.get(path) === request) inFlightConditional.delete(path)
  }
}

export const errorMessage = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback

const at = (base: string, id: string, suffix = '') => `${base}/${encodeURIComponent(id)}${suffix}`

export type SharedGames = {
  games: Game[]
  categories: CategoryMetaMap
  deletedSeedGameIds: string[]
  deletedCategoryIds: string[]
  /** Library games that an admin moved to the full archive. */
  archivedGameIds?: string[]
  /** Games left out of the library in the code that an admin brought back. */
  restoredGameIds?: string[]
  /** Series id → place id, for series that were moved. */
  seriesPlaces?: Record<string, string>
}

export const fetchSharedGames = () => apiConditional<SharedGames>('/api/games', data => data as SharedGames)
export function prefetchSharedGames(): void {
  if (prefetchedOnce.has('/api/games')) return
  const promise = apiConditional<SharedGames>('/api/games', data => data as SharedGames, true)
  promise.catch(() => { if (prefetchedOnce.get('/api/games') === promise) prefetchedOnce.delete('/api/games') })
  prefetchedOnce.set('/api/games', promise)
}
export const setGameArchived = async (id: string, archived: boolean) => {
  deleteConditionalCache('/api/games')
  await api(at('/api/games', id, '/archived'), 'PUT', { archived })
}
export const updateSharedGameFromSession = async (expectedGame: Game, variation: Game) => {
  deleteConditionalCache('/api/games')
  deleteConditionalCache('/api/sessions')
  return (await api<{ game: Game }>(at('/api/games', expectedGame.id, '/session-update'), 'POST', { expectedGame, variation })).game
}

export const fetchSharedSessions = () => apiConditional<SessionPlan[]>('/api/sessions', data => (data as { sessions: SessionPlan[] }).sessions)
export function prefetchSharedSessions(): void {
  if (prefetchedOnce.has('/api/sessions')) return
  const promise = apiConditional<SessionPlan[]>('/api/sessions', data => (data as { sessions: SessionPlan[] }).sessions, true)
  promise.catch(() => { if (prefetchedOnce.get('/api/sessions') === promise) prefetchedOnce.delete('/api/sessions') })
  prefetchedOnce.set('/api/sessions', promise)
}
export const deleteSharedSession = (id: string) => {
  deleteConditionalCache('/api/sessions')
  return api(at('/api/sessions', id), 'DELETE')
}

export const fetchClassReviews = async () => (await api<{ reviews: ClassReview[] }>('/api/class-reviews')).reviews
/** Returns null when the review was emptied. Fails with status 409 when `replaces` is no longer the saved version. */
export const saveClassReview = async (sessionId: string, text: ClassReviewText, replaces: string | null) =>
  (await api<{ review: ClassReview | null }>(at('/api/class-reviews', sessionId), 'PUT', { ...text, replaces })).review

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
      deleteConditionalCache('/api/games')
      deleteConditionalCache('/api/sessions')
      return (await api<Record<string, Published>>(at(base, id, '/publish'), 'POST'))[publishedKey]
    },
    remove: (id, options) => api(at(base, id, options?.onlyIfEmpty ? '?onlyIfEmpty=1' : ''), 'DELETE'),
  }
}

export const gameDrafts = draftApi<GameDraft, GameDraftPatch, GameDraftSummary, Game>('/api/game-drafts', 'game')
export const sessionDrafts = draftApi<SessionDraft, SessionDraftPatch, SessionDraftSummary, SessionPlan>('/api/session-drafts', 'session')
