import { isCategoryKey, parseCategoryPayload, parseGamePayload } from '../sharedGames'
import type { DraftPublishMode } from '../sharedGameDrafts'
import type { CategoryMeta, CategoryMetaMap, Game } from '../types'
import type { D1Database, D1RunResult } from './sessionStore'
import { createSessionGameVariation, sameGameContent } from '../sessionGameVariations'
import { SEED_GAMES } from '../gameCatalogue'
import { LEG_LOCKS, legLockGroupLabel, type LegLockMove } from '../legLockTaxonomy'
import initialLegLockMoves from './legLockTaxonomyRollout.json'

export type D1CustomContentDatabase = D1Database
const LEG_LOCK_TAXONOMY_ROLLOUT = 'leg-lock-taxonomy-v1'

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
  create(game: Game): Promise<Game | null>
  replace(id: string, game: Game): Promise<Game | null>
  updateFromSession(source: Game, game: Game): Promise<Game | null>
  publishWithCategory(
    game: Game,
    pendingCategory: PendingCategoryPublication,
    mode: DraftPublishMode,
    draftId: string,
    claimedRevision: number,
  ): Promise<PendingCategoryPublicationResult>
  publishWithoutCategory(
    game: Game,
    mode: DraftPublishMode,
    draftId: string,
    claimedRevision: number,
  ): Promise<PendingCategoryPublicationResult>
  delete(id: string, options?: { seed: boolean }): Promise<boolean>
  importMissing(games: Game[]): Promise<number>
  upsertMany(games: Game[]): Promise<number>
  organizeLegLocks?(moves: LegLockMove[]): Promise<boolean>
  listDeletionCandidates?(): Promise<string[]>
  setDeletionCandidate?(id: string, candidate: boolean, seed: boolean): Promise<boolean>
}

export interface CategoryStore {
  snapshot(): Promise<{ categories: CategoryMetaMap; deletedCategoryIds: string[] }>
  createIfAbsent(key: string, category: CategoryMeta): Promise<CategoryMeta | null>
  upsert(key: string, category: CategoryMeta): Promise<CategoryMeta>
  delete(key: string): Promise<void>
}

export interface DeletedSeedGameStore {
  list(): Promise<string[]>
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
  constructor(private readonly db: D1CustomContentDatabase) {}

  async list() {
    const result = await this.db
      .prepare('SELECT payload_json FROM custom_games ORDER BY updated_at DESC')
      .all<PayloadRow>()

    return result.results.flatMap(row => {
      const game = parseGamePayload(row.payload_json)
      return game ? [game] : []
    })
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
      if (!previous || !sameGameContent(previous, source)) return null
    } else {
      const seed = SEED_GAMES.find(value => value.id === source.id)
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
    // Capture old instructions and replace the library record in one D1 transaction.
    // JSON edits preserve concurrent session metadata, slot order, duration and notes.
    const preserveSessions = this.db.prepare(`UPDATE sessions SET payload_json = json_set(payload_json, '$.games', json((
      SELECT json_group_array(json(CASE
        WHEN json_extract(value, '$.gameId') = ? AND json_type(value, '$.variation') IS NULL AND json_type(value, '$.snapshot') IS NULL
        THEN json_set(value, '$.snapshot', json(?)) ELSE value END))
      FROM json_each(sessions.payload_json, '$.games')
    ))) WHERE EXISTS (
      SELECT 1 FROM json_each(sessions.payload_json, '$.games')
      WHERE json_extract(value, '$.gameId') = ? AND json_type(value, '$.variation') IS NULL AND json_type(value, '$.snapshot') IS NULL
    ) AND ${fence}`).bind(source.id, snapshot, source.id, ...bindings)
    const timestamp = now()
    const updateGame = this.db.prepare(`INSERT INTO custom_games (id, payload_json, created_at, updated_at)
      SELECT ?, ?, ?, ? WHERE ${fence}
      ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`)
      .bind(source.id, payload(persistedGame), timestamp, timestamp, ...bindings)
    const results = await this.db.batch([preserveSessions, updateGame])
    return changes(results[1]) > 0 ? persistedGame : null
  }

  async publishWithCategory(
    game: Game,
    pendingCategory: PendingCategoryPublication,
    mode: DraftPublishMode,
    draftId: string,
    claimedRevision: number,
  ) {
    return this.publishClaimedGame(game, pendingCategory, mode, draftId, claimedRevision)
  }

  async publishWithoutCategory(game: Game, mode: DraftPublishMode, draftId: string, claimedRevision: number) {
    return this.publishClaimedGame(game, null, mode, draftId, claimedRevision)
  }

  private async publishClaimedGame(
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
      const categoryBindings = mode === 'replace'
        ? [pendingCategory.key, payload(pendingCategory.category), timestamp, timestamp, draftId, claimedRevision, game.id]
        : [pendingCategory.key, payload(pendingCategory.category), timestamp, timestamp, draftId, claimedRevision]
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

  async listDeletionCandidates() {
    const rows = await this.db.prepare('SELECT game_id FROM game_deletion_candidates').all<{ game_id: string }>()
    return rows.results.map(row => row.game_id)
  }

  async setDeletionCandidate(id: string, candidate: boolean, seed: boolean) {
    if (!candidate) {
      await this.db.prepare('DELETE FROM game_deletion_candidates WHERE game_id = ?').bind(id).run()
      return true
    }
    const result = await this.db.prepare(`
      INSERT INTO game_deletion_candidates (game_id)
      SELECT ? WHERE NOT EXISTS (SELECT 1 FROM deleted_seed_games WHERE id = ?)
        AND (? OR EXISTS (SELECT 1 FROM custom_games WHERE id = ?))
      ON CONFLICT(game_id) DO UPDATE SET game_id = excluded.game_id
    `).bind(id, id, Number(seed), id).run()
    return changes(result) > 0
  }

  async delete(id: string, options?: { seed: boolean }) {
    const removal = this.db.prepare('DELETE FROM custom_games WHERE id = ?').bind(id)
    const clearCandidate = this.db.prepare('DELETE FROM game_deletion_candidates WHERE game_id = ?').bind(id)
    if (options?.seed) {
      await this.db.batch([
        this.db.prepare('INSERT OR IGNORE INTO deleted_seed_games (id, deleted_at) VALUES (?, ?)').bind(id, now()),
        removal,
        clearCandidate,
      ])
      return true
    }
    const [result] = await this.db.batch([removal, clearCandidate])
    return changes(result) > 0
  }

  async importMissing(games: Game[]) {
    if (games.length === 0) return 0

    const timestamp = now()
    const results = await this.db.batch(games.map(game => this.db
      .prepare('INSERT OR IGNORE INTO custom_games (id, payload_json, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .bind(game.id, payload(game), timestamp, timestamp)))

    return results.reduce((total, result) => total + changes(result), 0)
  }

  async upsertMany(games: Game[]) {
    if (games.length === 0) return 0
    const timestamp = now()
    const results = await this.db.batch(games.map(game => this.db
      .prepare('INSERT INTO custom_games (id, payload_json, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at')
      .bind(game.id, payload(game), timestamp, timestamp)))
    return results.reduce((total, result) => total + changes(result), 0)
  }

  async applyInitialLegLockTaxonomy() {
    if (await this.hasLegLockTaxonomyRollout()) return
    const applied = await this.organizeLegLocks(initialLegLockMoves, LEG_LOCK_TAXONOMY_ROLLOUT)
    if (!applied && !await this.hasLegLockTaxonomyRollout()) {
      throw new Error('The published Leg Locks rollout no longer matches the current catalogue.')
    }
  }

  private async hasLegLockTaxonomyRollout() {
    const marker = await this.db.prepare('SELECT key FROM session_bootstrap WHERE key = ?')
      .bind(LEG_LOCK_TAXONOMY_ROLLOUT).all<{ key: string }>()
    return marker.results.length > 0
  }

  async organizeLegLocks(moves: LegLockMove[], rolloutKey: string | null = null) {
    const timestamp = now()
    const seeds = new Map(SEED_GAMES.filter(game => game.category === LEG_LOCKS).map(game => [game.id, game]))
    const input = moves.map(move => ({
      id: move.id,
      from: move.from,
      label: legLockGroupLabel(move.to),
      seed: seeds.get(move.id) ?? null,
    }))
    // Check the whole preview before writing. Change taxonomy in the current
    // record so simultaneous edits to instructions and progression survive.
    const update = this.db.prepare(`
      WITH requested AS (
        SELECT json_extract(value, '$.id') AS id,
               json_extract(value, '$.from.subcategory') AS previous,
               json_extract(value, '$.from.subcategories') AS previous_extra,
               json_extract(value, '$.label') AS label,
               json_extract(value, '$.seed') AS seed
        FROM json_each(?)
      ), current_games AS MATERIALIZED (
        SELECT requested.*, coalesce(custom_games.payload_json, requested.seed) AS game,
               deleted_seed_games.id AS deleted_id
        FROM requested
        LEFT JOIN custom_games USING (id)
        LEFT JOIN deleted_seed_games USING (id)
      )
      INSERT INTO custom_games (id, payload_json, created_at, updated_at)
      SELECT id, json_remove(json_set(game, '$.subcategory', label), '$.subcategories'), ?, ?
      FROM current_games
      WHERE NOT EXISTS (SELECT 1 FROM session_bootstrap WHERE key = ?)
      AND NOT EXISTS (
        SELECT 1 FROM current_games
        WHERE deleted_id IS NOT NULL OR json_extract(game, '$.category') IS NOT ?
           OR json_extract(game, '$.subcategory') IS NOT previous
           OR json_extract(game, '$.subcategories') IS NOT previous_extra
      )
      ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at
    `).bind(payload(input), timestamp, timestamp, rolloutKey, LEG_LOCKS)

    if (!rolloutKey) return changes(await update.run()) === moves.length
    // Both statements run in one transaction. Record completion only when
    // every reviewed assignment exists, even if a prior attempt applied it.
    const markComplete = this.db.prepare(`
      INSERT OR IGNORE INTO session_bootstrap (key, completed_at)
      SELECT ?, ? WHERE NOT EXISTS (
        SELECT 1 FROM json_each(?) AS expected
        LEFT JOIN custom_games ON custom_games.id = json_extract(expected.value, '$.id')
        LEFT JOIN deleted_seed_games ON deleted_seed_games.id = custom_games.id
        WHERE deleted_seed_games.id IS NOT NULL OR json_extract(payload_json, '$.category') IS NOT ?
          OR json_extract(payload_json, '$.subcategory') IS NOT json_extract(expected.value, '$.label')
          OR json_extract(payload_json, '$.subcategories') IS NOT NULL
      )
    `).bind(rolloutKey, timestamp, payload(input.map(({ id, label }) => ({ id, label }))), LEG_LOCKS)
    const [result, marker] = await this.db.batch([update, markComplete])
    return changes(result) === moves.length || changes(marker) === 1
  }
}

export class D1DeletedSeedGameStore implements DeletedSeedGameStore {
  constructor(private readonly db: D1CustomContentDatabase) {}

  async list() {
    const result = await this.db.prepare('SELECT id FROM deleted_seed_games').all<{ id: string }>()
    return result.results.map(row => row.id)
  }

}

export class D1CustomCategoryStore implements CategoryStore {
  constructor(private readonly db: D1CustomContentDatabase) {}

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

  async createIfAbsent(key: string, category: CategoryMeta) {
    const timestamp = now()
    const result = await this.db
      .prepare('INSERT OR IGNORE INTO custom_categories (id, payload_json, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .bind(key, payload(category), timestamp, timestamp)
      .run()
    return changes(result) > 0 ? category : null
  }


  async delete(key: string) {
    const timestamp = now()
    await this.db
      .prepare('INSERT INTO custom_categories (id, payload_json, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at')
      .bind(key, '{"deleted":true}', timestamp, timestamp)
      .run()
  }
}
