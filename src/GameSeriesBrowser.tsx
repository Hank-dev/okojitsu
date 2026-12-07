import { useState } from 'react'
import { compareSeriesNames, type GameSeries, type GameSeriesGroup } from './gameSeries'
import type { Game } from './types'

export default function GameSeriesBrowser({ groups, matchingGames, selectedId, searching, onSelectSeries, onOpen, onReset, onAdd, addedIds }: {
  groups: GameSeriesGroup[]
  matchingGames: Game[]
  selectedId: string
  searching: boolean
  onSelectSeries: (id: string) => void
  onOpen: (game: Game, trigger: HTMLButtonElement) => void
  onReset: () => void
  onAdd?: (game: Game) => void
  addedIds?: ReadonlySet<string>
}) {
  const [sort, setSort] = useState<'topic' | 'title'>('topic')
  const matchingIds = new Set(matchingGames.map(game => game.id))
  const byTitle = sort === 'title'
  const allSeries = groups.flatMap(group => group.series).sort(compareSeriesNames)

  function renderSeries(series: GameSeries) {
    const steps = series.games.filter(game => matchingIds.has(game.id))
    if (!steps.length) return null
    return (
      <details key={series.id} className="series-sequence" open={searching || selectedId === series.id}>
        <summary>
          <span>{series.label}</span>
          <span className="series-count">{steps.length < series.count ? `${steps.length} of ${series.count}` : series.count} {series.count === 1 ? 'step' : 'steps'}</span>
        </summary>
        <ol className="series-steps">
          {steps.map(game => {
            const added = addedIds?.has(game.id) ?? false
            return (
              <li key={game.id} value={game.progression!.step} className="series-step" data-game-id={game.id}>
                <button type="button" className="series-step-open" aria-label={game.title} onClick={event => onOpen(game, event.currentTarget)}>
                  <span className="finder-step-num" aria-hidden="true">{game.progression!.step}</span>
                  <span className="finder-step-title">{game.title}</span>
                  <span className="game-card-arrow" aria-hidden="true">→</span>
                </button>
                {onAdd && <button type="button" className={`builder-add-btn${added ? ' is-added' : ''}`} disabled={added}
                  aria-label={added ? `${game.title} is in this session` : `Add ${game.title}`} onClick={() => onAdd(game)}>
                  {added ? 'Added' : '+ Add'}
                </button>}
              </li>
            )
          })}
        </ol>
      </details>
    )
  }

  const selected = allSeries.find(series => series.id === selectedId)

  return (
    <section className="series-browser" aria-label="Game series">
      <div className="series-controls">
        <label>Jump to series
          <select value={selectedId} onChange={event => onSelectSeries(event.target.value)}>
            <option value="all">All series</option>
            {byTitle
              ? allSeries.map(series => <option key={series.id} value={series.id}>{series.label}</option>)
              : groups.map(group => <optgroup key={group.category} label={group.label}>{group.series.map(series => <option key={series.id} value={series.id}>{series.label}</option>)}</optgroup>)}
          </select>
        </label>
        <label>Sort series
          <select value={sort} onChange={event => setSort(event.target.value === 'title' ? 'title' : 'topic')}>
            <option value="topic">By topic</option>
            <option value="title">Title A–Z</option>
          </select>
        </label>
      </div>
      {matchingIds.size === 0 ? <div className="series-empty">
        <span>{groups.length ? 'No series match these filters.' : 'No series available.'}</span>
        {groups.length > 0 && <button type="button" className="btn btn-secondary" onClick={onReset}>Reset filters</button>}
      </div>
        : selected ? renderSeries(selected)
        : byTitle ? <div className="series-group">{allSeries.map(renderSeries)}</div>
        : groups.map(group => {
          const entries = group.series.map(renderSeries).filter(Boolean)
          return entries.length > 0 && <section className="series-group" key={group.category}><h2>{group.label}</h2>{entries}</section>
        })}
    </section>
  )
}
