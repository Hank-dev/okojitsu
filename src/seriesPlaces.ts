// The numbered series of Simplified, and the subcategory a coach picked for a whole series.
import { ADVANCED_CURATED_BUNDLES, SIMPLIFIED_SECTIONS } from './finderCuration'
import { FINDER_PLACES, getPickedPlace, getPlace, type FinderPlace } from './finderPlace'
import type { Game } from './types'

export interface GameSeries {
  readonly id: string
  readonly label: string
  readonly stepIds: readonly string[]
  /** Where the curation lists it. */
  readonly home: FinderPlace
}

/** Series id → place id, as saved by an admin. Series that are not moved are left out. */
export type SeriesPlaces = Readonly<Record<string, string>>
export const NO_SERIES_PLACES: SeriesPlaces = {}

/** A section can cover several Econaut subcategories: take the one that holds most of the steps. */
function homeOf(section: string, stepIds: readonly string[]): FinderPlace {
  const places = FINDER_PLACES.filter(place => place.section === section)
  const steps = (place: FinderPlace) => new Set(ADVANCED_CURATED_BUNDLES
    .filter(bundle => bundle.position === place.position && bundle.side === place.side && bundle.problem === place.problem)
    .flatMap(bundle => bundle.gameIds.filter(id => stepIds.includes(id)))).size
  return places.reduce((best, place) => steps(place) > steps(best) ? place : best)
}

const seriesById = new Map<string, GameSeries>()
for (const section of SIMPLIFIED_SECTIONS) {
  for (const item of section.items) {
    if (item.kind === 'series' && !seriesById.has(item.id)) {
      seriesById.set(item.id, { id: item.id, label: item.label, stepIds: item.stepIds, home: homeOf(section.id, item.stepIds) })
    }
  }
}

export const ALL_SERIES: readonly GameSeries[] = [...seriesById.values()]

export function getSeries(id: string): GameSeries | undefined {
  return seriesById.get(id)
}

export function getSeriesPlace(series: GameSeries, places: SeriesPlaces = NO_SERIES_PLACES): FinderPlace {
  return getPlace(places[series.id]) ?? series.home
}

/** The steps that are in the series now: a step that was moved elsewhere by itself is not. */
export function getSeriesSteps(series: GameSeries, gameById: ReadonlyMap<string, Game>, places?: SeriesPlaces): Game[] {
  const { section } = getSeriesPlace(series, places)
  return series.stepIds.flatMap(id => {
    const game = gameById.get(id)
    return game && (getPickedPlace(game)?.section ?? section) === section ? [game] : []
  })
}

export interface MovedSeries { readonly series: GameSeries; readonly place: FinderPlace }

/** Game id → the moved series it is a step of. */
export function getMovedSeries(places: SeriesPlaces = NO_SERIES_PLACES): ReadonlyMap<string, readonly MovedSeries[]> {
  const moved = new Map<string, MovedSeries[]>()
  for (const id of Object.keys(places)) {
    const series = seriesById.get(id)
    if (!series) continue
    const place = getSeriesPlace(series, places)
    if (place === series.home) continue
    for (const step of series.stepIds) moved.set(step, [...(moved.get(step) ?? []), { series, place }])
  }
  return moved
}

/** The place a game has because its series was moved; undefined when it was not, or when the game has its own picked place. */
export function getPlaceFromSeries(game: Game, moved: ReadonlyMap<string, readonly MovedSeries[]>): FinderPlace | undefined {
  return getPickedPlace(game) ? undefined : moved.get(game.id)?.[0].place
}
