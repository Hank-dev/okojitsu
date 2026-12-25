import type { Game } from './types'
import { getPickedPlace, type FinderPlace } from './finderPlace'
import { getGameSubcategories } from './gameSubcategories'
import { GUARD, getGuardObjectives } from './guardObjectives'
import { PASSING, getPassingObjectives } from './passingObjectives'

export function gameDetailSubcategories(game: Game, seriesPlace?: FinderPlace) {
  const picked = getPickedPlace(game) ?? seriesPlace
  if (picked) return [picked.label]
  if (game.category === PASSING) return getPassingObjectives(game)
  if (game.category === GUARD) return getGuardObjectives(game)
  return getGameSubcategories(game)
}
