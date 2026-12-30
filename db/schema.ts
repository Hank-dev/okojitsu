import { sql } from 'drizzle-orm'
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

export const accounts = sqliteTable('accounts', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  role: text('role').notNull().default('coach'),
  status: text('status').notNull().default('pending'),
  createdAt: text('created_at').notNull(),
}, table => [
  uniqueIndex('uq_accounts_email_norm').on(sql`lower(trim(${table.email}))`),
])

export const accountSettings = sqliteTable('account_settings', {
  key: text('key').primaryKey(),
})

export const accountPasswords = sqliteTable('account_passwords', {
  accountId: text('account_id').primaryKey().references(() => accounts.id),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
})

export const accountSessions = sqliteTable('account_sessions', {
  tokenHash: text('token_hash').primaryKey(),
  accountId: text('account_id').notNull().references(() => accounts.id),
  expiresAt: integer('expires_at').notNull(),
}, table => [
  index('idx_account_sessions_account').on(table.accountId),
  index('idx_account_sessions_expires_at').on(table.expiresAt),
])

export const accountInvites = sqliteTable('account_invites', {
  tokenHash: text('token_hash').primaryKey(),
  accountId: text('account_id').notNull().unique().references(() => accounts.id),
  expiresAt: integer('expires_at').notNull(),
})

export const authAttempts = sqliteTable('auth_attempts', {
  key: text('key').primaryKey(),
  attempts: integer('attempts').notNull(),
  expiresAt: integer('expires_at').notNull(),
}, table => [
  index('idx_auth_attempts_expires_at').on(table.expiresAt),
])

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id'),
  payloadJson: text('payload_json').notNull(),
  isSeed: integer('is_seed').notNull().default(0),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [
  index('idx_sessions_updated_at').on(table.updatedAt),
  index('idx_sessions_owner_updated').on(table.ownerId, table.updatedAt),
])

export const sessionBootstrap = sqliteTable('session_bootstrap', {
  key: text('key').primaryKey(),
  completedAt: text('completed_at').notNull(),
})

export const customGames = sqliteTable('custom_games', {
  id: text('id').primaryKey(),
  payloadJson: text('payload_json').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [
  index('idx_custom_games_updated_at').on(table.updatedAt),
])

export const deletedSeedGames = sqliteTable('deleted_seed_games', {
  id: text('id').primaryKey(),
  deletedAt: text('deleted_at').notNull(),
})

/** Games an admin moved out of the library (0), or back into it (1) although `retiredGames.ts` leaves them out. */
export const libraryMoves = sqliteTable('library_moves', {
  gameId: text('game_id').primaryKey().notNull(),
  inLibrary: integer('in_library').notNull(),
  movedAt: text('moved_at').notNull(),
})

export const gameDeletionCandidates = sqliteTable('game_deletion_candidates', {
  gameId: text('game_id').primaryKey().notNull(),
})

export const simplifiedGames = sqliteTable('simplified_games', {
  gameId: text('game_id').primaryKey().notNull(),
  createdAt: text('created_at').notNull(),
  /** 'E' while the coaches decide whether a game from Eirik's collection stays; empty for a normal promotion. */
  review: text('review'),
})

/** Numbered series of Simplified that an admin moved to another subcategory. Ids: `ALL_SERIES` and `FINDER_PLACES`. */
export const seriesPlaces = sqliteTable('series_places', {
  seriesId: text('series_id').primaryKey().notNull(),
  placeId: text('place_id').notNull(),
  updatedAt: text('updated_at').notNull(),
})

export const customCategories = sqliteTable('custom_categories', {
  id: text('id').primaryKey(),
  payloadJson: text('payload_json').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [
  index('idx_custom_categories_updated_at').on(table.updatedAt),
])

export const gameDrafts = sqliteTable('game_drafts', {
  id: text('id').primaryKey(),
  sourceGameId: text('source_game_id'),
  payloadJson: text('payload_json').notNull(),
  revision: integer('revision').notNull().default(0),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [
  index('idx_game_drafts_updated_at').on(table.updatedAt),
  uniqueIndex('uq_game_drafts_source_game').on(table.sourceGameId).where(sql`${table.sourceGameId} is not null`),
])

export const sessionDrafts = sqliteTable('session_drafts', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id'),
  payloadJson: text('payload_json').notNull(),
  revision: integer('revision').notNull().default(0),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [
  index('idx_session_drafts_updated_at').on(table.updatedAt),
  index('idx_session_drafts_owner_updated').on(table.ownerId, table.updatedAt),
])

/** How a class went. Kept apart from `sessions`, whose list is public. */
export const classReviews = sqliteTable('class_reviews', {
  sessionId: text('session_id').primaryKey().notNull(),
  note: text('note').notNull(),
  /** Game id → 'again', 'change' or 'drop'. */
  gamesJson: text('games_json').notNull(),
  updatedAt: text('updated_at').notNull(),
})
