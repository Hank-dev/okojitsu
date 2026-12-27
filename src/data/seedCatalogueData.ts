import gamesData from './games.json'
import { splitSeedGames } from '../seedGames'
import type { Game } from '../types'

// The Vite build replaces this module with the finished lists (vite.config.ts).
const { library, removedSeriesGames } = splitSeedGames(gamesData as Game[])

export const SEED_GAMES: Game[] = library

/** Games outside the library that still show as steps in a series. */
export const REMOVED_SERIES_GAMES: Game[] = removedSeriesGames
