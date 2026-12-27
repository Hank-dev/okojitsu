import gamesData from './games.json'
import { RETIRED_SEED_GAMES } from '../retiredGames'
import { normalizeLegacyGame } from '../legacyCategories'
import { normalizeGameTitles } from '../gameTitles'
import type { Game } from '../types'

// Replaced at Vite build time with pre-pruned, pre-normalized JSON so browsers
// do zero runtime taxonomy/title normalization on the 618 static seed games.
export const SEED_GAMES: Game[] = (gamesData as Game[])
  .filter(game => !Object.hasOwn(RETIRED_SEED_GAMES, game.id))
  .map(game => normalizeGameTitles(normalizeLegacyGame(game)))

/** Always empty here: this library shows only its own selection, so retired games do not return as Econaut extras. */
export const ECO_SAVANT_RETIRED_SEED_GAMES: Game[] = []
