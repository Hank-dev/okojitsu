import type React from 'react'
import type { Game } from './types'
import { getGameStarts, getGameVariations, matchesGameStart, startLabels, UNCATEGORIZED_SUBCATEGORY } from './browseFilters'
import { getMountGrip, MOUNT_GRIP_LABELS } from './pinningObjectives'
import { LOCK_HANDS_OBJECTIVE } from './wrestlingObjectives'

export function WrestlingGameGroup({ title, variants, children }: { title: string; variants: React.ReactNode[]; children: React.ReactNode }) {
  return (
    <section className="wrestling-game-group" aria-label={title}>
      <h3>{title}</h3>
      {children}
      {variants.length > 0 && (
        <details>
          <summary>{variants.length} {variants.length === 1 ? 'variant' : 'variants'}</summary>
          <div className="wrestling-variants">{variants}</div>
        </details>
      )}
    </section>
  )
}

export function WrestlingObjectivePicker({ objectives, hasOtherGames, value, onChange }: { objectives: string[]; hasOtherGames: boolean; value: string; onChange: (value: string) => void }) {
  return <label className="builder-category-filter">
    <span>End goal</span>
    <select className="builder-category-select" value={value} onChange={event => onChange(event.target.value)}>
      <option value="all">All goals</option>
      {objectives.map(objective => <option key={objective} value={objective}>{objective}</option>)}
      {hasOtherGames && <option value={UNCATEGORIZED_SUBCATEGORY}>Other games</option>}
    </select>
  </label>
}

export function PositionFilter({ games, category, value, onChange, mountGrip = false, showCounts = true, startGroupLabel }: { games: Game[]; category: string; value: string; onChange: (value: string) => void; mountGrip?: boolean; showCounts?: boolean; startGroupLabel?: string }) {
  const counts = new Map<string, number>()
  const labels = mountGrip ? MOUNT_GRIP_LABELS : startLabels(category)
  for (const game of games) {
    for (const start of mountGrip ? [getMountGrip(game)] : getGameStarts(game)) counts.set(start, (counts.get(start) ?? 0) + 1)
  }
  return <label className="builder-category-filter">
    <span>{mountGrip ? 'Starting grip' : 'Starting position'}</span>
    <select className="builder-category-select" value={value} onChange={event => onChange(event.target.value)}>
      <option value="all">{mountGrip ? 'Any starting grip' : 'Any starting position'}</option>
      {startGroupLabel && <option value={startGroupLabel}>{startGroupLabel}</option>}
      {labels.filter(start => counts.has(start) || start === value).map(start => <option key={start} value={start}>{start}{showCounts && ` (${counts.get(start) ?? 0})`}</option>)}
    </select>
  </label>
}

export function ObjectiveVariation({ games, objective, start, value, onChange, legLocks = false }: { games: Game[]; objective: string; start: string; value: string; onChange: (value: string) => void; legLocks?: boolean }) {
  const counts = new Map<string, number>()
  for (const game of games) {
    if (!matchesGameStart(game, start)) continue
    for (const variation of getGameVariations(game, objective)) counts.set(variation, (counts.get(variation) ?? 0) + 1)
  }
  if (counts.size === 0 && value === 'all') return null
  return <label className="builder-category-filter">
    <span>{legLocks ? 'Subcategory' : objective === LOCK_HANDS_OBJECTIVE ? 'Grip-fight variation' : 'Objective variation'}</span>
    <select className="builder-category-select" value={value} onChange={event => onChange(event.target.value)}>
      <option value="all">{legLocks ? 'All subcategories' : 'All variations'}</option>
      {!counts.has(value) && value !== 'all' && <option value={value}>{value} (0)</option>}
      {[...counts].sort(([left], [right]) => left.localeCompare(right)).map(([variation, count]) => <option key={variation} value={variation}>{variation} ({count})</option>)}
    </select>
  </label>
}
