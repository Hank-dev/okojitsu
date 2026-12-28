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

export interface SeriesStep {
  readonly label: string
  /** Counted from 1. */
  readonly step: number
  readonly total: number
  readonly previous?: Game
  readonly next?: Game
}

/**
 * Where a game stands in its series. The series the library shows decides, so every place counts the same steps;
 * the numbers stored on the game only count for series the library does not show as one.
 */
export function getSeriesStep(game: Game, games: Iterable<Game>): SeriesStep | null {
  const byId = new Map(Array.from(games, item => [item.id, item]))
  for (const item of SIMPLIFIED_SECTIONS.flatMap(section => section.items)) {
    if (item.kind !== 'series' || !item.stepIds.includes(game.id)) continue
    const ids = item.stepIds.filter(id => id === game.id || byId.has(id))
    if (ids.length < 2) continue
    const index = ids.indexOf(game.id)
    return { label: item.label, step: index + 1, total: ids.length, previous: byId.get(ids[index - 1]), next: byId.get(ids[index + 1]) }
  }
  const stored = game.progression
  // Taken out of a series the library shows: the stored steps no longer match it.
  if (stored && SIMPLIFIED_SECTIONS.some(section => section.items.some(item => item.kind === 'series' && item.id === stored.chain))) return null
  return stored && {
    label: stored.chainLabel, step: stored.step, total: stored.totalSteps,
    previous: stored.prevId ? byId.get(stored.prevId) : undefined, next: stored.nextId ? byId.get(stored.nextId) : undefined,
  }
}
