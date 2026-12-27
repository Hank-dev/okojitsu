import { REMOVED_SERIES_GAMES, SEED_GAMES as seedGames } from './data/seedCatalogueData'
import { registerUnmodifiedSeedGames } from './seedRegistry'
import type { Game } from './types'

export const SEED_GAMES: Game[] = registerUnmodifiedSeedGames(seedGames)
export { REMOVED_SERIES_GAMES }
