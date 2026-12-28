import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CategoryMetaMap, Game, SessionPlan } from './types'
import FinderGameDialog from './FinderGameDialog'
import GameDetailDialog from './GameDetailDialog'
import GameFinder from './GameFinder'
import GameForm from './LazyGameForm'
import GameSearch from './GameSearch'
import SeriesOverview from './SeriesOverview'
import { loadArchive, loadArchivedGame } from './archivedGames'
import { buildSimplifiedIndex, withArchive, type ArchiveGame, type FinderFamily } from './finderIndex'
import { FINDER_PLACES, withPickedPlace } from './finderPlace'
import { ApiError, errorMessage, gameDrafts } from './api'
import { usePolling } from './usePolling'
import { countRealSessionUsage, searchGames } from './library'
import { createBlankGameDraft, createGameDraftFromGame, type GameDraft, type GameDraftSummary } from './sharedGameDrafts'
import { getPresentedGameTaskFocus, getPresentedSharedConstraints, getPresentedTaskObjective, getSourceDocumentRationale, getSourceDocumentTaskFocus } from './sourceDocumentPresentation'
import { getMovedSeries, getPlaceFromSeries, getSeries, type SeriesPlaces } from './seriesPlaces'
import type { RegisterDraftExitGuard } from './draftNavigation'

const GAME_DRAFT_LIST_REFRESH_MS = 5_000
const GAME_DRAFT_IDLE_REFRESH_MS = 30_000

/** Id of the library's copy of an archive game. The archive then leaves the original out. */
const libraryCopyId = (archiveId: string) => `custom-${archiveId}`

export default function LibraryPage({ isAdmin, games: allGames, viewableGames, customGames, deletedSeedGameIds, sessions, extraSearchText, onSearch, categoryMeta, seriesPlaces, onMoveSeries, refreshSharedGames, onOpenSeminar, registerExitGuard, initialGameId, onGameRouteChange }: {
  isAdmin: boolean
  games: Game[]
  /** The library plus the removed games that still show as steps in a series. */
  viewableGames: Game[]
  customGames: Game[]
  deletedSeedGameIds: readonly string[]
  sessions: SessionPlan[]
  extraSearchText?: ReadonlyMap<string, string> | null
  onSearch: () => void
  categoryMeta: CategoryMetaMap
  seriesPlaces?: SeriesPlaces
  onMoveSeries: (seriesId: string, placeId: string | null) => Promise<void>
  refreshSharedGames: () => Promise<void>
  onOpenSeminar: (seminarId: string, blockId?: string) => void
  registerExitGuard: RegisterDraftExitGuard
  initialGameId?: string
  onGameRouteChange: (gameId: string | null) => void
}) {
  const [search, setSearch] = useState('')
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
  const [liveDrafts, setLiveDrafts] = useState<GameDraftSummary[] | null>(null)
  const [activeDraft, setActiveDraft] = useState<GameDraft | null>(null)
  const [liveDraftError, setLiveDraftError] = useState('')
  const [draftListError, setDraftListError] = useState('')
  const [discardDraftError, setDiscardDraftError] = useState('')
  const [discardingDraftIds, setDiscardingDraftIds] = useState<string[]>([])
  const liveDraftRequestIdRef = useRef(0)
  const draftListRequestIdRef = useRef(0)
  const lastFocusedTrigger = useRef<HTMLElement | null>(null)

  const customIds = useMemo(() => new Set(customGames.map(game => game.id)), [customGames])
  const libraryIds = useMemo(() => new Set(allGames.map(game => game.id)), [allGames])
  const [loadedArchive, setLoadedArchive] = useState<ArchiveGame[]>([])
  const [archiveState, setArchiveState] = useState<'closed' | 'loading' | 'failed' | 'open'>('closed')
  const [archiveWarning, setArchiveWarning] = useState(false)
  const archiveOpen = archiveState === 'open'
  const archive = useMemo(
    () => loadedArchive.filter(({ game: { id } }) => !libraryIds.has(id) && !libraryIds.has(libraryCopyId(id)) && !deletedSeedGameIds.includes(id)),
    [loadedArchive, libraryIds, deletedSeedGameIds],
  )
  const [linkedGame, setLinkedGame] = useState<Game | null>(null)
  const gameById = useMemo(
    () => new Map([...(linkedGame ? [linkedGame] : []), ...archive.map(item => item.game), ...viewableGames].map(game => [game.id, game])),
    [linkedGame, archive, viewableGames],
  )
  const focusedGame = focused ? gameById.get(focused) ?? null : null
  // A link can lead to a game outside the library.
  useEffect(() => {
    if (!focused || gameById.has(focused)) return
    let cancelled = false
    loadArchivedGame(focused).then(game => { if (!cancelled) setLinkedGame(game) }).catch(() => {})
    return () => { cancelled = true }
  }, [focused, gameById])
  const libraryIndex = useMemo(
    () => buildSimplifiedIndex(allGames, countRealSessionUsage(sessions), viewableGames, seriesPlaces),
    [allGames, sessions, viewableGames, seriesPlaces],
  )
  const simplifiedIndex = useMemo(() => archiveOpen ? withArchive(libraryIndex, archive) : libraryIndex, [archiveOpen, libraryIndex, archive])
  const matchingIds = useMemo(
    () => new Set(searchGames(archiveOpen ? [...allGames, ...archive.map(item => item.game)] : allGames, search, extraSearchText).map(game => game.id)),
    [archiveOpen, allGames, archive, search, extraSearchText],
  )
  const movedSeries = useMemo(() => getMovedSeries(seriesPlaces), [seriesPlaces])
  const openSeries = openSeriesId ? getSeries(openSeriesId) : undefined

  const openArchive = async () => {
    setArchiveWarning(false)
    setArchiveState('loading')
    try {
      setLoadedArchive(await loadArchive())
      setArchiveState('open')
      window.scrollTo(0, 0)
    } catch {
      setArchiveState('failed')
    }
  }
  const closeArchive = () => {
    setArchiveState('closed')
    window.scrollTo(0, 0)
  }

  const openGame = (gameId: string, family: FinderFamily | null = null) => {
    setFocusedFamily(family)
    setFocused(gameId)
    onGameRouteChange(gameId)
  }

  const openSeriesOverview = (seriesId: string, trigger?: HTMLElement) => {
    if (trigger) lastFocusedTrigger.current = trigger
    setFocused(null)
    setFocusedFamily(null)
    onGameRouteChange(null)
    setOpenSeriesId(seriesId)
  }

  const closeFocusedGame = () => {
    const trigger = lastFocusedTrigger.current
    lastFocusedTrigger.current = null
    setFocused(null)
    setFocusedFamily(null)
    onGameRouteChange(null)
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
  /** Opens a game in the editor. A game from the archive becomes a copy for the library, in the subcategory that shows it. */
  const openEditDraft = (game: Game) => openDraft(async () => {
    const isCustom = customIds.has(game.id)
    const fromArchive = !libraryIds.has(game.id)
    const section = fromArchive ? (await loadArchive()).find(item => item.game.id === game.id)?.sections[0] : undefined
    const place = FINDER_PLACES.find(item => item.section === section)
    // Built-in games capture their effective presentation and mark instructionsEdited so published edits win over source overlays.
    const draftGame = isCustom ? { ...game, instructionsEdited: true } : {
      ...game,
      ...(fromArchive ? { id: libraryCopyId(game.id), subcategories: withPickedPlace(game.subcategories, place?.id ?? null) } : {}),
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
    return gameDrafts.create(createGameDraftFromGame(
      `draft-${crypto.randomUUID()}`,
      draftGame,
      isCustom ? 'replace' : 'create',
      game.id,
    ))
  }, 'Unable to open this live draft.')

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
    }
    await refreshLiveDrafts()
    if (game) openGame(game.id)
  }

  const hasLiveDrafts = (liveDrafts?.length ?? 0) > 0

  const libraryActions = isAdmin ? (
    <>
      {(hasLiveDrafts || gameDraftsOpen) && <button id="game-drafts-toggle" type="button" aria-expanded={gameDraftsOpen} aria-controls="game-drafts-panel" onClick={() => setGameDraftsOpen(open => !open)}>Game drafts{hasLiveDrafts ? ` (${liveDrafts!.length})` : ''}</button>}
      <button className="atlas-create" type="button" aria-label="Create game" title="Create game" onClick={() => void openNewDraft()}>
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M8 2.5v11M2.5 8h11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
    </>
  ) : null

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

  const archiveFooter = (
    <footer className="finder-archive-footer">
      {archiveOpen
        ? <button type="button" className="finder-archive-link" onClick={closeArchive}>← Back to the library</button>
        : (
          <button type="button" className="finder-archive-link" disabled={archiveState === 'loading'} onClick={() => archiveState === 'failed' ? void openArchive() : setArchiveWarning(true)}>
            {{ closed: 'Full archive (Econaut)', loading: 'Loading the archive…', failed: 'Could not load the archive. Try again' }[archiveState]}
          </button>
        )}
    </footer>
  )
  const focusedInLibrary = focusedGame !== null && libraryIds.has(focusedGame.id)
  const focusedCanBeAdded = focusedGame !== null && !focusedInLibrary && !libraryIds.has(libraryCopyId(focusedGame.id))

  return (<>
    <div className="atlas-page">
      <h1 className="sr-only">Game Library</h1>
      <GameFinder
        headerActions={libraryActions}
        listName={archiveOpen ? 'the full archive' : 'the library'}
        footer={archiveFooter}
        headerSearch={<>{archiveOpen && <button type="button" className="finder-archive-exit" aria-label="Close the full archive" onClick={closeArchive}>Full archive ×</button>}<GameSearch query={search} onQuery={setSearch} onOpen={onSearch} shortcut={!focused && !openSeriesId && !activeDraft && !archiveWarning} /></>}
        headerDrawers={libraryDrawers}
        simplifiedIndex={simplifiedIndex}
        matchingIds={matchingIds}
        searching={search.trim() !== ''}
        onOpen={(game, family, trigger) => {
          lastFocusedTrigger.current = trigger
          openGame(game.id, family)
        }}
        onOpenSeries={openSeriesOverview}
      />
    </div>
    {archiveWarning && (
      <GameDetailDialog title="Warning" onClose={() => setArchiveWarning(false)}>
        <div className="archive-warning">
          <p>Warning: You are about to enter Greg Souders’ unconscious. Do you want to continue?</p>
          <button type="button" className="btn btn-primary" onClick={() => void openArchive()}>Yes</button>
        </div>
      </GameDetailDialog>
    )}
    {openSeries && !focusedGame && (
      <SeriesOverview
        key={openSeries.id}
        series={openSeries}
        gameById={gameById}
        seriesPlaces={seriesPlaces}
        onMove={isAdmin ? placeId => onMoveSeries(openSeries.id, placeId) : undefined}
        onOpenGame={(game, family) => {
          setOpenSeriesId(null)
          openGame(game.id, family)
        }}
        onClose={() => setOpenSeriesId(null)}
      />
    )}
    {focusedGame && (
      <FinderGameDialog
        game={focusedGame}
        family={focusedFamily}
        games={[...gameById.values()]}
        categoryMeta={categoryMeta}
        seriesPlace={getPlaceFromSeries(focusedGame, movedSeries)}
        onOpen={openGame}
        onOpenSeries={openSeriesOverview}
        onOpenSeminar={onOpenSeminar}
        editLabel={focusedInLibrary ? 'Edit' : 'Add to library'}
        onEdit={isAdmin && (focusedInLibrary || focusedCanBeAdded) ? editFocusedGame : undefined}
        onClose={closeFocusedGame}
      />
    )}
    {activeDraft && <GameForm key={activeDraft.id} draft={activeDraft} seriesPlace={movedSeries.get(activeDraft.game.id)?.[0].place} categoryMeta={categoryMeta} onTerminal={handleDraftTerminal} onClose={closeActiveDraft} registerExitGuard={registerExitGuard} />}
  </>)
}
