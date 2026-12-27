import { useMemo, useState } from 'react'
import type { Game, SessionPlan } from './types'
import { countRealSessionUsage, searchGames } from './library'
import GameFinder from './GameFinder'
import GameSearch from './GameSearch'
import { buildSimplifiedIndex, type FinderFamily } from './finderIndex'
import type { SeriesPlaces } from './seriesPlaces'

/** The Class Builder's "Add Games" panel. */
export default function GamePicker({ games, viewableGames, sessions, extraSearchText, onSearch, addedGameIds, isAdmin, seriesPlaces, draftError, inert, onSelect, onSelectSeries, onAdd, onAddText, onCreateGame }: {
  games: Game[]; viewableGames: Game[]; sessions: SessionPlan[]; extraSearchText?: ReadonlyMap<string, string> | null; onSearch: () => void
  addedGameIds: ReadonlySet<string>; isAdmin: boolean; seriesPlaces?: SeriesPlaces; draftError: string; inert: boolean
  onSelect: (game: Game, family: FinderFamily) => void; onSelectSeries: (seriesId: string) => void; onAdd: (game: Game) => void; onAddText: () => void; onCreateGame: () => void
}) {
  const [search, setSearch] = useState('')
  const simplifiedIndex = useMemo(
    () => buildSimplifiedIndex(games, countRealSessionUsage(sessions), viewableGames, seriesPlaces),
    [games, sessions, viewableGames, seriesPlaces],
  )
  const matchingIds = useMemo(
    () => new Set(searchGames(games, search, extraSearchText).map(game => game.id)),
    [games, search, extraSearchText],
  )

  // The same header as the Game Library: category tabs in the middle, these controls beside them.
  const headerSearch = <>
    <span className="builder-add-text"><button type="button" className="builder-quiet-btn" onClick={onAddText}>Add text block</button></span>
    <GameSearch query={search} onQuery={setSearch} onOpen={onSearch} />
  </>
  const headerActions = isAdmin ? (
    <button type="button" className="atlas-create" aria-label="Create game" title="Create game" onClick={onCreateGame}>
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M8 2.5v11M2.5 8h11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </button>
  ) : null

  return (
    <aside className="builder-sidebar" id="builder-add-games" aria-label="Add games" inert={inert}>
      {draftError && <p className="builder-draft-error" role="alert">{draftError}</p>}
      <GameFinder
        headerSearch={headerSearch}
        headerActions={headerActions}
        simplifiedIndex={simplifiedIndex}
        matchingIds={matchingIds}
        searching={search.trim() !== ''}
        addedIds={addedGameIds}
        onAdd={onAdd}
        onOpen={onSelect}
        onOpenSeries={onSelectSeries}
        storageKey="okojitsu:builder-finder"
        resultsId="builder-finder-results"
      />
    </aside>
  )
}
