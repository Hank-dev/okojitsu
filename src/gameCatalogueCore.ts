import { CORE_SEED_GAMES as RAW_CORE_SEED_GAMES, REMOVED_SERIES_GAMES } from './data/coreSeedData'
import { mergeGamesWithOverrides, mergeSavantGames } from './library'
import { registerUnmodifiedSeedGames } from './seedRegistry'
import type { Game } from './types'

export const CORE_SEED_GAMES: Game[] = registerUnmodifiedSeedGames(RAW_CORE_SEED_GAMES)

let extendedPromise: Promise<{ extraSeedGames: Game[]; ecoSavantRetired: Game[] }> | null = null

export function loadExtendedSeedData(): Promise<{ extraSeedGames: Game[]; ecoSavantRetired: Game[] }> {
  if (!extendedPromise) {
    extendedPromise = import('./data/extendedSeedData').then(mod => ({
      extraSeedGames: registerUnmodifiedSeedGames(mod.EXTENDED_SEED_GAMES),
      ecoSavantRetired: registerUnmodifiedSeedGames(mod.EXTENDED_SAVANT_RETIRED_GAMES),
    }))
  }
  return extendedPromise
}

export { mergeGamesWithOverrides, mergeSavantGames, REMOVED_SERIES_GAMES }
