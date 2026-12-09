import type { Game, SessionPlan, Skill } from './types'
import { RETIRED_SEED_GAMES } from './retiredGames'
import { sessionCatalogueGameId } from './sessionGameVariations'
import { normalizeGameTitles } from './gameTitles'

export interface LibraryFilters {
  category?: string
  level: string
  type: string
  skill: string
  query: string
}

export const DEFAULT_LIBRARY_FILTERS: LibraryFilters = { level: 'all', type: 'all', skill: 'all', query: '' }

export function mergeGamesWithOverrides(
  seedGames: Game[],
  customGames: Game[],
  deletedSeedGameIds: string[] = [],
): Game[] {
  const deletedIds = new Set(deletedSeedGameIds)
  const customById = new Map(customGames.map(game => [game.id, game]))
  const merged = seedGames
    .filter(game => !deletedIds.has(game.id))
    .map(game => customById.get(game.id) ?? game)
  const seedIds = new Set(seedGames.map(game => game.id))

  // Do not let historical D1 taxonomy overrides resurrect seed games retired via RETIRED_SEED_GAMES.
  return [...merged, ...customGames.filter(game => !seedIds.has(game.id) && !Object.hasOwn(RETIRED_SEED_GAMES, game.id))].map(normalizeGameTitles)
}

/** Combine active library games with Eco Savant's distinct retired seed games (respecting deleted seed IDs). */
export function mergeSavantGames(
  activeGames: readonly Game[],
  savantRetiredGames: readonly Game[],
  deletedSeedGameIds: readonly string[] = [],
): Game[] {
  const deletedIds = new Set(deletedSeedGameIds)
  const existingIds = new Set(activeGames.map(game => game.id))
  return [
    ...activeGames,
    ...savantRetiredGames.filter(game => !existingIds.has(game.id) && !deletedIds.has(game.id)),
  ]
}

export function gameMatchesSearch(game: Game, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  const values = [
    game.title,
    game.source,
    game.startingPosition,
    game.designRationale ?? '',
  ]
  return values.some(value => value.toLowerCase().includes(needle))
}

export function filterGames(games: Game[], filters: LibraryFilters): Game[] {
  return games.filter(game =>
    (filters.category === undefined || filters.category === 'all' || game.category === filters.category) &&
    (filters.level === 'all' || game.level === filters.level) &&
    (filters.type === 'all' || game.type === filters.type) &&
    (filters.skill === 'all' || game.skills.includes(filters.skill as Skill)) &&
    gameMatchesSearch(game, filters.query)
  )
}

export function countGameUsage(sessions: SessionPlan[]): Record<string, number> {
  return sessions.reduce<Record<string, number>>((counts, session) => {
    for (const game of session.games) {
      const id = sessionCatalogueGameId(game.gameId)
      counts[id] = (counts[id] ?? 0) + 1
    }
    return counts
  }, {})
}

/** Counts usage only in real club sessions (excludes pre-loaded `seed-*` template sessions). */
export function countRealSessionUsage(sessions: SessionPlan[]): Record<string, number> {
  return countGameUsage(sessions.filter(session => !session.id.startsWith('seed-')))
}
