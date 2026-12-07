import React, { useEffect, useMemo, useState } from 'react'
import type { CategoryMetaMap, Game, SessionPlan } from './types'
import { LEVEL_META } from './types'
import { countGameUsage, countRealSessionUsage } from './library'
import { groupGameSeries } from './gameSeries'
import { groupWrestlingGames, hideArchivedWrestlingDuplicates } from './wrestlingBrowse'
import { MOUNT_START } from './pinningObjectives'
import { LEG_LOCKS } from './legLockTaxonomy'
import { getPresentedTaskObjective } from './sourceDocumentPresentation'
import { ObjectiveVariation, PositionFilter, WrestlingGameGroup, WrestlingObjectivePicker } from './BrowseControls'
import GameFinder from './GameFinder'
import { buildFinderIndex, buildSimplifiedIndex, type FinderFamily } from './gameFinder'
import {
  browseObjectiveOptions, countBrowseObjectiveGames, getBrowseObjectives, inCategory, matchBrowseFilters, matchesGameStart, matchesMountGrip,
  NO_FILTERS, refineByObjective, sortBrowseGames, UNCATEGORIZED_SUBCATEGORY, usesObjectiveFilters, WRESTLING_PAGE_SIZE, wrestlingRuleSummary, type BrowseFilters, type BrowseView,
} from './browseFilters'

/** The Class Builder's "Add Games" panel. */
export default function GamePicker({ games, sessions, categoryMeta, categories, addedGameIds, isAdmin, draftError, inert, onSelect, onAdd, onCreateGame }: {
  games: Game[]; sessions: SessionPlan[]; categoryMeta: CategoryMetaMap; categories: [string, CategoryMetaMap[string]][]
  addedGameIds?: ReadonlySet<string>; isAdmin: boolean; draftError: string; inert: boolean
  onSelect: (game: Game, family?: FinderFamily | null) => void; onAdd: (game: Game) => void; onCreateGame: () => void
}) {
  const [filters, setFilters] = useState<BrowseFilters>({ ...NO_FILTERS, view: 'finder' })
  const [pageCount, setPageCount] = useState(1)
  const [hovered, setHovered] = useState<{ game: Game; x: number; y: number } | null>(null)
  useEffect(() => { setPageCount(1) }, [filters])

  const { view, category, subcategory, search } = filters
  const update = (patch: Partial<BrowseFilters>) => setFilters(current => ({ ...current, ...patch }))
  const chooseView = (nextView: BrowseView) => setFilters(current => ({ ...inCategory(current, 'all'), view: nextView, series: 'all' }))
  const chooseSubcategory = (value: string, keepStart = false) => update({ subcategory: value, ...(keepStart ? {} : { start: 'all' }), mountGrip: 'all', variation: 'all' })

  const categoryLabels = useMemo(() => Object.fromEntries(Object.entries(categoryMeta).map(([key, meta]) => [key, meta.label])), [categoryMeta])
  const usage = useMemo(() => countGameUsage(sessions), [sessions])
  const realUsage = useMemo(() => countRealSessionUsage(sessions), [sessions])
  const finderIndex = useMemo(() => buildFinderIndex(games), [games])
  const simplifiedIndex = useMemo(() => buildSimplifiedIndex(games, finderIndex, realUsage), [games, finderIndex, realUsage])
  const seriesGroups = useMemo(() => groupGameSeries(games, categoryLabels), [games, categoryLabels])
  const { labels: subcategories, uncategorized } = useMemo(
    () => browseObjectiveOptions(games, category, categoryMeta[category]?.subcategories),
    [games, category, categoryMeta],
  )
  const matching = useMemo(() => matchBrowseFilters(games, filters), [games, filters])
  const finderMatchingIds = useMemo(() => new Set(matching.map(game => game.id)), [matching])
  const matchingGrip = matching.filter(game => matchesMountGrip(game, filters.mountGrip))
  const sorted = useMemo(() => sortBrowseGames(refineByObjective(matching, filters), filters, 'recommended', categoryLabels, usage), [matching, filters, categoryLabels, usage])
  const wrestlingBrowse = view === 'categories' && category === 'standing'
  const rows = useMemo<ReturnType<typeof groupWrestlingGames>>(() => wrestlingBrowse
    ? groupWrestlingGames(sorted, !search.trim())
    : sorted.map(game => ({ game })), [wrestlingBrowse, sorted, search])
  const visibleCount = wrestlingBrowse ? pageCount * WRESTLING_PAGE_SIZE : rows.length

  const renderGame = (game: Game) => {
    const meta = categoryMeta[game.category] || categoryMeta.submissions
    const added = addedGameIds?.has(game.id) ?? false
    return (
      <div key={game.id} className="builder-game-item" style={{ '--cat-color': meta.color } as React.CSSProperties} data-game-id={game.id}>
        <button type="button" className="builder-game-item-info" onClick={() => onSelect(game)}>
          <span className="builder-game-title">{game.title}</span>
          <span className="builder-game-meta">
            <span className={`mini-badge mini-level-${game.level}`}>{LEVEL_META[game.level]?.label ?? game.level}</span>
            {game.tags.includes('source-review') && <span className="mini-badge mini-level-intermediate">Source needs review</span>}
            {!wrestlingBrowse && (view === 'categories'
              ? getBrowseObjectives(game, game.category === 'pinning' ? 'pinning' : 'all').map(value => <span key={value} className="mini-badge mini-subcategory">{value}</span>)
              : game.progression && <span className="mini-badge mini-prog">{game.progression.chainLabel} · {game.progression.step}/{game.progression.totalSteps}</span>)}
          </span>
          {wrestlingBrowse && <span className="wrestling-builder-rule">{wrestlingRuleSummary(game)}</span>}
        </button>
        <div className="builder-item-actions">
          <button type="button" className="builder-peek-btn" aria-label={`Preview ${game.title}`}
            onClick={() => onSelect(game)}
            onMouseEnter={event => setHovered({ game, x: event.clientX, y: event.clientY })}
            onMouseLeave={() => setHovered(null)}>👁</button>
          <button type="button" className={added ? 'builder-add-btn is-added' : 'builder-add-btn'} disabled={added}
            aria-label={added ? `${game.title} is in this session` : `Add ${game.title}`} onClick={() => onAdd(game)}>
            {added ? 'Added' : '+ Add'}
          </button>
        </div>
      </div>
    )
  }

  const difficultyFilters = <div className="builder-filters">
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

  return (
    <aside className="builder-sidebar" id="builder-add-games" inert={inert}>
      <div className="builder-sidebar-heading">
        <h3>Add Games</h3>
        {isAdmin && <button type="button" className="btn btn-secondary builder-create-game" onClick={onCreateGame}>Create game</button>}
      </div>
      {draftError && <p className="builder-draft-error" role="alert">{draftError}</p>}
      <input className="search-input builder-search" aria-label="Search games" placeholder="Title, position, rationale or source" value={search} onChange={event => update({ search: event.target.value })} />
      <div className="builder-browse-by" role="group" aria-label="Browse games by">
        <button type="button" aria-pressed={view === 'finder'} onClick={() => chooseView('finder')}>Ecological finder</button>
        <button type="button" aria-pressed={view === 'categories'} onClick={() => chooseView('categories')}>Categories</button>
        <button type="button" aria-pressed={view === 'series'} onClick={() => chooseView('series')}>Series</button>
      </div>
      {view === 'categories' && <>
        <label className="builder-category-filter">
          <span>Category</span>
          <select className="builder-category-select" value={category} onChange={event => setFilters(current => inCategory(current, event.target.value))}>
            <option value="all">All categories</option>
            {categories.map(([key, meta]) => <option key={key} value={key}>{meta.emoji} {meta.label}</option>)}
          </select>
        </label>
        {wrestlingBrowse ? <WrestlingObjectivePicker objectives={subcategories} hasOtherGames={uncategorized > 0} value={subcategory} onChange={value => chooseSubcategory(value, true)} /> : <label className="builder-category-filter">
          <span>{usesObjectiveFilters(category) ? 'Game objective' : 'Subcategory'}</span>
          <select className="builder-category-select" value={subcategory} onChange={event => chooseSubcategory(event.target.value)} disabled={subcategories.length === 0 && uncategorized === 0}>
            <option value="all">{usesObjectiveFilters(category) ? 'All objectives' : 'All subcategories'}</option>
            {subcategories.map(value => <option key={value} value={value}>{value}</option>)}
            {uncategorized > 0 && <option value={UNCATEGORIZED_SUBCATEGORY}>Other games</option>}
          </select>
        </label>}
        {usesObjectiveFilters(category) && <>
          <PositionFilter category={category} games={hideArchivedWrestlingDuplicates(matching, search)} value={filters.start} onChange={start => update({ start, variation: 'all', mountGrip: 'all' })} />
          {category === 'pinning' && filters.start === MOUNT_START && <PositionFilter category={category} games={matching.filter(game => matchesGameStart(game, MOUNT_START))} value={filters.mountGrip} onChange={mountGrip => update({ mountGrip, variation: 'all' })} mountGrip />}
          {wrestlingBrowse ? <details className="wrestling-more-filters">
            <summary>More wrestling filters{[filters.variation, filters.level, filters.type].some(value => value !== 'all') ? ' (active)' : ''}</summary>
            <ObjectiveVariation games={hideArchivedWrestlingDuplicates(matchingGrip, search)} objective={subcategory} start={filters.start} value={filters.variation} onChange={variation => update({ variation })} />
            {difficultyFilters}
          </details> : <ObjectiveVariation games={matchingGrip} objective={subcategory} start={filters.start} value={filters.variation} onChange={variation => update({ variation })} legLocks={category === LEG_LOCKS} />}
        </>}
      </>}
      {view === 'series' && <label className="builder-category-filter">
        <span>Series</span>
        <select className="builder-category-select" value={filters.series} onChange={event => update({ series: event.target.value })}>
          <option value="all">All series</option>
          {seriesGroups.map(group => <optgroup key={group.category} label={group.label}>{group.series.map(item => <option key={item.id} value={item.id}>{item.label} ({item.count} games)</option>)}</optgroup>)}
        </select>
      </label>}
      {view === 'series' && seriesGroups.length === 0 && <p className="gf-help">No series available yet.</p>}
      {!wrestlingBrowse && difficultyFilters}
      {view === 'finder' ? (
        <GameFinder
          index={finderIndex}
          simplifiedIndex={simplifiedIndex}
          matchingIds={finderMatchingIds}
          searching={search.trim() !== ''}
          usageCounts={usage}
          addedIds={addedGameIds}
          onAdd={onAdd}
          onOpen={(game, family) => onSelect(game, family)}
          storageKey="okojitsu:builder-finder"
          resultsId="builder-finder-results"
        />
      ) : <>
        <div className="builder-count">{wrestlingBrowse ? `${rows.length} cards · ${sorted.length} games` : `${sorted.length} games · ${view === 'series' && filters.series !== 'all' ? 'series order' : 'most used first'}`}</div>
        {!wrestlingBrowse && view === 'categories' && category !== 'all' && (subcategories.length > 0 || uncategorized > 0) && <div className="builder-subcategory-picker" aria-label="Filter by subcategory">
          <span>{usesObjectiveFilters(category) ? 'Game objectives' : 'Subcategories'}</span>
          <button type="button" aria-pressed={subcategory === 'all'} onClick={() => chooseSubcategory('all')}>All <b>{games.filter(game => game.category === category).length}</b></button>
          {subcategories.map(value => <button key={value} type="button" aria-pressed={subcategory === value} onClick={() => chooseSubcategory(value)}>{value} <b>{countBrowseObjectiveGames(games, category, value)}</b></button>)}
          {uncategorized > 0 && <button type="button" aria-pressed={subcategory === UNCATEGORIZED_SUBCATEGORY} onClick={() => chooseSubcategory(UNCATEGORIZED_SUBCATEGORY)}>Other games <b>{uncategorized}</b></button>}
        </div>}
        <div className="builder-games-list">
          {sorted.length === 0 && <div className="planning-placeholder"><h3>{games.length ? 'No matching games' : 'No games available'}</h3><p>{games.length ? 'Try a different title or clear the filters to see the full library.' : 'New library games will appear here when they are added.'}</p>{games.length > 0 && <button type="button" className="btn btn-secondary" onClick={() => setFilters(current => ({ ...NO_FILTERS, view: current.view }))}>Clear filters</button>}</div>}
          {rows.slice(0, visibleCount).map(({ game, family }) => family
            ? <WrestlingGameGroup key={family.title} title={family.title} variants={family.variants.map(renderGame)}>
                {renderGame(game)}
              </WrestlingGameGroup>
            : renderGame(game))}
          {rows.length > visibleCount && <button className="btn btn-secondary wrestling-builder-more" type="button" onClick={() => setPageCount(count => count + 1)}>Show more cards</button>}
        </div>
      </>}
      {hovered && (
        <div className="builder-hover-preview" style={{ left: Math.min(hovered.x, window.innerWidth - 340), top: Math.min(hovered.y, window.innerHeight - 300) }}>
          <div className="bhp-title">{hovered.game.title}</div>
          <div className="bhp-start">Starting position: {hovered.game.startingPosition || 'Not provided.'}</div>
          {hovered.game.players.map((player, index) => (
            <div key={index} className="bhp-player">
              <span className="bhp-role">{player.role || `Player ${index + 1}`}</span>
              <span className="bhp-obj">Task objective: {getPresentedTaskObjective(hovered.game, index) || 'Not provided.'}</span>
              {player.constraints.length > 0 && <span className="bhp-win">Constraints: {player.constraints.join(' · ')}</span>}
            </div>
          ))}
        </div>
      )}
    </aside>
  )
}
