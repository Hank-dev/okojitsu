import { isClassReviewText, isEmptyReview, type ClassReview, type ClassReviewText } from '../classReviews'
import type { D1Database } from './sessionStore'

type Row = { session_id: string; note: string; games_json: string; updated_at: string }

function parse(row: Row): ClassReview | null {
  try {
    const text = { note: row.note, games: JSON.parse(row.games_json) as unknown }
    return isClassReviewText(text) ? { ...text, sessionId: row.session_id, updatedAt: row.updated_at } : null
  } catch { return null }
}

export interface ClassReviewStore {
  /** The reviews of one coach's own classes, or of every class. */
  list(ownerId?: string): Promise<ClassReview[]>
  /**
   * Saves over the version in `replaces` (null when there was none), so that two phones never overwrite each other unseen.
   * An empty review removes the saved one.
   */
  save(sessionId: string, text: ClassReviewText, replaces: string | null): Promise<{ kind: 'saved'; review: ClassReview | null } | { kind: 'conflict' }>
}

export class D1ClassReviewStore implements ClassReviewStore {
  constructor(private readonly db: D1Database) {}

  async list(ownerId?: string) {
    const query = 'SELECT r.session_id, r.note, r.games_json, r.updated_at FROM class_reviews r JOIN sessions s ON s.id = r.session_id'
    const statement = ownerId ? this.db.prepare(`${query} WHERE s.owner_id = ?`).bind(ownerId) : this.db.prepare(query)
    return (await statement.all<Row>()).results.flatMap(row => parse(row) ?? [])
  }

  async save(sessionId: string, { note, games }: ClassReviewText, replaces: string | null) {
    const review: ClassReview = { sessionId, note: note.trim(), games, updatedAt: new Date().toISOString() }
    const empty = isEmptyReview(review)
    if (empty && replaces === null) return { kind: 'saved' as const, review: null }
    const statement = empty
      ? this.db.prepare('DELETE FROM class_reviews WHERE session_id = ? AND updated_at = ?').bind(sessionId, replaces)
      : replaces === null
        ? this.db.prepare('INSERT OR IGNORE INTO class_reviews (session_id, note, games_json, updated_at) VALUES (?, ?, ?, ?)')
          .bind(sessionId, review.note, JSON.stringify(games), review.updatedAt)
        : this.db.prepare('UPDATE class_reviews SET note = ?, games_json = ?, updated_at = ? WHERE session_id = ? AND updated_at = ?')
          .bind(review.note, JSON.stringify(games), review.updatedAt, sessionId, replaces)
    const changed = Number((await statement.run()).meta?.changes ?? 0) > 0
    return changed ? { kind: 'saved' as const, review: empty ? null : review } : { kind: 'conflict' as const }
  }
}
