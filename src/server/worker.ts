import { mergeGamesWithOverrides } from '../library'
import { applyGameDraftPatches, categoryKey, isEmptyGameDraft, isGameDraft, isGameDraftPatch, type GameDraft } from '../sharedGameDrafts'
import { getIncompleteGameFields, isCategoryKey, isCategoryMeta, isGame, parseCategoryPayload, parseGamePayload } from '../sharedGames'
import { isSessionGame, isSessionPlan } from '../sharedSessions'
import { applySessionDraftPatches, isEmptySessionDraft, isSessionDraft, isSessionDraftDate, isSessionDraftPatch, type SessionDraft } from '../sharedSessionDrafts'
import { CATEGORY_META, type CategoryMeta, type Game, type SessionPlan } from '../types'
import type { Account } from '../accounts'
import { D1CustomCategoryStore, D1CustomGameStore, D1DeletedSeedGameStore, type CategoryStore, type CustomGameStore, type DeletedSeedGameStore } from './customGameStore'
import { D1GameDraftStore, type GameDraftStore } from './gameDraftStore'
import { D1SessionStore, type D1Database, type SessionStore } from './sessionStore'
import { D1SessionDraftStore, type SessionDraftStore } from './sessionDraftStore'
import { canManageAdministrators, configureOwner, isOwnerEmail, ownerEmail } from './owner'
import { D1AccountStore } from './accountStore'
import { PasswordAuth, sessionCookie } from './passwordAuth'
import { passwordRoutes } from './passwordRoutes'
import { sameGameContent, updateLibraryGameFromVariation } from '../sessionGameVariations'
import { getPlace } from '../finderPlace'
import { normalizeGameTitles } from '../gameTitles'
import { getRetiredSeedGameIds, getSeedGameById, getSeedGames, isAnySeedGameId, isSeedGameId } from './seedCatalogue'

export type { SessionStore } from './sessionStore'
export type { CategoryStore, CustomGameStore, DeletedSeedGameStore } from './customGameStore'
export type { GameDraftStore } from './gameDraftStore'
export type { SessionDraftStore } from './sessionDraftStore'

type GamesSnapshotPayload = {
  games: Game[]
  categories: Record<string, CategoryMeta>
  deletedCategoryIds: string[]
  deletedSeedGameIds: string[]
  simplifiedGameIds: string[]
  reviewGameIds: string[]
  seriesPlaces: Record<string, string>
  deletionCandidateGameIds?: string[]
}

type WorkerDependencies = {
  store: SessionStore
  gameStore: CustomGameStore
  categoryStore: CategoryStore
  deletedSeedGameStore: DeletedSeedGameStore
  draftStore: GameDraftStore
  sessionDraftStore: SessionDraftStore
  isAdmin(request: Request): Promise<boolean>
  getUser?(request: Request): Promise<Account | null>
  loadGamesSnapshot?(includeDeletionCandidates: boolean): Promise<GamesSnapshotPayload>
  onMutate?(scope: 'games' | 'sessions' | 'both'): void
}

type SiteEnvironment = {
  DB: D1Database
  ASSETS: { fetch(request: Request): Promise<Response> }
  OWNER_EMAIL?: string
}

type Context = {
  request: Request
  url: URL
  deps: WorkerDependencies
  user: Account | null
  coach: Account | null
  admin: boolean
}

const SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
}

const DEFAULT_JSON_MAX_BYTES = 256 * 1024
const BULK_JSON_MAX_BYTES = 2 * 1024 * 1024
const MAX_COACH_SESSION_DRAFTS = 25
const MAX_COACH_SESSIONS = 200
const MAX_SESSIONS_LIMIT = 500
const encoder = new TextEncoder()

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...SECURITY_HEADERS, ...headers },
  })
}

async function computeWeakEtag(payload: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(payload))
  const bytes = new Uint8Array(digest)
  let hex = ''
  for (let index = 0; index < 12; index += 1) hex += bytes[index].toString(16).padStart(2, '0')
  return `W/"${hex}"`
}

function matchesIfNoneMatch(header: string | null, etag: string): boolean {
  if (!header) return false
  const normalizedTarget = etag.replace(/^W\//, '')
  return header.split(',').some(candidate => {
    const trimmed = candidate.trim()
    return trimmed === '*' || trimmed === etag || trimmed.replace(/^W\//, '') === normalizedTarget
  })
}

async function queryGamesSnapshotSingleTrip(db: D1Database, includeDeletionCandidates: boolean): Promise<GamesSnapshotPayload> {
  type UnionRow = { kind: string; id: string; payload_json: string; sort_key: string }
  // D1 allows five SELECTs in one UNION, so the admin-only list is a query of its own.
  const [rowsResult, candidates, retiredIds] = await Promise.all([
    db.prepare(`SELECT 'game' AS kind, id, payload_json, updated_at AS sort_key FROM custom_games
       UNION ALL
       SELECT 'category' AS kind, id, payload_json, updated_at AS sort_key FROM custom_categories
       UNION ALL
       SELECT 'deleted' AS kind, id, '' AS payload_json, '' AS sort_key FROM deleted_seed_games
       UNION ALL
       SELECT 'simplified' AS kind, game_id AS id, COALESCE(review, '') AS payload_json, created_at AS sort_key FROM simplified_games
       UNION ALL
       SELECT 'series' AS kind, series_id AS id, place_id AS payload_json, '' AS sort_key FROM series_places`).all<UnionRow>(),
    includeDeletionCandidates ? db.prepare('SELECT game_id FROM game_deletion_candidates').all<{ game_id: string }>() : undefined,
    getRetiredSeedGameIds(),
  ])
  const gameRows: { sortKey: string; game: Game }[] = []
  const categoryRows: { sortKey: string; id: string; payload: string }[] = []
  const deletedSeedGameIds: string[] = []
  const simplifiedRows: { sortKey: string; id: string }[] = []
  const reviewGameIds: string[] = []
  const deletionCandidateGameIds = candidates?.results.map(row => row.game_id) ?? []
  const seriesPlaces: Record<string, string> = {}

  for (const row of rowsResult.results) {
    if (row.kind === 'game') {
      if (retiredIds.has(row.id)) continue
      const parsed = parseGamePayload(row.payload_json)
      if (parsed) gameRows.push({ sortKey: row.sort_key, game: parsed })
    } else if (row.kind === 'category') {
      categoryRows.push({ sortKey: row.sort_key, id: row.id, payload: row.payload_json })
    } else if (row.kind === 'deleted') {
      deletedSeedGameIds.push(row.id)
    } else if (row.kind === 'simplified') {
      simplifiedRows.push({ sortKey: row.sort_key, id: row.id })
      if (row.payload_json) reviewGameIds.push(row.id)
    } else if (row.kind === 'series') {
      seriesPlaces[row.id] = row.payload_json
    }
  }
  gameRows.sort((a, b) => (a.sortKey < b.sortKey ? 1 : a.sortKey > b.sortKey ? -1 : 0))
  categoryRows.sort((a, b) => (a.sortKey < b.sortKey ? 1 : a.sortKey > b.sortKey ? -1 : 0))
  simplifiedRows.sort((a, b) => (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))

  const categories: Record<string, CategoryMeta> = {}
  const deletedCategoryIds: string[] = []
  for (const row of categoryRows) {
    if (!isCategoryKey(row.id)) continue
    if (row.payload === '{"deleted":true}') {
      deletedCategoryIds.push(row.id)
      continue
    }
    const category = parseCategoryPayload(row.payload)
    if (category) categories[row.id] = category
  }

  return {
    games: gameRows.map(entry => entry.game),
    categories,
    deletedCategoryIds,
    deletedSeedGameIds,
    simplifiedGameIds: simplifiedRows.map(entry => entry.id),
    reviewGameIds,
    seriesPlaces,
    ...(includeDeletionCandidates ? { deletionCandidateGameIds } : {}),
  }
}

type CachedJsonEntry = { etag: string; body: string; expiresAt: number }
const PUBLIC_CACHE_TTL_MS = 15_000
const dbResponseCache = new WeakMap<D1Database, Map<string, CachedJsonEntry>>()

function getDbCache(db: D1Database): Map<string, CachedJsonEntry> {
  let cache = dbResponseCache.get(db)
  if (!cache) {
    cache = new Map()
    dbResponseCache.set(db, cache)
  }
  return cache
}

function invalidateDbCache(db: D1Database, scope: 'games' | 'sessions' | 'both'): void {
  const cache = dbResponseCache.get(db)
  if (!cache) return
  if (scope === 'games' || scope === 'both') cache.delete('games')
  if (scope === 'sessions' || scope === 'both') cache.delete('sessions')
}

function responseFromCachedEntry(request: Request, entry: CachedJsonEntry): Response {
  const headers: Record<string, string> = {
    etag: entry.etag,
    'cache-control': 'private, no-cache',
    ...SECURITY_HEADERS,
  }
  if (matchesIfNoneMatch(request.headers.get('if-none-match'), entry.etag)) {
    return new Response(null, { status: 304, headers })
  }
  return new Response(entry.body, {
    status: 200,
    headers: { 'content-type': 'application/json', ...headers },
  })
}

async function jsonWithEtag(request: Request, body: unknown, onSerialized?: (entry: { etag: string; body: string }) => void) {
  const serialized = JSON.stringify(body)
  const etag = await computeWeakEtag(serialized)
  onSerialized?.({ etag, body: serialized })
  const headers: Record<string, string> = {
    etag,
    'cache-control': 'private, no-cache',
    ...SECURITY_HEADERS,
  }
  if (matchesIfNoneMatch(request.headers.get('if-none-match'), etag)) {
    return new Response(null, { status: 304, headers })
  }
  return new Response(serialized, {
    status: 200,
    headers: { 'content-type': 'application/json', ...headers },
  })
}

function error(message: string, status: number) {
  return json({ error: message }, status)
}

const noContent = () => new Response(null, { status: 204, headers: SECURITY_HEADERS })

/** The decoded id in `${prefix}<id>${suffix}`, or null when the path has another shape. */
function pathId(pathname: string, prefix: string, suffix = '') {
  if (!pathname.startsWith(prefix) || !pathname.endsWith(suffix)) return null
  const raw = pathname.slice(prefix.length, pathname.length - suffix.length)
  if (!raw || raw.includes('/')) return null
  try { return decodeURIComponent(raw) } catch { return null }
}

type JsonReadResult =
  | { kind: 'ok'; value: unknown }
  | { kind: 'response'; response: Response }

async function readJson(request: Request, maxBytes = DEFAULT_JSON_MAX_BYTES): Promise<JsonReadResult> {
  const contentType = request.headers.get('content-type')
  if (!contentType || !contentType.toLowerCase().startsWith('application/json')) {
    return { kind: 'response', response: error('JSON is required.', 415) }
  }
  const contentLength = Number(request.headers.get('content-length'))
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return { kind: 'response', response: error('Request too large.', 413) }
  }
  const reader = request.body?.getReader()
  if (!reader) return { kind: 'ok', value: null }
  const chunks: Uint8Array[] = []
  let length = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > maxBytes) {
      await reader.cancel()
      return { kind: 'response', response: error('Request too large.', 413) }
    }
    chunks.push(value)
  }
  try {
    const bytes = new Uint8Array(length)
    let offset = 0
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
    return { kind: 'ok', value: JSON.parse(new TextDecoder().decode(bytes)) }
  } catch {
    return { kind: 'ok', value: null }
  }
}

function field(body: unknown, key: string): unknown {
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>)[key] : undefined
}

function crossSiteWrite(request: Request, url: URL) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return false
  const origin = request.headers.get('origin')
  if (origin && origin !== url.origin) return true
  const fetchSite = request.headers.get('sec-fetch-site')
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') return true
  const referer = request.headers.get('referer')
  if (referer) {
    try {
      if (new URL(referer).origin !== url.origin) return true
    } catch {
      return true
    }
  }
  // Browser fetches/forms set Sec-Fetch-Mode; fail closed if neither Origin nor Sec-Fetch-Site proves same-origin.
  if (request.headers.has('sec-fetch-mode') && origin !== url.origin && fetchSite !== 'same-origin') {
    return true
  }
  return false
}

// ---------- Live drafts (games and sessions share the revision protocol) ----------

type Revisioned = { id: string; revision: number; isPublishing: boolean; updatedAt: string }
type RevisionStore<Draft extends Revisioned> = {
  get(id: string): Promise<Draft | null>
  replaceIfRevision(draft: Draft, expectedRevision: number): Promise<Draft | null>
  deleteIfRevision(id: string, expectedRevision: number): Promise<boolean>
}

class DraftConflictError extends Error {}
class DraftPublishingError extends Error {}
class DraftInvalidPatchError extends Error {}

const ATTEMPTS = 3
const PUBLISH_CLAIM_STALE_AFTER_MS = 5 * 60 * 1000

function isStalePublishingClaim(draft: Revisioned) {
  const updatedAt = Date.parse(draft.updatedAt)
  return Number.isFinite(updatedAt) && Date.now() - updatedAt >= PUBLISH_CLAIM_STALE_AFTER_MS
}

const releaseClaim = <Draft extends Revisioned>(store: RevisionStore<Draft>, draft: Draft) =>
  store.replaceIfRevision({ ...draft, isPublishing: false }, draft.revision)

/** The current draft, after releasing a publish claim that was abandoned. */
async function editableDraft<Draft extends Revisioned>(store: RevisionStore<Draft>, id: string, initial?: Draft) {
  let prefetched = initial
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const current = prefetched ?? await store.get(id)
    prefetched = undefined
    if (!current) return null
    if (!current.isPublishing) return current
    if (!isStalePublishingClaim(current)) throw new DraftPublishingError()
    await releaseClaim(store, current)
  }
  throw new DraftConflictError()
}

async function patchDraft<Draft extends Revisioned>(store: RevisionStore<Draft>, id: string, apply: (draft: Draft) => Draft, initial?: Draft) {
  let prefetched = initial
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const current = await editableDraft(store, id, prefetched)
    prefetched = undefined
    if (!current) return null
    let next: Draft
    try {
      next = apply(current)
    } catch {
      throw new DraftInvalidPatchError()
    }
    const saved = await store.replaceIfRevision(next, current.revision)
    if (saved) return saved
  }
  throw new DraftConflictError()
}

async function deleteDraft<Draft extends Revisioned>(store: RevisionStore<Draft>, id: string, onlyIfEmpty?: (draft: Draft) => boolean, initial?: Draft) {
  let prefetched = initial
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const current = await editableDraft(store, id, prefetched)
    prefetched = undefined
    if (!current) return error('Draft not found.', 404)
    if (onlyIfEmpty && !onlyIfEmpty(current)) return error('The draft contains edits and was kept.', 409)
    if (await store.deleteIfRevision(id, current.revision)) return noContent()
  }
  throw new DraftConflictError()
}

async function claimDraft<Draft extends Revisioned>(store: RevisionStore<Draft>, id: string, initial?: Draft) {
  let prefetched = initial
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const current = prefetched ?? await store.get(id)
    prefetched = undefined
    if (!current) return { kind: 'missing' as const }
    if (current.isPublishing) {
      if (!isStalePublishingClaim(current)) return { kind: 'publishing' as const }
      await releaseClaim(store, current)
      continue
    }
    const claimed = await store.replaceIfRevision({ ...current, isPublishing: true }, current.revision)
    if (claimed) return { kind: 'claimed' as const, draft: claimed }
  }
  return { kind: 'conflict' as const }
}

function draftWriteError(cause: unknown) {
  if (cause instanceof DraftInvalidPatchError) return error('Draft patches must be valid.', 400)
  if (cause instanceof DraftPublishingError) return error('The draft is being published.', 409)
  if (cause instanceof DraftConflictError) return error('The draft changed too often. Try again.', 409)
  throw cause
}

/** GET, PATCH and DELETE on one draft. */
async function draftItem<Draft extends Revisioned, Patch>(
  request: Request,
  store: RevisionStore<Draft>,
  id: string,
  isPatch: (value: unknown) => value is Patch,
  apply: (draft: Draft, patches: Patch[]) => Draft,
  isEmpty: (draft: Draft) => boolean,
  initial?: Draft,
) {
  if (request.method === 'GET') {
    const draft = initial ?? await store.get(id)
    return draft ? json({ draft }) : error('Draft not found.', 404)
  }
  try {
    if (request.method === 'PATCH') {
      const parsed = await readJson(request)
      if (parsed.kind === 'response') return parsed.response
      const patches = field(parsed.value, 'patches')
      if (!Array.isArray(patches) || !patches.every(isPatch)) return error('Draft patches must be valid.', 400)
      const draft = await patchDraft(store, id, current => apply(current, patches), initial)
      return draft ? json({ draft }) : error('Draft not found.', 404)
    }
    if (request.method === 'DELETE') {
      const onlyIfEmpty = new URL(request.url).searchParams.get('onlyIfEmpty') === '1'
      return await deleteDraft(store, id, onlyIfEmpty ? isEmpty : undefined, initial)
    }
  } catch (cause) {
    return draftWriteError(cause)
  }
  return error('Method not allowed.', 405)
}

function pendingCategoryMeta(pending: NonNullable<GameDraft['pendingCategory']>): { key: string; category: CategoryMeta } | null {
  const label = pending.label.trim()
  const emoji = pending.emoji.trim()
  const key = categoryKey(label)
  if (!label || !emoji || !isCategoryKey(key)) return null
  return { key, category: { label, emoji, color: '#00ff88', description: `${label} games` } }
}

async function publishGameDraft(drafts: GameDraftStore, games: CustomGameStore, id: string) {
  const claim = await claimDraft(drafts, id)
  if (claim.kind !== 'claimed') return claim
  const draft = claim.draft
  const release = async <Result>(result: Result) => { await releaseClaim(drafts, draft); return result }
  try {
    const category = draft.pendingCategory ? pendingCategoryMeta(draft.pendingCategory) : null
    if (draft.pendingCategory && !category) return release({ kind: 'invalid' as const, fields: ['Category name', 'Category emoji'] })
    if (category && Object.hasOwn(CATEGORY_META, category.key)) return release({ kind: 'collision' as const })
    const game: Game = { ...draft.game, ...(category ? { category: category.key } : {}) }
    const incomplete = getIncompleteGameFields(game)
    if (incomplete.length) return release({ kind: 'invalid' as const, fields: incomplete })
    if (!isGame(game)) return release({ kind: 'invalid' as const, fields: ['Game data'] })
    const publication = await games.publish(game, category, draft.publishMode, draft.id, draft.revision)
    if (publication.kind === 'category-conflict') return release({ kind: 'collision' as const })
    if (publication.kind === 'game-conflict') return release({ kind: 'conflict' as const })
    if (publication.kind === 'draft-conflict') return { kind: 'conflict' as const }
    return { kind: 'saved' as const, game: publication.game }
  } catch (cause) {
    await releaseClaim(drafts, draft)
    throw cause
  }
}

async function publishSessionDraft(drafts: SessionDraftStore, sessions: SessionStore, id: string, initial?: SessionDraft) {
  const claim = await claimDraft(drafts, id, initial)
  if (claim.kind !== 'claimed') return claim
  const draft: SessionDraft = claim.draft
  const release = async <Kind extends 'invalid' | 'conflict'>(kind: Kind) => { await releaseClaim(drafts, draft); return { kind } as const }
  try {
    if (!draft.session.games.length || !isSessionPlan(draft.session) || !isSessionDraftDate(draft.session.date.slice(0, 10))) return release('invalid')
    const mode = draft.publishMode === 'replace' && draft.sourceSessionId ? 'replace' : 'create'
    const session = mode === 'replace' ? { ...draft.session, id: draft.sourceSessionId! } : draft.session
    const published = await sessions.publishDraft(session, mode, draft.id, draft.revision)
    if (published.kind === 'session-conflict') return release('conflict')
    if (published.kind === 'draft-conflict') return { kind: 'conflict' as const }
    return published
  } catch (cause) {
    await releaseClaim(drafts, draft)
    throw cause
  }
}

// ---------- Routes ----------

const canPlan = ({ coach, admin }: Context) => Boolean(coach) || admin
const owns = ({ coach, admin }: Context, ownerId?: string | null) => Boolean(coach && ownerId === coach.id) || admin

function ownedSession(session: SessionPlan, coach: Account | null): SessionPlan {
  const { ownerId: _ownerId, ownerName: _ownerName, ...clean } = session
  return coach ? { ...clean, ownerId: coach.id, ownerName: coach.name } : clean
}

async function gameDraftRoutes({ request, url, deps, admin }: Context) {
  if (!admin) return error('Admin sign-in required.', 401)
  const drafts = deps.draftStore
  if (url.pathname === '/api/game-drafts') {
    if (request.method === 'GET') return json({ drafts: await drafts.list() })
    if (request.method !== 'POST') return error('Method not allowed.', 405)
    const parsed = await readJson(request)
    if (parsed.kind === 'response') return parsed.response
    const body = parsed.value
    if (!isGameDraft(body) || body.isPublishing) return error('A valid game draft is required.', 400)
    // One open draft per library game: reuse it, also when another request created it first.
    const openDraft = () => body.sourceGameId === null ? null : drafts.findBySourceGameId(body.sourceGameId)
    const existing = await openDraft()
    if (existing) return json({ draft: existing })
    const created = await drafts.create(body)
    if (created) return json({ draft: created }, 201)
    const raced = await openDraft()
    return raced ? json({ draft: raced }) : error('A draft with that id already exists.', 409)
  }
  const publishId = pathId(url.pathname, '/api/game-drafts/', '/publish')
  if (publishId) {
    if (request.method !== 'POST') return error('Method not allowed.', 405)
    const published = await publishGameDraft(drafts, deps.gameStore, publishId)
    if (published.kind === 'missing') return error('Draft not found.', 404)
    if (published.kind === 'invalid') return error(`Complete the following: ${published.fields.join(', ')}.`, 400)
    if (published.kind === 'collision') return error('That category already exists.', 409)
    if (published.kind === 'conflict') return error('The final game could not be saved.', 409)
    if (published.kind === 'publishing') return error('The draft is already being published.', 409)
    deps.onMutate?.('games')
    return json({ game: published.game }, 201)
  }
  const id = pathId(url.pathname, '/api/game-drafts/')
  return id ? draftItem(request, drafts, id, isGameDraftPatch, applyGameDraftPatches, isEmptyGameDraft) : error('Not found.', 404)
}

async function sessionDraftRoutes(context: Context) {
  const { request, url, deps, user, coach, admin } = context
  if (!canPlan(context)) return error('An approved coach account is required.', user ? 403 : 401)
  const drafts = deps.sessionDraftStore
  const ownsSource = async (sourceId: string) => {
    const source = await deps.store.get(sourceId)
    return source && owns(context, source.ownerId) ? source : null
  }
  if (url.pathname === '/api/session-drafts') {
    if (request.method === 'GET') {
      const list = await drafts.list(admin ? undefined : coach?.id)
      return json({ drafts: admin ? list : list.filter(draft => draft.ownerId === coach?.id) })
    }
    if (request.method !== 'POST') return error('Method not allowed.', 405)
    if (!admin && coach && drafts.countByOwner) {
      const count = await drafts.countByOwner(coach.id)
      if (count >= MAX_COACH_SESSION_DRAFTS) return error(`You can keep up to ${MAX_COACH_SESSION_DRAFTS} open session drafts. Publish or discard one before starting another.`, 429)
    }
    const parsed = await readJson(request)
    if (parsed.kind === 'response') return parsed.response
    const draft = parsed.value
    if (!isSessionDraft(draft) || draft.isPublishing) return error('A valid session draft is required.', 400)
    let session = ownedSession(draft.session, coach)
    if (draft.publishMode === 'replace' && draft.sourceSessionId) {
      const source = await ownsSource(draft.sourceSessionId)
      if (!source) return error('You can only edit your own sessions.', 403)
      session = { ...draft.session, ownerId: source.ownerId ?? null, ownerName: source.ownerName ?? null }
    }
    const created = await drafts.create({ ...draft, ownerId: coach?.id ?? null, session })
    return created ? json({ draft: created }, 201) : error('A draft with that id already exists.', 409)
  }
  const publishId = pathId(url.pathname, '/api/session-drafts/', '/publish')
  const id = publishId ?? pathId(url.pathname, '/api/session-drafts/')
  if (!id) return error('Not found.', 404)
  const current = await drafts.get(id)
  if (!current || !owns(context, current.ownerId)) return error('Draft not found.', 404)
  if (!publishId) return draftItem(request, drafts, id, isSessionDraftPatch, applySessionDraftPatches, isEmptySessionDraft, current)
  if (request.method !== 'POST') return error('Method not allowed.', 405)
  if (current.publishMode === 'replace' && current.sourceSessionId && !await ownsSource(current.sourceSessionId)) {
    return error('You can only edit your own sessions.', 403)
  }
  const isNewSession = !(current.publishMode === 'replace' && current.sourceSessionId)
  if (!admin && coach && isNewSession && deps.store.countByOwner) {
    const sessionCount = await deps.store.countByOwner(coach.id)
    if (sessionCount >= MAX_COACH_SESSIONS) return error(`You have reached the limit of ${MAX_COACH_SESSIONS} saved sessions. Delete an older session before publishing another.`, 429)
  }
  const published = await publishSessionDraft(drafts, deps.store, publishId, current)
  if (published.kind === 'missing') return error('Draft not found.', 404)
  if (published.kind === 'invalid') return error('A complete session needs at least one game.', 400)
  if (published.kind === 'publishing') return error('The draft is already being published.', 409)
  if (published.kind === 'conflict') return error('The final session could not be saved.', 409)
  deps.onMutate?.('sessions')
  return json({ session: published.session }, 201)
}

async function sessionRoutes(context: Context) {
  const { request, url, deps, user } = context
  if (url.pathname === '/api/sessions' && request.method === 'GET') {
    const rawLimit = url.searchParams.get('limit')
    const rawOffset = url.searchParams.get('offset')
    const hasPaging = rawLimit !== null || rawOffset !== null
    const limit = rawLimit !== null ? Math.max(1, Math.min(MAX_SESSIONS_LIMIT, Number.parseInt(rawLimit, 10) || MAX_SESSIONS_LIMIT)) : undefined
    const offset = rawOffset !== null ? Math.max(0, Number.parseInt(rawOffset, 10) || 0) : undefined
    const sessions = hasPaging ? await deps.store.list({ limit, offset }) : await deps.store.list()
    return jsonWithEtag(request, { sessions })
  }
  const id = pathId(url.pathname, '/api/sessions/')
  if (!id || request.method !== 'DELETE') return error('Method not allowed.', 405)
  if (!canPlan(context)) return error('An approved coach account is required.', user ? 403 : 401)
  const current = await deps.store.get(id)
  if (!current) return error('Session not found.', 404)
  if (!owns(context, current.ownerId)) return error('You can only delete your own sessions.', 403)
  if (await deps.store.delete(id)) {
    deps.onMutate?.('sessions')
    return noContent()
  }
  return error('Session not found.', 404)
}

async function libraryGames(deps: WorkerDependencies) {
  const [seedGames, customGames, deletedSeedIds] = await Promise.all([
    getSeedGames(),
    deps.gameStore.list(),
    deps.deletedSeedGameStore.list(),
  ])
  return mergeGamesWithOverrides(seedGames, customGames, deletedSeedIds)
}

async function findLibraryGameById(deps: WorkerDependencies, id: string): Promise<Game | null> {
  if (deps.gameStore.get && deps.deletedSeedGameStore.has) {
    const [custom, deleted] = await Promise.all([deps.gameStore.get(id), deps.deletedSeedGameStore.has(id)])
    if (deleted) return null
    if (custom) return normalizeGameTitles(custom)
    return (await getSeedGameById(id)) ?? null
  }
  return (await libraryGames(deps)).find(game => game.id === id) ?? null
}

async function gameRoutes({ request, url, deps, admin }: Context) {
  const { pathname } = url
  const { method } = request
  const games = deps.gameStore
  if (pathname === '/api/games' && method === 'GET') {
    if (deps.loadGamesSnapshot) {
      const snapshot = await deps.loadGamesSnapshot(admin)
      return jsonWithEtag(request, snapshot)
    }
    const [custom, categories, deletedSeedGameIds, simplifiedGameIds, reviewGameIds, seriesPlaces, deletionCandidateGameIds, retiredIds] = await Promise.all([
      games.list(),
      deps.categoryStore.snapshot(),
      deps.deletedSeedGameStore.list(),
      games.listSimplifiedGames ? games.listSimplifiedGames() : Promise.resolve([]),
      games.listReviewGames ? games.listReviewGames() : Promise.resolve([]),
      games.listSeriesPlaces ? games.listSeriesPlaces() : Promise.resolve({}),
      admin ? games.listDeletionCandidates() : undefined,
      getRetiredSeedGameIds(),
    ])
    return jsonWithEtag(request, {
      games: custom.filter(game => !retiredIds.has(game.id)),
      ...categories,
      deletedSeedGameIds,
      simplifiedGameIds,
      reviewGameIds,
      seriesPlaces,
      ...(deletionCandidateGameIds ? { deletionCandidateGameIds } : {}),
    })
  }
  if (!admin) return error('Admin sign-in required.', 401)

  if (pathname === '/api/games/bulk' && method === 'PUT') {
    const parsed = await readJson(request, BULK_JSON_MAX_BYTES)
    if (parsed.kind === 'response') return parsed.response
    const list = field(parsed.value, 'games')
    if (!Array.isArray(list) || list.length > 500 || !list.every(isGame)) return error('A valid list of up to 500 games is required.', 400)
    const unique = [...new Map((list as Game[]).map(game => [game.id, game])).values()]
    const updated = await games.upsertMany(unique)
    deps.onMutate?.('games')
    return json({ updated })
  }

  if (pathname === '/api/categories' && method === 'POST') {
    const parsed = await readJson(request)
    if (parsed.kind === 'response') return parsed.response
    const key = field(parsed.value, 'key'), category = field(parsed.value, 'category')
    if (!isCategoryKey(key) || !isCategoryMeta(category)) return error('A valid category is required.', 400)
    const saved = await deps.categoryStore.upsert(key, category)
    deps.onMutate?.('games')
    return json({ category: saved }, 201)
  }

  const categoryId = pathId(pathname, '/api/categories/')
  if (categoryId && method === 'DELETE') {
    if (!isCategoryKey(categoryId)) return error('A valid category is required.', 400)
    if ((await libraryGames(deps)).some(game => game.category === categoryId)) return error('Move every game out of this category before deleting it.', 409)
    await deps.categoryStore.delete(categoryId)
    deps.onMutate?.('games')
    return noContent()
  }

  const seriesId = pathId(pathname, '/api/series/')
  if (seriesId && method === 'PUT') {
    if (!isCategoryKey(seriesId)) return error('A valid series is required.', 400)
    const parsed = await readJson(request)
    if (parsed.kind === 'response') return parsed.response
    const place = field(parsed.value, 'place')
    if (place !== null && (typeof place !== 'string' || !getPlace(place))) return error('A valid subcategory is required.', 400)
    if (!games.setSeriesPlace) return error('Moving a series is not available.', 501)
    await games.setSeriesPlace(seriesId, place)
    deps.onMutate?.('games')
    return noContent()
  }

  const sourceId = pathId(pathname, '/api/games/', '/session-update')
  if (sourceId && method === 'POST') {
    const parsed = await readJson(request)
    if (parsed.kind === 'response') return parsed.response
    const variation = field(parsed.value, 'variation'), expectedGame = field(parsed.value, 'expectedGame')
    if (!isGame(variation) || !isGame(expectedGame) || expectedGame.id !== sourceId) return error('A complete adjustment and its original library game are required.', 400)
    if (!isSessionGame({ gameId: sourceId, duration: 0, variation })) return error('A valid session adjustment is required.', 400)
    const missing = getIncompleteGameFields(variation)
    if (missing.length) return error(`Complete the following: ${missing.join(', ')}.`, 400)
    const source = await findLibraryGameById(deps, sourceId)
    if (!source) return error('The original library game is no longer available.', 404)
    if (!sameGameContent(source, expectedGame)) return error('The library game has changed. Close this editor and reopen it before updating the library.', 409)
    const updated = await games.updateFromSession(source, updateLibraryGameFromVariation(source, variation))
    if (updated) {
      deps.onMutate?.('both')
      return json({ game: updated })
    }
    return error('The library game changed or has an open editing draft. Resolve that draft and reopen this editor before updating the library.', 409)
  }

  const gameId = pathId(pathname, '/api/games/')
  if (gameId && method === 'PATCH') {
    const parsed = await readJson(request)
    if (parsed.kind === 'response') return parsed.response
    const candidate = field(parsed.value, 'deletionCandidate')
    const simplified = field(parsed.value, 'simplified')
    if (candidate === undefined && simplified === undefined) {
      return error('A deletion candidate or simplified status is required.', 400)
    }
    if (candidate !== undefined && typeof candidate !== 'boolean') return error('A deletion candidate status is required.', 400)
    if (simplified !== undefined && typeof simplified !== 'boolean') return error('A simplified status is required.', 400)
    if (typeof candidate === 'boolean') {
      if (!await games.setDeletionCandidate(gameId, candidate, await isSeedGameId(gameId))) return error('Game not found.', 404)
    }
    if (typeof simplified === 'boolean') {
      if (!games.setSimplifiedGame) return error('Simplified curation is not available.', 501)
      if (!await games.setSimplifiedGame(gameId, simplified, await isAnySeedGameId(gameId))) return error('Game not found.', 404)
    }
    deps.onMutate?.('games')
    return noContent()
  }
  if (gameId && method === 'DELETE') {
    if (await games.delete(gameId, { seed: await isSeedGameId(gameId) })) {
      deps.onMutate?.('games')
      return noContent()
    }
    return error('Game not found.', 404)
  }
  return error('Method not allowed.', 405)
}

const ROUTES: [base: string, handle: (context: Context) => Promise<Response>, failure: string][] = [
  ['/api/game-drafts', gameDraftRoutes, 'Unable to access live game drafts.'],
  ['/api/session-drafts', sessionDraftRoutes, 'Unable to access live session drafts.'],
  ['/api/sessions', sessionRoutes, 'Unable to access shared sessions.'],
  ['/api/games', gameRoutes, 'Unable to access shared games.'],
  ['/api/categories', gameRoutes, 'Unable to access shared games.'],
  ['/api/series', gameRoutes, 'Unable to access shared games.'],
]

export function createWorker(deps: WorkerDependencies) {
  return {
    async fetch(request: Request): Promise<Response> {
      const url = new URL(request.url)
      const route = ROUTES.find(([base]) => url.pathname === base || url.pathname.startsWith(`${base}/`))
      if (!route) return error('Not found.', 404)
      const user = (await deps.getUser?.(request)) ?? null
      const context: Context = { request, url, deps, user, coach: user?.status === 'active' ? user : null, admin: await deps.isAdmin(request) }
      try {
        return await route[1](context)
      } catch (cause) {
        console.error('Worker route failed', request.method, url.pathname, cause instanceof Error ? cause.message : String(cause))
        return error(route[2], 500)
      }
    },
  }
}

async function accountRoutes(request: Request, url: URL, accounts: D1AccountStore, auth: PasswordAuth, user: Account | null, isAdmin: boolean) {
  if (url.pathname === '/api/account/sign-out' && request.method === 'POST') {
    await auth.signOut(request)
    return new Response(null, { status: 303, headers: { location: '/?account=1', 'cache-control': 'no-store', 'set-cookie': sessionCookie(''), ...SECURITY_HEADERS } })
  }
  if (url.pathname === '/api/account' && request.method === 'GET') {
    return json({ user, isAdmin, canManageAdmins: canManageAdministrators(user) })
  }
  if (url.pathname !== '/api/accounts') return null
  if (!isAdmin || !user) return error('Admin access is required.', 403)
  if (request.method === 'GET') {
    return json({ users: (await accounts.list()).map(account => ({ ...account, isOwner: isOwnerEmail(account.email) })) })
  }
  if (request.method !== 'PATCH') return error('Method not allowed.', 405)
  const parsed = await readJson(request, 8192)
  if (parsed.kind === 'response') return parsed.response
  const body = parsed.value
  const id = field(body, 'id'), role = field(body, 'role'), status = field(body, 'status')
  if (typeof id !== 'string' || (role !== 'admin' && role !== 'coach') || (status !== 'active' && status !== 'disabled')) return error('Choose a valid role and account status.', 400)
  const target = await accounts.get(id)
  if (!target) return error('User not found.', 404)
  const targetIsOwner = target.email.trim().toLowerCase() === ownerEmail
  if ((role === 'admin' || target.role === 'admin' || targetIsOwner) && !canManageAdministrators(user)) return error('Only Johannes can change administrator access.', 403)
  if (targetIsOwner && (role !== 'admin' || status !== 'active')) return error('The owner must remain an active administrator.', 409)
  if (!await accounts.updateAuthorized(id, role, status, user.id)) return error('Account access changed, or this is the last password-enabled admin. Refresh and try again.', 409)
  return json({ user: await accounts.get(id) })
}

const STATIC_FILE_PATH = /^\/(?:assets|audio|fonts|img)\//

/**
 * Only paths with no matching static file get here. App routes get index.html; a missing file is a real, uncached 404.
 * Sending index.html for it would be stored for a year under the /assets/* cache rule in public/_headers.
 */
function serveUnmatchedPath(request: Request, url: URL, environment: SiteEnvironment): Promise<Response> | Response {
  if (STATIC_FILE_PATH.test(url.pathname)) {
    return new Response('Not found.', { status: 404, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' } })
  }
  return environment.ASSETS.fetch(new Request(new URL('/', url), request))
}

export default {
  async fetch(request: Request, environment: SiteEnvironment): Promise<Response> {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) return serveUnmatchedPath(request, url, environment)
    if (crossSiteWrite(request, url)) return error('Cross-site writes are not allowed.', 403)
    configureOwner(environment)
    try {
      const db = environment.DB

      // Fast path for public unpaged GET /api/sessions: avoids auth D1 query and reuses warm isolate snapshot.
      if (request.method === 'GET' && url.pathname === '/api/sessions' && !url.searchParams.has('limit') && !url.searchParams.has('offset')) {
        const cache = getDbCache(db)
        const cached = cache.get('sessions')
        if (cached && cached.expiresAt > Date.now()) {
          return responseFromCachedEntry(request, cached)
        }
        const sessions = await new D1SessionStore(db).list()
        return await jsonWithEtag(request, { sessions }, entry => {
          cache.set('sessions', { ...entry, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS })
        })
      }

      const accounts = new D1AccountStore(db)
      const auth = new PasswordAuth(db)
      const user = await auth.user(request)
      const isAdmin = user?.status === 'active' && user.role === 'admin'

      // Fast path for public non-admin GET /api/games: 1-query UNION ALL snapshot + short warm isolate cache.
      if (request.method === 'GET' && url.pathname === '/api/games' && !isAdmin) {
        const cache = getDbCache(db)
        const cached = cache.get('games')
        if (cached && cached.expiresAt > Date.now()) {
          return responseFromCachedEntry(request, cached)
        }
        const snapshot = await queryGamesSnapshotSingleTrip(db, false)
        return await jsonWithEtag(request, snapshot, entry => {
          cache.set('games', { ...entry, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS })
        })
      }

      if (url.pathname.startsWith('/api/auth/')) return await passwordRoutes(request, auth, accounts, user, isAdmin)
      const accountResponse = await accountRoutes(request, url, accounts, auth, user, isAdmin)
      if (accountResponse) return accountResponse
      return await createWorker({
        store: new D1SessionStore(db),
        gameStore: new D1CustomGameStore(db),
        categoryStore: new D1CustomCategoryStore(db),
        deletedSeedGameStore: new D1DeletedSeedGameStore(db),
        draftStore: new D1GameDraftStore(db),
        sessionDraftStore: new D1SessionDraftStore(db),
        isAdmin: async () => isAdmin,
        getUser: async () => user,
        loadGamesSnapshot: includeDeletionCandidates => queryGamesSnapshotSingleTrip(db, includeDeletionCandidates),
        onMutate: scope => invalidateDbCache(db, scope),
      }).fetch(request)
    } catch (cause) {
      console.error('Account or request storage failed', cause instanceof Error ? cause.message : 'Unknown error')
      return error('Unable to access your account. Please try again.', 503)
    }
  },
}
