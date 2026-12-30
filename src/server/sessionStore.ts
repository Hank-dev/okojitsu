import { isSessionPlan } from '../sharedSessions'
import { sortSessionsByDateDescending } from '../sessions'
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

export type SessionListOptions = {
  limit?: number
  offset?: number
}

export interface SessionStore {
  list(options?: SessionListOptions): Promise<SessionPlan[]>
  get(id: string): Promise<SessionPlan | null>
  countByOwner?(ownerId: string): Promise<number>
  publishDraft(session: SessionPlan, mode: SessionDraftPublishMode, draftId: string, claimedRevision: number): Promise<SessionPublicationResult>
  delete(id: string): Promise<boolean>
}

export type SessionPublicationResult =
  | { kind: 'saved'; session: SessionPlan }
  | { kind: 'session-conflict' }
  | { kind: 'draft-conflict' }

type PayloadRow = { id: string; payload_json: string }

const DEFAULT_SESSION_LIST_LIMIT = 500
const MAX_SESSION_LIST_LIMIT = 500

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

  async list(options?: SessionListOptions) {
    const limit = Math.max(1, Math.min(MAX_SESSION_LIST_LIMIT, Math.floor(options?.limit ?? DEFAULT_SESSION_LIST_LIMIT)))
    const offset = Math.max(0, Math.floor(options?.offset ?? 0))
    const result = await this.db
      .prepare('SELECT id, payload_json FROM sessions ORDER BY updated_at DESC LIMIT ? OFFSET ?')
      .bind(limit, offset)
      .all<PayloadRow>()

    return sortSessionsByDateDescending(result.results.flatMap((row) => {
      const session = parsePayload(row.payload_json)
      return session ? [session] : []
    }))
  }

  async get(id: string) {
    const result = await this.db.prepare('SELECT id, payload_json FROM sessions WHERE id = ? LIMIT 1')
      .bind(id).all<PayloadRow>()
    return result.results[0] ? parsePayload(result.results[0].payload_json) : null
  }

  async countByOwner(ownerId: string) {
    const result = await this.db.prepare('SELECT count(*) AS count FROM sessions WHERE owner_id = ?')
      .bind(ownerId).all<{ count: number }>()
    return Number(result.results[0]?.count ?? 0)
  }

  async create(session: SessionPlan) {
    const timestamp = now()
    const result = await this.db
      .prepare('INSERT OR IGNORE INTO sessions (id, owner_id, payload_json, is_seed, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(session.id, session.ownerId ?? null, payload(session), 0, timestamp, timestamp)
      .run()

    return changes(result) > 0 ? session : null
  }

  async publishDraft(session: SessionPlan, mode: SessionDraftPublishMode, draftId: string, claimedRevision: number): Promise<SessionPublicationResult> {
    const timestamp = now()
    const claimFence = "EXISTS (SELECT 1 FROM session_drafts WHERE id = ? AND revision = ? AND json_extract(payload_json, '$.isPublishing') = 1)"
    const targetFence = 'EXISTS (SELECT 1 FROM sessions WHERE id = ?)'
    const write = mode === 'create'
      ? this.db.prepare(`INSERT INTO sessions (id, owner_id, payload_json, is_seed, created_at, updated_at) SELECT ?, ?, ?, 0, ?, ? WHERE ${claimFence}`)
        .bind(session.id, session.ownerId ?? null, payload(session), timestamp, timestamp, draftId, claimedRevision)
      : this.db.prepare(`UPDATE sessions SET owner_id = ?, payload_json = ?, updated_at = ? WHERE id = ? AND ${claimFence}`)
        .bind(session.ownerId ?? null, payload(session), timestamp, session.id, draftId, claimedRevision)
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
    const [result] = await this.db.batch([
      this.db.prepare('DELETE FROM sessions WHERE id = ?').bind(id),
      this.db.prepare('DELETE FROM class_reviews WHERE session_id = ?').bind(id),
    ])
    return changes(result) > 0
  }
}
