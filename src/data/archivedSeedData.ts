import gamesData from './games.json'
import { normalizeLegacyGame } from '../gameCatalogue'
import { RETIRED_SEED_GAMES } from '../retiredGames'
import type { Game } from '../types'

// Replaced at Vite build time. Games outside the library, loaded only when a seminar
// or an older session refers to one. They never appear in the library or Class Builder lists.
export const ARCHIVED_SEED_GAMES: Game[] = (gamesData as Game[])
  .filter(game => Object.hasOwn(RETIRED_SEED_GAMES, game.id))
  .map(normalizeLegacyGame)
