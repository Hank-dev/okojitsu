import { isSessionPlan } from '../sharedSessions'
import { migrateLegacySessionDates, sortSessionsByDateDescending } from '../sessions'
import type { SessionPlan } from '../types'
import type { SessionDraftPublishMode } from '../sharedSessionDrafts'

export interface D1RunResult {
  meta?: { changes?: number }
}

export interface D1Statement {
  bind(...values: unknown[]): D1Statement
  all<T>(): Promise<{ results: T[] }>
  run(): Promise<D1RunResult>
}

export interface D1Database {
  prepare(query: string): D1Statement
  batch(statements: D1Statement[]): Promise<D1RunResult[]>
}

export interface SessionStore {
  ensureSeedSessions(seedSessions: SessionPlan[]): Promise<void>
  list(): Promise<SessionPlan[]>
  get(id: string): Promise<SessionPlan | null>
  create(session: SessionPlan): Promise<SessionPlan | null>
  replace(id: string, session: SessionPlan): Promise<SessionPlan | null>
  publishDraft(session: SessionPlan, mode: SessionDraftPublishMode, draftId: string, claimedRevision: number): Promise<SessionPublicationResult>
  delete(id: string): Promise<boolean>
  importMissing(sessions: SessionPlan[]): Promise<number>
}

export type SessionPublicationResult =
  | { kind: 'saved'; session: SessionPlan }
  | { kind: 'session-conflict' }
  | { kind: 'draft-conflict' }

const SEED_BOOTSTRAP_KEY = 'seed-sessions-v1'
const SESSION_DATE_MIGRATION_KEY = 'session-dates-v1'
const SESSION_DATE_MIGRATION_REFERENCE = '2026-09-14'

type PayloadRow = { id: string; payload_json: string }
type BootstrapRow = { key: string }

function now() {
  return new Date().toISOString()
}

function changes(result: D1RunResult) {
  return Number(result.meta?.changes ?? 0)
}

function payload(session: SessionPlan) {
  return JSON.stringify(session)
}

function parsePayload(value: string): SessionPlan | null {
  try {
    const parsed: unknown = JSON.parse(value)
    return isSessionPlan(parsed) ? parsed : null
  } catch {
    return null
  }
}

export class D1SessionStore implements SessionStore {
  constructor(private readonly db: D1Database) {}

  private async ensureSessionDates() {
    const bootstrap = await this.db
      .prepare('SELECT key FROM session_bootstrap WHERE key = ? LIMIT 1')
      .bind(SESSION_DATE_MIGRATION_KEY)
      .all<BootstrapRow>()
    if (bootstrap.results.length > 0) return

    const result = await this.db
      .prepare('SELECT id, payload_json FROM sessions')
      .all<PayloadRow>()
    const parsed = result.results.flatMap(row => {
      const session = parsePayload(row.payload_json)
      return session ? [session] : []
    })
    const migrated = migrateLegacySessionDates(parsed, SESSION_DATE_MIGRATION_REFERENCE)
    const timestamp = now()
    const statements = migrated.flatMap((session, index) => {
      if (payload(session) === payload(parsed[index])) return []
      return [this.db.prepare('UPDATE sessions SET payload_json = ?, updated_at = ? WHERE id = ?').bind(payload(session), timestamp, session.id)]
    })
    statements.push(this.db
      .prepare('INSERT OR IGNORE INTO session_bootstrap (key, completed_at) VALUES (?, ?)')
      .bind(SESSION_DATE_MIGRATION_KEY, timestamp))
    await this.db.batch(statements)
  }

  async ensureSeedSessions(seedSessions: SessionPlan[]) {
    const bootstrap = await this.db
      .prepare('SELECT key FROM session_bootstrap WHERE key = ? LIMIT 1')
      .bind(SEED_BOOTSTRAP_KEY)
      .all<BootstrapRow>()

    if (bootstrap.results.length > 0) return

    const timestamp = now()
    const statements = seedSessions.map((session) => this.db
      .prepare('INSERT OR IGNORE INTO sessions (id, payload_json, is_seed, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .bind(session.id, payload(session), 1, timestamp, timestamp))
    statements.push(this.db
      .prepare('INSERT OR IGNORE INTO session_bootstrap (key, completed_at) VALUES (?, ?)')
      .bind(SEED_BOOTSTRAP_KEY, timestamp))

    await this.db.batch(statements)
  }

  async list() {
    await this.ensureSessionDates()
    const result = await this.db
      .prepare('SELECT id, payload_json FROM sessions')
      .all<PayloadRow>()

    return sortSessionsByDateDescending(result.results.flatMap((row) => {
      const session = parsePayload(row.payload_json)
      return session ? [session] : []
    }))
  }

  async get(id: string) {
    await this.ensureSessionDates()
    const result = await this.db.prepare('SELECT id, payload_json FROM sessions WHERE id = ? LIMIT 1')
      .bind(id).all<PayloadRow>()
    return result.results[0] ? parsePayload(result.results[0].payload_json) : null
  }

  async create(session: SessionPlan) {
    const timestamp = now()
    const result = await this.db
      .prepare('INSERT OR IGNORE INTO sessions (id, payload_json, is_seed, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .bind(session.id, payload(session), 0, timestamp, timestamp)
      .run()

    return changes(result) > 0 ? session : null
  }

  async replace(id: string, session: SessionPlan) {
    const result = await this.db
      .prepare('UPDATE sessions SET payload_json = ?, updated_at = ? WHERE id = ?')
      .bind(payload(session), now(), id)
      .run()

    return changes(result) > 0 ? session : null
  }

  async publishDraft(session: SessionPlan, mode: SessionDraftPublishMode, draftId: string, claimedRevision: number): Promise<SessionPublicationResult> {
    const timestamp = now()
    const claimFence = "EXISTS (SELECT 1 FROM session_drafts WHERE id = ? AND revision = ? AND json_extract(payload_json, '$.isPublishing') = 1)"
    const targetFence = 'EXISTS (SELECT 1 FROM sessions WHERE id = ?)'
    const write = mode === 'create'
      ? this.db.prepare(`INSERT INTO sessions (id, payload_json, is_seed, created_at, updated_at) SELECT ?, ?, 0, ?, ? WHERE ${claimFence}`)
        .bind(session.id, payload(session), timestamp, timestamp, draftId, claimedRevision)
      : this.db.prepare(`UPDATE sessions SET payload_json = ?, updated_at = ? WHERE id = ? AND ${claimFence}`)
        .bind(payload(session), timestamp, session.id, draftId, claimedRevision)
    const removeDraft = this.db.prepare(`DELETE FROM session_drafts WHERE id = ? AND revision = ? AND json_extract(payload_json, '$.isPublishing') = 1${mode === 'replace' ? ` AND ${targetFence}` : ''}`)
      .bind(draftId, claimedRevision, ...(mode === 'replace' ? [session.id] : []))

    // D1 batches are transactions: cleanup failure rolls back the final session
    // write, and the shared claim fence prevents publishing a superseded draft.
    try {
      const results = await this.db.batch([write, removeDraft])
      if (changes(results[1]) > 0) return { kind: 'saved', session }
      const claim = await this.db.prepare("SELECT id FROM session_drafts WHERE id = ? AND revision = ? AND json_extract(payload_json, '$.isPublishing') = 1 LIMIT 1")
        .bind(draftId, claimedRevision).all<{ id: string }>()
      return { kind: claim.results.length ? 'session-conflict' : 'draft-conflict' }
    } catch (cause) {
      if (cause instanceof Error && /(?:UNIQUE|PRIMARY KEY) constraint failed:\s*sessions\.id/i.test(cause.message)) {
        return { kind: 'session-conflict' }
      }
      throw cause
    }
  }

  async delete(id: string) {
    const result = await this.db.prepare('DELETE FROM sessions WHERE id = ?').bind(id).run()
    return changes(result) > 0
  }

  async importMissing(sessions: SessionPlan[]) {
    if (sessions.length === 0) return 0

    const timestamp = now()
    const results = await this.db.batch(sessions.map((session) => this.db
      .prepare('INSERT OR IGNORE INTO sessions (id, payload_json, is_seed, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .bind(session.id, payload(session), 0, timestamp, timestamp)))

    return results.reduce((total, result) => total + changes(result), 0)
  }
}
