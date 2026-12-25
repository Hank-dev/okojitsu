import { SIMPLIFIED_SECTIONS } from './finderCuration'
import type { Game } from './types'

/** Removed games that still show as steps, because another game in the same series is in the library. */
export function findRemovedSeriesGames(library: readonly Game[], removed: readonly Game[]): Game[] {
  const libraryIds = new Set(library.map(game => game.id))
  const inLibrary = (id: string) => libraryIds.has(id) || id.startsWith('custom-')
  const stepIds = new Set(SIMPLIFIED_SECTIONS.flatMap(section => section.items)
    .flatMap(item => item.kind === 'series' && item.stepIds.some(inLibrary) ? item.stepIds : []))
  const chains = new Set(library.flatMap(game => game.progression ? [game.progression.chain] : []))
  return removed.filter(game => stepIds.has(game.id) || Boolean(game.progression && chains.has(game.progression.chain)))
}
