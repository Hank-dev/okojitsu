// Category, subcategory and objective filters shared by the Library and the Class Builder sidebar.
import type { Game } from './types'
import { filterGames, sortGames, type LibrarySort } from './library'
import { getGameSubcategories, isTaxonomySubcategory } from './gameSubcategories'
import { sortSeriesGames } from './gameSeries'
import { getMountGrip, getPinningObjective, getPinningStarts, getPinningVariations, PINNING_OBJECTIVES, PINNING_START_LABELS } from './pinningObjectives'
import { getPassingObjectives, getPassingStarts, getPassingVariations, PASSING, PASSING_OBJECTIVES, PASSING_START_LABELS } from './passingObjectives'
import { getGuardObjectives, getGuardStarts, getGuardVariations, GUARD, GUARD_OBJECTIVES, GUARD_START_LABELS } from './guardObjectives'
import { getWrestlingObjectives, getWrestlingStarts, getWrestlingVariations, WRESTLING_START_LABELS } from './wrestlingObjectives'
import { hideArchivedWrestlingDuplicates } from './wrestlingBrowse'
import { LEG_LOCKS, LEG_LOCK_STARTS, getLegLockStart, savedLegLockGroup } from './legLockTaxonomy'

export const UNCATEGORIZED_SUBCATEGORY = '__uncategorized__'
export const WRESTLING_PAGE_SIZE = 12

export type BrowseView = 'finder' | 'categories' | 'series'

export type BrowseFilters = {
  view: BrowseView
  category: string
  subcategory: string
  start: string
  variation: string
  mountGrip: string
  series: string
  level: string
  type: string
  skill: string
  search: string
}

export const NO_FILTERS: BrowseFilters = {
  view: 'categories', category: 'all', subcategory: 'all', start: 'all', variation: 'all', mountGrip: 'all',
  series: 'all', level: 'all', type: 'all', skill: 'all', search: '',
}

/** Choosing a category clears the filters that only make sense inside the previous one. */
export const inCategory = (filters: BrowseFilters, category: string): BrowseFilters =>
  ({ ...filters, category, subcategory: 'all', start: 'all', variation: 'all', mountGrip: 'all' })

export function wrestlingRuleSummary(game: Game) {
  return game.roundOutcome || game.players.map(player => player.winCondition || player.objective).filter(Boolean).join(' · ')
}

export const reviewedObjectiveFilters = new Map([
  [PASSING, { objectives: PASSING_OBJECTIVES, startLabels: PASSING_START_LABELS, getObjectives: getPassingObjectives, getStarts: getPassingStarts, getVariations: getPassingVariations }],
  [GUARD, { objectives: GUARD_OBJECTIVES, startLabels: GUARD_START_LABELS, getObjectives: getGuardObjectives, getStarts: getGuardStarts, getVariations: getGuardVariations }],
])

export function startLabels(category: string) {
  if (category === LEG_LOCKS) return LEG_LOCK_STARTS
  return reviewedObjectiveFilters.get(category)?.startLabels ?? (category === 'pinning' ? PINNING_START_LABELS : WRESTLING_START_LABELS)
}

export function getGameStarts(game: Game): readonly string[] {
  if (game.category === LEG_LOCKS) return [getLegLockStart(game)]
  const reviewed = reviewedObjectiveFilters.get(game.category)
  if (reviewed) return reviewed.getStarts(game)
  return game.category === 'pinning' ? getPinningStarts(game) : getWrestlingStarts(game)
}

export function getGameVariations(game: Game, objective: string): readonly string[] {
  if (game.category === LEG_LOCKS) {
    const group = savedLegLockGroup(game)
    return group && (objective === 'all' || group.objective === objective) ? [group.subcategory] : []
  }
  const reviewed = reviewedObjectiveFilters.get(game.category)
  if (reviewed) return reviewed.getVariations(game, objective)
  return game.category === 'pinning' ? getPinningVariations(game, objective) : getWrestlingVariations(game, objective)
}

/** Categories browsed by objective, starting position and variation rather than free subcategories. */
export function usesObjectiveFilters(category: string) {
  return category === 'standing' || category === 'pinning' || category === LEG_LOCKS || reviewedObjectiveFilters.has(category)
}

export function getBrowseObjectives(game: Game, category: string): string[] {
  const reviewed = reviewedObjectiveFilters.get(game.category)
  if (reviewed) return reviewed.getObjectives(game)
  if (category === 'standing') return getWrestlingObjectives(game)
  if (category === LEG_LOCKS) {
    const group = savedLegLockGroup(game)
    return group ? [group.objective] : []
  }
  const pinningObjective = category === 'pinning' ? getPinningObjective(game) : undefined
  return pinningObjective ? [pinningObjective] : getGameSubcategories(game)
}

export function countBrowseObjectiveGames(games: Game[], category: string, objective: string) {
  const matches = games.filter(game => game.category === category && getBrowseObjectives(game, category).includes(objective))
  return hideArchivedWrestlingDuplicates(matches, '').length
}

function sortBrowseObjectives(labels: string[], category: string) {
  const found = new Set(labels)
  const preferredOrder = reviewedObjectiveFilters.get(category)?.objectives ?? (category === 'pinning' ? PINNING_OBJECTIVES : [])
  return [...preferredOrder.filter(label => found.delete(label)), ...[...found].sort((a, b) => a.localeCompare(b))]
}

/** The objectives (or subcategories) to offer for a category, and how many of its games have none. */
export function browseObjectiveOptions(games: Game[], category: string, declared: readonly string[] = []) {
  const inScope = games.filter(game => category === 'all' || game.category === category)
  const labels = sortBrowseObjectives([
    ...(category !== 'all' && !usesObjectiveFilters(category) ? declared : []),
    ...inScope.flatMap(game => getBrowseObjectives(game, category)),
  ].filter(isTaxonomySubcategory), category)
  return { labels, uncategorized: inScope.filter(game => getBrowseObjectives(game, category).length === 0).length }
}

export function matchesGameStart(game: Game, start: string) {
  return start === 'all' || getGameStarts(game).includes(start)
}

/** Games matching the view (category or series), subcategory, level, type, skill and search. */
export function matchBrowseFilters(games: Game[], filters: BrowseFilters) {
  return filterGames(games, {
    category: filters.view === 'categories' ? filters.category : 'all',
    level: filters.level, type: filters.type, skill: filters.skill, query: filters.search,
  }).filter(game => {
    if (filters.view === 'series') return Boolean(game.progression && (filters.series === 'all' || game.progression.chain === filters.series))
    if (filters.subcategory === 'all') return true
    const labels = getBrowseObjectives(game, filters.category)
    return filters.subcategory === UNCATEGORIZED_SUBCATEGORY ? labels.length === 0 : labels.includes(filters.subcategory)
  })
}

export const matchesMountGrip = (game: Game, mountGrip: string) => mountGrip === 'all' || getMountGrip(game) === mountGrip

/** Narrows by mount grip, starting position and objective variation in categories that have them. */
export function refineByObjective(games: Game[], filters: BrowseFilters) {
  if (filters.view !== 'categories' || !usesObjectiveFilters(filters.category)) return games
  return games.filter(game => matchesMountGrip(game, filters.mountGrip) && matchesGameStart(game, filters.start)
    && (filters.variation === 'all' || getGameVariations(game, filters.subcategory).includes(filters.variation)))
}

export function sortBrowseGames(games: Game[], filters: BrowseFilters, sort: LibrarySort, categoryLabels: Record<string, string>, usage: Record<string, number>) {
  return filters.view === 'series' ? sortSeriesGames(games) : sortGames(hideArchivedWrestlingDuplicates(games, filters.search), sort, categoryLabels, usage)
}
