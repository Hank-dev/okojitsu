import { SEED_GAMES as RAW_SEED_GAMES, ECO_SAVANT_RETIRED_SEED_GAMES as RAW_SAVANT_GAMES } from './data/seedCatalogueData'
import { mergeGamesWithOverrides, mergeSavantGames } from './library'
import { registerUnmodifiedSeedGames } from './seedRegistry'
import type { Game } from './types'

export const SEED_GAMES: Game[] = registerUnmodifiedSeedGames(RAW_SEED_GAMES)
export const ECO_SAVANT_RETIRED_SEED_GAMES: Game[] = registerUnmodifiedSeedGames(RAW_SAVANT_GAMES)
export { normalizeLegacyGame } from './legacyCategories'
export { mergeGamesWithOverrides, mergeSavantGames }
