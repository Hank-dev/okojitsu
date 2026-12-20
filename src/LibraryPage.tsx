import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CategoryMetaMap, Game, SessionPlan, Skill } from './types'
import { LEVEL_META, SKILL_META, SKILL_ORDER, TYPE_META } from './types'
import { ECO_SAVANT_RETIRED_SEED_GAMES } from './data/fallbackSavantGames'
import GameDetailDialog from './GameDetailDialog'
import GameFinder from './GameFinder'
import GameForm from './LazyGameForm'
import { GameDetailInline } from './GameDetail'
import { buildFinderIndex, buildSimplifiedIndex, familyNeighbours, getSavantExtraNote, getSavantReplacedById, hasDefaultGame, isSavantExtra, type FinderFamily } from './gameFinder'
import { ApiError, errorMessage, gameDrafts } from './api'
import { usePolling } from './usePolling'
import { countGameUsage, countRealSessionUsage, DEFAULT_LIBRARY_FILTERS, filterGames, mergeSavantGames, type LibraryFilters } from './library'
import { createBlankGameDraft, createGameDraftFromGame, type GameDraft, type GameDraftSummary } from './sharedGameDrafts'
import { getPresentedGameTaskFocus, getPresentedSharedConstraints, getPresentedTaskObjective, getSourceDocumentRationale, getSourceDocumentTaskFocus } from './sourceDocumentPresentation'
import type { RegisterDraftExitGuard } from './draftNavigation'

const GAME_DRAFT_LIST_REFRESH_MS = 5_000
const GAME_DRAFT_IDLE_REFRESH_MS = 30_000

export default function LibraryPage({ isAdmin, games: allGames, savantGames: providedSavantGames, customGames, sessions, seminarSearchText, onEnsureSeminarSearch, onEnsureFullCatalogue, categoryMeta, promotedSimplifiedIds, pendingSimplifiedIds, onToggleSimplified, refreshSharedGames, onGamePublished, onOpenSeminar, registerExitGuard, initialGameId, onGameRouteChange }: { isAdmin: boolean; games: Game[]; savantGames?: Game[]; customGames: Game[]; sessions: SessionPlan[]; seminarSearchText?: ReadonlyMap<string, string> | null; onEnsureSeminarSearch?: () => void; onEnsureFullCatalogue?: () => void; categoryMeta: CategoryMetaMap; promotedSimplifiedIds?: readonly string[]; pendingSimplifiedIds?: ReadonlySet<string>; onToggleSimplified?: (game: Game, included: boolean) => void; refreshSharedGames: () => Promise<void>; onGamePublished?: () => void; onOpenSeminar?: (seminarId: string, blockId?: string) => void; registerExitGuard: RegisterDraftExitGuard; initialGameId?: string; onGameRouteChange?: (gameId: string | null) => void }) {
  const [filters, setFilters] = useState(DEFAULT_LIBRARY_FILTERS)
  const [focused, setFocused] = useState<string | null>(initialGameId ?? null)
  const [focusedFamily, setFocusedFamily] = useState<FinderFamily | null>(null)
  useEffect(() => {
    const next = initialGameId ?? null
    setFocused(current => {
      if (current === next) return current
      if (next === null) setFocusedFamily(null)
      return next
    })
  }, [initialGameId])
  const [filtersOpen, setFiltersOpen] = useState(false)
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
      if (focused || activeDraft) return
      const input = searchInputRef.current
      if (!input) return
      event.preventDefault()
      input.focus()
      input.select()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [focused, activeDraft])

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
  const focusedGame = focused ? allSavantGames.find(game => game.id === focused) ?? null : null
  const focusedSavantNote = focusedGame && isSavantExtra(focusedGame.id) ? getSavantExtraNote(focusedGame.id) : undefined
  const focusedReplacedById = focusedGame ? getSavantReplacedById(focusedGame.id) : undefined
  const focusedReplacement = focusedReplacedById ? allGames.find(game => game.id === focusedReplacedById) ?? null : null
  const focusedIsRetired = focusedGame ? !activeGameIds.has(focusedGame.id) : false
  const promotedSet = useMemo(() => new Set(promotedSimplifiedIds ?? []), [promotedSimplifiedIds])
  const hasActiveFilters = search.trim() !== '' || filters.level !== 'all' || filters.type !== 'all' || filters.skill !== 'all'
  const needsFinderEagerly = hasActiveFilters || promotedSet.size > 0
  const finderIndex = useMemo(() => needsFinderEagerly ? buildFinderIndex(allSavantGames) : undefined, [needsFinderEagerly, allSavantGames])
  const simplifiedIndex = useMemo(
    () => buildSimplifiedIndex(allGames, finderIndex ?? null, realUsageCounts, promotedSet, allSavantGames, finderIndex),
    [allGames, finderIndex, realUsageCounts, promotedSet, allSavantGames],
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
  const focusedSimplifiedStatus = isAdmin && onToggleSimplified && focusedGame
    ? ((simplifiedIndex.promotedIds ?? promotedSet).has(focusedGame.id) ? 'promoted' : simplifiedIndex.gameIds.has(focusedGame.id) ? 'built-in' : 'none')
    : undefined

  const openFocusedGame = (gameId: string, trigger: HTMLElement, family: FinderFamily | null = null) => {
    lastFocusedTrigger.current = trigger
    setFocusedFamily(family)
    setFocused(gameId)
    onGameRouteChange?.(gameId)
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
  const activeFilterCount = Number(filters.level !== 'all') + Number(filters.type !== 'all') + Number(filters.skill !== 'all')

  const libraryActions = isAdmin ? (
    <>
      {isAdmin && (hasLiveDrafts || gameDraftsOpen) && <button id="game-drafts-toggle" type="button" aria-expanded={gameDraftsOpen} aria-controls="game-drafts-panel" onClick={() => setGameDraftsOpen(open => !open)}>Game drafts{hasLiveDrafts ? ` (${liveDrafts!.length})` : ''}</button>}
      {isAdmin && <button className="atlas-create" type="button" onClick={() => void openNewDraft()}>+ Create game</button>}
    </>
  ) : null

  const librarySearch = (
    <>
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
          onChange={event => { onEnsureFullCatalogue?.(); onEnsureSeminarSearch?.(); update({ query: event.target.value }) }}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              event.preventDefault()
              if (search !== '') update({ query: '' })
              event.currentTarget.blur()
            }
          }}
          placeholder="Search games, positions, cues…"
        />
        {search !== '' ? (
          <button
            type="button"
            className={activeFilterCount === 0 ? 'atlas-clear-all' : 'atlas-search-clear'}
            aria-label="Clear search"
            onClick={() => {
              if (activeFilterCount === 0) clearFilters()
              else update({ query: '' })
              searchInputRef.current?.focus()
            }}
          >
            ×
          </button>
        ) : (
          <kbd className="atlas-search-kbd" aria-hidden="true">/</kbd>
        )}
      </div>
      <button className={activeFilterCount > 0 ? 'atlas-filter-toggle has-active' : 'atlas-filter-toggle'} type="button" aria-expanded={filtersOpen} aria-controls="atlas-filter-panel" onClick={() => setFiltersOpen(open => !open)}>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</button>
    </>
  )

  const libraryDrawers = (
    <>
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
        </div>
      )}
      <div className="atlas-active-filters">
        {filters.level !== 'all' && <button type="button" aria-label={`Clear level: ${LEVEL_META[filters.level]?.label}`} onClick={() => update({ level: 'all' })}>{LEVEL_META[filters.level]?.label} <span aria-hidden="true">×</span></button>}
        {filters.type !== 'all' && <button type="button" aria-label={`Clear game type: ${TYPE_META[filters.type]?.label}`} onClick={() => update({ type: 'all' })}>{TYPE_META[filters.type]?.label} <span aria-hidden="true">×</span></button>}
        {filters.skill !== 'all' && <button type="button" aria-label={`Clear skill: ${SKILL_META[filters.skill as Skill]?.label}`} onClick={() => update({ skill: 'all' })}>{SKILL_META[filters.skill as Skill]?.label} <span aria-hidden="true">×</span></button>}
        {activeFilterCount > 0 && <button className="atlas-clear-all" type="button" onClick={clearFilters}>Clear all</button>}
      </div>
    </>
  )

  return (<>
    <div className="atlas-page">
      <GameFinder
        headerTitle={<h1>Game Library</h1>}
        headerActions={libraryActions}
        headerSearch={librarySearch}
        headerDrawers={libraryDrawers}
        index={finderIndex}
        simplifiedIndex={simplifiedIndex}
        activeGames={allGames}
        savantGames={allSavantGames}
        matchingIds={finderMatchingIds}
        savantMatchingIds={savantMatchingIds}
        searching={search.trim() !== ''}
        usageCounts={gameUsageCounts}
        onEnsureFullCatalogue={onEnsureFullCatalogue}
        onOpen={(game, family, trigger) => openFocusedGame(game.id, trigger, family)}
      />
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
          games={allSavantGames}
          categoryMeta={categoryMeta}
          onClose={closeFocusedGame}
          onEdit={isAdmin && !focusedIsRetired ? editFocusedGame : undefined}
          onNavigate={game => navigateFocusedGame(game.id)}
          onOpenSeminar={onOpenSeminar}
          simplifiedStatus={focusedSimplifiedStatus}
          simplifiedPending={Boolean(pendingSimplifiedIds?.has(focusedGame.id))}
          onToggleSimplified={isAdmin && onToggleSimplified ? () => onToggleSimplified(focusedGame, focusedSimplifiedStatus !== 'promoted') : undefined}
        />
      </GameDetailDialog>
    )}
    {activeDraft && <GameForm key={activeDraft.id} draft={activeDraft} games={allGames} categoryMeta={categoryMeta} onTerminal={handleDraftTerminal} onClose={closeActiveDraft} registerExitGuard={registerExitGuard} />}
  </>)
}
