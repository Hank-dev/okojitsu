import type { Game } from './types'
import { getPickedPlace } from './finderPlace'
import { getGameSubcategories } from './gameSubcategories'
import { GUARD, getGuardObjectives } from './guardObjectives'
import { PASSING, getPassingObjectives } from './passingObjectives'

export function gameDetailSubcategories(game: Game) {
  const picked = getPickedPlace(game)
  if (picked) return [picked.label]
  if (game.category === PASSING) return getPassingObjectives(game)
  if (game.category === GUARD) return getGuardObjectives(game)
  return getGameSubcategories(game)
}
