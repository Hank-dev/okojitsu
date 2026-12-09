import type { Game } from './types'
import { getGameSubcategories } from './gameSubcategories'
import { GUARD, GUARD_OBJECTIVES, getGuardObjectives } from './guardObjectives'
import { PASSING, PASSING_OBJECTIVES, getPassingObjectives } from './passingObjectives'

export const objectiveOptionsByCategory = new Map<string, readonly string[]>([
  [PASSING, PASSING_OBJECTIVES],
  [GUARD, GUARD_OBJECTIVES],
])

export function gameDetailSubcategories(game: Game) {
  if (game.category === PASSING) return getPassingObjectives(game)
  if (game.category === GUARD) return getGuardObjectives(game)
  return getGameSubcategories(game)
}
