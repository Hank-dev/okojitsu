import { SEED_GAMES, ECO_SAVANT_RETIRED_SEED_GAMES } from './seedCatalogueData'
import { CORE_SEED_GAMES } from './coreSeedData'
import type { Game } from '../types'

// Replaced at Vite build time with the remaining Advanced-only + Eco Savant retired seed games
// so initial Simplified Library & Seminars loads transfer ~4x less data.
const coreIds = new Set(CORE_SEED_GAMES.map(game => game.id))

export const EXTENDED_SEED_GAMES: Game[] = SEED_GAMES.filter(game => !coreIds.has(game.id))
export const EXTENDED_SAVANT_RETIRED_GAMES: Game[] = ECO_SAVANT_RETIRED_SEED_GAMES
