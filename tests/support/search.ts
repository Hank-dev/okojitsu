import { searchGames } from '../../src/library.ts'
import type { Game } from '../../src/types.ts'

export const gameMatchesSearch = (game: Game, query: string, extraText?: string): boolean =>
  searchGames([game], query, extraText ? new Map([[game.id, extraText]]) : null).length > 0
