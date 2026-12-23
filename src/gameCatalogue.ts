import { SEED_GAMES as RAW_SEED_GAMES, ECO_SAVANT_RETIRED_SEED_GAMES as RAW_SAVANT_GAMES } from './data/seedCatalogueData'
import { inferGameSubcategory, normalizeGameTaxonomy } from './gameSubcategories'
import { mergeGamesWithOverrides, mergeSavantGames } from './library'
import { registerUnmodifiedSeedGames } from './seedRegistry'
import type { Game } from './types'

/** Convert historical seed or local records once, before saving canonical games. */
export function normalizeLegacyGame(game: Game): Game {
  const normalized = normalizeGameTaxonomy(game)
  return {
    ...normalized,
    subcategory: normalized.subcategory === undefined
      ? inferGameSubcategory(normalized)
      : normalized.subcategory.trim(),
  }
}

export const SEED_GAMES: Game[] = registerUnmodifiedSeedGames(RAW_SEED_GAMES)
export const ECO_SAVANT_RETIRED_SEED_GAMES: Game[] = registerUnmodifiedSeedGames(RAW_SAVANT_GAMES)
export { mergeGamesWithOverrides, mergeSavantGames }
