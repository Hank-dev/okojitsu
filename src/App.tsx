import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import type { CategoryMetaMap, Game, SessionPlan, SessionGame } from './types'
import { CATEGORY_META, LEVEL_META, TYPE_META, SKILL_META, SKILL_ORDER } from './types'
import type { Skill } from './types'
import theoryFullData from './data/theory-full.json'
import coachingFullData from './data/coaching-full.json'
import { SEED_SESSIONS } from './data/sessions-seed'
import { SEED_GAMES as GAMES, normalizeLegacyGame } from './gameCatalogue'
import { SEMINAR_RECORDINGS } from './data/seminar-recordings'
import GameDetailDialog from './GameDetailDialog'
import GameFinder from './GameFinder'
import { buildFinderIndex, familyNeighbours, hasDefaultGame, type FinderFamily } from './gameFinder'
import SessionGameEditor from './SessionGameEditor'
import { createLibraryGameFromVariation, createSessionGameVariation, replaceSessionVariationWithGame, resolveSessionGame } from './sessionGameVariations'
import { createDraftNavigation, type RegisterDraftExitGuard } from './draftNavigation'
import { generateSession } from './sessionGenerator'
import type { GeneratedSession } from './sessionGenerator'
import { getSuggestions } from './suggestionEngine'
import { signInAdmin, signOutAdmin } from './adminAuth'
import AccountPage from './AccountPage'
import { accountRequest, type AccountSession } from './accounts'
import { reorderSessionGames, sortSessionsByDateDescending } from './sessions'
import { deleteSharedSession, fetchSharedSessions, importSharedSessions } from './sessionApi'
import { createSessionDraft, fetchSessionDraft, fetchSessionDrafts } from './sessionDraftApi'
import { bulkUpdateSharedGames, createSharedCategory, deleteSharedCategory, deleteSharedGame, fetchSharedGames, importSharedGames, setSharedGameDeletionCandidate, updateSharedGameFromSession } from './gameApi'
import { createGameDraft, deleteGameDraft, fetchGameDraft, fetchGameDrafts, GameDraftApiError } from './gameDraftApi'
import { parseLegacySessions, type LegacySessionParse } from './sharedSessions'
import { countGameUsage, filterGames, gameMatchesSearch, mergeGamesWithOverrides, sortGames } from './library'
import type { LibrarySort } from './library'
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import SessionsPage from './SessionsPage'
import SessionDraftList from './SessionDraftList'
import FieldManualPage from './FieldManualPage'
import type { ManualArticle } from './fieldManual'
import { BEGINNER_SEMESTER } from './data/beginner-curriculum'
import { categoryKey as taxonomyKey, createBlankGameDraft, createGameDraftFromGame, isEmptyGameDraft, type GameDraft, type GameDraftPatch, type GameDraftPatchPath, type GameDraftSummary } from './sharedGameDrafts'
import { useLiveGameDraft } from './useLiveGameDraft'
import { createBlankSessionDraft, createSessionDraftFromSession, type SessionDraft, type SessionDraftPublishMode, type SessionDraftSummary } from './sharedSessionDrafts'
import { useLiveSessionDraft } from './useLiveSessionDraft'
import { CONSOLIDATED_CATEGORY_KEYS, gameHasSubcategory, getGameSubcategories, getManualGameSubcategories, isTaxonomySubcategory } from './gameSubcategories'
import { getMountGrip, getPinningObjective, getPinningStarts, getPinningVariations, MOUNT_GRIP_LABELS, MOUNT_START, PINNING_OBJECTIVES, PINNING_START_LABELS } from './pinningObjectives'
import { getPassingObjectives, getPassingStarts, getPassingVariations, PASSING, PASSING_OBJECTIVES, PASSING_START_LABELS } from './passingObjectives'
import { getGuardObjectives, getGuardStarts, getGuardVariations, GUARD, GUARD_OBJECTIVES, GUARD_START_LABELS } from './guardObjectives'
import { getWrestlingObjectives, getWrestlingStarts, getWrestlingVariations, CLINCH_AND_TIES, WRESTLING_START_GROUPS, WRESTLING_START_LABELS, LOCK_HANDS_OBJECTIVE } from './wrestlingObjectives'
import { groupWrestlingGames, hideArchivedWrestlingDuplicates } from './wrestlingBrowse'
import { LEG_LOCKS, LEG_LOCK_STARTS, getLegLockStart, savedLegLockGroup } from './legLockTaxonomy'

import { groupGameSeries, sortSeriesGames } from './gameSeries'
import { getPresentedGameTaskFocus, getPresentedSharedConstraints, getPresentedTaskFocus, getPresentedTaskObjective, getSourceDocumentRationale, getSourceDocumentTaskFocus } from './sourceDocumentPresentation'
import { getIncompleteGameFields } from './sharedGames'

const CATEGORY_CREATE_VALUE = '__create-category__'
const CUSTOM_CATEGORIES_KEY = 'okojitsu_custom_categories'
const UNCATEGORIZED_SUBCATEGORY = '__uncategorized__'
const SEED_GAME_IDS = new Set(GAMES.map(game => game.id))

type Page = 'home' | 'theory' | 'library' | 'builder' | 'sessions' | 'curriculum' | 'coaching' | 'memes' | 'resources' | 'account'

const SESSIONS_KEY = 'okojitsu_sessions'
const DELETED_SEEDS_KEY = 'okojitsu_deleted_seeds'
const SHARED_GAME_REFRESH_INTERVAL_MS = 4_000

type SessionSyncStatus = 'loading' | 'ready' | 'error'

function readLegacySessions(): LegacySessionParse {
  return parseLegacySessions(localStorage.getItem(SESSIONS_KEY), new Set(SEED_SESSIONS.map(session => session.id)))
}

function readableSessionError(error: unknown) {
  return error instanceof Error ? error.message : 'Unable to reach the shared session list.'
}

const CUSTOM_GAMES_KEY = 'okojitsu_custom_games'

function readCustomCategories(): CategoryMetaMap {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(CUSTOM_CATEGORIES_KEY) || '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed).filter(([, value]) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return false
      const meta = value as Partial<{ label: unknown; emoji: unknown; color: unknown; description: unknown }>
      return typeof meta.label === 'string' && typeof meta.emoji === 'string' && typeof meta.color === 'string' && typeof meta.description === 'string'
    })) as CategoryMetaMap
  } catch {
    return {}
  }
}

function readLegacyCustomGames(): Game[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(CUSTOM_GAMES_KEY) || '[]')
    return Array.isArray(parsed)
      ? parsed.filter((game): game is Game => Boolean(game && typeof game === 'object' && typeof (game as Game).id === 'string')).map(normalizeLegacyGame)
      : []
  } catch {
    return []
  }
}

type SessionGameContext = { games: (Game | undefined)[]; index: number }

export default function App() {
  const [page, setPage] = useState<Page>(() => new URLSearchParams(window.location.search).has('account') ? 'account' : 'home')
  const [coachingArticleId, setCoachingArticleId] = useState<string | undefined>()
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null)
  const [selectedSessionGame, setSelectedSessionGame] = useState<Game | null>(null)
  const [selectedSessionContext, setSelectedSessionContext] = useState<SessionGameContext | null>(null)
  const navigation = useMemo(createDraftNavigation, [])
  const [navigationPending, setNavigationPending] = useState(false)
  const [navigationError, setNavigationError] = useState('')
  const [gameSyncError, setGameSyncError] = useState('')
  const [sessions, setSessions] = useState<SessionPlan[]>([])
  const [sessionSyncStatus, setSessionSyncStatus] = useState<SessionSyncStatus>('loading')
  const [sessionSyncError, setSessionSyncError] = useState('')
  const [legacySessionImport, setLegacySessionImport] = useState<LegacySessionParse>(() => readLegacySessions())
  const [isPublishingLegacySessions, setIsPublishingLegacySessions] = useState(false)
  const sessionRequestIdRef = useRef(0)
  const gameRequestIdRef = useRef(0)
  const gameRefreshInFlightRef = useRef<Promise<void> | null>(null)
  const [customGames, setCustomGames] = useState<Game[]>([])
  const [customCategories, setCustomCategories] = useState<CategoryMetaMap>({})
  const [deletedCategoryIds, setDeletedCategoryIds] = useState<string[]>([])
  const [deletedSeedGameIds, setDeletedSeedGameIds] = useState<string[]>([])
  const [deletionCandidates, setDeletionCandidates] = useState<ReadonlySet<string>>(() => new Set())
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [account, setAccount] = useState<AccountSession | null>(null)
  const [accountError, setAccountError] = useState('')
  const isAdmin = account?.isAdmin ?? false
  const canPlan = isAdmin || account?.user?.status === 'active'
  const refreshAccount = useCallback(async () => {
    try { setAccount(await accountRequest<AccountSession>('/api/account')); setAccountError('') }
    catch (cause) { setAccountError(cause instanceof Error ? cause.message : 'Unable to load your account.') }
  }, [])
  const [liveSessionDrafts, setLiveSessionDrafts] = useState<SessionDraftSummary[]>([])
  const [activeSessionDraft, setActiveSessionDraft] = useState<SessionDraft | null>(null)
  const [sessionDraftError, setSessionDraftError] = useState('')
  const [sessionDraftsLoaded, setSessionDraftsLoaded] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const ALL_GAMES = useMemo(() => mergeGamesWithOverrides(GAMES, customGames, deletedSeedGameIds), [customGames, deletedSeedGameIds])
  const selectedGame = selectedSessionGame ?? ALL_GAMES.find(game => game.id === selectedGameId) ?? null
  const selectGame = (game: Game, context?: SessionGameContext) => {
    setSelectedSessionContext(context ?? null)
    setSelectedSessionGame(context || !ALL_GAMES.some(item => item.id === game.id) ? game : null)
    setSelectedGameId(game.id)
  }
  const closeSelectedGame = () => { setSelectedGameId(null); setSelectedSessionGame(null); setSelectedSessionContext(null) }
  const categoryMeta = useMemo(() => Object.fromEntries(Object.entries({ ...CATEGORY_META, ...customCategories }).filter(([key]) => !deletedCategoryIds.includes(key) && !CONSOLIDATED_CATEGORY_KEYS.has(key))), [customCategories, deletedCategoryIds])

  useEffect(() => {
    void refreshAccount()
    const refresh = () => { void refreshAccount() }
    window.addEventListener('focus', refresh)
    const interval = window.setInterval(refresh, 30000)
    return () => { window.removeEventListener('focus', refresh); window.clearInterval(interval) }
  }, [refreshAccount])
  useEffect(() => { if (!canPlan) { setActiveSessionDraft(null); setLiveSessionDrafts([]) } }, [canPlan])

  const refreshLiveSessionDrafts = useCallback(async () => {
    if (!canPlan) { setLiveSessionDrafts([]); setSessionDraftsLoaded(false); return }
    try { setLiveSessionDrafts(await fetchSessionDrafts()); setSessionDraftError('') }
    catch (cause) { setSessionDraftError(cause instanceof Error ? cause.message : 'Unable to load drafts.') }
    finally { setSessionDraftsLoaded(true) }
  }, [canPlan])

  useEffect(() => {
    void refreshLiveSessionDrafts()
    if (!canPlan) return
    const interval = window.setInterval(() => void refreshLiveSessionDrafts(), 1000)
    return () => window.clearInterval(interval)
  }, [canPlan, refreshLiveSessionDrafts])

  const refreshSharedSessions = useCallback(async () => {
    const requestId = ++sessionRequestIdRef.current
    setSessionSyncStatus('loading')
    setSessionSyncError('')
    try {
      const loaded = await fetchSharedSessions()
      if (requestId !== sessionRequestIdRef.current) return
      setSessions(sortSessionsByDateDescending(loaded))
      setSessionSyncStatus('ready')
    } catch (error) {
      if (requestId !== sessionRequestIdRef.current) return
      setSessionSyncError(readableSessionError(error))
      setSessionSyncStatus('error')
    }
  }, [])

  useEffect(() => { void refreshSharedSessions() }, [refreshSharedSessions])

  const refreshSharedGames = useCallback(async (afterCurrent = false) => {
    const pending = gameRefreshInFlightRef.current
    if (pending) {
      await pending
      if (!afterCurrent) return
      if (gameRefreshInFlightRef.current) return gameRefreshInFlightRef.current
    }
    const requestId = ++gameRequestIdRef.current
    const refresh = async () => {
      try {
        const loaded = await fetchSharedGames()
        let nextGames = loaded.games
        let nextCategories = loaded.categories
        const nextDeletedSeedGameIds = loaded.deletedSeedGameIds
        const nextDeletedCategoryIds = loaded.deletedCategoryIds ?? []

        if (isAdmin) {
          const legacyGames = readLegacyCustomGames()
          const legacyCategories = readCustomCategories()
          const remoteGameIds = new Set(nextGames.map(game => game.id))
          const gamesToImport = legacyGames.filter(game => !remoteGameIds.has(game.id))
          const categoriesToImport = Object.fromEntries(Object.entries(legacyCategories).filter(([key]) => !nextCategories[key])) as CategoryMetaMap
          if (gamesToImport.length > 0 || Object.keys(categoriesToImport).length > 0) {
            await importSharedGames(gamesToImport, categoriesToImport)
            nextGames = [...nextGames, ...gamesToImport]
            nextCategories = { ...nextCategories, ...categoriesToImport }
            localStorage.removeItem(CUSTOM_GAMES_KEY)
            localStorage.removeItem(CUSTOM_CATEGORIES_KEY)
          }
        }

        if (requestId !== gameRequestIdRef.current) return
        setCustomGames(nextGames)
        setCustomCategories(nextCategories)
        setDeletedSeedGameIds(nextDeletedSeedGameIds)
        setDeletedCategoryIds(nextDeletedCategoryIds)
        setDeletionCandidates(new Set(loaded.deletionCandidateGameIds))
        setGameSyncError('')
      } catch (cause) {
        if (requestId !== gameRequestIdRef.current) return
        setGameSyncError(cause instanceof Error ? cause.message : 'Unable to refresh the game library. Your current games are still available.')
      }
    }
    const request = refresh()
    gameRefreshInFlightRef.current = request
    try { await request }
    finally { gameRefreshInFlightRef.current = null }
  }, [isAdmin])

  useEffect(() => {
    void refreshSharedGames()

    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refreshSharedGames()
    }
    const interval = window.setInterval(refreshWhenVisible, SHARED_GAME_REFRESH_INTERVAL_MS)

    window.addEventListener('focus', refreshWhenVisible)
    window.addEventListener('online', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshWhenVisible)
      window.removeEventListener('online', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      gameRequestIdRef.current += 1
    }
  }, [refreshSharedGames])

  const changeDeletionCandidate = async (id: string, candidate: boolean) => {
    await setSharedGameDeletionCandidate(id, candidate)
    gameRequestIdRef.current += 1
    setDeletionCandidates(current => {
      const next = new Set(current)
      if (candidate) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const removeSharedGame = useCallback(async (id: string) => {
    await deleteSharedGame(id)
    gameRequestIdRef.current += 1
    setCustomGames(current => current.filter(game => game.id !== id))
    setDeletedSeedGameIds(current => current.includes(id) ? current : [...current, id])
    setDeletionCandidates(current => new Set([...current].filter(candidateId => candidateId !== id)))
  }, [])
  const removeSharedSession = useCallback(async (id: string) => {
    try {
      await deleteSharedSession(id)
      sessionRequestIdRef.current += 1
      setSessions(current => current.filter(session => session.id !== id))
      setSessionSyncError('')
      setSessionSyncStatus('ready')
    } catch (error) {
      setSessionSyncError(readableSessionError(error))
      setSessionSyncStatus('error')
    }
  }, [])

  const publishLegacySessions = useCallback(async () => {
    if (legacySessionImport.sessions.length === 0) return

    setIsPublishingLegacySessions(true)
    try {
      await importSharedSessions(legacySessionImport.sessions)
      localStorage.removeItem(SESSIONS_KEY)
      localStorage.removeItem(DELETED_SEEDS_KEY)
      setLegacySessionImport({ sessions: [], ignoredCount: 0 })
      await refreshSharedSessions()
    } catch (error) {
      setSessionSyncError(readableSessionError(error))
      setSessionSyncStatus('error')
    } finally {
      setIsPublishingLegacySessions(false)
    }
  }, [legacySessionImport.sessions, refreshSharedSessions])

  const startLiveSessionDraft = async (source?: SessionPlan, publishMode: SessionDraftPublishMode = 'create') => {
    setSessionDraftError('')
    try {
      const draft = source
        ? createSessionDraftFromSession(`session-draft-${crypto.randomUUID()}`, source, publishMode)
        : createBlankSessionDraft(`session-draft-${crypto.randomUUID()}`)
      const opened = await createSessionDraft(draft)
      setActiveSessionDraft(opened)
      setPage('builder')
      await refreshLiveSessionDrafts()
    } catch (error) {
      setSessionDraftError(error instanceof Error ? error.message : 'Unable to start a shared session draft.')
    }
  }
  const openLiveSessionDraft = async (id: string) => {
    setSessionDraftError('')
    try {
      setActiveSessionDraft(await fetchSessionDraft(id))
      setPage('builder')
    } catch (error) {
      setSessionDraftError(error instanceof Error ? error.message : 'Unable to open that shared session draft.')
    }
  }
  const finishLiveSessionDraft = async (session?: SessionPlan) => {
    if (session) { setSessions(current => sortSessionsByDateDescending([session, ...current.filter(existing => existing.id !== session.id)])); setPage('sessions') }
    else await refreshSharedSessions()
    setActiveSessionDraft(null)
    await refreshLiveSessionDrafts()
  }

  const navTo = async (p: Page) => {
    if (p === page) return true
    setNavigationPending(true)
    try {
      const saved = await navigation.navigate(() => { setPage(p); setMobileMenuOpen(false); setNavigationError('') })
      if (!saved) setNavigationError('Your latest changes could not be saved. Retry saving before leaving this editor.')
      return saved
    } catch (cause) {
      setNavigationError(cause instanceof Error ? cause.message : 'Unable to save your draft. Please try again.')
      return false
    } finally {
      setNavigationPending(false)
    }
  }
  const signIn = async (event: React.FormEvent) => {
    event.preventDefault()
    try {
      if (!await signInAdmin(password)) { setLoginError('Incorrect password, or shared admin access is no longer enabled.'); return }
      await refreshAccount()
      setPassword(''); setLoginError(''); setLoginOpen(false)
    } catch { setLoginError('Unable to sign in. Please try again.') }
  }
  const signOut = async () => {
    await signOutAdmin()
    await refreshAccount()
  }

  return (
    <div className="app">
      <header className="header">
        <div className="header-logo" onClick={() => navTo('home')}>
          <span className="header-logo-icon">{'\u00D8'}</span>
          <span>{'\u00D8'}koJitsu</span>
        </div>
        <nav className={`header-nav ${mobileMenuOpen ? 'open' : ''}`}>
          <button className={`nav-item ${page === 'home' ? 'active' : ''}`} onClick={() => navTo('home')}>Home</button>
          <button className={`nav-item ${page === 'theory' ? 'active' : ''}`} onClick={() => navTo('theory')}>Theory</button>
          <button className={`nav-item ${page === 'library' ? 'active' : ''}`} onClick={() => navTo('library')}>Game Library</button>
          <button className={`nav-item ${page === 'builder' ? 'active' : ''}`} onClick={() => navTo('builder')}>Class Builder</button>
          <button className={`nav-item ${page === 'sessions' ? 'active' : ''}`} onClick={() => navTo('sessions')}>Sessions</button>
          <button className={`nav-item ${page === 'coaching' ? 'active' : ''}`} onClick={() => navTo('coaching')}>Coaching</button>
          <button className={`nav-item ${page === 'memes' ? 'active' : ''}`} onClick={() => navTo('memes')}>Memes</button>
          <button className={`nav-item ${page === 'resources' ? 'active' : ''}`} onClick={() => navTo('resources')}>Resources</button>
        </nav>
        <button className={`admin-control ${canPlan ? 'admin-active' : ''}`} onClick={() => navTo('account')}>{isAdmin ? 'Admin account' : account?.identity ? 'My account' : 'Sign in'}</button>
        <button className={`hamburger ${mobileMenuOpen ? 'open' : ''}`} onClick={() => setMobileMenuOpen(!mobileMenuOpen)} aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}>
          <span />
          <span />
          <span />
        </button>
      </header>
      {mobileMenuOpen && <div className="mobile-overlay" onClick={() => setMobileMenuOpen(false)} />}
      <main className="main" inert={navigationPending} aria-busy={navigationPending}>
        {navigationError && <p className="builder-session-error" role="alert">{navigationError}</p>}
        {gameSyncError && <p className="builder-session-error" role="status">{gameSyncError} <button type="button" className="btn btn-secondary" onClick={() => void refreshSharedGames()}>Retry library refresh</button></p>}
        {page === 'account' && <AccountPage session={account} error={accountError} onRefresh={refreshAccount} onLegacySignIn={() => { setLoginError(''); setLoginOpen(true) }} onLegacySignOut={signOut} onStartSession={() => navTo('builder')} />}
        {page === 'home' && <HomePage setPage={setPage} />}
        {page === 'theory' && <TheoryPage />}
        {page === 'library' && <LibraryPage isAdmin={isAdmin} games={ALL_GAMES} customGames={customGames} sessions={sessions} categoryMeta={categoryMeta} refreshSharedGames={refreshSharedGames} onDeleteGame={removeSharedGame} deletionCandidates={deletionCandidates} onSetDeletionCandidate={changeDeletionCandidate} onGamePublished={() => { void navTo('sessions') }} registerExitGuard={navigation.register} />}
        {page === 'builder' && !canPlan && <div className="admin-required"><h2>Create your own sessions</h2><p>Sign in or create a free coach account to build and save your sessions.</p><button className="btn btn-primary" onClick={() => navTo('account')}>Sign in / Create account</button></div>}
        {page === 'builder' && canPlan && (activeSessionDraft ? (
          <BuilderPage
            key={activeSessionDraft.id}
            draft={activeSessionDraft}
            games={ALL_GAMES}
            sessions={sessions}
            categoryMeta={categoryMeta}
            isAdmin={isAdmin}
            onPublished={session => { void finishLiveSessionDraft(session) }}
            onDiscarded={() => { void finishLiveSessionDraft() }}
            onClose={() => setActiveSessionDraft(null)}
            onRefreshGames={refreshSharedGames}
            onRefreshSessions={refreshSharedSessions}
            onSelect={selectGame}
            onGamePublished={() => { void navTo('sessions') }}
            onOpenClassSetupGuide={() => { void navTo('coaching').then(saved => { if (saved) setCoachingArticleId('session-structure') }) }}
            registerExitGuard={navigation.register}
            onDraftSaved={setActiveSessionDraft}
          />
        ) : <SessionDraftStartPanel drafts={liveSessionDrafts} error={sessionDraftError} loading={!sessionDraftsLoaded} onStart={() => { void startLiveSessionDraft() }} onOpen={id => { void openLiveSessionDraft(id) }} />)}
        {page === 'sessions' && <SessionsPage
          isAdmin={isAdmin}
          canPlan={canPlan}
          userId={account?.user?.status === 'active' ? account.user.id : undefined}
          sessions={sessions}
          games={ALL_GAMES}
          categoryMeta={categoryMeta}
          syncStatus={sessionSyncStatus}
          syncError={sessionSyncError}
          legacySessionImport={legacySessionImport}
          isPublishingLegacySessions={isPublishingLegacySessions}
          onRetry={refreshSharedSessions}
          onPublishLegacySessions={publishLegacySessions}
          onDeleteSession={removeSharedSession}
          liveSessionDrafts={liveSessionDrafts}
          sessionDraftError={sessionDraftError}
          sessionDraftLoading={!sessionDraftsLoaded}
          onStartLiveSessionDraft={() => { void startLiveSessionDraft() }}
          onOpenLiveSessionDraft={id => { void openLiveSessionDraft(id) }}
          onEdit={session => { void startLiveSessionDraft(session, 'replace') }}
          onCopyEdit={session => { void startLiveSessionDraft(session, 'create') }}
          onOpenGame={selectGame}
        />}
        {page === 'curriculum' && <CurriculumPage />}
        {page === 'coaching' && <CoachingPage initialArticleId={coachingArticleId} />}
        {page === 'memes' && <MemesPage />}
        {page === 'resources' && <ResourcesPage />}
      </main>
      {selectedGame && <GameDetailDialog title={selectedGame.title} onClose={closeSelectedGame}>
        <GameDetailInline key={selectedSessionContext?.index ?? selectedGame.id} game={selectedGame} games={ALL_GAMES} categoryMeta={categoryMeta} onClose={closeSelectedGame} onNavigate={selectGame} sessionContext={selectedSessionContext} />
      </GameDetailDialog>}
      {loginOpen && <div className="modal-overlay" onClick={() => setLoginOpen(false)}>
        <div className="modal admin-login-modal" onClick={event => event.stopPropagation()}>
          <button className="modal-close" onClick={() => setLoginOpen(false)} aria-label="Close admin sign in">✕</button>
          <h2>Admin sign in</h2>
          <p>Sign in to create or change shared games and sessions.</p>
          <form onSubmit={signIn}>
            <label htmlFor="admin-password">Password</label>
            <input id="admin-password" type="password" autoFocus value={password} onChange={event => { setPassword(event.target.value); setLoginError('') }} />
            {loginError && <div className="admin-login-error" role="alert">{loginError}</div>}
            <button className="btn btn-primary" type="submit">Sign in</button>
          </form>
        </div>
      </div>}
    </div>
  )
}

function SessionDraftStartPanel({ drafts, error, loading, onStart, onOpen }: { drafts: SessionDraftSummary[]; error: string; loading: boolean; onStart: () => void; onOpen: (id: string) => void }) {
  return (
    <section className="builder-layout builder-start-layout" aria-labelledby="shared-session-drafts-heading">
      <div className="builder-main">
        <div className="card builder-start-card">
          <p className="sessions-eyebrow">Session planning</p>
          <h1 id="shared-session-drafts-heading">Plan a session</h1>
          <p className="builder-start-description">Choose a date and focus, add games, then publish your plan. Your draft saves automatically and stays visible to you and the admins until you publish.</p>
          <button type="button" className="btn btn-primary" onClick={onStart}>Start a shared session</button>
        </div>
        <div className="card builder-start-card">
          <div className="builder-start-heading">
            <div><p className="sessions-eyebrow">Live session drafts</p><h2>Continue planning</h2></div>
            {(!loading || drafts.length > 0) && !error && <span>{drafts.length} {drafts.length === 1 ? 'draft' : 'drafts'}</span>}
          </div>
          <SessionDraftList drafts={drafts} error={error} loading={loading} onOpen={onOpen} />
        </div>
      </div>
    </section>
  )
}

function HomePage({ setPage }: { setPage: (p: Page) => void }) {
  return (
    <div className="hero">
      <section className="hero-content">
        <h1>ØkoJitsu<br /><span className="hero-title-accent">4Lyfe</span></h1>
        <p className="hero-subtitle">
          Ecological jiu-jitsu: train through live games, not dead repetition.
          Browse CLA games and build classes.
        </p>
        <div className="hero-rule" />
        <blockquote className="hero-quote">
          {'\u201C'}Exposure and opportunity. You want to expose yourself to the problem.
          And whatever game you create needs to give you an opportunity to solve it.{'\u201D'}
          <cite>Greg Souders</cite>
        </blockquote>
        <div className="hero-actions">
          <button className="btn btn-primary" onClick={() => setPage('builder')}>Build today&apos;s class</button>
          <button className="btn btn-secondary" onClick={() => setPage('library')}>Browse the library</button>
        </div>
      </section>
      <div className="hero-visual">
        <img src="/img/frontpage.jpg" alt="ØkoJitsu ecological grappling" className="hero-image" />
      </div>
    </div>
  )
}

// ============ THEORY ============
const THEORY_FULL = (theoryFullData as ManualArticle[]).filter(article => article.id !== 'hidden-logic')
const COACHING_FULL = coachingFullData as ManualArticle[]

function TheoryPage() {
  return <FieldManualPage articles={THEORY_FULL} mode="theory" />
}

function CoachingPage({ initialArticleId }: { initialArticleId?: string }) {
  return <FieldManualPage articles={COACHING_FULL} mode="coaching" initialArticleId={initialArticleId} />
}

function CurriculumPage() {
  const gameById = new Map(GAMES.map(game => [game.id, game]))

  return (
    <div className="curriculum-page">
      <p className="curriculum-eyebrow">Beginner semester · Mid-August to mid-December</p>
      <h1>Curriculum</h1>
      <p className="curriculum-format">18 sessions · 6 games per session · 6 minutes per game</p>
      <ol className="curriculum-list">
        {BEGINNER_SEMESTER.map(session => (
          <li key={session.week} className="curriculum-session">
            <div className="curriculum-session-heading"><span>Week {session.week}</span><h2>{session.focus}</h2></div>
            <ul className="curriculum-games">
              {session.games.map((item, index) => <li key={`${session.week}-${item.gameId}-${index}`}><span>{gameById.get(item.gameId)?.title ?? item.gameId}</span><small>6 min</small></li>)}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  )
}

// ============ MEMES ============
const MEME_IMAGES = [
  { src: '/img/meme-1.jpg', title: 'CLA Flowchart' },
  { src: '/img/meme-2.jpg', title: 'No Drilling' },
  { src: '/img/meme-3.jpg', title: 'Invariants' },
  { src: '/img/meme-4.jpg', title: 'Live Work Only' },
  { src: '/img/meme-5.jpg', title: 'Greg Energy' },
  { src: '/img/meme-6.jpg', title: 'Ecological BJJ' },
]

function MemesPage() {
  return (
    <div style={{ maxWidth: 1200, margin: '32px auto', padding: '0 28px' }}>
      <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>Memes</h2>
      <p style={{ color: 'var(--text-muted)', marginBottom: 24 }}>From the doc.</p>
      <div className="meme-grid">
        {MEME_IMAGES.map(m => (
          <img key={m.src} src={m.src} alt={m.title} className="meme-img" loading="lazy" />
        ))}
      </div>
    </div>
  )
}

// ============ RESOURCES ============
const RESOURCES = {
  people: [
    { name: 'Greg Souders', handle: '@GD_STS', affiliation: 'Standard Jiu-Jitsu, Maryland', role: 'CLA Coach & Invariant Framework',
      desc: 'The primary source for the games and coaching methodology in this project. Greg runs Standard Jiu-Jitsu and teaches ecological jiu-jitsu through constrained live games. His invariant framework — make and maintain connection, manage distance, destabilize, segment, isolate, immobilize — is the lens through which all CLA games are designed.',
      links: [
        { label: 'Instagram', url: 'https://instagram.com/GD_STS' },
        { label: 'Spotify Playlist', url: 'https://open.spotify.com/playlist/6wDBsSfC7EINQuzwPhvuC6?si=d3f2ecc0335b420e' },
        { label: 'YouTube CLA Playlist', url: 'https://youtube.com/playlist?list=PLEmjNuJJkxDJFpzJqn3E4ZWSpFd02sZyx&si=Uy5ujjXo4OJfF_3c' },
      ] },
    { name: 'Rob Gray', handle: '@Shoeprize', affiliation: 'Arizona State University', role: 'Perception-Action Researcher',
      desc: 'Researcher and author whose work on ecological psychology and the Constraints-Led Approach provides the theoretical foundation for CLA in sports. His Perception Action Podcast is the best deep-dive resource on why ecological training works.',
      links: [
        { label: 'Perception Action Podcast', url: 'https://open.spotify.com/show/6P7OPFNTMnwRYjVsj8OYaM?si=c63b2e04bbd744e9' },
        { label: 'Book: How We Learn to Move', url: 'https://www.goodreads.com/book/show/59507312-how-we-learn-to-move' },
      ] },
  ],
  books: [
    { title: 'How We Learn to Move', author: 'Rob Gray (2024)', url: 'https://www.goodreads.com/book/show/59507312-how-we-learn-to-move',
      desc: 'The definitive book on ecological approaches to movement learning. Covers the science behind CLA and why constraints-based training works better than traditional instruction.' },
    { title: 'Constraints-Led Approach: Principles for Sports Coaching and Practice Design', author: 'Ian Renshaw, Keith Davids, Daniel Araujo', url: 'https://www.akademika.no/hjem-og-fritid/sport-og-friluft/constraints-led-approach/9781138104075',
      desc: 'Academic textbook on implementing CLA in sport. Provides the theoretical framework and practical examples across multiple sports.' },
  ],
  podcasts: [
    { title: 'Perception Action Podcast', host: 'Rob Gray', url: 'https://open.spotify.com/show/6P7OPFNTMnwRYjVsj8OYaM?si=c63b2e04bbd744e9',
      desc: 'The go-to podcast on ecological psychology and CLA in sports. Rob Gray breaks down research into actionable coaching insights.' },
    { title: 'Greg Souders Podcast Appearances', host: 'Various', url: 'https://open.spotify.com/playlist/6wDBsSfC7EINQuzwPhvuC6?si=d3f2ecc0335b420e',
      desc: 'Spotify playlist collecting Greg Souders podcast appearances covering CLA, coaching philosophy, and ecological dynamics.' },
    { title: 'BJJ Instructional Shortcuts Are A Lie — All You Need Is Live Work', host: 'Podcast #54', url: 'https://youtube.com/playlist?list=PLEmjNuJJkxDJFpzJqn3E4ZWSpFd02sZyx&si=Uy5ujjXo4OJfF_3c',
      desc: 'YouTube playlist featuring Greg Souders explaining CLA games, seminars, and coaching sessions at Standard Jiu-Jitsu.' },
  ],
  videos: [
    { title: 'CLA Games Video Series', source: 'YouTube', url: 'https://youtube.com/playlist?list=PLEmjNuJJkxDJDUg-UOFO_SpeKvusKIzmO&si=CiSLo8fCRBX-LMKc',
      desc: 'YouTube playlist with CLA game demonstrations and seminar recordings.' },
    { title: 'Seated Handfight — Philippines Seminar', source: 'YouTube', url: 'https://www.youtube.com/watch?v=kmU390aEbFQ',
      desc: 'Greg Souders teaching the seated handfight game at a seminar in the Philippines.' },
    { title: 'Stay Connected — B-Team Day 2', source: 'YouTube', url: 'https://www.youtube.com/watch?v=rv7_sUfup9o',
      desc: 'Greg at B-Team: bottom player explores connection as a task, not a win condition.' },
    { title: 'Whole Game / Stay Connected', source: 'YouTube', url: 'https://www.youtube.com/watch?v=EQ6GNe2tmXM&list=PLEmjNuJJkxDJDUg-UOFO_SpeKvusKIzmO&index=9',
      desc: 'Full game demonstration from the CLA Games video series.' },
  ],
  articles: [
    { title: 'How CLA Is Changing Sports Training', source: 'The Athletic / NYT', url: 'https://www.nytimes.com/athletic/6665943/2025/09/29/sports-training-cla-coaching-wembanyana-ohtani/',
      desc: 'Article on how CLA is being adopted by professional sports teams and elite athletes, including Wembanyama and Ohtani.' },
  ],
  peopleMentioned: [
    { name: 'John Danaher', desc: 'Elite grappler and instructor known for detailed technical instruction. The document argues that even Danaher\'s success comes from the live environment, not the instruction itself. His instructionals follow the same pattern: the first 5-20 minutes contain the entire framework as principles.' },
    { name: 'Gordon Ryan', desc: 'Five-time ADCC champion. His training methodology (start in live situations, figure out solutions in the moment) is used as evidence that even elite grapplers learn through trial and error and interaction with the live environment.' },
    { name: 'Ryan Hall', desc: 'BJJ black belt and ADCC medalist. His breakdown of the triangle into four conditions (threat, lock, angle, finish) is used as an example of low-variability submission analysis — submissions are explicit about what makes them work.' },
    { name: 'Claude (AI)', desc: 'This document was generated with the help of Claude AI to summarise and structure transcripts from Greg Souders, Rob Gray, and other sources. The AI organizes the theory but the ideas originate from the referenced coaches and researchers.' },
  ],
}

function ResourcesPage() {
  const rl = (label: string, url: string) => (
    <a href={url} target="_blank" rel="noopener noreferrer" className="btn btn-ghost" style={{ fontSize: 12, padding: '5px 12px', textDecoration: 'none' }}>{label} ↗</a>
  )
  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: '32px 28px' }}>
      <h1 style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-0.02em', marginBottom: 6 }}>Resources</h1>
      <p style={{ color: 'var(--text-secondary)', fontSize: 14, marginBottom: 12 }}>Books, podcasts, videos, articles, and people behind this project.</p>
      <div className="card" style={{ padding: 18, marginBottom: 36, borderLeft: '3px solid var(--accent)' }}>
        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>📄 Original Source Document</div>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 8 }}>The full Google Doc that started it all — every game, theory section, and coaching principle referenced here.</p>
        <a href="https://docs.google.com/document/d/10x8E97LfgZ7MycaNCqrEbS-hUZPXnVtuFE_Pvd8_V8Q/edit?usp=sharing" target="_blank" rel="noopener noreferrer" className="btn btn-primary" style={{ fontSize: 12, padding: '6px 14px', textDecoration: 'none' }}>Open Original Document ↗</a>
      </div>

      {/* Source People */}
      <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 16, marginTop: 8 }}>Source People</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 40 }}>
        {RESOURCES.people.map((p, i) => (
          <div key={i} className="card" style={{ padding: 20 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 8 }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 600 }}>{p.name}</div>
                <div style={{ fontSize: 12, color: 'var(--accent)', fontFamily: 'var(--font-mono)', marginTop: 2 }}>{p.role}</div>
                {p.affiliation && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{p.affiliation}</div>}
              </div>
              {p.handle && <div style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{p.handle}</div>}
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6, margin: '8px 0 12px' }}>{p.desc}</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {p.links?.map((l, li) => <span key={li}>{rl(l.label, l.url)}</span>)}
            </div>
          </div>
        ))}
      </div>

      {/* Books */}
      <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 16 }}>Books</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 40 }}>
        {RESOURCES.books.map((b, i) => (
          <div key={i} className="card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>{b.title}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>{b.author}</div>
                <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>{b.desc}</p>
              </div>
              {rl('View', b.url)}
            </div>
          </div>
        ))}
      </div>

      {/* Podcasts */}
      <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 16 }}>Podcasts</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 40 }}>
        {RESOURCES.podcasts.map((p, i) => (
          <div key={i} className="card" style={{ padding: 16 }}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>{p.title}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>{p.host}</div>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 8 }}>{p.desc}</p>
            {rl('Listen', p.url)}
          </div>
        ))}
      </div>

      {/* Videos */}
      <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 16 }}>Videos & Seminars</h2>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 40 }}>
        {RESOURCES.videos.map((v, i) => (
          <div key={i} className="card" style={{ padding: 16 }}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>{v.title}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>{v.source}</div>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 8 }}>{v.desc}</p>
            {rl('Watch', v.url)}
          </div>
        ))}
      </div>

      {/* Articles */}
      <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 16 }}>Articles</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 40 }}>
        {RESOURCES.articles.map((a, i) => (
          <div key={i} className="card" style={{ padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>{a.title}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>{a.source}</div>
                <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>{a.desc}</p>
              </div>
              {rl('Read', a.url)}
            </div>
          </div>
        ))}
      </div>

      {/* Also Mentioned */}
      <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 16 }}>Also Mentioned</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 40 }}>
        {RESOURCES.peopleMentioned.map((p, i) => (
          <div key={i} className="card" style={{ padding: 16 }}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>{p.name}</div>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>{p.desc}</p>
          </div>
        ))}
      </div>

      <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', padding: '20px 0', borderTop: '1px solid var(--border)' }}>
        This document was generated using AI to summarise transcripts from Greg Souders, Rob Gray, and other sources. Always verify with the original source material.
      </p>
    </div>
  )
}

function DeletionCandidateBadge() {
  return <span className="badge game-deletion-candidate-badge">Candidate for deletion</span>
}

function AtlasGameCard({ game, custom, categoryMeta, onOpen, browseBy, compact = false, deletionCandidate }: { game: Game; custom: boolean; categoryMeta: CategoryMetaMap; onOpen: (event: React.MouseEvent<HTMLButtonElement>) => void; browseBy: 'subcategories' | 'series'; compact?: boolean; deletionCandidate: boolean }) {
  const category = categoryMeta[game.category] ?? categoryMeta.submissions
  if (compact) return (
    <button type="button" className="wrestling-game" onClick={onOpen} data-game-id={game.id}>
      <strong>{game.title}</strong>
      <span className={`badge badge-level-${game.level}`}>{LEVEL_META[game.level]?.label ?? game.level}</span>
      {deletionCandidate && <DeletionCandidateBadge />}
      {game.startingPosition && <small>{game.startingPosition}</small>}
      <small>{wrestlingRuleSummary(game)}</small>
    </button>
  )
  const subcategories = getBrowseObjectives(game, game.category === 'pinning' ? 'pinning' : 'all')
  const sourceRationale = getSourceDocumentRationale(game)
  const sharedConstraints = getPresentedSharedConstraints(game)
  const gameTaskFocus = getPresentedGameTaskFocus(game)
  return (
    <button
      type="button"
      className="atlas-card"
      style={{ '--atlas-accent': category.color } as React.CSSProperties}
      onClick={onOpen}
      data-game-id={game.id}
    >
      <span className="atlas-card-kicker">{browseBy === 'series' && game.progression
        ? `${game.progression.chainLabel} · Step ${game.progression.step} of ${game.progression.totalSteps}`
        : [category.label, ...subcategories, ...(custom ? ['Custom'] : [])].join(' · ')}</span>
      <span className={`badge badge-level-${game.level}`}>{LEVEL_META[game.level]?.label ?? game.level}</span>
      {game.tags.includes('source-review') && <span className="badge badge-level-intermediate">Source needs review</span>}
      {deletionCandidate && <DeletionCandidateBadge />}
      <strong className="atlas-card-title">{game.title}</strong>
      <span className="atlas-card-start">
        <small>Starting position</small>
        <b>{game.startingPosition || 'Not provided.'}</b>
      </span>
      <span className="atlas-card-duel">
        {game.players.map((player, index) => {
          const taskFocus = getPresentedTaskFocus(game, index)
          return (
            <span key={index} className="atlas-card-player">
              <small className="atlas-card-role">{player.role || `Player ${index + 1}`}</small>
              <span className="atlas-card-objective"><i>Task objective</i><b>{getPresentedTaskObjective(game, index) || 'Not provided.'}</b></span>
              {player.constraints.length > 0 && (
                <span className="atlas-card-constraints"><i>Constraints</i><em>{player.constraints.join(' · ')}</em></span>
              )}
              {taskFocus.length > 0 && (
                <span className="atlas-card-focus"><i>Task focus</i><em>{taskFocus.join(' · ')}</em></span>
              )}
            </span>
          )
        })}
      </span>
      {sharedConstraints.length > 0 && <span className="atlas-card-shared"><i>Shared constraints</i><em>{sharedConstraints.join(' · ')}</em></span>}
      {game.roundOutcome && <span className="atlas-card-shared"><i>Win &amp; reset</i><em>{game.roundOutcome}</em></span>}
      {gameTaskFocus.length > 0 && <span className="atlas-card-focus atlas-card-game-focus"><i>Task focus</i><em>{gameTaskFocus.join(' · ')}</em></span>}
      {sourceRationale && <span className="atlas-card-rationale"><i>Game rationale</i>{sourceRationale}</span>}
      <span className="atlas-card-open">Open game <b aria-hidden="true">→</b></span>
    </button>
  )
}

// ============ GAME DETAIL INLINE ============
function GameDetailInline({ game, games, categoryMeta, onClose, onEdit, onDelete, onNavigate, sessionContext, deletionCandidate = false, onToggleDeletionCandidate }: { game: Game; games: Game[]; categoryMeta: CategoryMetaMap; onClose: () => void; onEdit?: () => void; onDelete?: () => void; onNavigate?: (g: Game, context?: SessionGameContext) => void; sessionContext?: SessionGameContext | null; deletionCandidate?: boolean; onToggleDeletionCandidate?: () => Promise<void> }) {
  const [savingCandidate, setSavingCandidate] = useState(false)
  const [candidateError, setCandidateError] = useState('')
  const toggleDeletionCandidate = async () => {
    if (!onToggleDeletionCandidate) return
    setSavingCandidate(true)
    setCandidateError('')
    try {
      await onToggleDeletionCandidate()
    } catch (error) {
      setCandidateError(error instanceof Error ? error.message : 'Unable to save the deletion candidate tag.')
    } finally {
      setSavingCandidate(false)
    }
  }
  const cat = categoryMeta[game.category] || categoryMeta['submissions']
  const subcategories = getBrowseObjectives(game, 'all')
  const sourceRationale = getSourceDocumentRationale(game)
  const sharedConstraints = getPresentedSharedConstraints(game)
  const gameTaskFocus = getPresentedGameTaskFocus(game)
  const seminarRecording = SEMINAR_RECORDINGS.get(game.id)
  return (
    <div className="detail-panel">
      <div className="detail-header" style={{ borderLeftColor: cat.color }}>
        <div className="detail-header-text">
          <div className="detail-title">{game.title}</div>
          <div className="detail-badges">
            <span className="detail-cat-label" style={{ color: cat.color }}>{cat.label}</span>
            <span className={`badge badge-level-${game.level}`}>{LEVEL_META[game.level]?.label ?? game.level}</span>
            {game.tags.includes('source-review') && <span className="badge badge-level-intermediate">Source needs review</span>}
            {deletionCandidate && <DeletionCandidateBadge />}
            {subcategories.map(value => <span key={value} className="detail-subcategory-label">{value}</span>)}
          </div>
        </div>
        <div className="detail-header-actions">
          {onEdit && <button className="detail-edit-btn" onClick={onEdit}>Edit</button>}
          {onDelete && <button className="detail-delete-btn" onClick={onDelete}>Delete</button>}
          <button className="detail-close-btn" onClick={onClose} aria-label="Close details">Close</button>
        </div>
      </div>
      <div className="detail-body">
        {onToggleDeletionCandidate && (
          <div className="detail-section">
            <button type="button" className="btn btn-secondary detail-candidate-btn" disabled={savingCandidate} onClick={() => void toggleDeletionCandidate()}>
              {deletionCandidate ? 'Remove deletion candidate tag' : 'Mark as deletion candidate'}
            </button>
            {candidateError && <p className="detail-candidate-error" role="alert">{candidateError}</p>}
          </div>
        )}
        <div className="detail-section detail-starting-position">
          <div className="detail-label">Starting Position</div>
          <div className="detail-text">{game.startingPosition || 'Not provided.'}</div>
        </div>
        <div className="detail-section">
          <div className="detail-label">Players</div>
          <div className="detail-players">
            {game.players.map((p, i) => {
              const taskFocus = getPresentedTaskFocus(game, i)
              return (
                <div key={i} className={`detail-player ${i === 0 ? 'detail-attacker' : 'detail-defender'}`}>
                  <div className="detail-player-role">{p.role}</div>
                  <div className="detail-objective">
                    <span className="detail-field-key">Task objective</span>
                    <span className="detail-field-val">{getPresentedTaskObjective(game, i) || 'Not provided.'}</span>
                  </div>
                  {p.constraints.length > 0 && (
                    <div className="detail-player-constraints">
                      <span className="detail-field-key">Constraints</span>
                      <ul className="detail-constraints">{p.constraints.map((constraint, constraintIndex) => <li key={constraintIndex}>{constraint}</li>)}</ul>
                    </div>
                  )}
                  {taskFocus.length > 0 && (
                    <div className="detail-task-focus">
                      <span className="detail-field-key">Task focus</span>
                      {taskFocus.length === 1
                        ? <span className="detail-field-val">{taskFocus[0]}</span>
                        : <ul>{taskFocus.map((focus, focusIndex) => <li key={focusIndex}>{focus}</li>)}</ul>}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
        {sharedConstraints.length > 0 && (
          <div className="detail-section">
            <div className="detail-label">Shared constraints</div>
            <ul className="detail-constraints detail-global-constraints">
              {sharedConstraints.map((constraint, index) => <li key={index}>{constraint}</li>)}
            </ul>
          </div>
        )}
        {gameTaskFocus.length > 0 && (
          <div className="detail-section detail-game-task-focus">
            <div className="detail-label">Task focus</div>
            {gameTaskFocus.length === 1 ? <div className="detail-rationale">{gameTaskFocus[0]}</div> : <ul className="detail-constraints">{gameTaskFocus.map((focus, index) => <li key={index}>{focus}</li>)}</ul>}
          </div>
        )}
        {game.roundOutcome && <div className="detail-section"><div className="detail-label">Win &amp; reset</div><div className="detail-text">{game.roundOutcome}</div></div>}
        {game.progressionNotes && <div className="detail-section"><div className="detail-label">Source rules &amp; progression notes</div><div className="detail-text">{game.progressionNotes}</div></div>}
        {sourceRationale && (
          <div className="detail-section detail-rationale-section">
            <div className="detail-label">Game rationale</div>
            <div className="detail-rationale">{sourceRationale}</div>
          </div>
        )}
        {sessionContext ? (
          <div className="detail-section">
            <div className="detail-label">Session — Game {sessionContext.index + 1} of {sessionContext.games.length}</div>
            <div className="prog-nav" aria-label="Session game navigation">
              {([-1, 1] as const).map(direction => {
                const index = sessionContext.index + direction
                const adjacent = sessionContext.games[index]
                return adjacent ? <button key={direction} type="button" className={`prog-link prog-link-btn${direction === 1 ? ' prog-link-next' : ''}`} onClick={() => onNavigate?.(adjacent, { ...sessionContext, index })}>
                  {direction === -1 ? `← Previous game: ${adjacent.title}` : `Next game: ${adjacent.title} →`}
                </button> : null
              })}
            </div>
          </div>
        ) : game.progression && (
          <div className="detail-section">
            <div className="detail-label">{game.progression.chainLabel} — Step {game.progression.step} of {game.progression.totalSteps}</div>
            <div className="detail-progression">
              <div className="prog-dots">
                {Array.from({ length: game.progression.totalSteps }, (_, i) => (
                  <span key={i} className={`prog-dot ${i + 1 === game.progression!.step ? 'current' : i + 1 < game.progression!.step ? 'done' : ''}`} />
                ))}
              </div>
              <div className="prog-nav">
                {game.progression.prevId && (() => {
                  const prev = games.find(g => g.id === game.progression!.prevId)
                  return prev ? <button className="prog-link prog-link-btn" onClick={() => onNavigate?.(prev)}>← {prev.title}</button> : null
                })()}
                {game.progression.nextId && (() => {
                  const next = games.find(g => g.id === game.progression!.nextId)
                  return next ? <button className="prog-link prog-link-btn prog-link-next" onClick={() => onNavigate?.(next)}>{next.title} →</button> : null
                })()}
              </div>
            </div>
          </div>
        )}
        <div className="detail-source">
          {game.sourceUrl
            ? <a href={game.sourceUrl} target="_blank" rel="noopener noreferrer" className="source-link">▶ {game.source} ↗</a>
            : game.source}
          {seminarRecording && (
            <div>
              <a href={seminarRecording.url} target="_blank" rel="noopener noreferrer" className="source-link">▶ {seminarRecording.title} ↗</a>
              {seminarRecording.variant && <div>{seminarRecording.variant}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ============ TAXONOMY MANAGER ============
function TaxonomyManager({ games, categoryMeta, onClose, onChanged }: { games: Game[]; categoryMeta: CategoryMetaMap; onClose: () => void; onChanged: () => Promise<void> }) {
  const categories = useMemo(() => Object.entries(categoryMeta).sort((a, b) => a[1].label.localeCompare(b[1].label)), [categoryMeta])
  const [categoryKey, setCategoryKey] = useState(categories[0]?.[0] ?? '')
  const [subcategory, setSubcategory] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [gameScope, setGameScope] = useState<'selected' | 'all'>('selected')
  const [newCategoryName, setNewCategoryName] = useState('')
  const [newCategoryEmoji, setNewCategoryEmoji] = useState('')
  const [newSubcategory, setNewSubcategory] = useState('')
  const [moveTarget, setMoveTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const selectedCategory = categoryMeta[categoryKey]
  const selected = useMemo(() => new Set(selectedIds), [selectedIds])
  const categoryGames = useMemo(() => games.filter(game => game.category === categoryKey), [games, categoryKey])
  const subcategories = useMemo(() => Array.from(new Set([...(selectedCategory?.subcategories ?? []), ...categoryGames.flatMap(getGameSubcategories)])).filter(isTaxonomySubcategory).sort((a, b) => a.localeCompare(b)), [selectedCategory, categoryGames])
  const gamesInSelectedScope = useMemo(() => categoryGames.filter(game => !subcategory || gameHasSubcategory(game, subcategory)), [categoryGames, subcategory])
  const visibleGames = useMemo(() => {
    const matchesQuery = (game: Game) => !query.trim() || gameMatchesSearch(game, query, categoryMeta[game.category]?.label)
    if (gameScope === 'selected') return gamesInSelectedScope.filter(matchesQuery)
    const selectedScopeIds = new Set(gamesInSelectedScope.map(game => game.id))
    return games.filter(matchesQuery).sort((a, b) => Number(selectedScopeIds.has(b.id)) - Number(selectedScopeIds.has(a.id)) || a.title.localeCompare(b.title))
  }, [games, gameScope, gamesInSelectedScope, query, categoryMeta])

  useEffect(() => {
    if (!categoryMeta[categoryKey]) setCategoryKey(categories[0]?.[0] ?? '')
  }, [categories, categoryKey, categoryMeta])
  useEffect(() => {
    setSubcategory('')
    setMoveTarget(categories.find(([key]) => key !== categoryKey)?.[0] ?? '')
    // Category metadata refreshes in the background; only a deliberate category
    // change should reset the selected subcategory.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryKey])

  const run = async (work: () => Promise<void>, success: string) => {
    setBusy(true); setMessage('')
    try { await work(); await onChanged(); setMessage(success) }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to update the game library.') }
    finally { setBusy(false) }
  }
  const saveSubcategories = (values: string[]) => selectedCategory
    ? createSharedCategory(categoryKey, { ...selectedCategory, subcategories: values })
    : Promise.resolve(undefined)
  const updateSelected = (transform: (game: Game) => Game, success: string) => {
    const updates = games.filter(game => selected.has(game.id)).map(transform)
    if (updates.length) void run(() => bulkUpdateSharedGames(updates).then(() => undefined), success)
  }
  const toggleVisible = () => {
    const clear = visibleGames.length > 0 && visibleGames.every(game => selected.has(game.id))
    setSelectedIds(current => clear ? current.filter(id => !visibleGames.some(game => game.id === id)) : Array.from(new Set([...current, ...visibleGames.map(game => game.id)])))
  }
  const createCategory = () => {
    const key = taxonomyKey(newCategoryName)
    if (!key || !newCategoryEmoji.trim()) { setMessage('Add a category name and emoji.'); return }
    if (categoryMeta[key]) { setMessage('A category with that name already exists.'); return }
    void run(async () => {
      await createSharedCategory(key, { label: newCategoryName.trim(), emoji: newCategoryEmoji.trim(), color: '#00ff88', description: `${newCategoryName.trim()} games`, subcategories: [] })
      setCategoryKey(key); setNewCategoryName(''); setNewCategoryEmoji('')
    }, 'Category created.')
  }
  const createSubcategory = () => {
    const value = newSubcategory.trim()
    if (!value || !selectedCategory) return
    if (subcategories.some(existing => existing.toLowerCase() === value.toLowerCase())) { setMessage('That subcategory already exists.'); return }
    void run(async () => { await saveSubcategories([...subcategories, value]); setNewSubcategory(''); setSubcategory(value) }, 'Subcategory created.')
  }
  const removeSubcategory = () => {
    if (!subcategory || !window.confirm(`Delete “${subcategory}” and remove it from every game?`)) return
    const affected = categoryGames.filter(game => gameHasSubcategory(game, subcategory)).map(game => ({ ...game, subcategory: '', subcategories: getManualGameSubcategories(game).filter(value => value !== subcategory) }))
    void run(async () => { if (affected.length) await bulkUpdateSharedGames(affected); await saveSubcategories(subcategories.filter(value => value !== subcategory)); setSubcategory('') }, 'Subcategory deleted.')
  }
  const removeCategory = () => {
    if (!selectedCategory || categoryGames.length || !window.confirm(`Delete the empty category “${selectedCategory.label}”?`)) return
    void run(() => deleteSharedCategory(categoryKey), 'Category deleted.')
  }

  return <div className="modal-overlay taxonomy-overlay" onPointerDown={event => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <section className="taxonomy-manager" role="dialog" aria-modal="true" aria-labelledby="taxonomy-title">
      <header className="taxonomy-header"><div><span className="atlas-eyebrow">Library organization</span><h2 id="taxonomy-title">Categories &amp; subcategories</h2></div><button type="button" className="detail-close-btn" onClick={onClose} disabled={busy}>Close</button></header>
      <div className="taxonomy-layout">
        <aside className="taxonomy-categories"><h3>Categories</h3><div className="taxonomy-category-list">{categories.map(([key, meta]) => <button key={key} type="button" aria-pressed={categoryKey === key} onClick={() => setCategoryKey(key)}><span>{meta.emoji}</span><strong>{meta.label}</strong><b>{games.filter(game => game.category === key).length}</b></button>)}</div>
          <div className="taxonomy-create"><h4>New category</h4><div className="taxonomy-inline-fields"><input aria-label="Category emoji" value={newCategoryEmoji} onChange={event => setNewCategoryEmoji(event.target.value)} placeholder="Emoji" /><input aria-label="Category name" value={newCategoryName} onChange={event => setNewCategoryName(event.target.value)} placeholder="Category name" /></div><button type="button" onClick={createCategory} disabled={busy}>Create category</button></div>
          <button type="button" className="taxonomy-danger" onClick={removeCategory} disabled={busy || categoryGames.length > 0}>Delete category</button>{categoryGames.length > 0 && <small>Move all {categoryGames.length} games out before deleting.</small>}
        </aside>
        <div className="taxonomy-workspace">
          <div className="taxonomy-subcategories"><div><h3>{selectedCategory?.emoji} {selectedCategory?.label}</h3><p>Choose a subcategory, or work with the whole category.</p></div><div className="taxonomy-subcategory-list"><button type="button" aria-pressed={!subcategory} onClick={() => setSubcategory('')}>Whole category</button>{subcategories.map(value => <button key={value} type="button" aria-pressed={subcategory === value} onClick={() => setSubcategory(value)}>{value} <b>{categoryGames.filter(game => gameHasSubcategory(game, value)).length}</b></button>)}</div><div className="taxonomy-add-subcategory"><input value={newSubcategory} onChange={event => setNewSubcategory(event.target.value)} placeholder="New subcategory" /><button type="button" onClick={createSubcategory} disabled={busy || !newSubcategory.trim()}>Add</button>{subcategory && <button type="button" className="taxonomy-danger" onClick={removeSubcategory} disabled={busy}>Delete “{subcategory}”</button>}</div></div>
          <div className="taxonomy-game-tools"><label><span>Find games</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search the library" /></label><div className="taxonomy-scope-switch" role="group" aria-label="Games to show"><button type="button" aria-pressed={gameScope === 'selected'} onClick={() => setGameScope('selected')}>Selected category{subcategory ? ' + subcategory' : ''}</button><button type="button" aria-pressed={gameScope === 'all'} onClick={() => setGameScope('all')}>All games</button></div><button type="button" onClick={toggleVisible}>{visibleGames.length > 0 && visibleGames.every(game => selected.has(game.id)) ? 'Clear shown' : 'Select all shown'}</button><span>{selected.size} selected</span></div>
          <div className="taxonomy-game-list">{visibleGames.map(game => <label key={game.id} className={selected.has(game.id) ? 'is-selected' : ''}><input type="checkbox" checked={selected.has(game.id)} onChange={() => setSelectedIds(current => selected.has(game.id) ? current.filter(id => id !== game.id) : [...current, game.id])} /><span><strong>{game.title}</strong><small>{categoryMeta[game.category]?.label ?? game.category}{getGameSubcategories(game).length ? ` · ${getGameSubcategories(game).join(', ')}` : ''}</small></span></label>)}</div>
          <footer className="taxonomy-actions">{subcategory ? <><button type="button" className="btn btn-primary" disabled={busy || !selected.size} onClick={() => updateSelected(game => ({ ...game, category: categoryKey, subcategory: '', subcategories: Array.from(new Set([...(game.category === categoryKey ? getManualGameSubcategories(game) : []), subcategory])) }), `Added ${selected.size} games to ${subcategory}.`)}>Add to “{subcategory}”</button><button type="button" className="btn btn-secondary" disabled={busy || !selected.size} onClick={() => updateSelected(game => game.category !== categoryKey ? game : ({ ...game, subcategory: '', subcategories: getManualGameSubcategories(game).filter(value => value !== subcategory) }), `Removed ${subcategory} from selected games.`)}>Remove “{subcategory}”</button></> : <><button type="button" className="btn btn-primary" disabled={busy || !selected.size} onClick={() => updateSelected(game => ({ ...game, category: categoryKey, subcategory: '', subcategories: game.category === categoryKey ? getManualGameSubcategories(game) : [] }), `Moved ${selected.size} games to ${selectedCategory?.label}.`)}>Move to {selectedCategory?.label}</button><select value={moveTarget} onChange={event => setMoveTarget(event.target.value)} aria-label="Destination category">{categories.filter(([key]) => key !== categoryKey).map(([key, meta]) => <option key={key} value={key}>Move out to {meta.label}</option>)}</select><button type="button" className="btn btn-secondary" disabled={busy || !selected.size || !moveTarget} onClick={() => updateSelected(game => game.category !== categoryKey ? game : ({ ...game, category: moveTarget, subcategory: '', subcategories: [] }), `Moved selected games out of ${selectedCategory?.label}.`)}>Move out</button></>}{message && <p role="status">{message}</p>}</footer>
        </div>
      </div>
    </section>
  </div>
}

// ============ LIBRARY ============
const WRESTLING_PAGE_SIZE = 12

function wrestlingRuleSummary(game: Game) {
  return game.roundOutcome || game.players.map(player => player.winCondition || player.objective).filter(Boolean).join(' · ')
}

function WrestlingGameGroup({ title, variants, children }: { title: string; variants: React.ReactNode[]; children: React.ReactNode }) {
  return (
    <section className="wrestling-game-group" aria-label={title}>
      <h3>{title}</h3>
      {children}
      {variants.length > 0 && (
        <details>
          <summary>{variants.length} {variants.length === 1 ? 'variant' : 'variants'}</summary>
          <div className="wrestling-variants">{variants}</div>
        </details>
      )}
    </section>
  )
}

function WrestlingObjectivePicker({ objectives, hasOtherGames, value, onChange }: { objectives: string[]; hasOtherGames: boolean; value: string; onChange: (value: string) => void }) {
  return <label className="builder-category-filter">
    <span>End goal</span>
    <select className="builder-category-select" value={value} onChange={event => onChange(event.target.value)}>
      <option value="all">All goals</option>
      {objectives.map(objective => <option key={objective} value={objective}>{objective}</option>)}
      {hasOtherGames && <option value={UNCATEGORIZED_SUBCATEGORY}>Other games</option>}
    </select>
  </label>
}

const reviewedObjectiveFilters = new Map([
  [PASSING, { objectives: PASSING_OBJECTIVES, startLabels: PASSING_START_LABELS, getObjectives: getPassingObjectives, getStarts: getPassingStarts, getVariations: getPassingVariations }],
  [GUARD, { objectives: GUARD_OBJECTIVES, startLabels: GUARD_START_LABELS, getObjectives: getGuardObjectives, getStarts: getGuardStarts, getVariations: getGuardVariations }],
])

function PositionFilter({ games, category, value, onChange, mountGrip = false, showCounts = true, startGroupLabel }: { games: Game[]; category: string; value: string; onChange: (value: string) => void; mountGrip?: boolean; showCounts?: boolean; startGroupLabel?: string }) {
  const counts = new Map<string, number>()
  const labels = mountGrip ? MOUNT_GRIP_LABELS
    : category === LEG_LOCKS ? LEG_LOCK_STARTS
    : reviewedObjectiveFilters.get(category)?.startLabels ?? (category === 'pinning' ? PINNING_START_LABELS : WRESTLING_START_LABELS)
  for (const game of games) {
    for (const start of mountGrip ? [getMountGrip(game)] : getGameStarts(game)) counts.set(start, (counts.get(start) ?? 0) + 1)
  }
  return <label className="builder-category-filter">
    <span>{mountGrip ? 'Starting grip' : 'Starting position'}</span>
    <select className="builder-category-select" value={value} onChange={event => onChange(event.target.value)}>
      <option value="all">{mountGrip ? 'Any starting grip' : 'Any starting position'}</option>
      {startGroupLabel && <option value={startGroupLabel}>{startGroupLabel}</option>}
      {labels.filter(start => counts.has(start) || start === value).map(start => <option key={start} value={start}>{start}{showCounts && ` (${counts.get(start) ?? 0})`}</option>)}
    </select>
  </label>
}

function ObjectiveVariation({ games, objective, start, value, onChange, legLocks = false }: { games: Game[]; objective: string; start: string; value: string; onChange: (value: string) => void; legLocks?: boolean }) {
  const counts = new Map<string, number>()
  for (const game of games) {
    if (!matchesGameStart(game, start)) continue
    for (const variation of getGameVariations(game, objective)) {
      counts.set(variation, (counts.get(variation) ?? 0) + 1)
    }
  }
  if (counts.size === 0 && value === 'all') return null
  return <label className="builder-category-filter">
    <span>{legLocks ? 'Subcategory' : objective === LOCK_HANDS_OBJECTIVE ? 'Grip-fight variation' : 'Objective variation'}</span>
    <select className="builder-category-select" value={value} onChange={event => onChange(event.target.value)}>
      <option value="all">{legLocks ? 'All subcategories' : 'All variations'}</option>
      {!counts.has(value) && value !== 'all' && <option value={value}>{value} (0)</option>}
      {[...counts].sort(([left], [right]) => left.localeCompare(right)).map(([variation, count]) => <option key={variation} value={variation}>{variation} ({count})</option>)}
    </select>
  </label>
}

function getGameStarts(game: Game): readonly string[] {
  if (game.category === LEG_LOCKS) return [getLegLockStart(game)]
  const reviewed = reviewedObjectiveFilters.get(game.category)
  if (reviewed) return reviewed.getStarts(game)
  return game.category === 'pinning' ? getPinningStarts(game) : getWrestlingStarts(game)
}

function getGameVariations(game: Game, objective: string): readonly string[] {
  if (game.category === LEG_LOCKS) {
    const group = savedLegLockGroup(game)
    return group && (objective === 'all' || group.objective === objective) ? [group.subcategory] : []
  }
  const reviewed = reviewedObjectiveFilters.get(game.category)
  if (reviewed) return reviewed.getVariations(game, objective)
  return game.category === 'pinning' ? getPinningVariations(game, objective) : getWrestlingVariations(game, objective)
}

function usesObjectiveFilters(category: string) {
  return category === 'standing' || category === 'pinning' || category === LEG_LOCKS || reviewedObjectiveFilters.has(category)
}

function getBrowseObjectives(game: Game, category: string): string[] {
  const reviewed = reviewedObjectiveFilters.get(game.category)
  if (reviewed) return reviewed.getObjectives(game)
  if (category === 'standing') return getWrestlingObjectives(game)
  if (category === LEG_LOCKS) {
    const group = savedLegLockGroup(game)
    return group ? [group.objective] : []
  }
  const pinningObjective = category === 'pinning' ? getPinningObjective(game) : undefined
  return pinningObjective ? [pinningObjective] : getGameSubcategories(game)
}

function countBrowseObjectiveGames(games: Game[], category: string, objective: string) {
  const matches = games.filter(game => game.category === category && getBrowseObjectives(game, category).includes(objective))
  return hideArchivedWrestlingDuplicates(matches, '').length
}

function sortBrowseObjectives(labels: string[], category: string) {
  const found = new Set(labels)
  const preferredOrder = reviewedObjectiveFilters.get(category)?.objectives ?? (category === 'pinning' ? PINNING_OBJECTIVES : [])
  return [...preferredOrder.filter(label => found.delete(label)), ...[...found].sort((a, b) => a.localeCompare(b))]
}

function matchesGameStart(game: Game, start: string) {
  return start === 'all' || getGameStarts(game).includes(start)
}

function matchesObjectiveFilters(game: Game, start: string, objective: string, variation: string) {
  return matchesGameStart(game, start) &&
    (variation === 'all' || getGameVariations(game, objective).includes(variation))
}

function LibraryPage({ isAdmin, games: allGames, customGames, sessions, categoryMeta, refreshSharedGames, onDeleteGame, deletionCandidates, onSetDeletionCandidate, onGamePublished, registerExitGuard }: { isAdmin: boolean; games: Game[]; customGames: Game[]; sessions: SessionPlan[]; categoryMeta: CategoryMetaMap; refreshSharedGames: (afterCurrent?: boolean) => Promise<void>; onDeleteGame: (id: string) => Promise<void>; deletionCandidates: ReadonlySet<string>; onSetDeletionCandidate: (id: string, candidate: boolean) => Promise<void>; onGamePublished: () => void; registerExitGuard: RegisterDraftExitGuard }) {
  const [search, setSearch] = useState('')
  const [activeTab, setActiveTab] = useState('all')
  const [subcategory, setSubcategory] = useState('all')
  const [startingPosition, setStartingPosition] = useState('all')
  const [objectiveVariation, setObjectiveVariation] = useState('all')
  const [mountGrip, setMountGrip] = useState('all')
  const [browseBy, setBrowseBy] = useState<'finder' | 'subcategories' | 'series'>('finder')
  const [series, setSeries] = useState('all')
  const [level, setLevel] = useState('all')
  const [type, setType] = useState('all')
  const [skillFilter, setSkillFilter] = useState<string>('all')
  const [sort, setSort] = useState<LibrarySort>('recommended')
  const [showAllWrestling, setShowAllWrestling] = useState(false)
  const [wrestlingStartGroup, setWrestlingStartGroup] = useState<typeof WRESTLING_START_GROUPS[number] | null>(null)
  const wrestlingBrowse = browseBy === 'subcategories' && activeTab === 'standing'
  const wrestlingEntry = wrestlingBrowse && !wrestlingStartGroup && !showAllWrestling && !search.trim() &&
    [startingPosition, subcategory, objectiveVariation, level, type, skillFilter].every(value => value === 'all')
  const pageSize = wrestlingBrowse ? WRESTLING_PAGE_SIZE : 36
  const [pageCount, setPageCount] = useState(1)
  const visibleCount = pageSize * pageCount
  useEffect(() => { setPageCount(1) }, [search, activeTab, subcategory, startingPosition, wrestlingStartGroup, objectiveVariation, mountGrip, browseBy, series, level, type, skillFilter, sort])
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
  const liveDraftRefreshRequestIdRef = useRef(0)
  const liveDraftRefreshMountedRef = useRef(false)
  const customIds = new Set(customGames.map(g => g.id))
  const lastFocusedTrigger = useRef<HTMLElement | null>(null)
  const categoryLabels = useMemo(() => Object.fromEntries(Object.entries(categoryMeta).map(([key, meta]) => [key, meta.label])), [categoryMeta])

  const gameUsageCounts = useMemo(() => countGameUsage(sessions), [sessions])
  const seriesGroups = useMemo(() => groupGameSeries(allGames, categoryLabels), [allGames, categoryLabels])

  const categoriesPresent = useMemo(() => {
    const s = new Set(allGames.map(g => g.category))
    return Object.entries(categoryMeta).filter(([k]) => s.has(k))
  }, [allGames, categoryMeta])

  const gamesInScope = useMemo(() => wrestlingStartGroup
    ? allGames.filter(game => getWrestlingStarts(game).some(start => wrestlingStartGroup.starts.includes(start)))
    : allGames, [allGames, wrestlingStartGroup])
  const subcategories = useMemo(() => sortBrowseObjectives([
    ...(activeTab !== 'all' && !usesObjectiveFilters(activeTab) ? categoryMeta[activeTab]?.subcategories ?? [] : []),
    ...gamesInScope
      .filter(game => activeTab === 'all' || game.category === activeTab)
      .flatMap(game => getBrowseObjectives(game, activeTab)),
  ].filter(isTaxonomySubcategory), activeTab), [gamesInScope, activeTab, categoryMeta])
  const uncategorizedCount = useMemo(() => gamesInScope.filter(game =>
    (activeTab === 'all' || game.category === activeTab) &&
      getBrowseObjectives(game, activeTab).length === 0,
  ).length, [gamesInScope, activeTab])
  const matchingGames = useMemo(() => filterGames(allGames, {
    category: browseBy === 'subcategories' ? activeTab : 'all',
    level,
    type,
    skill: skillFilter,
    query: search,
    categoryLabels,
  }).filter(game => {
    if (browseBy === 'series') return Boolean(game.progression && (series === 'all' || game.progression.chain === series))
    if (subcategory === 'all') return true
    const labels = getBrowseObjectives(game, activeTab)
    return subcategory === UNCATEGORIZED_SUBCATEGORY ? labels.length === 0 : labels.includes(subcategory)
  }), [allGames, activeTab, subcategory, browseBy, series, level, type, skillFilter, search, categoryLabels])
  const availableWrestlingStarts = wrestlingEntry ? new Set(matchingGames.flatMap(getWrestlingStarts)) : null
  const gamesMatchingStartGroup = useMemo(() => wrestlingStartGroup
    ? matchingGames.filter(game => getWrestlingStarts(game).some(start => wrestlingStartGroup.starts.includes(start)))
    : matchingGames, [matchingGames, wrestlingStartGroup])
  const gamesMatchingGrip = useMemo(() => mountGrip === 'all'
    ? gamesMatchingStartGroup
    : gamesMatchingStartGroup.filter(game => getMountGrip(game) === mountGrip), [gamesMatchingStartGroup, mountGrip])
  const filtered = useMemo(() => browseBy === 'subcategories' && usesObjectiveFilters(activeTab)
    ? gamesMatchingGrip.filter(game => matchesObjectiveFilters(game, startingPosition, subcategory, objectiveVariation))
    : matchingGames, [gamesMatchingGrip, matchingGames, browseBy, activeTab, startingPosition, subcategory, objectiveVariation])
  const sortedGames = useMemo(() => browseBy === 'series'
    ? sortSeriesGames(filtered)
    : sortGames(hideArchivedWrestlingDuplicates(filtered, search), sort, categoryLabels, gameUsageCounts),
  [filtered, browseBy, search, sort, categoryLabels, gameUsageCounts])

  const focusedGame = useMemo(() => {
    if (!focused) return null
    return allGames.find(g => g.id === focused) || null
  }, [allGames, focused])


  const openFocusedGame = (gameId: string, trigger: HTMLElement, family: FinderFamily | null = null) => {
    lastFocusedTrigger.current = trigger
    setFocusedFamily(family)
    setFocused(gameId)
  }
  const finderIndex = useMemo(() => browseBy === 'finder' ? buildFinderIndex(allGames) : null, [allGames, browseBy])
  const finderMatchingIds = useMemo(() => new Set(matchingGames.map(game => game.id)), [matchingGames])
  const focusedLadder = focused && focusedFamily ? familyNeighbours(focusedFamily, focused) : null

  const renderGameCard = (game: Game, compact = false) => (
    <AtlasGameCard
      key={game.id}
      game={game}
      custom={customIds.has(game.id) && !(savedLegLockGroup(game) && SEED_GAME_IDS.has(game.id))}
      categoryMeta={categoryMeta}
      browseBy={browseBy === 'series' ? 'series' : 'subcategories'}
      compact={compact}
      deletionCandidate={isAdmin && deletionCandidates.has(game.id)}
      onOpen={event => openFocusedGame(game.id, event.currentTarget)}
    />
  )

  const closeFocusedGame = () => {
    const trigger = lastFocusedTrigger.current
    lastFocusedTrigger.current = null
    setFocused(null)
    setFocusedFamily(null)
    window.requestAnimationFrame(() => {
      if (trigger?.isConnected) {
        trigger.focus()
      } else {
        document.querySelector<HTMLElement>('.atlas-search input')?.focus()
      }
    })
  }

  const closeActiveDraft = () => {
    liveDraftRequestIdRef.current += 1
    setActiveDraft(null)
  }

  const refreshLiveDrafts = useCallback(async () => {
    if (!isAdmin || !liveDraftRefreshMountedRef.current) return
    const requestId = ++liveDraftRefreshRequestIdRef.current
    try {
      const drafts = await fetchGameDrafts()
      if (!isAdmin || !liveDraftRefreshMountedRef.current || requestId !== liveDraftRefreshRequestIdRef.current) return
      setLiveDrafts(drafts)
      setDraftListError('')
    } catch (error) {
      if (!isAdmin || !liveDraftRefreshMountedRef.current || requestId !== liveDraftRefreshRequestIdRef.current) return
      setDraftListError(error instanceof Error ? error.message : 'Unable to load game drafts.')
    }
  }, [isAdmin])

  const discardLiveDrafts = async (ids: string[]) => {
    setDiscardingDraftIds(ids)
    setDiscardDraftError('')
    liveDraftRequestIdRef.current += 1
    const results = await Promise.allSettled(ids.map(id => deleteGameDraft(id)))
    const removedIds = new Set(ids.filter((_, index) => {
      const result = results[index]
      return result.status === 'fulfilled' || (result.reason instanceof GameDraftApiError && result.reason.status === 404)
    }))
    setLiveDrafts(current => current?.filter(draft => !removedIds.has(draft.id)) ?? null)
    const failure = results.find((result, index) => !removedIds.has(ids[index]) && result.status === 'rejected')
    if (failure?.status === 'rejected') {
      setDiscardDraftError(failure.reason instanceof Error ? failure.reason.message : 'Unable to discard the selected drafts.')
    }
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

  useEffect(() => {
    if (!isAdmin) {
      liveDraftRefreshMountedRef.current = false
      liveDraftRefreshRequestIdRef.current += 1
      setLiveDrafts(null)
      setGameDraftsOpen(false)
      closeActiveDraft()
      return
    }
    if (!gameDraftsOpen) return
    liveDraftRefreshMountedRef.current = true
    void refreshLiveDrafts()
    const interval = window.setInterval(() => { void refreshLiveDrafts() }, 1000)
    return () => {
      liveDraftRefreshMountedRef.current = false
      liveDraftRefreshRequestIdRef.current += 1
      window.clearInterval(interval)
    }
  }, [isAdmin, gameDraftsOpen, refreshLiveDrafts])

  const openNewDraft = async () => {
    const requestId = ++liveDraftRequestIdRef.current
    setLiveDraftError('')
    try {
      const draft = await createGameDraft(createBlankGameDraft(`draft-${crypto.randomUUID()}`))
      if (requestId !== liveDraftRequestIdRef.current) return
      setActiveDraft(draft)
      await refreshLiveDrafts()
    } catch (error) {
      if (requestId !== liveDraftRequestIdRef.current) return
      setLiveDraftError(error instanceof Error ? error.message : 'Unable to open a new live draft.')
    }
  }

  const openEditDraft = async (game: Game) => {
    const requestId = ++liveDraftRequestIdRef.current
    setLiveDraftError('')
    try {
      const isCustom = customIds.has(game.id)
      const draftGame = isCustom ? game : {
        ...game,
        players: game.players.map((player, index) => ({
          ...player,
          taskFocus: [...getSourceDocumentTaskFocus(game.id, index)],
        })),
      }
      const draft = await createGameDraft(createGameDraftFromGame(
        `draft-${crypto.randomUUID()}`,
        draftGame,
        isCustom ? 'replace' : 'create',
        game.id,
      ))
      if (requestId !== liveDraftRequestIdRef.current) return
      setActiveDraft(draft)
      await refreshLiveDrafts()
    } catch (error) {
      if (requestId !== liveDraftRequestIdRef.current) return
      setLiveDraftError(error instanceof Error ? error.message : 'Unable to open this live draft.')
    }
  }

  const openExistingDraft = async (id: string) => {
    const requestId = ++liveDraftRequestIdRef.current
    setLiveDraftError('')
    try {
      const draft = await fetchGameDraft(id)
      if (requestId !== liveDraftRequestIdRef.current) return
      setActiveDraft(draft)
    } catch (error) {
      if (requestId !== liveDraftRequestIdRef.current) return
      setLiveDraftError(error instanceof Error ? error.message : 'Unable to open this live draft.')
    }
  }

  const editFocusedGame = () => {
    if (!focusedGame) return
    const game = focusedGame
    setFocused(null)
    void openEditDraft(game)
  }

  const deleteFocusedGame = async () => {
    if (!focusedGame) return
    if (!window.confirm(`Delete “${focusedGame.title}”? This cannot be undone.`)) return

    setLiveDraftError('')
    try {
      await onDeleteGame(focusedGame.id)
      closeFocusedGame()
    } catch (error) {
      setLiveDraftError(error instanceof Error ? error.message : 'Unable to delete this game.')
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

  const resetLibraryFilters = (category: string) => {
    setActiveTab(category)
    setShowAllWrestling(false)
    setWrestlingStartGroup(null)
    setSubcategory('all')
    setStartingPosition('all')
    setMountGrip('all')
    setObjectiveVariation('all')
    setSeries('all')
    setLevel('all')
    setType('all')
    setSkillFilter('all')
    setSearch('')
  }
  const clearFilters = () => resetLibraryFilters('all')
  const hasActiveFilters = search.trim() !== '' || activeTab !== 'all' || subcategory !== 'all' || series !== 'all' || level !== 'all' || type !== 'all' || skillFilter !== 'all'
  const showResultsCount = !wrestlingBrowse && (hasActiveFilters || browseBy === 'series')
  const chooseCategory = (category: string) => {
    setActiveTab(category)
    setShowAllWrestling(false)
    setWrestlingStartGroup(null)
    setSubcategory('all')
    setStartingPosition('all')
    setMountGrip('all')
    setObjectiveVariation('all')
  }

  const chooseBrowseBy = (value: 'finder' | 'subcategories' | 'series') => {
    setBrowseBy(value)
    setActiveTab('all')
    setShowAllWrestling(false)
    setWrestlingStartGroup(null)
    setSubcategory('all')
    setStartingPosition('all')
    setMountGrip('all')
    setObjectiveVariation('all')
    setSeries('all')
  }

  const chooseSubcategory = (value: string) => {
    setSubcategory(value)
    if (!wrestlingBrowse) setStartingPosition('all')
    setMountGrip('all')
    setObjectiveVariation('all')
  }

  const chooseWrestlingStart = (value: string) => {
    if (value === wrestlingStartGroup?.label) {
      setStartingPosition('all')
    } else {
      if (!wrestlingStartGroup?.starts.some(start => start === value)) setWrestlingStartGroup(null)
      setStartingPosition(value)
    }
    setObjectiveVariation('all')
    setShowAllWrestling(true)
  }

  const groupedWrestlingStart = wrestlingStartGroup?.starts.length === 1 ? wrestlingStartGroup.starts[0] : wrestlingStartGroup?.label
  const selectedWrestlingStart = startingPosition === 'all' ? groupedWrestlingStart ?? 'all' : startingPosition

  return (<>
    <div className="atlas-page">
      <header className="atlas-hero">
        <span className="atlas-eyebrow">The training game library</span>
        <h1>Find the right problem for today&apos;s round.</h1>
      </header>
      <div className="atlas-toolbar">
        <label className="atlas-search">
          <span>Search games</span>
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Title, rationale, or starting position" />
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
        <button type="button" aria-pressed={browseBy === 'finder'} onClick={() => chooseBrowseBy('finder')}>Position &amp; problem</button>
        <button type="button" aria-pressed={browseBy === 'subcategories'} onClick={() => chooseBrowseBy('subcategories')}>Subcategories</button>
        <button type="button" aria-pressed={browseBy === 'series'} onClick={() => chooseBrowseBy('series')}>Series</button>
      </div>
      {browseBy === 'series' && <label className="atlas-series-picker">
        <span>Choose a series</span>
        <select value={series} onChange={event => setSeries(event.target.value)}>
          <option value="all">All series</option>
          {seriesGroups.map(group => <optgroup key={group.category} label={group.label}>{group.series.map(item => <option key={item.id} value={item.id}>{item.label} ({item.count} games)</option>)}</optgroup>)}
        </select>
        <small>Sequences grouped by topic. Games follow their teaching order.</small>
      </label>}
      {browseBy === 'subcategories' && <div className="atlas-categories">
        <button type="button" aria-pressed={activeTab === 'all'} onClick={() => chooseCategory('all')}>All</button>
        {categoriesPresent.map(([key, meta]) => (
          <button key={key} type="button" aria-pressed={activeTab === key} onClick={() => chooseCategory(key)} style={{ '--atlas-accent': meta.color } as React.CSSProperties}>
            {meta.label}
          </button>
        ))}
      </div>}
      {filtersOpen && (
        <div className="atlas-filter-panel" id="atlas-filter-panel">
          <label>Level <select value={level} onChange={event => setLevel(event.target.value)}>
            <option value="all">Any difficulty</option>
            {Object.entries(LEVEL_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
          </select></label>
          <label>Game type <select value={type} onChange={event => setType(event.target.value)}>
            <option value="all">All game types</option>
            {Object.entries(TYPE_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
          </select></label>
          <label>Skill <select value={skillFilter} onChange={event => setSkillFilter(event.target.value)}>
            <option value="all">All skills</option>
            {SKILL_ORDER.map(skill => <option key={skill} value={skill}>{SKILL_META[skill].label}</option>)}
          </select></label>
          {browseBy === 'subcategories' && !wrestlingBrowse && <label>{usesObjectiveFilters(activeTab) ? 'Game objective' : 'Subcategory'} <select value={subcategory} onChange={event => chooseSubcategory(event.target.value)} disabled={subcategories.length === 0 && uncategorizedCount === 0}>
            <option value="all">{usesObjectiveFilters(activeTab) ? 'All objectives' : 'All subcategories'}</option>
            {subcategories.map(value => <option key={value} value={value}>{value}</option>)}
            {uncategorizedCount > 0 && <option value={UNCATEGORIZED_SUBCATEGORY}>Other games</option>}
          </select></label>}
        </div>
      )}
      <div className="atlas-active-filters">
        {series !== 'all' && <button type="button" aria-label="Clear selected series" onClick={() => setSeries('all')}>Series: {seriesGroups.flatMap(group => group.series).find(item => item.id === series)?.label} <span aria-hidden="true">×</span></button>}
        {search !== '' && <button type="button" aria-label={`Clear search: ${search}`} onClick={() => setSearch('')}>Search: “{search}” <span aria-hidden="true">×</span></button>}
        {activeTab !== 'all' && <button type="button" aria-label={`Clear category: ${categoryMeta[activeTab]?.label}`} onClick={() => chooseCategory('all')}>{categoryMeta[activeTab]?.label} <span aria-hidden="true">×</span></button>}
        {!wrestlingBrowse && subcategory !== 'all' && <button type="button" aria-label={`Clear subcategory: ${subcategory === UNCATEGORIZED_SUBCATEGORY ? 'Other games' : subcategory}`} onClick={() => chooseSubcategory('all')}>{subcategory === UNCATEGORIZED_SUBCATEGORY ? 'Other games' : subcategory} <span aria-hidden="true">×</span></button>}
        {level !== 'all' && <button type="button" aria-label={`Clear level: ${LEVEL_META[level]?.label}`} onClick={() => setLevel('all')}>{LEVEL_META[level]?.label} <span aria-hidden="true">×</span></button>}
        {type !== 'all' && <button type="button" aria-label={`Clear game type: ${TYPE_META[type]?.label}`} onClick={() => setType('all')}>{TYPE_META[type]?.label} <span aria-hidden="true">×</span></button>}
        {skillFilter !== 'all' && <button type="button" aria-label={`Clear skill: ${SKILL_META[skillFilter as Skill]?.label}`} onClick={() => setSkillFilter('all')}>{SKILL_META[skillFilter as Skill]?.label} <span aria-hidden="true">×</span></button>}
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
            <button type="button" className="wrestling-start-card" aria-pressed={startingPosition === 'all'} onClick={() => chooseWrestlingStart(CLINCH_AND_TIES)}>All clinch and ties games</button>
            {wrestlingStartGroup.starts.map(start => (
              <button key={start} type="button" className="wrestling-start-card" aria-pressed={startingPosition === start} onClick={() => chooseWrestlingStart(start)}>
                {start}
              </button>
            ))}
          </div>
        </>}
        <div className="wrestling-primary-filters">
          {!wrestlingEntry && <PositionFilter category={activeTab} games={hideArchivedWrestlingDuplicates(matchingGames, search)} value={selectedWrestlingStart} onChange={chooseWrestlingStart} startGroupLabel={wrestlingStartGroup?.starts.length === 1 ? undefined : wrestlingStartGroup?.label} showCounts={false} />}
          <WrestlingObjectivePicker objectives={subcategories} hasOtherGames={uncategorizedCount > 0} value={subcategory} onChange={chooseSubcategory} />
          {!wrestlingEntry && <ObjectiveVariation games={hideArchivedWrestlingDuplicates(gamesMatchingStartGroup, search)} objective={subcategory} start={startingPosition} value={objectiveVariation} onChange={setObjectiveVariation} />}
        </div>
        {wrestlingEntry && <button type="button" className="btn btn-secondary" onClick={() => setShowAllWrestling(true)}>Browse all wrestling games</button>}
      </section>}
      {!wrestlingBrowse && browseBy === 'subcategories' && activeTab !== 'all' && (subcategories.length > 0 || uncategorizedCount > 0) && <section className="atlas-subcategory-picker" aria-label={`${categoryMeta[activeTab]?.label} subcategories`}>
        <div className="atlas-subcategory-options">
          <button type="button" aria-pressed={subcategory === 'all'} onClick={() => chooseSubcategory('all')}>All</button>
          {subcategories.map(value => <button key={value} type="button" aria-pressed={subcategory === value} onClick={() => chooseSubcategory(value)}>{value}</button>)}
          {uncategorizedCount > 0 && <button type="button" aria-pressed={subcategory === UNCATEGORIZED_SUBCATEGORY} onClick={() => chooseSubcategory(UNCATEGORIZED_SUBCATEGORY)}>{activeTab === LEG_LOCKS ? 'Unorganized' : 'Other games'}</button>}
        </div>
        {usesObjectiveFilters(activeTab) && <>
          <PositionFilter category={activeTab} games={matchingGames} value={startingPosition} onChange={value => { setStartingPosition(value); setObjectiveVariation('all'); setMountGrip('all') }} />
          {activeTab === 'pinning' && startingPosition === MOUNT_START && <PositionFilter category={activeTab} games={matchingGames.filter(game => matchesGameStart(game, MOUNT_START))} value={mountGrip} onChange={value => { setMountGrip(value); setObjectiveVariation('all') }} mountGrip />}
          <ObjectiveVariation games={gamesMatchingGrip} objective={subcategory} start={startingPosition} value={objectiveVariation} onChange={setObjectiveVariation} legLocks={activeTab === LEG_LOCKS} />
        </>}
      </section>}
      {browseBy === 'finder' && finderIndex && (
        <GameFinder
          index={finderIndex}
          matchingIds={finderMatchingIds}
          searching={search.trim() !== ''}
          usageCounts={gameUsageCounts}
          onOpen={(game, context, trigger) => openFocusedGame(game.id, trigger, context.family)}
        />
      )}
      {browseBy !== 'finder' && !wrestlingEntry && <>
        <div className="atlas-results-head">
          <div className="atlas-results-copy">
            <strong>{wrestlingBrowse ? (startingPosition === 'all' ? wrestlingStartGroup?.label ?? 'Wrestling games' : startingPosition) : browseBy === 'series' ? 'Browse series in teaching order' : 'Browse the library'}</strong>
            {showResultsCount && <span>{sortedGames.length} matching {sortedGames.length === 1 ? 'game' : 'games'}</span>}
          </div>
          {browseBy === 'subcategories' && <label className="atlas-sort">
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
          {focusedFamily && focusedLadder && focusedLadder.total > 1 && (
            <nav className="finder-dialog-ladder" aria-label="Versions of this game">
              <span><strong>{focusedFamily.title}</strong> · {hasDefaultGame(focusedFamily) ? 'version' : 'game'} {focusedLadder.index + 1} of {focusedLadder.total}, beginner first</span>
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

// ============ BUILDER ============
function SortableTechniqueSlot({ slot, index, onChange, onRemove, onFocus, onBlur }: { slot: SessionGame; index: number; onChange: (field: 'title' | 'text' | 'duration', value: string | number) => void; onRemove: () => void; onFocus: () => void; onBlur: () => void }) {
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } = useSortable({ id: slot.gameId })
  return <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`session-slot technique-slot${isDragging ? ' is-dragging' : ''}`}>
    <button ref={setActivatorNodeRef} type="button" className="session-slot-drag-handle" aria-label={`Drag technique block ${index + 1} to reorder`} title="Drag to reorder" {...attributes} {...listeners}><span className="session-slot-drag-dots" aria-hidden="true"><span /><span /><span /><span /><span /><span /></span></button>
    <div className="session-slot-num">{index + 1}</div>
    <div className="technique-slot-fields"><span className="session-slot-cat">Technique / instruction</span>
      <label>Title<input value={slot.title ?? ''} onFocus={onFocus} onBlur={onBlur} onChange={e => onChange('title', e.target.value)} placeholder="e.g. Armbar from guard" /></label>
      <label>Instructions<textarea value={slot.text ?? ''} onFocus={onFocus} onBlur={onBlur} onChange={e => onChange('text', e.target.value)} placeholder="Describe what you will teach" rows={4} /></label>
    </div>
    <label className="session-slot-duration"><input aria-label="Technique duration in minutes" type="number" min={0} value={slot.duration} onFocus={onFocus} onBlur={onBlur} onChange={e => onChange('duration', Math.max(0, parseInt(e.target.value) || 0))} /><span>min</span></label>
    <button type="button" className="session-slot-remove" aria-label="Remove technique block" onClick={onRemove}>✕</button>
  </div>
}

function SortableSessionSlot({ slot, index, game, categoryMeta, onOpen, onAdjust, onDurationChange, onRemove }: { slot: SessionGame; index: number; game: Game; categoryMeta: CategoryMetaMap; onOpen: () => void; onAdjust: () => void; onDurationChange: (duration: number) => void; onRemove: () => void }) {
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } = useSortable({ id: slot.gameId })

  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`session-slot${isDragging ? ' is-dragging' : ''}`}>
      <button ref={setActivatorNodeRef} type="button" className="session-slot-drag-handle" aria-label={`Drag ${game.title} to reorder`} title="Drag to reorder" {...attributes} {...listeners}>
        <span className="session-slot-drag-dots" aria-hidden="true"><span /><span /><span /><span /><span /><span /></span>
      </button>
      <div className="session-slot-num">{index + 1}</div>
      <div className="session-slot-info">
        <button type="button" className="session-slot-title" onClick={onOpen}>{game.title}</button>
        <div className="session-slot-cat">{categoryMeta[game.category]?.label}{slot.variation && <span className="session-variation-badge">Adjusted</span>}</div>
      </div>
      <button type="button" className="session-slot-view" onClick={onOpen} aria-label={`View details for ${game.title}`}>View game</button>
      <button type="button" className="session-slot-view" onClick={onAdjust} aria-label={`Adjust ${game.title} for this session`}>Adjust game</button>
      <div className="session-slot-duration">
        <input type="number" value={slot.duration} onChange={event => onDurationChange(parseInt(event.target.value) || 0)} min={1} max={30} /><span style={{ fontSize: 12, color: 'var(--text-muted)' }}>min</span>
      </div>
      <button type="button" className="session-slot-remove" aria-label={`Remove ${game.title}`} onClick={onRemove}>✕</button>
    </div>
  )
}

function BuilderPage({ draft, games, sessions, categoryMeta, isAdmin, onPublished, onDiscarded, onClose, onRefreshGames, onRefreshSessions, onSelect, onGamePublished, onOpenClassSetupGuide, registerExitGuard, onDraftSaved }: { draft: SessionDraft; games: Game[]; sessions: SessionPlan[]; categoryMeta: CategoryMetaMap; isAdmin: boolean; onPublished: (session: SessionPlan) => void; onDiscarded: () => void; onClose: () => void; onRefreshGames: () => Promise<void>; onRefreshSessions: () => Promise<void>; onSelect: (g: Game, context?: SessionGameContext) => void; onGamePublished: () => void; onOpenClassSetupGuide: () => void; registerExitGuard: RegisterDraftExitGuard; onDraftSaved: (draft: SessionDraft) => void }) {
  const liveDraft = useLiveSessionDraft(draft, onPublished)
  const latestLiveDraft = useRef(liveDraft)
  latestLiveDraft.current = liveDraft
  useEffect(() => registerExitGuard(async () => {
    const current = latestLiveDraft.current
    if (current.terminalState) return true
    if (!await current.close()) return false
    onDraftSaved(current.getDraft())
    return true
  }), [registerExitGuard, onDraftSaved])
  const { session } = liveDraft.draft
  const { title, date, focus, notes, games: slots } = session
  const levelB = session.level
  const terminalHandledRef = useRef(false)
  const slotsRef = useRef(slots)
  const [sidebarSearch, setSidebarSearch] = useState('')
  const [sidebarBrowseBy, setSidebarBrowseBy] = useState<'categories' | 'series'>('categories')
  const [sidebarSeries, setSidebarSeries] = useState('all')
  const [sidebarCategory, setSidebarCategory] = useState('all')
  const [sidebarSubcategory, setSidebarSubcategory] = useState('all')
  const [sidebarStartingPosition, setSidebarStartingPosition] = useState('all')
  const [sidebarObjectiveVariation, setSidebarObjectiveVariation] = useState('all')
  const [sidebarMountGrip, setSidebarMountGrip] = useState('all')
  const [sidebarLevel, setSidebarLevel] = useState('all')
  const [sidebarType, setSidebarType] = useState('all')
  const [sidebarPageCount, setSidebarPageCount] = useState(1)
  useEffect(() => { setSidebarPageCount(1) }, [sidebarSearch, sidebarBrowseBy, sidebarCategory, sidebarSubcategory, sidebarStartingPosition, sidebarObjectiveVariation, sidebarLevel, sidebarType])
  const [automaticToolsOpen, setAutomaticToolsOpen] = useState(false)
  const [hoveredGame, setHoveredGame] = useState<Game | null>(null)
  const [hoverPos, setHoverPos] = useState({ x: 0, y: 0 })
  const [isSavingSession, setIsSavingSession] = useState(false)
  const [saveSessionError, setSaveSessionError] = useState('')
  const [activeDraft, setActiveDraft] = useState<GameDraft | null>(null)
  const [draftError, setDraftError] = useState('')
  const [gameUpdateMessage, setGameUpdateMessage] = useState('')
  const [adjustingGame, setAdjustingGame] = useState<{ sourceId: string; game: Game; source: Game | undefined } | null>(null)
  const gameDraftSourceRef = useRef<string | null>(null)
  const gameById = useMemo(() => new Map(games.map(game => [game.id, game])), [games])
  const categoryLabels = useMemo(() => Object.fromEntries(Object.entries(categoryMeta).map(([key, meta]) => [key, meta.label])), [categoryMeta])
  const gameUsageCounts = useMemo(() => countGameUsage(sessions), [sessions])

  const totalDuration = slots.reduce((s, g) => s + g.duration, 0)

  useEffect(() => {
    if (!liveDraft.terminalState || terminalHandledRef.current) return
    terminalHandledRef.current = true
    onDiscarded()
  }, [liveDraft.terminalState, onDiscarded])

  useEffect(() => { slotsRef.current = slots }, [slots])

  const updateSlots = (next: SessionGame[] | ((current: SessionGame[]) => SessionGame[])) => {
    const value = typeof next === 'function' ? next(slotsRef.current) : next
    slotsRef.current = value
    liveDraft.update({ path: 'games', value })
  }

  const saveVariation = (sourceId: string, variation: Game) => {
    updateSlots(current => current.map(slot => slot.gameId === sourceId ? { ...slot, variation } : slot))
  }
  const updateVariationGame = async (source: Game | undefined, variation: Game) => {
    if (!isAdmin) throw new Error('Only admins can update library games.')
    if (!source) throw new Error('The original library game is no longer available.')
    saveVariation(source.id, variation)
    if (!await liveDraft.close()) throw new Error('The session changes could not be saved. The library has not been updated; try again when sync is restored.')
    await updateSharedGameFromSession(source, variation)
    setGameUpdateMessage('Session draft saved and library game updated. Publish the session when your plan is ready.')
    setAdjustingGame(null)
    setDraftError('')
    // Reload preserved session snapshots before showing the updated catalogue.
    await onRefreshSessions()
    await onRefreshGames()
  }
  const createVariationGame = async (sourceId: string, variation: Game) => {
    if (!isAdmin) throw new Error('Only admins can create library games.')
    saveVariation(sourceId, variation)
    // Save the session before handing off to the separate live library draft.
    if (!await liveDraft.close()) throw new Error('Save the session draft before creating a library game. Try again when sync is restored.')
    const newDraft = await createGameDraft(createGameDraftFromGame(
      `draft-${crypto.randomUUID()}`,
      createLibraryGameFromVariation(variation),
      'create', null,
    ))
    gameDraftSourceRef.current = sourceId
    setAdjustingGame(null)
    setActiveDraft(newDraft)
  }

  const addGame = (game: Game) => {
    updateSlots(current => current.some(slot => slot.gameId === game.id) ? current : [...current, { gameId: game.id, duration: 6 }])
  }
  const addTechnique = () => updateSlots(current => [...current, { gameId: `technique-${crypto.randomUUID()}`, kind: 'technique', title: '', text: '', duration: 5 }])
  const openNewGameDraft = async () => {
    setDraftError('')
    gameDraftSourceRef.current = null
    try {
      setActiveDraft(await createGameDraft(createBlankGameDraft(`draft-${crypto.randomUUID()}`)))
    } catch (error) {
      setDraftError(error instanceof Error ? error.message : 'Unable to open a new game draft.')
    }
  }
  const handleDraftTerminal = async (state: 'published' | 'discarded', game: Game | null) => {
    const sourceId = gameDraftSourceRef.current
    gameDraftSourceRef.current = null
    setActiveDraft(null)
    if (state !== 'published' || !game) return
    try {
      await onRefreshGames()
      if (sourceId) {
        updateSlots(current => replaceSessionVariationWithGame(current, sourceId, game))
        return
      }
      updateSlots(current => current.some(slot => slot.gameId === game.id) ? current : [...current, { gameId: game.id, duration: 6 }])
      onGamePublished()
    } catch (error) {
      setDraftError(error instanceof Error ? error.message : 'The game was published, but the class builder could not refresh yet.')
    }
  }
  const removeSlot = (idx: number) => updateSlots(current => current.filter((_, i) => i !== idx))
  const updateSlot = (idx: number, field: keyof SessionGame, value: SessionGame[keyof SessionGame]) => updateSlots(current => current.map((slot, i) => i === idx ? { ...slot, [field]: value } : slot))
  const dragSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const reorderSlot = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    updateSlots(current => {
      const fromIndex = current.findIndex(slot => slot.gameId === active.id)
      const toIndex = current.findIndex(slot => slot.gameId === over.id)
      return reorderSessionGames(current, fromIndex, toIndex)
    })
  }

  const saveSession = async () => {
    if (slots.length === 0) return
    if (!title.trim()) {
      setSaveSessionError('Add a session title before publishing.')
      return
    }
    const parsedDate = new Date(`${date}T00:00:00Z`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
      setSaveSessionError('Choose a valid session date before publishing.')
      return
    }
    setIsSavingSession(true)
    setSaveSessionError('')
    try {
      const published = await liveDraft.publish()
      if (!published) setSaveSessionError(liveDraft.error?.message || 'Unable to publish the shared session.')
    } catch (error) {
      setSaveSessionError(readableSessionError(error))
    } finally {
      setIsSavingSession(false)
    }
  }

  const builderCategories = useMemo(() => {
    const presentCategories = new Set(games.map(game => game.category))
    return Object.entries(categoryMeta).filter(([key]) => presentCategories.has(key))
  }, [games, categoryMeta])

  const builderSeries = useMemo(() => groupGameSeries(games, categoryLabels), [games, categoryLabels])

  const sidebarSubcategories = useMemo(() => sortBrowseObjectives(
    games
      .filter(game => sidebarCategory === 'all' || game.category === sidebarCategory)
      .flatMap(game => getBrowseObjectives(game, sidebarCategory)),
    sidebarCategory,
  ), [games, sidebarCategory])
  const sidebarUncategorizedCount = useMemo(() => games.filter(game =>
    (sidebarCategory === 'all' || game.category === sidebarCategory) &&
      getBrowseObjectives(game, sidebarCategory).length === 0,
  ).length, [games, sidebarCategory])
  const chooseSidebarSubcategory = (value: string, keepStartingPosition = false) => {
    setSidebarSubcategory(value)
    if (!keepStartingPosition) setSidebarStartingPosition('all')
    setSidebarMountGrip('all')
    setSidebarObjectiveVariation('all')
  }
  const chooseSidebarCategory = (value: string) => {
    setSidebarCategory(value)
    chooseSidebarSubcategory('all')
  }
  const matchingSidebarGames = useMemo(() => games.filter(g => {
    if (sidebarBrowseBy === 'series') {
      if (!g.progression || (sidebarSeries !== 'all' && g.progression.chain !== sidebarSeries)) return false
    } else {
      if (sidebarCategory !== 'all' && g.category !== sidebarCategory) return false
      const labels = getBrowseObjectives(g, sidebarCategory)
      if (sidebarSubcategory === UNCATEGORIZED_SUBCATEGORY && labels.length > 0) return false
      if (sidebarSubcategory !== 'all' && sidebarSubcategory !== UNCATEGORIZED_SUBCATEGORY && !labels.includes(sidebarSubcategory)) return false
    }
    if (sidebarLevel !== 'all' && g.level !== sidebarLevel) return false
    if (sidebarType !== 'all' && g.type !== sidebarType) return false
    if (!gameMatchesSearch(g, sidebarSearch, categoryLabels[g.category])) return false
    return true
  }), [games, sidebarSearch, sidebarBrowseBy, sidebarSeries, sidebarCategory, sidebarSubcategory, sidebarLevel, sidebarType, categoryLabels])
  const sidebarGamesMatchingGrip = useMemo(() => sidebarMountGrip === 'all'
    ? matchingSidebarGames
    : matchingSidebarGames.filter(game => getMountGrip(game) === sidebarMountGrip), [matchingSidebarGames, sidebarMountGrip])
  const filteredSidebar = useMemo(() => sidebarBrowseBy === 'categories' && usesObjectiveFilters(sidebarCategory)
    ? sidebarGamesMatchingGrip.filter(game => matchesObjectiveFilters(game, sidebarStartingPosition, sidebarSubcategory, sidebarObjectiveVariation))
    : matchingSidebarGames, [sidebarGamesMatchingGrip, matchingSidebarGames, sidebarBrowseBy, sidebarCategory, sidebarStartingPosition, sidebarSubcategory, sidebarObjectiveVariation])
  const sortedSidebarGames = useMemo(() => {
    if (sidebarBrowseBy === 'series') return sortSeriesGames(filteredSidebar)
    return sortGames(hideArchivedWrestlingDuplicates(filteredSidebar, sidebarSearch), 'recommended', categoryLabels, gameUsageCounts)
  }, [filteredSidebar, sidebarBrowseBy, sidebarSearch, categoryLabels, gameUsageCounts])
  const wrestlingBrowse = sidebarBrowseBy === 'categories' && sidebarCategory === 'standing'
  const groupsFirst = !sidebarSearch.trim()
  const sidebarRows = useMemo<ReturnType<typeof groupWrestlingGames>>(() => wrestlingBrowse
    ? groupWrestlingGames(sortedSidebarGames, groupsFirst)
    : sortedSidebarGames.map(game => ({ game })), [wrestlingBrowse, sortedSidebarGames, groupsFirst])
  const sidebarVisibleCount = wrestlingBrowse ? sidebarPageCount * WRESTLING_PAGE_SIZE : sidebarRows.length

  // Multi-suggestion engine: progression + balance + skill match + role flip
  const suggestions = useMemo(() => {
    if (slots.length === 0) return []
    return getSuggestions(slots.map(s => s.gameId), games)
  }, [games, slots])

  // --- Smart Session Generator ---
  const [genDuration, setGenDuration] = useState(60)
  const [genLevel, setGenLevel] = useState('beginner')
  const [genFocus, setGenFocus] = useState('guard-passing')
  const [genResult, setGenResult] = useState<(GeneratedSession & { options: { level: string; focus: string } }) | null>(null)

  const runGenerator = () => {
    const seed = Date.now()
    const result = generateSession(games, { duration: genDuration, level: genLevel, focus: genFocus, seed })
    setGenResult({ ...result, options: { level: genLevel, focus: genFocus } })
  }

  const useGeneratedSession = () => {
    if (!genResult) return
    const newSlots = genResult.games.map(g => ({ gameId: g.gameId, duration: g.duration }))
    updateSlots(newSlots)
    liveDraft.update({ path: 'level', value: genResult.options.level })
    liveDraft.update({ path: 'focus', value: categoryMeta[genResult.options.focus]?.label || genResult.options.focus })
    setGenResult(null)
  }

  const swapGenGame = (index: number) => {
    if (!genResult) return
    const slot = genResult.games[index]
    const cat = games.find(g => g.id === slot.gameId)?.category
    // Find an alternative game from same category, not already used
    const usedIds = new Set(genResult.games.map((g, i) => i !== index ? g.gameId : ''))
    const alt = games.filter(g => g.category === cat && !usedIds.has(g.id) && g.id !== slot.gameId)
    if (alt.length === 0) return
    // Pick a random alternative (deterministic by sorting first)
    const sorted = alt.sort((a, b) => a.id.localeCompare(b.id))
    const replacement = sorted[Math.floor(Math.random() * Math.min(sorted.length, 5))]
    const newGames = [...genResult.games]
    newGames[index] = { ...slot, gameId: replacement.id, reason: `Swapped: ${replacement.title} (${replacement.level})` }
    setGenResult({ ...genResult, games: newGames })
  }

  const renderSidebarGame = (game: Game) => {
    const cat = categoryMeta[game.category] || categoryMeta.submissions
    return (
      <div key={game.id} className="builder-game-item" style={{ '--cat-color': cat.color } as React.CSSProperties} data-game-id={game.id}>
        <button type="button" className="builder-game-item-info" onClick={() => onSelect(game)}>
          <span className="builder-game-title">{game.title}</span>
          <span className="builder-game-meta">
            <span className={`mini-badge mini-level-${game.level}`}>{LEVEL_META[game.level]?.label ?? game.level}</span>
            {game.tags.includes('source-review') && <span className="mini-badge mini-level-intermediate">Source needs review</span>}
            {!wrestlingBrowse && (sidebarBrowseBy === 'categories'
              ? getBrowseObjectives(game, game.category === 'pinning' ? 'pinning' : 'all').map(value => <span key={value} className="mini-badge mini-subcategory">{value}</span>)
              : game.progression && <span className="mini-badge mini-prog">{game.progression.chainLabel} · {game.progression.step}/{game.progression.totalSteps}</span>)}
          </span>
          {wrestlingBrowse && <span className="wrestling-builder-rule">{wrestlingRuleSummary(game)}</span>}
        </button>
        <div className="builder-item-actions">
          <button type="button" className="builder-peek-btn" aria-label={`Preview ${game.title}`}
            onClick={() => onSelect(game)}
            onMouseEnter={event => { setHoveredGame(game); setHoverPos({ x: event.clientX, y: event.clientY }) }}
            onMouseLeave={() => setHoveredGame(null)}>👁</button>
          <button type="button" className="builder-add-btn" aria-label={`Add ${game.title}`} onClick={() => addGame(game)}>+ Add</button>
        </div>
      </div>
    )
  }

  const sidebarDifficultyFilters = <div className="builder-filters">
    <select aria-label="Difficulty" className="builder-select" value={sidebarLevel} onChange={e => setSidebarLevel(e.target.value)}>
      <option value="all">Any difficulty</option>
      {Object.entries(LEVEL_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
    </select>
    <select aria-label="Game type" className="builder-select" value={sidebarType} onChange={e => setSidebarType(e.target.value)}>
      <option value="all">All types</option>
      <option value="continuous">Continuous</option>
      <option value="terminal">Terminal</option>
      <option value="mixed">Mixed</option>
    </select>
  </div>

  return (
    <div className="builder-layout">
      <div className="builder-main" inert={Boolean(activeDraft) || Boolean(adjustingGame) || isSavingSession}>
        <div className="card session-header-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'start' }}>
            <div><p className="sessions-eyebrow">Live session draft</p><h2 style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>Class Builder</h2><p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 4 }}>{liveDraft.status === 'saving' ? 'Saving changes…' : liveDraft.status === 'error' ? 'Sync needs attention' : 'All changes saved'}</p></div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => { void liveDraft.close().then(saved => { if (saved) onClose() }) }}>Back to drafts</button>
              <button type="button" className="btn btn-secondary" onClick={() => { if (window.confirm('Discard this live session draft?')) void liveDraft.discard().then(discarded => { if (discarded) onDiscarded() }) }}>Discard</button>
            </div>
          </div>
          {liveDraft.error && <p className="builder-session-error" role="alert">{liveDraft.error.message}</p>}
          <div className="session-form">
            <div className="session-form-field"><label>Title</label><input value={title} onFocus={() => liveDraft.beginField('title')} onBlur={() => liveDraft.endField('title')} onChange={e => liveDraft.update({ path: 'title', value: e.target.value })} placeholder="e.g. Guard passing fundamentals" /></div>
            <div className="session-form-field"><label htmlFor="session-date">Date</label><input id="session-date" type="date" required value={date.slice(0, 10)} onFocus={() => liveDraft.beginField('date')} onBlur={() => liveDraft.endField('date')} onChange={e => liveDraft.update({ path: 'date', value: e.target.value })} /></div>
            <div className="session-form-field"><label>Level</label><select value={levelB} onFocus={() => liveDraft.beginField('level')} onBlur={() => liveDraft.endField('level')} onChange={e => liveDraft.update({ path: 'level', value: e.target.value })}>
              {Object.entries(LEVEL_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
            </select></div>
            <div className="session-form-field"><label>Focus</label><input value={focus} onFocus={() => liveDraft.beginField('focus')} onBlur={() => liveDraft.endField('focus')} onChange={e => liveDraft.update({ path: 'focus', value: e.target.value })} placeholder="e.g. Guard passing" /></div>
            <div className="session-form-field"><label>Total</label><input value={`${totalDuration} min`} readOnly style={{ color: 'var(--accent)', fontWeight: 600 }} /></div>
            <div className="session-form-field session-form-field-full"><label>Notes</label><textarea value={notes} onFocus={() => liveDraft.beginField('notes')} onBlur={() => liveDraft.endField('notes')} onChange={e => liveDraft.update({ path: 'notes', value: e.target.value })} placeholder="e.g. Pair by size; change partners between games" /></div>
          </div>
        </div>
        <section className="builder-setup-guide" aria-labelledby="builder-setup-guide-title">
          <div>
            <p className="sessions-eyebrow">Need help planning?</p>
            <h3 id="builder-setup-guide-title">Set up a class around a clear problem.</h3>
            <p>Choose a starting condition, give each player a goal, then order a few games that let the class revisit the problem with increasing freedom.</p>
          </div>
          <a href="#coaching/session-structure" onClick={event => { event.preventDefault(); onOpenClassSetupGuide() }}>Read the Session Plan guide <span aria-hidden="true">→</span></a>
        </section>
        <button type="button" className="builder-automatic-tools-toggle" aria-expanded={automaticToolsOpen} aria-controls="builder-session-generator builder-game-suggestions" onClick={() => setAutomaticToolsOpen(open => !open)}>
          <span><strong>Automatic planning tools</strong><small>Session generator and game suggestions</small></span>
          <b aria-hidden="true">{automaticToolsOpen ? '−' : '+'}</b>
        </button>
        {automaticToolsOpen && <div className="generator-panel" id="builder-session-generator">
          <div className="generator-header">
            <span className="generator-header-icon">✨</span>
            <span className="generator-header-title">Smart Session Generator</span>
          </div>
          <div className="generator-form">
            <div className="gen-field">
              <label>Duration (min)</label>
              <input type="number" value={genDuration} onChange={e => setGenDuration(parseInt(e.target.value) || 60)} min={30} max={120} step={5} />
            </div>
            <div className="gen-field">
              <label>Level</label>
              <select value={genLevel} onChange={e => setGenLevel(e.target.value)}>
                {Object.entries(LEVEL_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
              </select>
            </div>
            <div className="gen-field">
              <label>Focus</label>
              <select value={genFocus} onChange={e => setGenFocus(e.target.value)}>
                <option value="balanced">⚖️ Balanced (standing + guard + pinning)</option>
                {builderCategories.map(([k, v]) => (
                  <option key={k} value={k}>{v.emoji} {v.label}</option>
                ))}
              </select>
            </div>
          </div>
          <button className="btn btn-primary" onClick={runGenerator} style={{ width: '100%', marginTop: 12, justifyContent: 'center', padding: '10px 16px' }}>
            Generate Session
          </button>
          {genResult && (
            <div className="gen-result">
              <div className="gen-result-header">
                <div>
                  <span style={{ fontSize: 14, fontWeight: 700 }}>Generated Session</span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 8 }}>{genResult.totalDuration} min · {genResult.games.length} games</span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-secondary" onClick={runGenerator} style={{ fontSize: 12, padding: '5px 12px' }}>↻ Regenerate</button>
                  <button className="btn btn-primary" onClick={useGeneratedSession} style={{ fontSize: 12, padding: '5px 12px' }}>Use This →</button>
                </div>
              </div>
              {(['warmup', 'standing', 'guard-passing', 'pinning', 'focus'] as const).map(phase => {
                const phaseGames = genResult.games.map((g, i) => ({ ...g, _idx: i })).filter(g => g.phase === phase)
                if (phaseGames.length === 0) return null
                const phaseColors: Record<string, string> = { warmup: '#3b82f6', standing: '#f59e0b', 'guard-passing': 'var(--accent)', pinning: '#a855f7', focus: 'var(--accent)' }
                const phaseNames: Record<string, string> = { warmup: '🔵 Warm-up', standing: '🟡 Standing', 'guard-passing': '🟢 Guard Passing', pinning: '🟣 Pinning', focus: categoryMeta[genResult.options.focus]?.label ?? genResult.options.focus }
                return (
                  <div key={phase} className="gen-phase" style={{ borderLeftColor: phaseColors[phase] }}>
                    <div className="gen-phase-label" style={{ color: phaseColors[phase] }}>{phaseNames[phase]}</div>
                    {phaseGames.map(g => {
                      const game = games.find(gg => gg.id === g.gameId)
                      const cat = game ? categoryMeta[game.category] : null
                      return (
                        <div key={g._idx}>
                          <div className="gen-game-row">
                            <span style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{g.duration}m</span>
                            {cat && <span style={{ fontSize: 13 }}>{cat.emoji}</span>}
                            <span className="gen-game-title" style={{ fontSize: 13, fontWeight: 500, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{game?.title || g.gameId}</span>
                            <button className="gen-swap-btn" onClick={() => swapGenGame(g._idx)}>↔ Swap</button>
                          </div>
                          <div className="gen-game-reason">{g.reason}</div>
                        </div>
                      )
                    })}
                  </div>
                )
              })}
              {genResult.warnings.length > 0 && (
                <div className="gen-warnings">
                  {genResult.warnings.map((w, i) => <div key={i}>⚠️ {w}</div>)}
                </div>
              )}
            </div>
          )}
          {!genResult && (
            <div className="gen-empty planning-placeholder"><h3>No generated plan yet</h3><p>Choose a duration, level and focus, then select Generate Session. Review the suggested games before adding them to your session.</p></div>
          )}
        </div>}
        <DndContext sensors={dragSensors} collisionDetection={closestCenter} onDragEnd={reorderSlot}>
          <SortableContext items={slots.map(slot => slot.gameId)} strategy={verticalListSortingStrategy}>
            <div className="session-slots" aria-label="Session content order">
              <div className="session-slots-heading">
                <div><p className="sessions-eyebrow">Class content</p><h3>Session flow</h3></div>
                <span>{slots.length} {slots.length === 1 ? 'block' : 'blocks'} · {totalDuration} min</span>
              </div>
              <button type="button" className="btn btn-secondary technique-add" onClick={addTechnique}>Add technique / text block</button>
              {slots.length === 0 ? (
                <div className="planning-placeholder"><h3>No games selected</h3><p>Choose games in Add Games below to build your class. Each game’s duration and order can be adjusted afterward.</p><a className="btn btn-secondary" href="#builder-add-games">Browse games</a></div>
              ) : slots.map((slot, idx) => {
                if (slot.kind === 'technique') return <SortableTechniqueSlot key={slot.gameId} slot={slot} index={idx} onChange={(field, value) => updateSlot(idx, field, value)} onRemove={() => removeSlot(idx)} onFocus={() => liveDraft.beginField('games')} onBlur={() => liveDraft.endField('games')} />
                const game = resolveSessionGame(slot, gameById)
                if (!game) return <div className="session-slot" key={slot.gameId}><span>This game is currently unavailable. Your slot is retained ({slot.duration} min).</span><button type="button" className="btn btn-secondary" onClick={() => removeSlot(idx)}>Remove unavailable game</button></div>
                return <SortableSessionSlot key={slot.gameId} slot={slot} index={idx} game={game} categoryMeta={categoryMeta} onOpen={() => onSelect(game, { games: slots.map(slot => resolveSessionGame(slot, gameById)), index: idx })} onAdjust={() => setAdjustingGame({ sourceId: slot.gameId, source: gameById.get(slot.gameId), game: slot.variation ? structuredClone(slot.variation) : createSessionGameVariation(game) })} onDurationChange={duration => updateSlot(idx, 'duration', duration)} onRemove={() => removeSlot(idx)} />
              })}
            </div>
          </SortableContext>
        </DndContext>
        {slots.length > 0 && (<div className="session-summary">
          <div className="summary-row"><span>Games</span><span>{slots.filter(s => s.kind !== 'technique').length}</span></div>
          <div className="summary-row"><span>Technique blocks</span><span>{slots.filter(s => s.kind === 'technique').length}</span></div>
          <div className="summary-row"><span>Duration</span><span>{totalDuration} min</span></div>
          <div className="summary-row"><span>Categories</span><span>{new Set(slots.map(s => resolveSessionGame(s, gameById)?.category).filter(Boolean)).size}</span></div>
        </div>)}
        {automaticToolsOpen && suggestions.length > 0 && (
          <div className="suggest-panel" id="builder-game-suggestions">
            <div className="suggest-header">
              <span style={{ fontSize: 16 }}>💡</span>
              <span style={{ fontSize: 14, fontWeight: 700 }}>Suggested Games</span>
            </div>
            <div className="suggest-list">
              {suggestions.map(s => {
                const game = games.find(g => g.id === s.gameId)
                if (!game) return null
                const cat = categoryMeta[game.category] || categoryMeta['submissions']
                const typeMeta: Record<string, { label: string; color: string }> = {
                  progression: { label: '🔗', color: 'var(--accent)' },
                  balance: { label: '⚖️', color: '#3b82f6' },
                  skill: { label: '🎯', color: '#a855f7' },
                  'role-flip': { label: '🔄', color: '#f59e0b' },
                }
                const tm = typeMeta[s.type]
                return (
                  <div key={s.gameId} className="suggest-card">
                    <span className="suggest-type-badge" style={{ '--badge-color': tm.color } as React.CSSProperties}>{tm.label}</span>
                    <div className="suggest-info">
                      <div className="suggest-title">{cat.emoji} {game.title}</div>
                      <div className="suggest-reason">{s.reason}</div>
                    </div>
                    <button className="suggest-add-btn" onClick={() => addGame(game)}>+ Add</button>
                  </div>
                )
              })}
            </div>
          </div>
        )}
        {slots.length > 0 && <button className="btn btn-primary builder-publish-session" onClick={() => { void saveSession() }} disabled={isSavingSession} style={{ width: '100%', justifyContent: 'center', marginTop: 16, padding: '12px 20px' }}>{isSavingSession ? 'Publishing shared session…' : `Publish session — ${slots.length} blocks, ${totalDuration} min`}</button>}
        {saveSessionError && <p className="builder-session-error" role="alert">{saveSessionError}</p>}
        {gameUpdateMessage && <p className="gf-help" role="status">{gameUpdateMessage}</p>}
      </div>
      <aside className="builder-sidebar" id="builder-add-games" inert={Boolean(activeDraft) || Boolean(adjustingGame) || isSavingSession}>
        <div className="builder-sidebar-heading">
          <h3>Add Games</h3>
          {isAdmin && <button type="button" className="btn btn-secondary builder-create-game" onClick={() => void openNewGameDraft()}>Create game</button>}
        </div>
        {draftError && <p className="builder-draft-error" role="alert">{draftError}</p>}
        <input className="search-input" style={{ marginBottom: 8 }} placeholder="Title, rationale, or starting position…" value={sidebarSearch} onChange={e => setSidebarSearch(e.target.value)} />
        <div className="builder-browse-by" role="group" aria-label="Browse games by">
          <button type="button" aria-pressed={sidebarBrowseBy === 'categories'} onClick={() => setSidebarBrowseBy('categories')}>Categories</button>
          <button type="button" aria-pressed={sidebarBrowseBy === 'series'} onClick={() => setSidebarBrowseBy('series')}>Series</button>
        </div>
        {sidebarBrowseBy === 'categories' ? <>
        <label className="builder-category-filter">
          <span>Category</span>
          <select className="builder-category-select" value={sidebarCategory} onChange={e => chooseSidebarCategory(e.target.value)}>
            <option value="all">All categories</option>
            {builderCategories.map(([key, category]) => (
              <option key={key} value={key}>{category.emoji} {category.label}</option>
            ))}
          </select>
        </label>
        {wrestlingBrowse ? <WrestlingObjectivePicker objectives={sidebarSubcategories} hasOtherGames={sidebarUncategorizedCount > 0} value={sidebarSubcategory} onChange={value => chooseSidebarSubcategory(value, true)} /> : <label className="builder-category-filter">
          <span>{usesObjectiveFilters(sidebarCategory) ? 'Game objective' : 'Subcategory'}</span>
          <select className="builder-category-select" value={sidebarSubcategory} onChange={e => chooseSidebarSubcategory(e.target.value)} disabled={sidebarSubcategories.length === 0 && sidebarUncategorizedCount === 0}>
            <option value="all">{usesObjectiveFilters(sidebarCategory) ? 'All objectives' : 'All subcategories'}</option>
            {sidebarSubcategories.map(value => <option key={value} value={value}>{value}</option>)}
            {sidebarUncategorizedCount > 0 && <option value={UNCATEGORIZED_SUBCATEGORY}>Other games</option>}
          </select>
        </label>}
        {usesObjectiveFilters(sidebarCategory) && <>
          <PositionFilter category={sidebarCategory} games={hideArchivedWrestlingDuplicates(matchingSidebarGames, sidebarSearch)} value={sidebarStartingPosition} onChange={value => { setSidebarStartingPosition(value); setSidebarObjectiveVariation('all'); setSidebarMountGrip('all') }} />
          {sidebarCategory === 'pinning' && sidebarStartingPosition === MOUNT_START && <PositionFilter category={sidebarCategory} games={matchingSidebarGames.filter(game => matchesGameStart(game, MOUNT_START))} value={sidebarMountGrip} onChange={value => { setSidebarMountGrip(value); setSidebarObjectiveVariation('all') }} mountGrip />}
          {wrestlingBrowse ? <details className="wrestling-more-filters">
            <summary>More wrestling filters{[sidebarObjectiveVariation, sidebarLevel, sidebarType].some(value => value !== 'all') ? ' (active)' : ''}</summary>
            <ObjectiveVariation games={hideArchivedWrestlingDuplicates(sidebarGamesMatchingGrip, sidebarSearch)} objective={sidebarSubcategory} start={sidebarStartingPosition} value={sidebarObjectiveVariation} onChange={setSidebarObjectiveVariation} />
            {sidebarDifficultyFilters}
          </details> : <ObjectiveVariation games={sidebarGamesMatchingGrip} objective={sidebarSubcategory} start={sidebarStartingPosition} value={sidebarObjectiveVariation} onChange={setSidebarObjectiveVariation} legLocks={sidebarCategory === LEG_LOCKS} />}
        </>}
        </> : <label className="builder-category-filter">
          <span>Series</span>
          <select className="builder-category-select" value={sidebarSeries} onChange={e => setSidebarSeries(e.target.value)}>
            <option value="all">All series</option>
            {builderSeries.map(group => <optgroup key={group.category} label={group.label}>{group.series.map(item => <option key={item.id} value={item.id}>{item.label} ({item.count} games)</option>)}</optgroup>)}
          </select>
        </label>}
        {sidebarBrowseBy === 'series' && builderSeries.length === 0 && <p className="gf-help">No series available yet.</p>}
        {!wrestlingBrowse && sidebarDifficultyFilters}
        <div className="builder-count">{wrestlingBrowse ? `${sidebarRows.length} cards · ${sortedSidebarGames.length} games` : `${sortedSidebarGames.length} games · ${sidebarBrowseBy === 'series' && sidebarSeries !== 'all' ? 'series order' : 'most used first'}`}</div>
        {!wrestlingBrowse && sidebarBrowseBy === 'categories' && sidebarCategory !== 'all' && (sidebarSubcategories.length > 0 || sidebarUncategorizedCount > 0) && <div className="builder-subcategory-picker" aria-label="Filter by subcategory">
          <span>{usesObjectiveFilters(sidebarCategory) ? 'Game objectives' : 'Subcategories'}</span>
          <button type="button" aria-pressed={sidebarSubcategory === 'all'} onClick={() => chooseSidebarSubcategory('all')}>All <b>{games.filter(game => game.category === sidebarCategory).length}</b></button>
          {sidebarSubcategories.map(value => <button key={value} type="button" aria-pressed={sidebarSubcategory === value} onClick={() => chooseSidebarSubcategory(value)}>{value} <b>{countBrowseObjectiveGames(games, sidebarCategory, value)}</b></button>)}
          {sidebarUncategorizedCount > 0 && <button type="button" aria-pressed={sidebarSubcategory === UNCATEGORIZED_SUBCATEGORY} onClick={() => chooseSidebarSubcategory(UNCATEGORIZED_SUBCATEGORY)}>Other games <b>{sidebarUncategorizedCount}</b></button>}
        </div>}
        <div className="builder-games-list">
          {sortedSidebarGames.length === 0 && <div className="planning-placeholder"><h3>{games.length ? 'No matching games' : 'No games available'}</h3><p>{games.length ? 'Try a different title or clear the filters to see the full library.' : 'New library games will appear here when they are added.'}</p>{games.length > 0 && <button type="button" className="btn btn-secondary" onClick={() => { setSidebarSearch(''); setSidebarBrowseBy('categories'); setSidebarSeries('all'); chooseSidebarCategory('all'); setSidebarLevel('all'); setSidebarType('all') }}>Clear filters</button>}</div>}
          {sidebarRows.slice(0, sidebarVisibleCount).map(({ game, family }) => family
            ? <WrestlingGameGroup key={family.title} title={family.title} variants={family.variants.map(renderSidebarGame)}>
                {renderSidebarGame(game)}
              </WrestlingGameGroup>
            : renderSidebarGame(game))}
          {sidebarRows.length > sidebarVisibleCount && <button className="btn btn-secondary wrestling-builder-more" type="button" onClick={() => setSidebarPageCount(count => count + 1)}>Show more cards</button>}
        </div>
        {hoveredGame && (
          <div className="builder-hover-preview" style={{ position: 'fixed', left: Math.min(hoverPos.x, window.innerWidth - 340), top: Math.min(hoverPos.y, window.innerHeight - 300), zIndex: 500 }}>
            <div style={{ fontWeight: 600, marginBottom: 6, fontSize: 14 }}>{hoveredGame.title}</div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Starting position</div>
            <div style={{ fontSize: 12, color: 'var(--text-primary)', margin: '3px 0 10px' }}>{hoveredGame.startingPosition || 'Not provided.'}</div>
            {hoveredGame.players.map((player, index) => (
              <div key={index} style={{ fontSize: 11, marginBottom: 8, color: 'var(--text-primary)' }}>
                <strong style={{ color: index === 0 ? 'var(--accent)' : 'var(--orange)' }}>{player.role || `Player ${index + 1}`}</strong>
                <div><span style={{ color: 'var(--text-muted)' }}>Task objective: </span>{getPresentedTaskObjective(hoveredGame, index) || 'Not provided.'}</div>
                {player.constraints.length > 0 && <div style={{ color: '#fb923c' }}>Constraints: {player.constraints.join(' · ')}</div>}
              </div>
            ))}
          </div>
        )}
      </aside>
      {adjustingGame && <SessionGameEditor key={adjustingGame.sourceId} game={adjustingGame.game} libraryTitle={adjustingGame.source?.title ?? adjustingGame.game.title} sourceAvailable={gameById.has(adjustingGame.sourceId)} isAdjusted={Boolean(slots.find(slot => slot.gameId === adjustingGame.sourceId)?.variation)} canCreate={isAdmin} canUpdate={isAdmin}
        onSave={variation => { saveVariation(adjustingGame.sourceId, variation); setAdjustingGame(null) }}
        onRestore={() => { updateSlots(current => current.map(slot => { if (slot.gameId !== adjustingGame.sourceId) return slot; const { variation: _variation, snapshot: _snapshot, ...rest } = slot; return rest })); setAdjustingGame(null) }}
        onCreate={variation => createVariationGame(adjustingGame.sourceId, variation)} onUpdate={variation => updateVariationGame(adjustingGame.source, variation)} onClose={() => setAdjustingGame(null)} />}
      {activeDraft && <GameForm
        key={activeDraft.id}
        draft={activeDraft}
        games={games}
        categoryMeta={categoryMeta}
        onTerminal={handleDraftTerminal}
        onClose={() => { gameDraftSourceRef.current = null; setActiveDraft(null) }}
        registerExitGuard={registerExitGuard}
      />}
    </div>
  )
}

// ============ GAME FORM ============
function GameForm({ draft, games, onClose, onTerminal, categoryMeta, registerExitGuard }: { draft: GameDraft; games: Game[]; onClose: () => void; onTerminal: (state: 'published' | 'discarded', game: Game | null) => void | Promise<void>; categoryMeta: CategoryMetaMap; registerExitGuard: RegisterDraftExitGuard }) {
  const [isCreatingCategory, setIsCreatingCategory] = useState(draft.pendingCategory !== null)
  const [subcategoryInput, setSubcategoryInput] = useState('')
  const [categoryError, setCategoryError] = useState('')
  const [formError, setFormError] = useState('')
  const publishedGameRef = useRef<Game | null>(null)
  const terminalHandledRef = useRef(false)
  const isEditingPendingCategoryRef = useRef(false)
  const closeInFlightRef = useRef(false)
  const liveDraft = useLiveGameDraft(draft, game => { publishedGameRef.current = game })
  const latestLiveDraft = useRef(liveDraft)
  latestLiveDraft.current = liveDraft
  useEffect(() => registerExitGuard(async () => {
    const current = latestLiveDraft.current
    return current.terminalState ? true : current.close()
  }), [registerExitGuard])

  useEffect(() => {
    if (!liveDraft.terminalState || terminalHandledRef.current) return
    terminalHandledRef.current = true
    const publishedGame = liveDraft.terminalState === 'published' ? publishedGameRef.current : null
    void onTerminal(liveDraft.terminalState, publishedGame)
  }, [liveDraft.terminalState, onTerminal])

  useEffect(() => {
    if (isEditingPendingCategoryRef.current) return
    setIsCreatingCategory(liveDraft.draft.pendingCategory !== null)
  }, [liveDraft.draft.pendingCategory])

  const updateField = (path: GameDraftPatchPath, value: GameDraftPatch['value']) => {
    liveDraft.update({ path, value })
  }

  const manualSubcategories = getManualGameSubcategories(liveDraft.draft.game)
  const existingSubcategories = useMemo(() => {
    if (isCreatingCategory) return []
    const selected = new Set(manualSubcategories)
    return Array.from(new Set([
      ...(categoryMeta[liveDraft.draft.game.category]?.subcategories ?? []),
      ...(reviewedObjectiveFilters.get(liveDraft.draft.game.category)?.objectives ?? []),
      ...games
      .filter(game => game.category === liveDraft.draft.game.category)
      .flatMap(getManualGameSubcategories),
    ]))
      .filter(value => isTaxonomySubcategory(value) && !selected.has(value))
      .sort((left, right) => left.localeCompare(right))
  }, [games, isCreatingCategory, liveDraft.draft.game.category, manualSubcategories, categoryMeta])
  const addExistingSubcategory = (value: string) => {
    if (!value) return
    updateField('subcategories', Array.from(new Set([...manualSubcategories, value])))
    if (liveDraft.draft.game.subcategory) updateField('subcategory', '')
  }
  const addSubcategory = () => {
    const value = subcategoryInput.trim()
    if (!value) return
    const next = Array.from(new Set([...manualSubcategories, value]))
    updateField('subcategories', next)
    if (liveDraft.draft.game.subcategory) updateField('subcategory', '')
    setSubcategoryInput('')
  }
  const removeSubcategory = (value: string) => {
    updateField('subcategories', manualSubcategories.filter(subcategory => subcategory !== value))
    if (liveDraft.draft.game.subcategory) updateField('subcategory', '')
  }

  const updatePlayerObjective = (index: number, value: string) => {
    updateField(playerPath(index, 'objective'), value)
    updateField(playerPath(index, 'winCondition'), value)
  }

  const playerPath = (index: number, field: 'role' | 'objective' | 'winCondition' | 'constraints' | 'taskFocus'): GameDraftPatchPath => {
    return ('players.' + index + '.' + field) as GameDraftPatchPath
  }

  const beginPendingCategoryField = (path: 'pendingCategory.label' | 'pendingCategory.emoji') => {
    isEditingPendingCategoryRef.current = true
    liveDraft.beginField(path)
  }

  const endPendingCategoryField = (path: 'pendingCategory.label' | 'pendingCategory.emoji') => {
    isEditingPendingCategoryRef.current = false
    liveDraft.endField(path)
    if (!liveDraft.draft.pendingCategory) setIsCreatingCategory(false)
  }

  const handleClose = async () => {
    if (closeInFlightRef.current) return
    closeInFlightRef.current = true
    try {
      if (isEmptyGameDraft(liveDraft.draft)) {
        await liveDraft.discard()
        return
      }
      const drained = await liveDraft.close()
      if (drained) {
        onClose()
        return
      }
    } finally {
      closeInFlightRef.current = false
    }
  }

  const closeFromBackdrop = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) void handleClose()
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!liveDraft.draft.game.title.trim()) return
    setFormError('')
    try {
      if (isCreatingCategory) {
        const label = liveDraft.draft.pendingCategory?.label.trim() || ''
        const emoji = liveDraft.draft.pendingCategory?.emoji.trim() || ''
        if (!label || !emoji) {
          setCategoryError('Add both a category name and an emoji.')
          return
        }
      }
      setCategoryError('')
      const incompleteFields = getIncompleteGameFields(liveDraft.draft.game)
      if (incompleteFields.length) {
        setFormError(`Complete the following: ${incompleteFields.join(', ')}.`)
        return
      }
      await liveDraft.publish()
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Unable to publish this game. Try again.')
    }
  }

  const discardDraft = async () => {
    if (!window.confirm('Discard this live draft?')) return
    setFormError('')
    try {
      await liveDraft.discard()
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Unable to discard this draft. Try again.')
    }
  }

  return (
    <div className="modal-overlay" onPointerDown={closeFromBackdrop}>
      <div className="modal game-form-modal" role="dialog" aria-modal="true" aria-labelledby="game-form-title" onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <div>
            <h2 id="game-form-title" style={{ fontSize: 18, fontWeight: 700 }}>Live draft</h2>
            <span className="live-draft-mode">{liveDraft.draft.publishMode === 'replace' ? 'Edit game' : 'New game'}</span>
          </div>
          <button className="modal-close live-draft-close" type="button" onClick={() => void handleClose()} style={{ position: 'static' }} aria-label="Close live draft">✕</button>
        </div>
        <div className={`live-draft-status live-draft-form-status ${liveDraft.status}`} role="status" aria-live="polite">
          <span className="live-draft-status-dot" aria-hidden="true" />
          {liveDraft.status === 'saving' ? 'Saving…' : liveDraft.status === 'error' ? 'Unable to save' : 'Saved'}
        </div>
        {liveDraft.status === 'error' && (
          <div className="live-draft-error" role="alert">
            <span>{liveDraft.error?.message || 'Unable to save this live draft.'}</span>
            <button className="live-draft-action" type="button" onClick={() => void liveDraft.retry()}>Retry</button>
          </div>
        )}
        <form onSubmit={submit}>
          <div className="gf-row-2">
            <div className="gf-field"><label htmlFor="game-title">Title</label><input id="game-title" autoFocus value={liveDraft.draft.game.title} onFocus={() => liveDraft.beginField('title')} onBlur={() => liveDraft.endField('title')} onChange={e => updateField('title', e.target.value)} placeholder="Game name" required /></div>
            <div className="gf-field"><label htmlFor="game-category">Category</label><select id="game-category" value={isCreatingCategory ? CATEGORY_CREATE_VALUE : liveDraft.draft.game.category} onFocus={() => liveDraft.beginField('category')} onBlur={() => liveDraft.endField('category')} onChange={e => {
              if (e.target.value === CATEGORY_CREATE_VALUE) {
                setIsCreatingCategory(true)
                setCategoryError('')
                return
              }
              setIsCreatingCategory(false)
              updateField('pendingCategory', null)
              updateField('category', e.target.value)
              setCategoryError('')
            }}>
              {Object.entries(categoryMeta).map(([k, v]) => <option key={k} value={k}>{v.emoji} {v.label}</option>)}
              <option value={CATEGORY_CREATE_VALUE}>＋ Create new category…</option>
            </select></div>
          </div>
          <div className="gf-field gf-subcategories">
            <label htmlFor="game-existing-subcategory">Subcategories (optional)</label>
            {manualSubcategories.length > 0 && <div className="gf-subcategory-tags" aria-label="Selected subcategories">{manualSubcategories.map(value => <span key={value}>{value}<button type="button" aria-label={`Remove subcategory ${value}`} onClick={() => removeSubcategory(value)}>Remove</button></span>)}</div>}
            <select id="game-existing-subcategory" className="gf-existing-subcategory" value="" disabled={existingSubcategories.length === 0} onChange={event => addExistingSubcategory(event.target.value)}>
              <option value="">{existingSubcategories.length > 0 ? 'Choose an existing subcategory…' : 'No other subcategories in this category'}</option>
              {existingSubcategories.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
            <div className="gf-subcategory-entry"><input id="game-subcategory" aria-label="New subcategory" value={subcategoryInput} onChange={e => setSubcategoryInput(e.target.value)} onKeyDown={event => {
              if (event.key !== 'Enter' && event.key !== ',') return
              event.preventDefault()
              addSubcategory()
            }} placeholder="Create a new subcategory" /><button type="button" onClick={addSubcategory} disabled={!subcategoryInput.trim()}>Add new</button></div>
            <p className="gf-help">Choose an existing subcategory or create a new one. Remove deletes a selected subcategory from this game when you publish.</p>
            {liveDraft.draft.game.progression && <p className="gf-series-membership">Ordered series: <strong>{liveDraft.draft.game.progression.chainLabel}</strong>. Browse it in Series view.</p>}
          </div>
          {isCreatingCategory && <div className="gf-new-category">
            <div className="gf-section-heading">Create new category</div>
            <div className="gf-row-2">
              <div className="gf-field"><label htmlFor="new-category-name">Category name</label><input id="new-category-name" autoFocus value={liveDraft.draft.pendingCategory?.label || ''} onFocus={() => beginPendingCategoryField('pendingCategory.label')} onBlur={() => endPendingCategoryField('pendingCategory.label')} onChange={e => { updateField('pendingCategory.label', e.target.value); setCategoryError('') }} placeholder="e.g. Turtle" required /></div>
              <div className="gf-field"><label htmlFor="new-category-emoji">Emoji</label><input id="new-category-emoji" value={liveDraft.draft.pendingCategory?.emoji || ''} onFocus={() => beginPendingCategoryField('pendingCategory.emoji')} onBlur={() => endPendingCategoryField('pendingCategory.emoji')} onChange={e => { updateField('pendingCategory.emoji', e.target.value); setCategoryError('') }} placeholder="e.g. 🐢" required /></div>
            </div>
            {categoryError && <p className="gf-error" role="alert">{categoryError}</p>}
          </div>}
          <div className="gf-row-3">
            <div className="gf-field"><label htmlFor="game-level">Level</label><select id="game-level" value={liveDraft.draft.game.level} onFocus={() => liveDraft.beginField('level')} onBlur={() => liveDraft.endField('level')} onChange={e => updateField('level', e.target.value)}>
              {Object.entries(LEVEL_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
            </select></div>
            <div className="gf-field"><label htmlFor="game-type">Type</label><select id="game-type" value={liveDraft.draft.game.type} onFocus={() => liveDraft.beginField('type')} onBlur={() => liveDraft.endField('type')} onChange={e => updateField('type', e.target.value)}>
              <option value="continuous">Continuous</option><option value="terminal">Terminal</option><option value="mixed">Mixed</option>
            </select></div>
            <div className="gf-field"><label htmlFor="game-source">Source</label><input id="game-source" value={liveDraft.draft.game.source} onFocus={() => liveDraft.beginField('source')} onBlur={() => liveDraft.endField('source')} onChange={e => updateField('source', e.target.value)} placeholder="e.g. Seminar" /></div>
          </div>
          <div className="gf-field"><label htmlFor="game-starting-position">Starting Position</label><textarea id="game-starting-position" value={liveDraft.draft.game.startingPosition} onFocus={() => liveDraft.beginField('startingPosition')} onBlur={() => liveDraft.endField('startingPosition')} onChange={e => updateField('startingPosition', e.target.value)} rows={2} required /></div>
          <div className="gf-field"><label htmlFor="game-shared-constraints">Shared constraints (one sentence per line)</label><textarea id="game-shared-constraints" value={liveDraft.draft.game.constraints.join('\n')} onFocus={() => liveDraft.beginField('constraints')} onBlur={e => {
            updateField('constraints', e.currentTarget.value.split('\n').map(constraint => constraint.trim()).filter(Boolean))
            liveDraft.endField('constraints')
          }} onChange={e => updateField('constraints', e.target.value.split('\n'))} placeholder="Rules or limits that apply to every player …" rows={3} /></div>
          <div className="gf-section-heading">Player tasks</div>
          <div className="gf-field"><label htmlFor="game-shared-task-focus">Shared task focus (one option per line)</label><textarea id="game-shared-task-focus" value={(liveDraft.draft.game.taskFocus ?? []).join('\n')} onFocus={() => liveDraft.beginField('taskFocus')} onBlur={event => { updateField('taskFocus', event.currentTarget.value.split('\n').map(value => value.trim()).filter(Boolean)); liveDraft.endField('taskFocus') }} onChange={event => updateField('taskFocus', event.target.value.split('\n'))} rows={2} /></div>
          <p className="gf-help">Every player needs one Task objective. Constraints and Task focus are optional.</p>
          <div className="gf-players">
            {liveDraft.draft.game.players.map((_player, index) => (
              <div className="gf-player-card" key={index}>
                <div className="gf-player-heading">
                  <h3>{liveDraft.draft.game.players[index].role || 'Player ' + (index + 1)}</h3>
                </div>
                <div className="gf-field"><label htmlFor={`gf-player-role-${index}`}>Player label</label><input id={`gf-player-role-${index}`} value={liveDraft.draft.game.players[index].role} onFocus={() => liveDraft.beginField(playerPath(index, 'role'))} onBlur={() => liveDraft.endField(playerPath(index, 'role'))} onChange={e => updateField(playerPath(index, 'role'), e.target.value)} placeholder={`Player ${index + 1}`} required /></div>
                <div className="gf-field"><label htmlFor={`gf-task-objective-${index}`}>Task objective</label><textarea id={`gf-task-objective-${index}`} value={liveDraft.draft.game.players[index].objective} onFocus={() => liveDraft.beginField(playerPath(index, 'objective'))} onBlur={() => liveDraft.endField(playerPath(index, 'objective'))} onChange={e => updatePlayerObjective(index, e.target.value)} placeholder="What must this player accomplish?" rows={3} required /></div>
                <div className="gf-field"><label htmlFor={`gf-player-constraints-${index}`}>Constraints (one sentence per line)</label><textarea id={`gf-player-constraints-${index}`} value={liveDraft.draft.game.players[index].constraints.join('\n')} onFocus={() => liveDraft.beginField(playerPath(index, 'constraints'))} onBlur={e => {
                  updateField(playerPath(index, 'constraints'), e.currentTarget.value.split('\n').map(constraint => constraint.trim()).filter(Boolean))
                  liveDraft.endField(playerPath(index, 'constraints'))
                }} onChange={e => updateField(playerPath(index, 'constraints'), e.target.value.split('\n'))} placeholder="Write a complete rule or limit on each line …" rows={3} /></div>
                <div className="gf-field"><label htmlFor={`gf-task-focus-${index}`}>Task focus (one option per line)</label><textarea id={`gf-task-focus-${index}`} value={(liveDraft.draft.game.players[index].taskFocus ?? []).join('\n')} onFocus={() => liveDraft.beginField(playerPath(index, 'taskFocus'))} onBlur={e => {
                  updateField(playerPath(index, 'taskFocus'), e.currentTarget.value.split('\n').map(focus => focus.trim()).filter(Boolean))
                  liveDraft.endField(playerPath(index, 'taskFocus'))
                }} onChange={e => updateField(playerPath(index, 'taskFocus'), e.target.value.split('\n'))} placeholder="Add optional cues or areas to emphasize …" rows={3} /></div>
              </div>
            ))}
          </div>
          <div className="gf-field"><label htmlFor="game-rationale">Game rationale (optional)</label><textarea id="game-rationale" value={liveDraft.draft.game.designRationale || ''} onFocus={() => liveDraft.beginField('designRationale')} onBlur={() => liveDraft.endField('designRationale')} onChange={e => updateField('designRationale', e.target.value)} rows={2} /></div>
          <div className="gf-field"><label htmlFor="game-outcome">Win &amp; reset</label><textarea id="game-outcome" value={liveDraft.draft.game.roundOutcome ?? ''} onFocus={() => liveDraft.beginField('roundOutcome')} onBlur={() => liveDraft.endField('roundOutcome')} onChange={e => updateField('roundOutcome', e.target.value)} rows={3} /></div>
          <div className="gf-field"><label htmlFor="game-progression-notes">Progression &amp; scaling</label><textarea id="game-progression-notes" value={liveDraft.draft.game.progressionNotes ?? ''} onFocus={() => liveDraft.beginField('progressionNotes')} onBlur={() => liveDraft.endField('progressionNotes')} onChange={e => updateField('progressionNotes', e.target.value)} rows={3} /></div>
          <div className="gf-field"><label htmlFor="game-tags">Tags (comma separated)</label><input id="game-tags" value={liveDraft.draft.game.tags.join(', ')} onFocus={() => liveDraft.beginField('tags')} onBlur={() => liveDraft.endField('tags')} onChange={e => updateField('tags', e.target.value.split(',').map(tag => tag.trim()).filter(Boolean))} /></div>
          {formError && <p className="gf-error" role="alert">{formError}</p>}
          <div className="gf-actions">
            <button type="button" className="btn btn-secondary" onClick={() => void handleClose()}>Close</button>
            <button type="button" className="btn btn-danger" onClick={() => void discardDraft()}>Discard draft</button>
            <button type="submit" className="btn btn-primary">Publish game</button>
          </div>
        </form>
      </div>
    </div>
  )
}
