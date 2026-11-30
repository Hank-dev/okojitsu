import { getManualGameSubcategories } from './gameSubcategories'
import type { Game } from './types'

type ReviewedGroups = Record<string, Record<string, readonly string[] | Record<string, unknown>>>

/** Game id → reviewed objective and variation, from `{ objective: { variation: ids or { id: … } } }`. */
export function indexReviewedGroups(groups: ReviewedGroups) {
  const index = new Map<string, { objective: string; variation: string }>()
  for (const [objective, variations] of Object.entries(groups)) {
    for (const [variation, games] of Object.entries(variations)) {
      const ids = Array.isArray(games) ? games as readonly string[] : Object.keys(games)
      for (const id of ids) index.set(id, { objective, variation })
    }
  }
  return index
}

/**
 * Objective and variation lookups for a hand-sorted category. A game's own
 * subcategory wins when it names an objective; otherwise the reviewed placement
 * applies, and unreviewed games keep their manual subcategories.
 */
export function reviewedObjectives(category: string, groups: ReviewedGroups) {
  const index = indexReviewedGroups(groups)
  const objectives = (game: Game): string[] => {
    if (game.category !== category) return []
    const manual = getManualGameSubcategories(game)
    const explicit = manual.filter(label => Object.hasOwn(groups, label))
    if (explicit.length) return explicit
    const reviewed = index.get(game.id)
    return reviewed ? [reviewed.objective] : manual
  }
  const variations = (game: Game, objective: string): readonly string[] => {
    const reviewed = index.get(game.id)
    return reviewed && objective === reviewed.objective && objectives(game).includes(objective) ? [reviewed.variation] : []
  }
  return { objectives, variations }
}
