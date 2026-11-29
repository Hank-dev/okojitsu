import gamesData from './data/games.json'
import { inferGameSubcategory, normalizeGameTaxonomy } from './gameSubcategories'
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

/** Shared by presentation and server checks; saved overrides already use this taxonomy. */
export const SEED_GAMES: Game[] = (gamesData as Game[]).map(normalizeLegacyGame)
