import { useMemo, useState } from 'react'
import type { Game, SessionPlan } from './types'
import { countGameUsage, countRealSessionUsage, DEFAULT_LIBRARY_FILTERS, filterGames, type LibraryFilters } from './library'
import GameFinder from './GameFinder'
import { buildFinderIndex, buildSimplifiedIndex, type FinderFamily } from './gameFinder'

/** The Class Builder's "Add Games" panel. */
export default function GamePicker({ games, savantGames, sessions, seminarSearchText, onEnsureSeminarSearch, addedGameIds, isAdmin, promotedSimplifiedIds, draftError, inert, onSelect, onAdd, onAddText, onCreateGame }: {
  games: Game[]; savantGames?: Game[]; sessions: SessionPlan[]; seminarSearchText?: ReadonlyMap<string, string> | null; onEnsureSeminarSearch?: () => void
  addedGameIds?: ReadonlySet<string>; isAdmin: boolean; promotedSimplifiedIds?: readonly string[]; draftError: string; inert: boolean
  onSelect: (game: Game, family?: FinderFamily | null) => void; onAdd: (game: Game) => void; onAddText: () => void; onCreateGame: () => void
}) {
  const [filters, setFilters] = useState(DEFAULT_LIBRARY_FILTERS)
  const { query: search } = filters
  const [searchOpen, setSearchOpen] = useState(false)
  const searchExpanded = searchOpen || search !== ''
  const update = (patch: Partial<LibraryFilters>) => setFilters(current => ({ ...current, ...patch }))

  const usage = useMemo(() => countGameUsage(sessions), [sessions])
  const realUsage = useMemo(() => countRealSessionUsage(sessions), [sessions])
  const promotedSet = useMemo(() => new Set(promotedSimplifiedIds ?? []), [promotedSimplifiedIds])
  const allSavantGames = savantGames ?? games
  const activeGameIds = useMemo(() => new Set(games.map(game => game.id)), [games])
  const savantOnlyGames = useMemo(() => allSavantGames.filter(game => !activeGameIds.has(game.id)), [allSavantGames, activeGameIds])
  const allSavantGameIds = useMemo(() => new Set(allSavantGames.map(game => game.id)), [allSavantGames])
  const finderIndex = useMemo(() => buildFinderIndex(allSavantGames), [allSavantGames])
  const simplifiedIndex = useMemo(
    () => buildSimplifiedIndex(games, finderIndex, realUsage, promotedSet, allSavantGames, finderIndex),
    [games, finderIndex, realUsage, promotedSet, allSavantGames],
  )
  const hasFilters = search.trim() !== ''
  const finderMatchingIds = useMemo(
    () => hasFilters ? new Set(filterGames(games, filters, seminarSearchText).map(game => game.id)) : activeGameIds,
    [hasFilters, games, filters, seminarSearchText, activeGameIds],
  )
  const savantMatchingIds = useMemo(() => {
    if (!hasFilters) return allSavantGameIds
    const extraMatched = filterGames(savantOnlyGames, filters, seminarSearchText)
    if (!extraMatched.length) return finderMatchingIds
    const combined = new Set(finderMatchingIds)
    for (const game of extraMatched) combined.add(game.id)
    return combined
  }, [hasFilters, allSavantGameIds, savantOnlyGames, filters, seminarSearchText, finderMatchingIds])

  return (
    <aside className="builder-sidebar" id="builder-add-games" inert={inert}>
      <div className="builder-picker-bar">
        <h2 className="builder-games-title">Add games</h2>
        <button type="button" className="builder-quiet-btn builder-add-text" onClick={onAddText}>Add text block</button>
        {searchExpanded ? (
          <div className="builder-picker-search">
            <svg className="atlas-search-icon" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" />
              <path d="M10.75 10.75L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <input
              autoFocus
              className="search-input builder-search"
              aria-label="Search games"
              value={search}
              onFocus={() => onEnsureSeminarSearch?.()}
              onBlur={() => { if (search === '') setSearchOpen(false) }}
              onChange={event => { onEnsureSeminarSearch?.(); update({ query: event.target.value }) }}
              onKeyDown={event => {
                if (event.key !== 'Escape') return
                event.preventDefault()
                update({ query: '' })
                setSearchOpen(false)
              }}
            />
            <button
              type="button"
              className="atlas-search-clear"
              aria-label="Close search"
              onMouseDown={event => event.preventDefault()}
              onClick={() => { update({ query: '' }); setSearchOpen(false) }}
            >
              ×
            </button>
          </div>
        ) : (
          <button type="button" className="builder-icon-btn" aria-label="Search games" title="Search games" onClick={() => { onEnsureSeminarSearch?.(); setSearchOpen(true) }}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" />
              <path d="M10.75 10.75L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        )}
        {isAdmin && (
          <button type="button" className="builder-icon-btn builder-create-game" aria-label="Create game" title="Create game" onClick={onCreateGame}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M8 2.5v11M2.5 8h11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
      {draftError && <p className="builder-draft-error" role="alert">{draftError}</p>}
      <GameFinder
        index={finderIndex}
        simplifiedIndex={simplifiedIndex}
        savantGames={allSavantGames}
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
