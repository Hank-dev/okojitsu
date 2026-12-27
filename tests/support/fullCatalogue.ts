import gamesJson from '../../src/data/games.json' with { type: 'json' }
import { normalizeLegacyGame } from '../../src/gameCatalogue.ts'
import { normalizeGameTitles } from '../../src/gameTitles.ts'
import { DUPLICATE_GAMES } from '../../src/retiredGames.ts'
import type { Game } from '../../src/types.ts'

/** Every game in games.json except duplicates, for logic tests that need more games than the library shows. */
export const FULL_SEED_GAMES: Game[] = (gamesJson as Game[])
  .filter(game => !Object.hasOwn(DUPLICATE_GAMES, game.id))
  .map(game => normalizeGameTitles(normalizeLegacyGame(game)))
