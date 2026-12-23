import type { Game } from './types'

const unmodifiedSeedGames = new WeakSet<Game>()

export function registerUnmodifiedSeedGames<T extends Game>(games: T[]): T[] {
  for (let i = 0; i < games.length; i++) unmodifiedSeedGames.add(games[i])
  return games
}

export function isUnmodifiedSeedGame(game: Game): boolean {
  return unmodifiedSeedGames.has(game)
}
