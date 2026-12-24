import type { Game } from './types'

/** The one level label shown on games. It means a game also suits beginners, not that it is only for them. */
export const BEGINNER_FRIENDLY_TAG = 'beginner-friendly'
export const BEGINNER_FRIENDLY_LABEL = 'Beginner friendly'

export function isBeginnerFriendly(game: Pick<Game, 'tags'>): boolean {
  return game.tags.includes(BEGINNER_FRIENDLY_TAG)
}

export function setBeginnerFriendlyTag(tags: readonly string[], on: boolean): string[] {
  const rest = tags.filter(tag => tag !== BEGINNER_FRIENDLY_TAG)
  return on ? [...rest, BEGINNER_FRIENDLY_TAG] : rest
}
