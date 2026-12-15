import { useMemo, useState } from 'react'
import type { Game, SessionPlan } from './types'
import { LEVEL_META } from './types'
import { countGameUsage, countRealSessionUsage, DEFAULT_LIBRARY_FILTERS, filterGames, type LibraryFilters } from './library'
import GameFinder from './GameFinder'
import { buildFinderIndex, buildSavantIndex, buildSimplifiedIndex, type FinderFamily } from './gameFinder'

/** The Class Builder's "Add Games" panel. */
export default function GamePicker({ games, savantGames, sessions, seminarSearchText, addedGameIds, isAdmin, promotedSimplifiedIds, pendingSimplifiedIds, onToggleSimplified, draftError, inert, onSelect, onAdd, onCreateGame }: {
  games: Game[]; savantGames?: Game[]; sessions: SessionPlan[]; seminarSearchText?: ReadonlyMap<string, string> | null
  addedGameIds?: ReadonlySet<string>; isAdmin: boolean; promotedSimplifiedIds?: readonly string[]; pendingSimplifiedIds?: ReadonlySet<string>; onToggleSimplified?: (game: Game, included: boolean) => void; draftError: string; inert: boolean
  onSelect: (game: Game, family?: FinderFamily | null) => void; onAdd: (game: Game) => void; onCreateGame: () => void
}) {
  const [filters, setFilters] = useState(DEFAULT_LIBRARY_FILTERS)
  const { query: search } = filters
  const update = (patch: Partial<LibraryFilters>) => setFilters(current => ({ ...current, ...patch }))

  const usage = useMemo(() => countGameUsage(sessions), [sessions])
  const realUsage = useMemo(() => countRealSessionUsage(sessions), [sessions])
  const promotedSet = useMemo(() => new Set(promotedSimplifiedIds ?? []), [promotedSimplifiedIds])
  const allSavantGames = savantGames ?? games
  const finderIndex = useMemo(() => buildFinderIndex(games), [games])
  const savantIndex = useMemo(() => buildSavantIndex(allSavantGames), [allSavantGames])
  const simplifiedIndex = useMemo(
    () => buildSimplifiedIndex(games, finderIndex, realUsage, promotedSet, allSavantGames, savantIndex),
    [games, finderIndex, realUsage, promotedSet, allSavantGames, savantIndex],
  )
  const finderMatchingIds = useMemo(() => new Set(filterGames(games, filters, seminarSearchText).map(game => game.id)), [games, filters, seminarSearchText])
  const savantMatchingIds = useMemo(() => new Set(filterGames(allSavantGames, filters, seminarSearchText).map(game => game.id)), [allSavantGames, filters, seminarSearchText])

  return (
    <aside className="builder-sidebar" id="builder-add-games" inert={inert}>
      <div className="builder-sidebar-heading">
        <h3>Add Games</h3>
        {isAdmin && <button type="button" className="btn btn-secondary builder-create-game" onClick={onCreateGame}>Create game</button>}
      </div>
      {draftError && <p className="builder-draft-error" role="alert">{draftError}</p>}
      <input className="search-input builder-search" aria-label="Search games" placeholder="Search titles, positions, tasks, constraints, cues…" value={search} onChange={event => update({ query: event.target.value })} />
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
        promotedSimplifiedIds={promotedSet}
        pendingSimplifiedIds={pendingSimplifiedIds}
        onToggleSimplified={isAdmin ? onToggleSimplified : undefined}
        onAdd={onAdd}
        onOpen={(game, family) => onSelect(game, family)}
        storageKey="okojitsu:builder-finder"
        resultsId="builder-finder-results"
      />
    </aside>
  )
}
