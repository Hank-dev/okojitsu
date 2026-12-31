import type { SessionGame, SessionPlan } from './types'
import { hasValidParallelGames, isSessionGame } from './sharedSessions'
import { cloneSessionGame } from './sessionGameVariations'
import { sessionDuration } from './sessions'

export type SessionDraftPublishMode = 'create' | 'replace'

export interface SessionDraft {
  /** Creation-day default in the coach's time zone. Older drafts lack this baseline. */
  initialDate?: string
  ownerId?: string | null
  id: string
  sourceSessionId?: string | null
  publishMode?: SessionDraftPublishMode
  session: SessionPlan
  revision: number
  isPublishing: boolean
  createdAt: string
  updatedAt: string
}

export interface SessionDraftSummary {
  ownerId?: string | null
  id: string
  title: string
  updatedAt: string
  publishMode?: SessionDraftPublishMode
  sourceSessionId?: string | null
}

export type SessionDraftPatchPath = 'title' | 'date' | 'level' | 'focus' | 'notes' | 'games'

export type SessionDraftPatch =
  | { path: Exclude<SessionDraftPatchPath, 'games'>; value: string }
  | { path: 'games'; value: SessionGame[] }

const DRAFT_KEYS = new Set(['id', 'ownerId', 'sourceSessionId', 'publishMode', 'initialDate', 'session', 'revision', 'isPublishing', 'createdAt', 'updatedAt'])
const SESSION_KEYS = new Set(['id', 'ownerId', 'ownerName', 'title', 'date', 'duration', 'level', 'focus', 'games', 'notes'])
const GAME_KEYS = new Set(['gameId', 'duration', 'notes', 'variation', 'snapshot', 'kind', 'title', 'text', 'parallelWithPrevious'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

export function isSessionDraftDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function currentLocalDate() {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
}

function hasOnlyKeys(value: Record<string, unknown>, keys: ReadonlySet<string>) {
  return Reflect.ownKeys(value).every(key => typeof key === 'string' && keys.has(key))
}

function isGame(value: unknown): value is SessionGame {
  return isRecord(value)
    && hasOnlyKeys(value, GAME_KEYS)
    && isSessionGame(value)
}

function isSession(value: unknown): value is SessionPlan {
  return isRecord(value)
    && hasOnlyKeys(value, SESSION_KEYS)
    && typeof value.id === 'string' && value.id.trim().length > 0
    && typeof value.title === 'string'
    && (value.date === '' || isTimestamp(value.date))
    && typeof value.duration === 'number' && Number.isFinite(value.duration) && value.duration >= 0
    && typeof value.level === 'string'
    && typeof value.focus === 'string'
    && typeof value.notes === 'string'
    && Array.isArray(value.games) && value.games.every(isGame)
}

function cloneGames(games: SessionGame[]) {
  return games.map(cloneSessionGame)
}

function cloneSession(session: SessionPlan): SessionPlan {
  return { ...session, games: cloneGames(session.games) }
}

function cloneDraft(draft: SessionDraft): SessionDraft {
  return { ...draft, session: cloneSession(draft.session) }
}

function validGames(games: SessionGame[]) {
  return games.every(isGame) && hasValidParallelGames(games) && new Set(games.map(game => game.gameId)).size === games.length
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const UNNAMED = new Set(['', 'New Session', 'New class', ...WEEKDAYS.map(day => `${day} class`)])

/** What a class is called until the coach names it. */
export function defaultSessionTitle(date: string): string {
  const day = date.slice(0, 10)
  return isSessionDraftDate(day) ? `${WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]} class` : 'New class'
}

/** The title after the date changed: a weekday title follows along, a title the coach wrote stays. */
export function titleForDate(title: string, date: string): string {
  return UNNAMED.has(title.trim()) && isSessionDraftDate(date.slice(0, 10)) ? defaultSessionTitle(date) : title
}

export function createBlankSessionDraft(id: string, level = 'beginner'): SessionDraft {
  if (!id.trim()) throw new Error('Invalid draft id.')
  const timestamp = new Date().toISOString()
  const initialDate = currentLocalDate()
  return {
    id,
    sourceSessionId: null,
    publishMode: 'create',
    initialDate,
    session: { id: `session-${crypto.randomUUID()}`, title: defaultSessionTitle(initialDate), date: initialDate, duration: 0, level, focus: '', notes: '', games: [] },
    revision: 0,
    isPublishing: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}

export function createSessionDraftFromSession(id: string, session: SessionPlan, publishMode: SessionDraftPublishMode = 'create'): SessionDraft {
  if (publishMode !== 'create' && publishMode !== 'replace') throw new Error('Invalid session draft publish mode.')
  const draft = createBlankSessionDraft(id)
  return {
    ...draft,
    sourceSessionId: session.id,
    publishMode,
    session: publishMode === 'replace'
      ? { ...cloneSession(session), date: session.date.slice(0, 10) }
      : { ...cloneSession(session), id: `session-${crypto.randomUUID()}`, title: titleForDate(session.title, draft.session.date), date: draft.session.date },
  }
}

export function isSessionDraftPatch(value: unknown): value is SessionDraftPatch {
  if (!isRecord(value) || typeof value.path !== 'string') return false
  if (value.path === 'games') return Array.isArray(value.value) && validGames(value.value as SessionGame[])
  if (value.path === 'date') return value.value === '' || isSessionDraftDate(value.value)
  return ['title', 'date', 'level', 'focus', 'notes'].includes(value.path) && typeof value.value === 'string'
}

export function applySessionDraftPatches(draft: SessionDraft, patches: SessionDraftPatch[]): SessionDraft {
  const next = cloneDraft(draft)
  for (const patch of patches) {
    if (!isSessionDraftPatch(patch)) throw new Error('Invalid session draft patch.')
    if (patch.path === 'games') next.session.games = cloneGames(patch.value)
    else next.session[patch.path] = patch.value
  }
  next.session.duration = sessionDuration(next.session.games)
  return next
}

export function isSessionDraft(value: unknown): value is SessionDraft {
  return isRecord(value)
    && hasOnlyKeys(value, DRAFT_KEYS)
    && (value.initialDate === undefined || isSessionDraftDate(value.initialDate))
    && typeof value.id === 'string' && value.id.trim().length > 0
    && (value.sourceSessionId === undefined || value.sourceSessionId === null || (typeof value.sourceSessionId === 'string' && value.sourceSessionId.trim().length > 0))
    && (value.publishMode === undefined || value.publishMode === 'create' || value.publishMode === 'replace')
    && isSession(value.session)
    && (value.publishMode !== 'replace' || (typeof value.sourceSessionId === 'string' && value.sourceSessionId === value.session.id))
    && validGames(value.session.games)
    && value.session.duration === sessionDuration(value.session.games)
    && typeof value.revision === 'number' && Number.isInteger(value.revision) && value.revision >= 0
    && typeof value.isPublishing === 'boolean'
    && isTimestamp(value.createdAt) && isTimestamp(value.updatedAt)
}

function patchAtPath(draft: SessionDraft, path: SessionDraftPatchPath): SessionDraftPatch {
  if (path === 'games') return { path, value: cloneGames(draft.session.games) }
  return { path, value: draft.session[path] }
}

/** Nothing worth keeping yet. The level does not count: a new class starts with the coach's usual one. */
export function isEmptySessionDraft(draft: SessionDraft): boolean {
  if (draft.sourceSessionId) return false
  return UNNAMED.has(draft.session.title.trim())
    && draft.session.date === draft.initialDate
    && draft.session.games.length === 0
    && draft.session.focus.trim() === ''
    && draft.session.notes.trim() === ''
}

function canonicalValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalValue)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonicalValue(item)]),
    )
  }
  return value
}

function comparableSessionContent(session: SessionPlan) {
  return {
    title: session.title,
    date: session.date.slice(0, 10),
    level: session.level,
    focus: session.focus,
    notes: session.notes,
    games: session.games.map(cloneSessionGame),
  }
}

/** True when an edit draft matches its published source session with no changes. */
export function isUnchangedSessionEditDraft(draft: SessionDraft, sessions: readonly SessionPlan[]): boolean {
  if (draft.publishMode !== 'replace' || !draft.sourceSessionId) return false
  const source = sessions.find(item => item.id === draft.sourceSessionId)
  if (!source) return false
  return JSON.stringify(canonicalValue(comparableSessionContent(draft.session)))
    === JSON.stringify(canonicalValue(comparableSessionContent(source)))
}

/** Existing replace draft for a published session, so editing it again resumes instead of duplicating. */
export function findExistingEditDraft(drafts: readonly SessionDraftSummary[], sessionId: string): SessionDraftSummary | undefined {
  return drafts.find(draft => draft.publishMode === 'replace' && draft.sourceSessionId === sessionId)
}

/** True when leaving the builder would leave publishable work sitting unpublished as a draft. */
export function shouldPromptBeforeLeavingDraft(draft: SessionDraft, sessions: readonly SessionPlan[]): boolean {
  if (isEmptySessionDraft(draft)) return false
  if (draft.publishMode === 'replace' && draft.sourceSessionId) {
    return !isUnchangedSessionEditDraft(draft, sessions)
  }
  return draft.session.games.length > 0
    && draft.session.title.trim().length > 0
    && isSessionDraftDate(draft.session.date)
}

export function mergeRemoteSessionDraft(local: SessionDraft, remote: SessionDraft, activePath: SessionDraftPatchPath | null): SessionDraft {
  if (remote.revision < local.revision) return cloneDraft(local)
  return activePath ? applySessionDraftPatches(remote, [patchAtPath(local, activePath)]) : cloneDraft(remote)
}
