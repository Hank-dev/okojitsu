import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CategoryMetaMap, Game, SessionPlan } from './types'
import { ECO_SAVANT_RETIRED_SEED_GAMES } from './data/fallbackSavantGames'
import GameDetailDialog from './GameDetailDialog'
import GameFinder from './GameFinder'
import GameForm from './LazyGameForm'
import SeriesOverview from './SeriesOverview'
import { GameDetailInline } from './GameDetail'
import { buildFinderIndex, buildSimplifiedIndex, familyNeighbours, getFamilySeriesId, getSavantExtraNote, getSavantReplacedById, getSeriesFamily, hasDefaultGame, isSavantExtra, type FinderFamily } from './finderIndex'
import { ApiError, errorMessage, gameDrafts } from './api'
import { usePolling } from './usePolling'
import { countGameUsage, countRealSessionUsage, DEFAULT_LIBRARY_FILTERS, filterGames, mergeSavantGames, type LibraryFilters } from './library'
import { createBlankGameDraft, createGameDraftFromGame, type GameDraft, type GameDraftSummary } from './sharedGameDrafts'
import { getPresentedGameTaskFocus, getPresentedSharedConstraints, getPresentedTaskObjective, getSourceDocumentRationale, getSourceDocumentTaskFocus } from './sourceDocumentPresentation'
import { getMovedSeries, getPlaceFromSeries, getSeries, getSeriesSteps, type SeriesPlaces } from './seriesPlaces'
import type { RegisterDraftExitGuard } from './draftNavigation'

const GAME_DRAFT_LIST_REFRESH_MS = 5_000
const GAME_DRAFT_IDLE_REFRESH_MS = 30_000

export default function LibraryPage({ isAdmin, games: allGames, savantGames: providedSavantGames, viewableGames = allGames, customGames, sessions, seminarSearchText, onEnsureSeminarSearch, onEnsureFullCatalogue, categoryMeta, promotedSimplifiedIds, reviewGameIds, pendingSimplifiedIds, onToggleSimplified, seriesPlaces, onMoveSeries, refreshSharedGames, onGamePublished, onOpenSeminar, registerExitGuard, initialGameId, onGameRouteChange }: { isAdmin: boolean; games: Game[]; savantGames?: Game[]; viewableGames?: Game[]; customGames: Game[]; sessions: SessionPlan[]; seminarSearchText?: ReadonlyMap<string, string> | null; onEnsureSeminarSearch?: () => void; onEnsureFullCatalogue?: () => void; categoryMeta: CategoryMetaMap; promotedSimplifiedIds?: readonly string[]; reviewGameIds?: readonly string[]; pendingSimplifiedIds?: ReadonlySet<string>; onToggleSimplified?: (game: Game, included: boolean) => void; seriesPlaces?: SeriesPlaces; onMoveSeries?: (seriesId: string, placeId: string | null) => Promise<void>; refreshSharedGames: () => Promise<void>; onGamePublished?: () => void; onOpenSeminar?: (seminarId: string, blockId?: string) => void; registerExitGuard: RegisterDraftExitGuard; initialGameId?: string; onGameRouteChange?: (gameId: string | null) => void }) {
  const [filters, setFilters] = useState(DEFAULT_LIBRARY_FILTERS)
  const [focused, setFocused] = useState<string | null>(initialGameId ?? null)
  const [focusedFamily, setFocusedFamily] = useState<FinderFamily | null>(null)
  const [openSeriesId, setOpenSeriesId] = useState<string | null>(null)
  useEffect(() => {
    const next = initialGameId ?? null
    setFocused(current => {
      if (current === next) return current
      if (next === null) setFocusedFamily(null)
      return next
    })
  }, [initialGameId])
  const [gameDraftsOpen, setGameDraftsOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [liveDrafts, setLiveDrafts] = useState<GameDraftSummary[] | null>(null)
  const [activeDraft, setActiveDraft] = useState<GameDraft | null>(null)
  const [liveDraftError, setLiveDraftError] = useState('')
  const [draftListError, setDraftListError] = useState('')
  const [discardDraftError, setDiscardDraftError] = useState('')
  const [discardingDraftIds, setDiscardingDraftIds] = useState<string[]>([])
  const liveDraftRequestIdRef = useRef(0)
  const draftListRequestIdRef = useRef(0)
  const lastFocusedTrigger = useRef<HTMLElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target && (
        target.tagName === 'INPUT'
        || target.tagName === 'TEXTAREA'
        || target.tagName === 'SELECT'
        || target.isContentEditable
      )) return
      if (focused || openSeriesId || activeDraft) return
      event.preventDefault()
      onEnsureFullCatalogue?.()
      onEnsureSeminarSearch?.()
      setSearchOpen(true)
      window.requestAnimationFrame(() => {
        const input = searchInputRef.current
        if (!input) return
        input.focus()
        input.select()
      })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [focused, openSeriesId, activeDraft, onEnsureFullCatalogue, onEnsureSeminarSearch])

  const { query: search } = filters
  const update = (patch: Partial<LibraryFilters>) => setFilters(current => ({ ...current, ...patch }))
  const clearFilters = () => setFilters(DEFAULT_LIBRARY_FILTERS)

  const customIds = useMemo(() => new Set(customGames.map(game => game.id)), [customGames])
  const gameUsageCounts = useMemo(() => countGameUsage(sessions), [sessions])
  const realUsageCounts = useMemo(() => countRealSessionUsage(sessions), [sessions])

  const allSavantGames = useMemo(
    () => providedSavantGames ?? mergeSavantGames(allGames, ECO_SAVANT_RETIRED_SEED_GAMES),
    [providedSavantGames, allGames],
  )
  const activeGameIds = useMemo(() => new Set(allGames.map(game => game.id)), [allGames])
  const savantOnlyGames = useMemo(() => allSavantGames.filter(game => !activeGameIds.has(game.id)), [allSavantGames, activeGameIds])
  const allSavantGameIds = useMemo(() => new Set(allSavantGames.map(game => game.id)), [allSavantGames])
  const focusedLibraryGame = focused ? allSavantGames.find(game => game.id === focused) ?? null : null
  const focusedGame = focusedLibraryGame ?? viewableGames.find(game => game.id === focused) ?? null
  const focusedSavantNote = focusedLibraryGame && isSavantExtra(focusedLibraryGame.id) ? getSavantExtraNote(focusedLibraryGame.id) : undefined
  const focusedReplacedById = focusedGame ? getSavantReplacedById(focusedGame.id) : undefined
  const focusedReplacement = focusedReplacedById ? allGames.find(game => game.id === focusedReplacedById) ?? null : null
  const focusedIsRetired = focusedGame ? !activeGameIds.has(focusedGame.id) : false
  const promotedSet = useMemo(() => new Set(promotedSimplifiedIds ?? []), [promotedSimplifiedIds])
  const reviewIds = useMemo(() => new Set(reviewGameIds ?? []), [reviewGameIds])
  const hasActiveFilters = search.trim() !== '' || filters.level !== 'all' || filters.type !== 'all' || filters.skill !== 'all'
  // Always built, so a game stays in the same section whether or not the coach is searching.
  const finderIndex = useMemo(() => buildFinderIndex(allSavantGames, seriesPlaces), [allSavantGames, seriesPlaces])
  const simplifiedIndex = useMemo(
    () => buildSimplifiedIndex(allGames, finderIndex, realUsageCounts, promotedSet, allSavantGames, finderIndex, viewableGames, seriesPlaces),
    [allGames, finderIndex, realUsageCounts, promotedSet, allSavantGames, viewableGames, seriesPlaces],
  )
  const finderMatchingIds = useMemo(
    () => hasActiveFilters ? new Set(filterGames(allGames, filters, seminarSearchText).map(game => game.id)) : activeGameIds,
    [hasActiveFilters, allGames, filters, seminarSearchText, activeGameIds],
  )
  const savantMatchingIds = useMemo(() => {
    if (!hasActiveFilters) return allSavantGameIds
    const extraMatched = filterGames(savantOnlyGames, filters, seminarSearchText)
    if (!extraMatched.length) return finderMatchingIds
    const combined = new Set(finderMatchingIds)
    for (const game of extraMatched) combined.add(game.id)
    return combined
  }, [hasActiveFilters, allSavantGameIds, savantOnlyGames, filters, seminarSearchText, finderMatchingIds])
  const focusedLadder = focused && focusedFamily ? familyNeighbours(focusedFamily, focused) : null
  const focusedSeriesId = focusedLadder ? getFamilySeriesId(focusedLadder.family) : null
  const movedSeries = useMemo(() => getMovedSeries(seriesPlaces), [seriesPlaces])
  const gameById = useMemo(() => new Map(viewableGames.map(game => [game.id, game])), [viewableGames])
  const openSeries = openSeriesId ? getSeries(openSeriesId) : undefined
  const focusedInReview = Boolean(focusedGame && reviewIds.has(focusedGame.id) && simplifiedIndex.promotedIds?.has(focusedGame.id))
  const focusedSimplifiedStatus = isAdmin && onToggleSimplified && focusedLibraryGame
    ? focusedInReview ? 'review' : ((simplifiedIndex.promotedIds ?? promotedSet).has(focusedLibraryGame.id) ? 'promoted' : simplifiedIndex.gameIds.has(focusedLibraryGame.id) ? 'built-in' : 'none')
    : undefined

  const openFocusedGame = (gameId: string, trigger: HTMLElement, family: FinderFamily | null = null) => {
    lastFocusedTrigger.current = trigger
    setFocusedFamily(family)
    setFocused(gameId)
    onGameRouteChange?.(gameId)
  }

  const openSeriesOverview = (seriesId: string, trigger?: HTMLElement) => {
    if (trigger) lastFocusedTrigger.current = trigger
    setFocused(null)
    setFocusedFamily(null)
    onGameRouteChange?.(null)
    setOpenSeriesId(seriesId)
  }

  const navigateFocusedGame = (gameId: string, keepFamily = false) => {
    if (!keepFamily) setFocusedFamily(null)
    setFocused(gameId)
    onGameRouteChange?.(gameId)
  }

  const closeFocusedGame = () => {
    const trigger = lastFocusedTrigger.current
    lastFocusedTrigger.current = null
    setFocused(null)
    setFocusedFamily(null)
    onGameRouteChange?.(null)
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
  usePolling(refreshLiveDrafts, gameDraftsOpen ? GAME_DRAFT_LIST_REFRESH_MS : GAME_DRAFT_IDLE_REFRESH_MS, isAdmin)

  useEffect(() => {
    if (isAdmin) return
    draftListRequestIdRef.current += 1
    setLiveDrafts(null)
    setGameDraftsOpen(false)
    closeActiveDraft()
  }, [isAdmin])

  useEffect(() => {
    if (gameDraftsOpen && liveDrafts !== null && liveDrafts.length === 0 && !draftListError && !discardDraftError) {
      setGameDraftsOpen(false)
    }
  }, [gameDraftsOpen, liveDrafts, draftListError, discardDraftError])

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
    // Built-in games capture their effective presentation and mark instructionsEdited so published edits win over source overlays.
    const draftGame = isCustom ? { ...game, instructionsEdited: true } : {
      ...game,
      instructionsEdited: true,
      constraints: [...getPresentedSharedConstraints(game)],
      taskFocus: getPresentedGameTaskFocus(game),
      designRationale: getSourceDocumentRationale(game) ?? game.designRationale,
      players: game.players.map((player, index) => ({
        ...player,
        objective: getPresentedTaskObjective(game, index),
        taskFocus: [...getSourceDocumentTaskFocus(game.id, index)],
      })),
    }
    return openDraft(() => gameDrafts.create(createGameDraftFromGame(
      `draft-${crypto.randomUUID()}`,
      draftGame,
      isCustom ? 'replace' : 'create',
      game.id,
    )), 'Unable to open this live draft.')
  }

  const discardLiveDrafts = async (ids: string[], onlyIfEmpty = false) => {
    setDiscardingDraftIds(ids)
    setDiscardDraftError('')
    liveDraftRequestIdRef.current += 1
    const results = await Promise.allSettled(ids.map(id => gameDrafts.remove(id, { onlyIfEmpty })))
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
    await discardLiveDrafts(emptyDrafts.map(draft => draft.id), true)
  }

  const editFocusedGame = () => {
    if (!focusedGame) return
    setFocused(null)
    void openEditDraft(focusedGame)
  }

  const handleDraftTerminal = async (state: 'published' | 'discarded', game: Game | null) => {
    closeActiveDraft()
    if (state === 'published') {
      await refreshSharedGames()
      onGamePublished?.()
    }
    await refreshLiveDrafts()
    if (game) navigateFocusedGame(game.id)
  }

  const hasLiveDrafts = (liveDrafts?.length ?? 0) > 0

  const libraryActions = isAdmin ? (
    <>
      {isAdmin && (hasLiveDrafts || gameDraftsOpen) && <button id="game-drafts-toggle" type="button" aria-expanded={gameDraftsOpen} aria-controls="game-drafts-panel" onClick={() => setGameDraftsOpen(open => !open)}>Game drafts{hasLiveDrafts ? ` (${liveDrafts!.length})` : ''}</button>}
      {isAdmin && <button className="atlas-create" type="button" aria-label="Create game" title="Create game" onClick={() => void openNewDraft()}>
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M8 2.5v11M2.5 8h11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>}
    </>
  ) : null

  const isSearchExpanded = searchOpen || search !== ''

  const librarySearch = isSearchExpanded ? (
    <div className="atlas-search">
      <svg className="atlas-search-icon" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" />
        <path d="M10.75 10.75L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      <input
        ref={searchInputRef}
        aria-label="Search games"
        value={search}
        onFocus={() => { onEnsureFullCatalogue?.(); onEnsureSeminarSearch?.() }}
        onBlur={() => { if (search === '') setSearchOpen(false) }}
        onChange={event => { onEnsureFullCatalogue?.(); onEnsureSeminarSearch?.(); update({ query: event.target.value }) }}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault()
            if (search !== '') update({ query: '' })
            setSearchOpen(false)
            event.currentTarget.blur()
          }
        }}
      />
      <button
        type="button"
        className="atlas-clear-all"
        aria-label={search !== '' ? 'Clear search' : 'Close search'}
        onMouseDown={event => event.preventDefault()}
        onClick={() => {
          if (search !== '') {
            clearFilters()
            searchInputRef.current?.focus()
          } else {
            setSearchOpen(false)
          }
        }}
      >
        ×
      </button>
    </div>
  ) : (
    <button
      type="button"
      className="atlas-search-trigger"
      aria-label="Search games"
      aria-expanded={false}
      title="Search games (/)"
      onClick={() => {
        onEnsureFullCatalogue?.()
        onEnsureSeminarSearch?.()
        setSearchOpen(true)
        window.requestAnimationFrame(() => searchInputRef.current?.focus())
      }}
    >
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" />
        <path d="M10.75 10.75L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </button>
  )

  const libraryDrawers = isAdmin ? (
    <>
      {liveDraftError && <p className="live-drafts-error" role="alert">{liveDraftError}</p>}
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
    </>
  ) : null

  return (<>
    <div className="atlas-page">
      <h1 className="sr-only">Game Library</h1>
      <GameFinder
        headerActions={libraryActions}
        headerSearch={librarySearch}
        headerDrawers={libraryDrawers}
        index={finderIndex}
        simplifiedIndex={simplifiedIndex}
        reviewIds={reviewIds}
        activeGames={allGames}
        savantGames={allSavantGames}
        matchingIds={finderMatchingIds}
        savantMatchingIds={savantMatchingIds}
        searching={search.trim() !== ''}
        usageCounts={gameUsageCounts}
        onEnsureFullCatalogue={onEnsureFullCatalogue}
        onOpen={(game, family, trigger) => openFocusedGame(game.id, trigger, family)}
        onOpenSeries={openSeriesOverview}
        seriesPlaces={seriesPlaces}
      />
    </div>
    {openSeries && !focusedGame && (
      <GameDetailDialog key={openSeries.id} title={openSeries.label} onClose={() => setOpenSeriesId(null)}>
        <SeriesOverview
          series={openSeries}
          steps={getSeriesSteps(openSeries, gameById, seriesPlaces)}
          seriesPlaces={seriesPlaces}
          onMove={isAdmin && onMoveSeries ? placeId => onMoveSeries(openSeries.id, placeId) : undefined}
          onOpenGame={game => {
            setOpenSeriesId(null)
            setFocusedFamily(getSeriesFamily(openSeries, gameById, seriesPlaces))
            navigateFocusedGame(game.id, true)
          }}
          onClose={() => setOpenSeriesId(null)}
        />
      </GameDetailDialog>
    )}
    {focusedGame && (
      <GameDetailDialog title={focusedGame.title} onClose={closeFocusedGame}>
        {focusedLadder && focusedLadder.total > 1 && (
          <nav className="finder-dialog-ladder" aria-label={focusedSeriesId ? 'Steps in this progression' : 'Versions of this game'}>
            <span>
              {focusedSeriesId ? <button type="button" className="finder-ladder-series" title="Show the whole series" onClick={() => openSeriesOverview(focusedSeriesId)}>{focusedLadder.family.title}</button> : <strong>{focusedLadder.family.title}</strong>}
              {' · '}
              {focusedSeriesId
                ? `step ${focusedLadder.index + 1} of ${focusedLadder.total}`
                : `${hasDefaultGame(focusedLadder.family) ? 'version' : 'game'} ${focusedLadder.index + 1} of ${focusedLadder.total}`}
            </span>
            <button type="button" disabled={!focusedLadder.simpler} onClick={() => focusedLadder.simpler && navigateFocusedGame(focusedLadder.simpler.id, true)}>← Previous</button>
            <button type="button" disabled={!focusedLadder.harder} onClick={() => focusedLadder.harder && navigateFocusedGame(focusedLadder.harder.id, true)}>Next →</button>
          </nav>
        )}
        {focusedSavantNote && (
          <div className="finder-savant-banner">
            <span className="finder-tag finder-tag-savant">Distinct constraint</span>
            <span className="finder-savant-banner-copy">
              {focusedSavantNote}
              {focusedReplacement && (
                <>
                  {' · Compare with '}
                  <button type="button" className="finder-savant-compare" onClick={() => navigateFocusedGame(focusedReplacement.id)}>
                    {focusedReplacement.title} →
                  </button>
                </>
              )}
            </span>
          </div>
        )}
        <GameDetailInline
          key={focusedGame.id}
          game={focusedGame}
          games={viewableGames}
          categoryMeta={categoryMeta}
          onClose={closeFocusedGame}
          onEdit={isAdmin && !focusedIsRetired ? editFocusedGame : undefined}
          onNavigate={game => navigateFocusedGame(game.id)}
          onOpenSeminar={onOpenSeminar}
          seriesPlace={getPlaceFromSeries(focusedGame, movedSeries)}
          inReview={focusedInReview}
          simplifiedStatus={focusedSimplifiedStatus}
          simplifiedPending={Boolean(pendingSimplifiedIds?.has(focusedGame.id))}
          onToggleSimplified={isAdmin && onToggleSimplified ? included => onToggleSimplified(focusedGame, included) : undefined}
        />
      </GameDetailDialog>
    )}
    {activeDraft && <GameForm key={activeDraft.id} draft={activeDraft} seriesPlace={movedSeries.get(activeDraft.game.id)?.[0].place} categoryMeta={categoryMeta} onTerminal={handleDraftTerminal} onClose={closeActiveDraft} registerExitGuard={registerExitGuard} />}
  </>)
}
