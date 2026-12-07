import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CategoryMetaMap, Game, SessionPlan, Skill } from './types'
import { LEVEL_META, SKILL_META, SKILL_ORDER, TYPE_META } from './types'
import { SEED_GAMES } from './gameCatalogue'
import GameDetailDialog from './GameDetailDialog'
import GameFinder from './GameFinder'
import GameForm from './GameForm'
import TaxonomyManager from './TaxonomyManager'
import { AtlasGameCard, GameDetailInline } from './GameDetail'
import { ObjectiveVariation, PositionFilter, WrestlingObjectivePicker } from './BrowseControls'
import { buildFinderIndex, buildSimplifiedIndex, familyNeighbours, hasDefaultGame, type FinderFamily } from './gameFinder'
import { ApiError, errorMessage, gameDrafts } from './api'
import { usePolling } from './usePolling'
import { countGameUsage, countRealSessionUsage, type LibrarySort } from './library'
import { groupGameSeries } from './gameSeries'
import { createBlankGameDraft, createGameDraftFromGame, type GameDraft, type GameDraftSummary } from './sharedGameDrafts'
import { getSourceDocumentTaskFocus } from './sourceDocumentPresentation'
import { MOUNT_START } from './pinningObjectives'
import { CLINCH_AND_TIES, getWrestlingStarts, WRESTLING_START_GROUPS } from './wrestlingObjectives'
import { hideArchivedWrestlingDuplicates } from './wrestlingBrowse'
import { LEG_LOCKS, savedLegLockGroup } from './legLockTaxonomy'
import {
  browseObjectiveOptions, inCategory, matchBrowseFilters, matchesGameStart, matchesMountGrip, NO_FILTERS, refineByObjective,
  sortBrowseGames, UNCATEGORIZED_SUBCATEGORY, usesObjectiveFilters, WRESTLING_PAGE_SIZE, type BrowseFilters, type BrowseView,
} from './browseFilters'
import type { RegisterDraftExitGuard } from './draftNavigation'

const SEED_GAME_IDS = new Set(SEED_GAMES.map(game => game.id))
const GAME_DRAFT_LIST_REFRESH_MS = 5_000

type WrestlingStartGroup = typeof WRESTLING_START_GROUPS[number]

export default function LibraryPage({ isAdmin, games: allGames, customGames, sessions, categoryMeta, refreshSharedGames, onDeleteGame, deletionCandidates, onSetDeletionCandidate, onGamePublished, registerExitGuard }: { isAdmin: boolean; games: Game[]; customGames: Game[]; sessions: SessionPlan[]; categoryMeta: CategoryMetaMap; refreshSharedGames: () => Promise<void>; onDeleteGame: (id: string) => Promise<void>; deletionCandidates: ReadonlySet<string>; onSetDeletionCandidate: (id: string, candidate: boolean) => Promise<void>; onGamePublished: () => void; registerExitGuard: RegisterDraftExitGuard }) {
  const [filters, setFilters] = useState<BrowseFilters>({ ...NO_FILTERS, view: 'finder' })
  const [sort, setSort] = useState<LibrarySort>('recommended')
  const [showAllWrestling, setShowAllWrestling] = useState(false)
  const [wrestlingStartGroup, setWrestlingStartGroup] = useState<WrestlingStartGroup | null>(null)
  const [pageCount, setPageCount] = useState(1)
  const [focused, setFocused] = useState<string | null>(null)
  const [focusedFamily, setFocusedFamily] = useState<FinderFamily | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [taxonomyOpen, setTaxonomyOpen] = useState(false)
  const [gameDraftsOpen, setGameDraftsOpen] = useState(false)
  const [liveDrafts, setLiveDrafts] = useState<GameDraftSummary[] | null>(null)
  const [activeDraft, setActiveDraft] = useState<GameDraft | null>(null)
  const [liveDraftError, setLiveDraftError] = useState('')
  const [draftListError, setDraftListError] = useState('')
  const [discardDraftError, setDiscardDraftError] = useState('')
  const [discardingDraftIds, setDiscardingDraftIds] = useState<string[]>([])
  const liveDraftRequestIdRef = useRef(0)
  const draftListRequestIdRef = useRef(0)
  const lastFocusedTrigger = useRef<HTMLElement | null>(null)

  const { view, category, subcategory, search } = filters
  const update = (patch: Partial<BrowseFilters>) => setFilters(current => ({ ...current, ...patch }))
  const wrestlingBrowse = view === 'categories' && category === 'standing'
  const wrestlingEntry = wrestlingBrowse && !wrestlingStartGroup && !showAllWrestling && !search.trim() &&
    [filters.start, subcategory, filters.variation, filters.level, filters.type, filters.skill].every(value => value === 'all')
  const pageSize = wrestlingBrowse ? WRESTLING_PAGE_SIZE : 36
  const visibleCount = pageSize * pageCount
  useEffect(() => { setPageCount(1) }, [filters, wrestlingStartGroup, sort])

  const customIds = new Set(customGames.map(game => game.id))
  const categoryLabels = useMemo(() => Object.fromEntries(Object.entries(categoryMeta).map(([key, meta]) => [key, meta.label])), [categoryMeta])
  const gameUsageCounts = useMemo(() => countGameUsage(sessions), [sessions])
  const realUsageCounts = useMemo(() => countRealSessionUsage(sessions), [sessions])
  const seriesGroups = useMemo(() => groupGameSeries(allGames, categoryLabels), [allGames, categoryLabels])
  const categoriesPresent = useMemo(() => {
    const present = new Set(allGames.map(game => game.category))
    return Object.entries(categoryMeta).filter(([key]) => present.has(key))
  }, [allGames, categoryMeta])

  const inStartGroup = (game: Game) => !wrestlingStartGroup || getWrestlingStarts(game).some(start => wrestlingStartGroup.starts.includes(start))
  const { labels: subcategories, uncategorized: uncategorizedCount } = useMemo(
    () => browseObjectiveOptions(allGames.filter(inStartGroup), category, categoryMeta[category]?.subcategories),
    [allGames, wrestlingStartGroup, category, categoryMeta],
  )
  const matchingGames = useMemo(() => matchBrowseFilters(allGames, filters), [allGames, filters])
  const availableWrestlingStarts = wrestlingEntry ? new Set(matchingGames.flatMap(getWrestlingStarts)) : null
  const gamesMatchingStartGroup = useMemo(() => matchingGames.filter(inStartGroup), [matchingGames, wrestlingStartGroup])
  const gamesMatchingGrip = gamesMatchingStartGroup.filter(game => matchesMountGrip(game, filters.mountGrip))
  const filtered = useMemo(() => refineByObjective(gamesMatchingStartGroup, filters), [gamesMatchingStartGroup, filters])
  const sortedGames = useMemo(() => sortBrowseGames(filtered, filters, sort, categoryLabels, gameUsageCounts), [filtered, filters, sort, categoryLabels, gameUsageCounts])

  const focusedGame = focused ? allGames.find(game => game.id === focused) ?? null : null
  const finderIndex = useMemo(() => buildFinderIndex(allGames), [allGames])
  const simplifiedIndex = useMemo(() => buildSimplifiedIndex(allGames, finderIndex, realUsageCounts), [allGames, finderIndex, realUsageCounts])
  const finderMatchingIds = useMemo(() => new Set(matchingGames.map(game => game.id)), [matchingGames])
  const focusedLadder = focused && focusedFamily ? familyNeighbours(focusedFamily, focused) : null

  const openFocusedGame = (gameId: string, trigger: HTMLElement, family: FinderFamily | null = null) => {
    lastFocusedTrigger.current = trigger
    setFocusedFamily(family)
    setFocused(gameId)
  }

  const closeFocusedGame = () => {
    const trigger = lastFocusedTrigger.current
    lastFocusedTrigger.current = null
    setFocused(null)
    setFocusedFamily(null)
    window.requestAnimationFrame(() => {
      if (trigger?.isConnected) trigger.focus()
      else document.querySelector<HTMLElement>('.atlas-search input')?.focus()
    })
  }

  // ---------- Admin: live game drafts ----------

  const closeActiveDraft = () => {
    liveDraftRequestIdRef.current += 1
    setActiveDraft(null)
  }

  const refreshLiveDrafts = useCallback(async () => {
    const requestId = ++draftListRequestIdRef.current
    try {
      const drafts = await gameDrafts.list()
      if (requestId !== draftListRequestIdRef.current) return
      setLiveDrafts(drafts)
      setDraftListError('')
    } catch (cause) {
      if (requestId === draftListRequestIdRef.current) setDraftListError(errorMessage(cause, 'Unable to load game drafts.'))
    }
  }, [])
  usePolling(refreshLiveDrafts, GAME_DRAFT_LIST_REFRESH_MS, isAdmin && gameDraftsOpen)

  useEffect(() => {
    if (isAdmin) return
    draftListRequestIdRef.current += 1
    setLiveDrafts(null)
    setGameDraftsOpen(false)
    closeActiveDraft()
  }, [isAdmin])

  /** Opens a draft unless a later open request has started meanwhile. */
  const openDraft = async (load: () => Promise<GameDraft>, failure: string) => {
    const requestId = ++liveDraftRequestIdRef.current
    setLiveDraftError('')
    try {
      const draft = await load()
      if (requestId !== liveDraftRequestIdRef.current) return
      setActiveDraft(draft)
      await refreshLiveDrafts()
    } catch (cause) {
      if (requestId === liveDraftRequestIdRef.current) setLiveDraftError(errorMessage(cause, failure))
    }
  }
  const openNewDraft = () => openDraft(() => gameDrafts.create(createBlankGameDraft(`draft-${crypto.randomUUID()}`)), 'Unable to open a new live draft.')
  const openExistingDraft = (id: string) => openDraft(() => gameDrafts.get(id), 'Unable to open this live draft.')
  const openEditDraft = (game: Game) => {
    const isCustom = customIds.has(game.id)
    // Built-in games keep their source-document task focus when first edited.
    const draftGame = isCustom ? game : {
      ...game,
      players: game.players.map((player, index) => ({ ...player, taskFocus: [...getSourceDocumentTaskFocus(game.id, index)] })),
    }
    return openDraft(() => gameDrafts.create(createGameDraftFromGame(
      `draft-${crypto.randomUUID()}`,
      draftGame,
      isCustom ? 'replace' : 'create',
      game.id,
    )), 'Unable to open this live draft.')
  }

  const discardLiveDrafts = async (ids: string[]) => {
    setDiscardingDraftIds(ids)
    setDiscardDraftError('')
    liveDraftRequestIdRef.current += 1
    const results = await Promise.allSettled(ids.map(id => gameDrafts.remove(id)))
    const removedIds = new Set(ids.filter((_, index) => {
      const result = results[index]
      return result.status === 'fulfilled' || (result.reason instanceof ApiError && result.reason.status === 404)
    }))
    setLiveDrafts(current => current?.filter(draft => !removedIds.has(draft.id)) ?? null)
    const failure = results.find((result, index) => !removedIds.has(ids[index]) && result.status === 'rejected')
    if (failure?.status === 'rejected') setDiscardDraftError(errorMessage(failure.reason, 'Unable to discard the selected drafts.'))
    await refreshLiveDrafts()
    setDiscardingDraftIds([])
  }

  const discardLiveDraft = async (draft: GameDraftSummary) => {
    const title = draft.title.trim() || 'Untitled game'
    if (!window.confirm(`Discard the draft for “${title}”? This cannot be undone.`)) return
    await discardLiveDrafts([draft.id])
  }

  const discardEmptyLiveDrafts = async () => {
    const emptyDrafts = liveDrafts?.filter(draft => draft.isEmpty) ?? []
    if (!emptyDrafts.length || !window.confirm(`Discard ${emptyDrafts.length} empty ${emptyDrafts.length === 1 ? 'draft' : 'drafts'}?`)) return
    await discardLiveDrafts(emptyDrafts.map(draft => draft.id))
  }

  const editFocusedGame = () => {
    if (!focusedGame) return
    setFocused(null)
    void openEditDraft(focusedGame)
  }

  const deleteFocusedGame = async () => {
    if (!focusedGame || !window.confirm(`Delete “${focusedGame.title}”? This cannot be undone.`)) return
    setLiveDraftError('')
    try {
      await onDeleteGame(focusedGame.id)
      closeFocusedGame()
    } catch (cause) {
      setLiveDraftError(errorMessage(cause, 'Unable to delete this game.'))
    }
  }

  const handleDraftTerminal = async (state: 'published' | 'discarded', game: Game | null) => {
    closeActiveDraft()
    if (state === 'published') {
      await refreshSharedGames()
      onGamePublished()
    }
    await refreshLiveDrafts()
    if (game && state !== 'published') setFocused(game.id)
  }

  // ---------- Filters ----------

  const leaveWrestlingStart = () => { setShowAllWrestling(false); setWrestlingStartGroup(null) }
  const resetLibraryFilters = (nextCategory: string) => {
    setFilters(current => ({ ...NO_FILTERS, view: current.view, category: nextCategory }))
    leaveWrestlingStart()
  }
  const clearFilters = () => resetLibraryFilters('all')
  const chooseCategory = (nextCategory: string) => {
    setFilters(current => inCategory(current, nextCategory))
    leaveWrestlingStart()
  }
  const chooseView = (nextView: BrowseView) => {
    setFilters(current => ({ ...inCategory(current, 'all'), view: nextView, series: 'all' }))
    leaveWrestlingStart()
  }
  const chooseSubcategory = (value: string) => update({ subcategory: value, ...(wrestlingBrowse ? {} : { start: 'all' }), mountGrip: 'all', variation: 'all' })
  const chooseWrestlingStart = (value: string) => {
    if (value === wrestlingStartGroup?.label) update({ start: 'all', variation: 'all' })
    else {
      if (!wrestlingStartGroup?.starts.some(start => start === value)) setWrestlingStartGroup(null)
      update({ start: value, variation: 'all' })
    }
    setShowAllWrestling(true)
  }

  const hasActiveFilters = search.trim() !== '' || category !== 'all' || subcategory !== 'all' || filters.series !== 'all' || filters.level !== 'all' || filters.type !== 'all' || filters.skill !== 'all'
  const showResultsCount = !wrestlingBrowse && (hasActiveFilters || view === 'series')
  const subcategoryLabel = (value: string) => value === UNCATEGORIZED_SUBCATEGORY ? 'Other games' : value
  const groupedWrestlingStart = wrestlingStartGroup?.starts.length === 1 ? wrestlingStartGroup.starts[0] : wrestlingStartGroup?.label
  const selectedWrestlingStart = filters.start === 'all' ? groupedWrestlingStart ?? 'all' : filters.start

  const renderGameCard = (game: Game, compact = false) => (
    <AtlasGameCard
      key={game.id}
      game={game}
      custom={customIds.has(game.id) && !(savedLegLockGroup(game) && SEED_GAME_IDS.has(game.id))}
      categoryMeta={categoryMeta}
      browseBy={view === 'series' ? 'series' : 'subcategories'}
      compact={compact}
      deletionCandidate={isAdmin && deletionCandidates.has(game.id)}
      onOpen={event => openFocusedGame(game.id, event.currentTarget)}
    />
  )

  return (<>
    <div className="atlas-page">
      <header className="atlas-hero">
        <span className="atlas-eyebrow">The training game library</span>
        <h1>Find the right problem for today&apos;s round.</h1>
      </header>
      <div className="atlas-toolbar">
        <label className="atlas-search">
          <span>Search games</span>
          <input value={search} onChange={event => update({ search: event.target.value })} placeholder="Title, position, rationale or source" />
        </label>
        <button className="atlas-filter-toggle" type="button" aria-expanded={filtersOpen} aria-controls="atlas-filter-panel" onClick={() => setFiltersOpen(open => !open)}>Filters</button>
        {isAdmin && <button className="atlas-create" type="button" onClick={() => void openNewDraft()}>Create game</button>}
        {isAdmin && <button id="game-drafts-toggle" type="button" aria-expanded={gameDraftsOpen} aria-controls="game-drafts-panel" onClick={() => setGameDraftsOpen(open => !open)}>Game drafts</button>}
        {isAdmin && <button className="atlas-organize" type="button" onClick={() => setTaxonomyOpen(true)}>Organize categories</button>}
      </div>
      {isAdmin && liveDraftError && <p className="live-drafts-error" role="alert">{liveDraftError}</p>}
      {isAdmin && (
        <section className="live-drafts" id="game-drafts-panel" aria-labelledby="game-drafts-toggle" hidden={!gameDraftsOpen}>
          {liveDrafts?.some(draft => draft.isEmpty) && <button className="live-draft-action live-draft-discard" type="button" disabled={discardingDraftIds.length > 0} onClick={() => void discardEmptyLiveDrafts()}>Discard empty drafts</button>}
          {draftListError && (
            <div className="live-drafts-error" role="alert">
              <span>{draftListError}</span>
              <button className="live-draft-action" type="button" onClick={() => void refreshLiveDrafts()}>Try again</button>
            </div>
          )}
          {discardDraftError && <p className="live-drafts-error" role="alert">{discardDraftError}</p>}
          {liveDrafts && liveDrafts.length > 0 ? (
            <div className="live-drafts-list">
              {liveDrafts.map(draft => {
                const title = draft.title.trim() || 'Untitled game'
                const discarding = discardingDraftIds.includes(draft.id)
                return (
                  <div className="live-draft-row" key={draft.id}>
                    <div className="live-draft-copy">
                      <strong>{title}</strong>
                      <span>{draft.isEmpty ? 'Empty draft' : 'Active draft'}</span>
                    </div>
                    <div className="live-draft-row-actions">
                      <button className="live-draft-action" type="button" disabled={discarding} onClick={() => void openExistingDraft(draft.id)}>Open draft</button>
                      <button className="live-draft-action live-draft-discard" type="button" disabled={discardingDraftIds.length > 0} aria-label={`Discard draft for ${title}`} onClick={() => void discardLiveDraft(draft)}>
                        {discarding ? 'Discarding…' : 'Discard draft'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : liveDrafts ? (
            <p className="live-drafts-empty">No active drafts.</p>
          ) : !draftListError && (
            <p className="live-drafts-empty" role="status">Loading drafts…</p>
          )}
        </section>
      )}
      <div className="atlas-browse-by" role="group" aria-label="Browse library by">
        <button type="button" aria-pressed={view === 'finder'} onClick={() => chooseView('finder')}>Ecological finder</button>
        <button type="button" aria-pressed={view === 'categories'} onClick={() => chooseView('categories')}>Subcategories</button>
        <button type="button" aria-pressed={view === 'series'} onClick={() => chooseView('series')}>Series</button>
      </div>
      {view === 'series' && <label className="atlas-series-picker">
        <span>Choose a series</span>
        <select value={filters.series} onChange={event => update({ series: event.target.value })}>
          <option value="all">All series</option>
          {seriesGroups.map(group => <optgroup key={group.category} label={group.label}>{group.series.map(item => <option key={item.id} value={item.id}>{item.label} ({item.count} games)</option>)}</optgroup>)}
        </select>
        <small>Sequences grouped by topic. Games follow their teaching order.</small>
      </label>}
      {view === 'categories' && <div className="atlas-categories">
        <button type="button" aria-pressed={category === 'all'} onClick={() => chooseCategory('all')}>All</button>
        {categoriesPresent.map(([key, meta]) => (
          <button key={key} type="button" aria-pressed={category === key} onClick={() => chooseCategory(key)} style={{ '--atlas-accent': meta.color } as React.CSSProperties}>
            {meta.label}
          </button>
        ))}
      </div>}
      {filtersOpen && (
        <div className="atlas-filter-panel" id="atlas-filter-panel">
          <label>Level <select value={filters.level} onChange={event => update({ level: event.target.value })}>
            <option value="all">Any difficulty</option>
            {Object.entries(LEVEL_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
          </select></label>
          <label>Game type <select value={filters.type} onChange={event => update({ type: event.target.value })}>
            <option value="all">All game types</option>
            {Object.entries(TYPE_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
          </select></label>
          <label>Skill <select value={filters.skill} onChange={event => update({ skill: event.target.value })}>
            <option value="all">All skills</option>
            {SKILL_ORDER.map(skill => <option key={skill} value={skill}>{SKILL_META[skill].label}</option>)}
          </select></label>
          {view === 'categories' && !wrestlingBrowse && <label>{usesObjectiveFilters(category) ? 'Game objective' : 'Subcategory'} <select value={subcategory} onChange={event => chooseSubcategory(event.target.value)} disabled={subcategories.length === 0 && uncategorizedCount === 0}>
            <option value="all">{usesObjectiveFilters(category) ? 'All objectives' : 'All subcategories'}</option>
            {subcategories.map(value => <option key={value} value={value}>{value}</option>)}
            {uncategorizedCount > 0 && <option value={UNCATEGORIZED_SUBCATEGORY}>Other games</option>}
          </select></label>}
        </div>
      )}
      <div className="atlas-active-filters">
        {filters.series !== 'all' && <button type="button" aria-label="Clear selected series" onClick={() => update({ series: 'all' })}>Series: {seriesGroups.flatMap(group => group.series).find(item => item.id === filters.series)?.label} <span aria-hidden="true">×</span></button>}
        {search !== '' && <button type="button" aria-label={`Clear search: ${search}`} onClick={() => update({ search: '' })}>Search: “{search}” <span aria-hidden="true">×</span></button>}
        {category !== 'all' && <button type="button" aria-label={`Clear category: ${categoryMeta[category]?.label}`} onClick={() => chooseCategory('all')}>{categoryMeta[category]?.label} <span aria-hidden="true">×</span></button>}
        {!wrestlingBrowse && subcategory !== 'all' && <button type="button" aria-label={`Clear subcategory: ${subcategoryLabel(subcategory)}`} onClick={() => chooseSubcategory('all')}>{subcategoryLabel(subcategory)} <span aria-hidden="true">×</span></button>}
        {filters.level !== 'all' && <button type="button" aria-label={`Clear level: ${LEVEL_META[filters.level]?.label}`} onClick={() => update({ level: 'all' })}>{LEVEL_META[filters.level]?.label} <span aria-hidden="true">×</span></button>}
        {filters.type !== 'all' && <button type="button" aria-label={`Clear game type: ${TYPE_META[filters.type]?.label}`} onClick={() => update({ type: 'all' })}>{TYPE_META[filters.type]?.label} <span aria-hidden="true">×</span></button>}
        {filters.skill !== 'all' && <button type="button" aria-label={`Clear skill: ${SKILL_META[filters.skill as Skill]?.label}`} onClick={() => update({ skill: 'all' })}>{SKILL_META[filters.skill as Skill]?.label} <span aria-hidden="true">×</span></button>}
        {hasActiveFilters && <button className="atlas-clear-all" type="button" onClick={clearFilters}>Clear all</button>}
      </div>
      {wrestlingBrowse && <section className="wrestling-controls" aria-label="Wrestling filters">
        {availableWrestlingStarts && <>
          <h2 className="wrestling-start-heading">Starting position</h2>
          <div className="atlas-grid wrestling-start-cards">
            {WRESTLING_START_GROUPS.filter(group => group.starts.some(start => availableWrestlingStarts.has(start))).map(group => (
              <button key={group.label} type="button" className="wrestling-start-card" onClick={() => setWrestlingStartGroup(group)}>
                {group.label}<span aria-hidden="true">›</span>
              </button>
            ))}
          </div>
        </>}
        {!wrestlingEntry && <button type="button" className="btn btn-secondary wrestling-back" onClick={() => resetLibraryFilters('standing')}>Back to starting positions</button>}
        {wrestlingStartGroup?.label === CLINCH_AND_TIES && <>
          <h2 className="wrestling-start-heading" id="clinch-start-heading">{CLINCH_AND_TIES}</h2>
          <div className="atlas-grid wrestling-start-cards" role="group" aria-labelledby="clinch-start-heading">
            <button type="button" className="wrestling-start-card" aria-pressed={filters.start === 'all'} onClick={() => chooseWrestlingStart(CLINCH_AND_TIES)}>All clinch and ties games</button>
            {wrestlingStartGroup.starts.map(start => (
              <button key={start} type="button" className="wrestling-start-card" aria-pressed={filters.start === start} onClick={() => chooseWrestlingStart(start)}>
                {start}
              </button>
            ))}
          </div>
        </>}
        <div className="wrestling-primary-filters">
          {!wrestlingEntry && <PositionFilter category={category} games={hideArchivedWrestlingDuplicates(matchingGames, search)} value={selectedWrestlingStart} onChange={chooseWrestlingStart} startGroupLabel={wrestlingStartGroup?.starts.length === 1 ? undefined : wrestlingStartGroup?.label} showCounts={false} />}
          <WrestlingObjectivePicker objectives={subcategories} hasOtherGames={uncategorizedCount > 0} value={subcategory} onChange={chooseSubcategory} />
          {!wrestlingEntry && <ObjectiveVariation games={hideArchivedWrestlingDuplicates(gamesMatchingStartGroup, search)} objective={subcategory} start={filters.start} value={filters.variation} onChange={variation => update({ variation })} />}
        </div>
        {wrestlingEntry && <button type="button" className="btn btn-secondary" onClick={() => setShowAllWrestling(true)}>Browse all wrestling games</button>}
      </section>}
      {!wrestlingBrowse && view === 'categories' && category !== 'all' && (subcategories.length > 0 || uncategorizedCount > 0) && <section className="atlas-subcategory-picker" aria-label={`${categoryMeta[category]?.label} subcategories`}>
        <div className="atlas-subcategory-options">
          <button type="button" aria-pressed={subcategory === 'all'} onClick={() => chooseSubcategory('all')}>All</button>
          {subcategories.map(value => <button key={value} type="button" aria-pressed={subcategory === value} onClick={() => chooseSubcategory(value)}>{value}</button>)}
          {uncategorizedCount > 0 && <button type="button" aria-pressed={subcategory === UNCATEGORIZED_SUBCATEGORY} onClick={() => chooseSubcategory(UNCATEGORIZED_SUBCATEGORY)}>{category === LEG_LOCKS ? 'Unorganized' : 'Other games'}</button>}
        </div>
        {usesObjectiveFilters(category) && <>
          <PositionFilter category={category} games={matchingGames} value={filters.start} onChange={start => update({ start, variation: 'all', mountGrip: 'all' })} />
          {category === 'pinning' && filters.start === MOUNT_START && <PositionFilter category={category} games={matchingGames.filter(game => matchesGameStart(game, MOUNT_START))} value={filters.mountGrip} onChange={mountGrip => update({ mountGrip, variation: 'all' })} mountGrip />}
          <ObjectiveVariation games={gamesMatchingGrip} objective={subcategory} start={filters.start} value={filters.variation} onChange={variation => update({ variation })} legLocks={category === LEG_LOCKS} />
        </>}
      </section>}
      {view === 'finder' && (
        <GameFinder
          index={finderIndex}
          simplifiedIndex={simplifiedIndex}
          matchingIds={finderMatchingIds}
          searching={search.trim() !== ''}
          usageCounts={gameUsageCounts}
          onOpen={(game, family, trigger) => openFocusedGame(game.id, trigger, family)}
        />
      )}
      {view !== 'finder' && !wrestlingEntry && <>
        <div className="atlas-results-head">
          <div className="atlas-results-copy">
            <strong>{wrestlingBrowse ? (filters.start === 'all' ? wrestlingStartGroup?.label ?? 'Wrestling games' : filters.start) : view === 'series' ? 'Browse series in teaching order' : 'Browse the library'}</strong>
            {showResultsCount && <span>{sortedGames.length} matching {sortedGames.length === 1 ? 'game' : 'games'}</span>}
          </div>
          {view === 'categories' && <label className="atlas-sort">
            <span>Sort games</span>
            <select value={sort} onChange={event => setSort(event.target.value as LibrarySort)}>
              <option value="recommended">Most used</option>
              <option value="title">Title A–Z</option>
              <option value="category">Category</option>
            </select>
          </label>}
        </div>
        <div className={wrestlingBrowse ? 'atlas-grid wrestling-game-grid' : 'atlas-grid'}>
          {sortedGames.slice(0, visibleCount).map(game => renderGameCard(game, wrestlingBrowse))}
        </div>
        {sortedGames.length > visibleCount && <div className="atlas-load-more">{showResultsCount && <p>Showing {visibleCount} of {sortedGames.length} games</p>}<button type="button" className="btn btn-secondary" onClick={() => setPageCount(count => count + 1)}>Show more games</button></div>}
        {filtered.length === 0 && (
          <div className="atlas-empty">
            <strong>No games match these filters.</strong>
            <button type="button" onClick={clearFilters}>Reset filters</button>
            {isAdmin && <button type="button" onClick={() => void openNewDraft()}>Create game</button>}
          </div>
        )}
      </>}
    </div>
    {focusedGame && (
      <GameDetailDialog title={focusedGame.title} onClose={closeFocusedGame}>
        {focusedLadder && focusedLadder.total > 1 && (
          <nav className="finder-dialog-ladder" aria-label={focusedLadder.family.key.startsWith('simplified-series|') ? 'Steps in this progression' : 'Versions of this game'}>
            <span>
              <strong>{focusedLadder.family.title}</strong>
              {' · '}
              {focusedLadder.family.key.startsWith('simplified-series|')
                ? `step ${focusedLadder.index + 1} of ${focusedLadder.total}`
                : `${hasDefaultGame(focusedLadder.family) ? 'version' : 'game'} ${focusedLadder.index + 1} of ${focusedLadder.total}, beginner first`}
            </span>
            <button type="button" disabled={!focusedLadder.simpler} onClick={() => focusedLadder.simpler && setFocused(focusedLadder.simpler.id)}>← Previous</button>
            <button type="button" disabled={!focusedLadder.harder} onClick={() => focusedLadder.harder && setFocused(focusedLadder.harder.id)}>Next →</button>
          </nav>
        )}
        <GameDetailInline
          key={focusedGame.id}
          game={focusedGame}
          games={allGames}
          categoryMeta={categoryMeta}
          onClose={closeFocusedGame}
          onEdit={isAdmin ? editFocusedGame : undefined}
          onDelete={isAdmin ? () => { void deleteFocusedGame() } : undefined}
          deletionCandidate={isAdmin && deletionCandidates.has(focusedGame.id)}
          onToggleDeletionCandidate={isAdmin ? () => onSetDeletionCandidate(focusedGame.id, !deletionCandidates.has(focusedGame.id)) : undefined}
          onNavigate={game => { setFocusedFamily(null); setFocused(game.id) }}
        />
      </GameDetailDialog>
    )}
    {activeDraft && <GameForm key={activeDraft.id} draft={activeDraft} games={allGames} categoryMeta={categoryMeta} onTerminal={handleDraftTerminal} onClose={closeActiveDraft} registerExitGuard={registerExitGuard} />}
    {isAdmin && taxonomyOpen && <TaxonomyManager games={allGames} categoryMeta={categoryMeta} onClose={() => setTaxonomyOpen(false)} onChanged={refreshSharedGames} />}
  </>)
}
