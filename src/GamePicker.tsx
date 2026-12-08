import { useMemo, useState } from 'react'
import type { CategoryMetaMap, Game, SessionPlan } from './types'
import { LEVEL_META } from './types'
import { countGameUsage, countRealSessionUsage } from './library'
import GameFinder from './GameFinder'
import { buildFinderIndex, buildSavantIndex, buildSimplifiedIndex, type FinderFamily } from './gameFinder'
import { matchBrowseFilters, NO_FILTERS, type BrowseFilters } from './browseFilters'

/** The Class Builder's "Add Games" panel. */
export default function GamePicker({ games, savantGames, sessions, addedGameIds, isAdmin, draftError, inert, onSelect, onAdd, onCreateGame }: {
  games: Game[]; savantGames?: Game[]; sessions: SessionPlan[]; categoryMeta?: CategoryMetaMap; categories?: [string, CategoryMetaMap[string]][]
  addedGameIds?: ReadonlySet<string>; isAdmin: boolean; draftError: string; inert: boolean
  onSelect: (game: Game, family?: FinderFamily | null) => void; onAdd: (game: Game) => void; onCreateGame: () => void
}) {
  const [filters, setFilters] = useState<BrowseFilters>({ ...NO_FILTERS, view: 'finder' })
  const { search } = filters
  const update = (patch: Partial<BrowseFilters>) => setFilters(current => ({ ...current, ...patch }))

  const usage = useMemo(() => countGameUsage(sessions), [sessions])
  const realUsage = useMemo(() => countRealSessionUsage(sessions), [sessions])
  const allSavantGames = savantGames ?? games
  const finderIndex = useMemo(() => buildFinderIndex(games), [games])
  const simplifiedIndex = useMemo(() => buildSimplifiedIndex(games, finderIndex, realUsage), [games, finderIndex, realUsage])
  const savantIndex = useMemo(() => buildSavantIndex(allSavantGames), [allSavantGames])
  const matching = useMemo(() => matchBrowseFilters(games, filters), [games, filters])
  const finderMatchingIds = useMemo(() => new Set(matching.map(game => game.id)), [matching])
  const savantMatchingIds = useMemo(() => new Set(matchBrowseFilters(allSavantGames, filters).map(game => game.id)), [allSavantGames, filters])

  return (
    <aside className="builder-sidebar" id="builder-add-games" inert={inert}>
      <div className="builder-sidebar-heading">
        <h3>Add Games</h3>
        {isAdmin && <button type="button" className="btn btn-secondary builder-create-game" onClick={onCreateGame}>Create game</button>}
      </div>
      {draftError && <p className="builder-draft-error" role="alert">{draftError}</p>}
      <input className="search-input builder-search" aria-label="Search games" placeholder="Title, position, rationale or source" value={search} onChange={event => update({ search: event.target.value })} />
      <div className="builder-filters">
        <select aria-label="Difficulty" className="builder-select" value={filters.level} onChange={event => update({ level: event.target.value })}>
          <option value="all">Any difficulty</option>
          {Object.entries(LEVEL_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
        </select>
        <select aria-label="Game type" className="builder-select" value={filters.type} onChange={event => update({ type: event.target.value })}>
          <option value="all">All types</option>
          <option value="continuous">Continuous</option>
          <option value="terminal">Terminal</option>
          <option value="mixed">Mixed</option>
        </select>
      </div>
      <GameFinder
        index={finderIndex}
        simplifiedIndex={simplifiedIndex}
        savantIndex={savantIndex}
        matchingIds={finderMatchingIds}
        savantMatchingIds={savantMatchingIds}
        searching={search.trim() !== ''}
        usageCounts={usage}
        addedIds={addedGameIds}
        onAdd={onAdd}
        onOpen={(game, family) => onSelect(game, family)}
        storageKey="okojitsu:builder-finder"
        resultsId="builder-finder-results"
      />
    </aside>
  )
}
