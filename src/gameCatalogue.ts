import gamesData from './data/games.json'
import { ECO_SAVANT_EXTRA_IDS } from './finderCuration'
import { RETIRED_SEED_GAMES } from './retiredGames'
import { inferGameSubcategory, normalizeGameTaxonomy } from './gameSubcategories'
import { normalizeGameTitles } from './gameTitles'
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

/** Shared by presentation and server checks; saved overrides already use this taxonomy. Retired duplicates are left out. */
export const SEED_GAMES: Game[] = (gamesData as Game[])
  .filter(game => !Object.hasOwn(RETIRED_SEED_GAMES, game.id))
  .map(game => normalizeGameTitles(normalizeLegacyGame(game)))

/** Hand-audited distinct-constraint retired seed games surfaced exclusively in the Eco Savant finder depth. */
export const ECO_SAVANT_RETIRED_SEED_GAMES: Game[] = (gamesData as Game[])
  .filter(game => Object.hasOwn(RETIRED_SEED_GAMES, game.id) && ECO_SAVANT_EXTRA_IDS.has(game.id))
  .map(game => normalizeGameTitles(normalizeLegacyGame(game)))
