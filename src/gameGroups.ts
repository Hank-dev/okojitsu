// Similar games of one subcategory that show as a single card, which opens to the games. No React imports.
import type { SimplifiedGameEntry } from './finderIndex'
import type { Game } from './types'
import { getWinType } from './winType'

interface GameGroup {
  /** Subcategory id in SIMPLIFIED_SECTIONS. */
  readonly section: string
  readonly label: string
  readonly has: (game: Game) => boolean
}

const GAME_GROUPS: readonly GameGroup[] = [
  {
    section: 'standing-legs',
    label: 'Finish the Single Leg',
    // The attacker starts with the leg and can win. Holding on and moving them is another kind of game.
    has: game => /^Single Leg\b/i.test(game.title) && getWinType(game, 0) === 'terminal',
  },
]

/** Splits the single games of a subcategory into its group, if it has one, and the rest. One game alone is no group. */
export function splitGroup(section: string, games: readonly SimplifiedGameEntry[]) {
  const group = GAME_GROUPS.find(item => item.section === section)
  const grouped = group ? games.filter(entry => group.has(entry.game)) : []
  if (!group || grouped.length < 2) return { group: null, rest: games }
  return { group: { label: group.label, games: grouped }, rest: games.filter(entry => !grouped.includes(entry)) }
}
