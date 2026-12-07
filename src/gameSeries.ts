import type { Game } from './types'

export interface GameSeries {
  id: string
  label: string
  count: number
  category: string
  games: Game[]
}

export interface GameSeriesGroup {
  category: string
  label: string
  series: GameSeries[]
}

export function compareSeriesNames(a: GameSeries, b: GameSeries) {
  return a.label.localeCompare(b.label, undefined, { numeric: true }) || a.id.localeCompare(b.id)
}

function compareSteps(a: Game, b: Game) {
  return (a.progression?.step ?? 0) - (b.progression?.step ?? 0)
    || a.title.localeCompare(b.title) || a.id.localeCompare(b.id)
}

/** Group each intact sequence by its most common topic, even across categories. */
export function groupGameSeries(games: Game[], categoryLabels: Readonly<Record<string, string>> = {}): GameSeriesGroup[] {
  const chains = new Map<string, Game[]>()
  for (const game of games) {
    if (!game.progression) continue
    const { chain } = game.progression
    const steps = chains.get(chain) ?? []
    steps.push(game)
    chains.set(chain, steps)
  }
  const groups = new Map<string, GameSeries[]>()
  for (const [id, steps] of chains) {
    steps.sort(compareSteps)
    const categories = new Map<string, number>()
    for (const game of steps) categories.set(game.category, (categories.get(game.category) ?? 0) + 1)
    const category = [...categories].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0]
    const series = groups.get(category) ?? []
    series.push({ id, label: steps[0].progression!.chainLabel, count: steps.length, category, games: steps })
    groups.set(category, series)
  }
  return [...groups].map(([category, series]) => ({
    category,
    label: categoryLabels[category] ?? category,
    series: series.sort(compareSeriesNames),
  })).sort((a, b) => a.label.localeCompare(b.label) || a.category.localeCompare(b.category))
}

export function sortSeriesGames(games: Game[]): Game[] {
  return [...games].sort((a, b) =>
    (a.progression?.chainLabel ?? '').localeCompare(b.progression?.chainLabel ?? '')
    || (a.progression?.chain ?? '').localeCompare(b.progression?.chain ?? '')
    || compareSteps(a, b),
  )
}
