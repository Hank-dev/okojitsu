import gamesData from './games.json'
import { ECO_SAVANT_EXTRA_IDS } from '../finderCuration'
import { RETIRED_SEED_GAMES } from '../retiredGames'
import { inferGameSubcategory, normalizeGameTaxonomy } from '../gameSubcategories'
import { normalizeGameTitles } from '../gameTitles'
import type { Game } from '../types'

// Replaced at Vite build time with pre-pruned, pre-normalized JSON so browsers
// do zero runtime taxonomy/title normalization on the 618 static seed games.
function normalizeSeed(game: Game): Game {
  const normalized = normalizeGameTaxonomy(game)
  return normalizeGameTitles({
    ...normalized,
    subcategory: normalized.subcategory === undefined
      ? inferGameSubcategory(normalized)
      : normalized.subcategory.trim(),
  })
}

export const SEED_GAMES: Game[] = (gamesData as Game[])
  .filter(game => !Object.hasOwn(RETIRED_SEED_GAMES, game.id))
  .map(normalizeSeed)

export const ECO_SAVANT_RETIRED_SEED_GAMES: Game[] = (gamesData as Game[])
  .filter(game => Object.hasOwn(RETIRED_SEED_GAMES, game.id) && ECO_SAVANT_EXTRA_IDS.has(game.id))
  .map(normalizeSeed)
