import type { Game } from './types'

export interface GameSeries {
  id: string
  label: string
  count: number
  category: string
}

/** Group each intact sequence by its most common topic, even across categories. */
export function groupGameSeries(games: Game[], categoryLabels: Readonly<Record<string, string>> = {}): Array<{ category: string; label: string; series: GameSeries[] }> {
  const chains = new Map<string, { games: Game[]; label: string }>()
  for (const game of games) {
    if (!game.progression) continue
    const { chain, chainLabel } = game.progression
    const entry = chains.get(chain) ?? { games: [], label: chainLabel }
    entry.games.push(game)
    chains.set(chain, entry)
  }
  const groups = new Map<string, GameSeries[]>()
  for (const [id, entry] of chains) {
    const categories = new Map<string, number>()
    for (const game of entry.games) categories.set(game.category, (categories.get(game.category) ?? 0) + 1)
    const category = [...categories].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0]
    const series = groups.get(category) ?? []
    series.push({ id, label: entry.label, count: entry.games.length, category })
    groups.set(category, series)
  }
  return [...groups].map(([category, series]) => ({
    category,
    label: categoryLabels[category] ?? category,
    series: series.sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id)),
  })).sort((a, b) => a.label.localeCompare(b.label))
}

export function sortSeriesGames(games: Game[]): Game[] {
  return [...games].sort((a, b) =>
    (a.progression?.chainLabel ?? '').localeCompare(b.progression?.chainLabel ?? '')
    || (a.progression?.chain ?? '').localeCompare(b.progression?.chain ?? '')
    || (a.progression?.step ?? 0) - (b.progression?.step ?? 0)
    || a.title.localeCompare(b.title),
  )
}
