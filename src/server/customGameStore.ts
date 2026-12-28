import { isCategoryKey, parseCategoryPayload, parseGamePayload } from '../sharedGames'
import type { DraftPublishMode } from '../sharedGameDrafts'
import type { CategoryMeta, CategoryMetaMap, Game } from '../types'
import type { D1Database, D1RunResult } from './sessionStore'
import { createSessionGameVariation, sameGameContent } from '../sessionGameVariations'
import { getSeedGameById } from './seedCatalogue'
import { normalizeGameTitles } from '../gameTitles'

export type PendingCategoryPublication = {
  key: string
  category: CategoryMeta
}

export type PendingCategoryPublicationResult =
  | { kind: 'saved'; game: Game }
  | { kind: 'category-conflict' }
  | { kind: 'game-conflict' }
  | { kind: 'draft-conflict' }

export interface CustomGameStore {
  list(): Promise<Game[]>
  get?(id: string): Promise<Game | null>
  updateFromSession(source: Game, game: Game): Promise<Game | null>
  /** Publishes a claimed draft (and its new category) in one transaction. */
  publish(
    game: Game,
    pendingCategory: PendingCategoryPublication | null,
    mode: DraftPublishMode,
    draftId: string,
    claimedRevision: number,
  ): Promise<PendingCategoryPublicationResult>
  delete(id: string, options?: { seed: boolean }): Promise<boolean>
  upsertMany(games: Game[]): Promise<number>
  setSeriesPlace?(seriesId: string, placeId: string | null): Promise<void>
  /** Ids of games left out in the code that an admin brought back. */
  restoredIds?(): Promise<string[]>
  setLibraryMove?(id: string, inLibrary: boolean | null): Promise<void>
}

export interface CategoryStore {
  snapshot(): Promise<{ categories: CategoryMetaMap; deletedCategoryIds: string[] }>
  upsert(key: string, category: CategoryMeta): Promise<CategoryMeta>
  delete(key: string): Promise<void>
}

export interface DeletedSeedGameStore {
  list(): Promise<string[]>
  has?(id: string): Promise<boolean>
}

function now() {
  return new Date().toISOString()
}

function changes(result: D1RunResult) {
  return Number(result.meta?.changes ?? 0)
}

function payload(value: unknown) {
  return JSON.stringify(value)
}

function publicationConflict(error: unknown): 'category-conflict' | 'game-conflict' | null {
  const message = error instanceof Error ? error.message : ''
  if (/(?:UNIQUE|PRIMARY KEY) constraint failed:\s*custom_categories\.id/i.test(message)) return 'category-conflict'
  if (/(?:UNIQUE|PRIMARY KEY) constraint failed:\s*custom_games\.id/i.test(message)) return 'game-conflict'
  return null
}

type PayloadRow = { payload_json: string }
type CategoryRow = { id: string; payload_json: string }

export class D1CustomGameStore implements CustomGameStore {
  constructor(private readonly db: D1Database) {}

  async list() {
    const result = await this.db
      .prepare('SELECT payload_json FROM custom_games ORDER BY updated_at DESC')
      .all<PayloadRow>()

    return result.results.flatMap(row => {
      const game = parseGamePayload(row.payload_json)
      return game ? [game] : []
    })
  }

  async get(id: string) {
    const result = await this.db
      .prepare('SELECT payload_json FROM custom_games WHERE id = ? LIMIT 1')
      .bind(id)
      .all<PayloadRow>()
    return result.results[0] ? parseGamePayload(result.results[0].payload_json) : null
  }

  async create(game: Game) {
    const timestamp = now()
    const result = await this.db
      .prepare('INSERT OR IGNORE INTO custom_games (id, payload_json, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .bind(game.id, payload(game), timestamp, timestamp)
      .run()

    return changes(result) > 0 ? game : null
  }

  async replace(id: string, game: Game) {
    const result = await this.db
      .prepare('UPDATE custom_games SET payload_json = ?, updated_at = ? WHERE id = ?')
      .bind(payload(game), now(), id)
      .run()

    return changes(result) > 0 ? game : null
  }

  async updateFromSession(source: Game, game: Game): Promise<Game | null> {
    const rows = await this.db.prepare('SELECT payload_json FROM custom_games WHERE id = ? LIMIT 1').bind(source.id).all<PayloadRow>()
    const previousPayload = rows.results[0]?.payload_json
    if (previousPayload) {
      const previous = parseGamePayload(previousPayload)
      if (!previous || !sameGameContent(normalizeGameTitles(previous), source)) return null
    } else {
      const seed = await getSeedGameById(source.id)
      if (!seed || !sameGameContent(seed, source)) return null
    }
    const fence = `${previousPayload
      ? 'EXISTS (SELECT 1 FROM custom_games WHERE id = ? AND payload_json = ?)'
      : 'NOT EXISTS (SELECT 1 FROM custom_games WHERE id = ?)'}
      AND NOT EXISTS (SELECT 1 FROM deleted_seed_games WHERE id = ?)
      AND NOT EXISTS (SELECT 1 FROM game_drafts WHERE source_game_id = ?)`
    const bindings = [source.id, ...(previousPayload ? [previousPayload] : []), source.id, source.id]
    const snapshot = payload(createSessionGameVariation(source))
    const persistedGame = game
    const timestamp = now()
    // Capture old instructions and replace the library record in one D1 transaction.
    // JSON edits preserve concurrent session metadata, slot order, duration and notes.
    const preserveSessions = this.db.prepare(`UPDATE sessions SET payload_json = json_set(payload_json, '$.games', json((
      SELECT json_group_array(json(CASE
        WHEN json_extract(value, '$.gameId') = ? AND json_type(value, '$.variation') IS NULL AND json_type(value, '$.snapshot') IS NULL
        THEN json_set(value, '$.snapshot', json(?)) ELSE value END))
      FROM json_each(sessions.payload_json, '$.games')
    ))), updated_at = ? WHERE EXISTS (
      SELECT 1 FROM json_each(sessions.payload_json, '$.games')
      WHERE json_extract(value, '$.gameId') = ? AND json_type(value, '$.variation') IS NULL AND json_type(value, '$.snapshot') IS NULL
    ) AND ${fence}`).bind(source.id, snapshot, timestamp, source.id, ...bindings)
    const updateGame = this.db.prepare(`INSERT INTO custom_games (id, payload_json, created_at, updated_at)
      SELECT ?, ?, ?, ? WHERE ${fence}
      ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`)
      .bind(source.id, payload(persistedGame), timestamp, timestamp, ...bindings)
    const results = await this.db.batch([preserveSessions, updateGame])
    return changes(results[1]) > 0 ? persistedGame : null
  }

  async publish(
    game: Game,
    pendingCategory: PendingCategoryPublication | null,
    mode: DraftPublishMode,
    draftId: string,
    claimedRevision: number,
  ): Promise<PendingCategoryPublicationResult> {
    const timestamp = now()
    const persistedGame = game
    const claimFence = 'EXISTS (SELECT 1 FROM game_drafts WHERE id = ? AND revision = ?)'
    const replacementTarget = 'EXISTS (SELECT 1 FROM custom_games WHERE id = ?)'
    const statements = []

    // D1 runs this batch as one transaction. Every write shares the claimed draft
    // revision predicate, and the final guarded delete is the success fence: if it
    // changes zero rows, no category or game write was eligible to run.
    if (pendingCategory) {
      const categoryFence = mode === 'replace' ? ` AND ${replacementTarget}` : ''
      const categoryClearBindings = mode === 'replace'
        ? [pendingCategory.key, draftId, claimedRevision, game.id]
        : [pendingCategory.key, draftId, claimedRevision]
      const categoryBindings = mode === 'replace'
        ? [pendingCategory.key, payload(pendingCategory.category), timestamp, timestamp, draftId, claimedRevision, game.id]
        : [pendingCategory.key, payload(pendingCategory.category), timestamp, timestamp, draftId, claimedRevision]
      // Allow recreating a previously deleted category while preserving conflict detection for active ones.
      statements.push(this.db
        .prepare(`DELETE FROM custom_categories WHERE id = ? AND payload_json = '{"deleted":true}' AND ${claimFence}${categoryFence}`)
        .bind(...categoryClearBindings))
      statements.push(this.db
        .prepare(`INSERT INTO custom_categories (id, payload_json, created_at, updated_at) SELECT ?, ?, ?, ? WHERE ${claimFence}${categoryFence}`)
        .bind(...categoryBindings))
    }

    if (mode === 'create') {
      statements.push(this.db
        .prepare(`INSERT INTO custom_games (id, payload_json, created_at, updated_at) SELECT ?, ?, ?, ? WHERE ${claimFence}`)
        .bind(game.id, payload(persistedGame), timestamp, timestamp, draftId, claimedRevision))
      statements.push(this.db
        .prepare('DELETE FROM game_drafts WHERE id = ? AND revision = ?')
        .bind(draftId, claimedRevision))
    } else {
      statements.push(this.db
        .prepare(`UPDATE custom_games SET payload_json = ?, updated_at = ? WHERE id = ? AND ${claimFence}`)
        .bind(payload(persistedGame), timestamp, game.id, draftId, claimedRevision))
      statements.push(this.db
        .prepare(`DELETE FROM game_drafts WHERE id = ? AND revision = ? AND ${replacementTarget}`)
        .bind(draftId, claimedRevision, game.id))
    }

    try {
      const results = await this.db.batch(statements)
      if (changes(results.at(-1)!) > 0) return { kind: 'saved', game: persistedGame }

      const matchingClaim = await this.db
        .prepare('SELECT id FROM game_drafts WHERE id = ? AND revision = ? LIMIT 1')
        .bind(draftId, claimedRevision)
        .all<{ id: string }>()
      return matchingClaim.results.length > 0 ? { kind: 'game-conflict' } : { kind: 'draft-conflict' }
    } catch (publishError) {
      const conflict = publicationConflict(publishError)
      if (conflict) return { kind: conflict }
      throw publishError
    }
  }

  /** null puts the series back where the curation has it. */
  async setSeriesPlace(seriesId: string, placeId: string | null) {
    if (placeId === null) {
      await this.db.prepare('DELETE FROM series_places WHERE series_id = ?').bind(seriesId).run()
      return
    }
    await this.db.prepare(`
      INSERT INTO series_places (series_id, place_id, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(series_id) DO UPDATE SET place_id = excluded.place_id, updated_at = excluded.updated_at
    `).bind(seriesId, placeId, now()).run()
  }

  async restoredIds() {
    const result = await this.db.prepare('SELECT game_id AS id FROM library_moves WHERE in_library = 1').all<{ id: string }>()
    return result.results.map(row => row.id)
  }

  /** Moves a game into or out of the library; null puts it where the code has it. The game itself is not changed. */
  async setLibraryMove(id: string, inLibrary: boolean | null) {
    await (inLibrary === null
      ? this.db.prepare('DELETE FROM library_moves WHERE game_id = ?').bind(id)
      : this.db.prepare(`INSERT INTO library_moves (game_id, in_library, moved_at) VALUES (?, ?, ?)
          ON CONFLICT(game_id) DO UPDATE SET in_library = excluded.in_library, moved_at = excluded.moved_at`).bind(id, inLibrary ? 1 : 0, now())).run()
  }

  async delete(id: string, options?: { seed: boolean }) {
    const removal = this.db.prepare('DELETE FROM custom_games WHERE id = ?').bind(id)
    if (options?.seed) {
      await this.db.batch([
        this.db.prepare('INSERT OR IGNORE INTO deleted_seed_games (id, deleted_at) VALUES (?, ?)').bind(id, now()),
        removal,
      ])
      return true
    }
    return changes(await removal.run()) > 0
  }

  async upsertMany(games: Game[]) {
    if (games.length === 0) return 0
    const timestamp = now()
    const results = await this.db.batch(games.map(game => this.db
      .prepare('INSERT INTO custom_games (id, payload_json, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at')
      .bind(game.id, payload(game), timestamp, timestamp)))
    return results.reduce((total, result) => total + changes(result), 0)
  }

}

export class D1DeletedSeedGameStore implements DeletedSeedGameStore {
  constructor(private readonly db: D1Database) {}

  async list() {
    const result = await this.db.prepare('SELECT id FROM deleted_seed_games').all<{ id: string }>()
    return result.results.map(row => row.id)
  }

  async has(id: string) {
    const result = await this.db.prepare('SELECT id FROM deleted_seed_games WHERE id = ? LIMIT 1').bind(id).all<{ id: string }>()
    return result.results.length > 0
  }

}

export class D1CustomCategoryStore implements CategoryStore {
  constructor(private readonly db: D1Database) {}

  async snapshot() {
    const result = await this.db
      .prepare('SELECT id, payload_json FROM custom_categories ORDER BY updated_at DESC')
      .all<CategoryRow>()

    const categories: CategoryMetaMap = {}
    const deletedCategoryIds: string[] = []
    for (const row of result.results) {
      if (!isCategoryKey(row.id)) continue
      if (row.payload_json === '{"deleted":true}') {
        deletedCategoryIds.push(row.id)
        continue
      }
      const category = parseCategoryPayload(row.payload_json)
      if (category) categories[row.id] = category
    }
    return { categories, deletedCategoryIds }
  }

  async upsert(key: string, category: CategoryMeta) {
    const timestamp = now()
    await this.db
      .prepare('INSERT INTO custom_categories (id, payload_json, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at')
      .bind(key, payload(category), timestamp, timestamp)
      .run()
    return category
  }

  async delete(key: string) {
    const timestamp = now()
    await this.db
      .prepare('INSERT INTO custom_categories (id, payload_json, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at')
      .bind(key, '{"deleted":true}', timestamp, timestamp)
      .run()
  }
}
