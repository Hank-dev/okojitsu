import type { Game } from './types'

/** Categories that were merged into a wider one, and the category their games now belong to. */
const MERGED_CATEGORIES: Readonly<Record<string, string>> = {
  armbar: 'submissions',
  triangle: 'submissions',
  kimura: 'submissions',
  'front-headlock': 'submissions',
  'seated-guard': 'guard',
  'half-guard': 'guard',
  'k-guard-dlr': 'guard',
}

export const CONSOLIDATED_CATEGORY_KEYS: ReadonlySet<string> = new Set(Object.keys(MERGED_CATEGORIES))

/** Moves seed games and old saved copies to today's categories. Do not reapply to saved edits. */
export function normalizeLegacyGame(game: Game): Game {
  if (Object.hasOwn(MERGED_CATEGORIES, game.category)) return { ...game, category: MERGED_CATEGORIES[game.category] }
  if (game.id === 'crab-ride-hips-shoulders') return { ...game, category: 'guard' }
  if (game.id === 'alllevels-allfours-rear' && game.category === 'back-control') return { ...game, category: 'turtle' }
  return game
}
