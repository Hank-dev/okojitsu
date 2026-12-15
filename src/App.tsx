import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Game, SessionPlan } from './types'
import { CATEGORY_META, LEVEL_META } from './types'
import GameDetailDialog from './GameDetailDialog'
import { GameDetailInline, type SessionGameContext } from './GameDetail'
import SessionDraftList from './SessionDraftList'
import type { AccountSession } from './accounts'
import {
  api, deleteSharedSession, errorMessage, fetchSharedGames, fetchSharedSessions, sessionDrafts, setSharedGameSimplified, type SharedGames,
} from './api'
import { usePolling } from './usePolling'
import { createDraftNavigation } from './draftNavigation'
import { mergeGamesWithOverrides, mergeSavantGames } from './library'
import { groupSessionGames, selectLaunchpadSession, sortSessionsByDateDescending } from './sessions'
import { CONSOLIDATED_CATEGORY_KEYS } from './gameSubcategories'
import { createBlankSessionDraft, createSessionDraftFromSession, type SessionDraft, type SessionDraftPublishMode, type SessionDraftSummary } from './sharedSessionDrafts'
import { applyTheme, readInitialTheme, THEME_OPTIONS, type ThemeMode } from './theme'
import { formatRouteUrl, pageDocumentTitle, parseRoute, sameRoute, type AppRoute, type Page } from './router'
import { getCachedSeminarSearchText, loadSeminarIndex } from './seminarAppearances'

const LibraryPage = lazy(() => import('./LibraryPage'))
const SeminarsPage = lazy(() => import('./SeminarsPage'))
const BuilderPage = lazy(() => import('./BuilderPage'))
const SessionsPage = lazy(() => import('./SessionsPage'))
const TheoryPage = lazy(() => import('./TheoryPage'))
const CoachingPage = lazy(() => import('./CoachingPage'))
const ResourcesPage = lazy(() => import('./ResourcesPage'))
const AccountPage = lazy(() => import('./AccountPage'))

const NAVIGATION: [Page, string][] = [
  ['theory', 'Theory'], ['library', 'Game Library'], ['builder', 'Class Builder'],
  ['sessions', 'Sessions'], ['coaching', 'Coaching'], ['resources', 'Resources'],
]

const ACCOUNT_REFRESH_MS = 30_000
const SHARED_GAMES_REFRESH_MS = 30_000
const SHARED_SESSIONS_REFRESH_MS = 60_000
const SESSION_DRAFT_LIST_REFRESH_MS = 5_000
const NO_SHARED_GAMES: SharedGames = { games: [], categories: {}, deletedSeedGameIds: [], deletedCategoryIds: [], simplifiedGameIds: [] }
const EMPTY_GAMES: Game[] = []
const EMPTY_IDS: string[] = []

type CatalogueBundle = { seedGames: Game[]; ecoSavantRetired: Game[] }

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => parseRoute(window.location))
  const routeRef = useRef(route)
  routeRef.current = route
  const { page, itemId } = route
  const setPage = useCallback((next: Page, nextItemId?: string, mode: 'push' | 'replace' = 'push') => {
    const nextRoute: AppRoute = nextItemId ? { page: next, itemId: nextItemId } : { page: next }
    setRoute(nextRoute)
    const preserveHash = next === 'account' && window.location.hash.startsWith('#invite=') ? window.location.hash : ''
    const nextUrl = formatRouteUrl(nextRoute, window.location.search, preserveHash)
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`
    if (nextUrl !== currentUrl) {
      window.history[mode === 'replace' ? 'replaceState' : 'pushState'](null, '', nextUrl)
    }
  }, [])
  useEffect(() => {
    document.title = pageDocumentTitle(route)
  }, [route])

  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme)
  const [themeMenuOpen, setThemeMenuOpen] = useState(false)
  const themeMenuRef = useRef<HTMLDivElement>(null)
  const selectTheme = (next: ThemeMode) => { setTheme(next); applyTheme(next); setThemeMenuOpen(false) }
  const activeThemeOption = THEME_OPTIONS.find(option => option.id === theme) ?? THEME_OPTIONS[0]
  useEffect(() => {
    if (!themeMenuOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(event.target as Node)) setThemeMenuOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setThemeMenuOpen(false) }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('pointerdown', onPointerDown); document.removeEventListener('keydown', onKeyDown) }
  }, [themeMenuOpen])
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [selected, setSelected] = useState<{ game: Game; context: SessionGameContext | null } | null>(null)
  const [pendingRunSessionId, setPendingRunSessionId] = useState<string | null>(null)
  const [pendingSeminarBlockId, setPendingSeminarBlockId] = useState<string | null>(null)
  const [seminarSearchText, setSeminarSearchText] = useState<ReadonlyMap<string, string> | null>(() => getCachedSeminarSearchText())
  const navigation = useMemo(createDraftNavigation, [])
  const [navigationPending, setNavigationPending] = useState(false)
  const [navigationError, setNavigationError] = useState('')
  const [failedNavTarget, setFailedNavTarget] = useState<AppRoute | null>(null)

  // ---------- Lazy game catalogue ----------
  const [catalogue, setCatalogue] = useState<CatalogueBundle | null>(null)
  const needsGames = page === 'library' || page === 'builder' || page === 'sessions' || page === 'seminars'
  useEffect(() => {
    if (!needsGames || catalogue) return
    let cancelled = false
    void import('./gameCatalogue').then(mod => {
      if (!cancelled) setCatalogue({ seedGames: mod.SEED_GAMES, ecoSavantRetired: mod.ECO_SAVANT_RETIRED_SEED_GAMES })
    })
    return () => { cancelled = true }
  }, [needsGames, catalogue])
  useEffect(() => {
    if (!needsGames || seminarSearchText) return
    let cancelled = false
    void loadSeminarIndex().then(({ searchTextByGameId }) => {
      if (!cancelled) setSeminarSearchText(searchTextByGameId)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [needsGames, seminarSearchText])

  // ---------- Account ----------
  const [account, setAccount] = useState<AccountSession | null>(null)
  const [accountError, setAccountError] = useState('')
  const accountRequestIdRef = useRef(0)
  const refreshAccount = useCallback(async () => {
    const requestId = ++accountRequestIdRef.current
    try {
      const next = await api<AccountSession>('/api/account')
      if (requestId !== accountRequestIdRef.current) return
      setAccount(next)
      setAccountError('')
    } catch (cause) {
      if (requestId === accountRequestIdRef.current) setAccountError(errorMessage(cause, 'Unable to load your account.'))
    }
  }, [])
  usePolling(refreshAccount, ACCOUNT_REFRESH_MS)
  const isAdmin = account?.isAdmin ?? false
  const activeUser = account?.user?.status === 'active' ? account.user : null
  const canPlan = isAdmin || Boolean(activeUser)

  // ---------- Shared games ----------
  const [shared, setShared] = useState<SharedGames>(NO_SHARED_GAMES)
  const [gameSyncError, setGameSyncError] = useState('')
  const [pendingSimplifiedIds, setPendingSimplifiedIds] = useState<ReadonlySet<string>>(() => new Set())
  const gameRequestIdRef = useRef(0)
  const refreshSharedGames = useCallback(async () => {
    const requestId = ++gameRequestIdRef.current
    try {
      const loaded = await fetchSharedGames()
      if (requestId !== gameRequestIdRef.current) return
      setShared(loaded)
      setGameSyncError('')
    } catch (cause) {
      if (requestId === gameRequestIdRef.current) setGameSyncError(errorMessage(cause, 'Unable to refresh the game library. Your current games are still available.'))
    }
  }, [])
  usePolling(refreshSharedGames, SHARED_GAMES_REFRESH_MS, needsGames)
  const toggleSimplifiedGame = useCallback(async (game: Game, included: boolean) => {
    setPendingSimplifiedIds(current => {
      if (current.has(game.id)) return current
      const next = new Set(current)
      next.add(game.id)
      return next
    })
    try {
      await setSharedGameSimplified(game.id, included)
      setShared(current => {
        const list = current.simplifiedGameIds ?? []
        const nextIds = included
          ? (list.includes(game.id) ? list : [...list, game.id])
          : list.filter(id => id !== game.id)
        return { ...current, simplifiedGameIds: nextIds }
      })
      setGameSyncError('')
      await refreshSharedGames()
    } catch (cause) {
      setGameSyncError(errorMessage(cause, included ? 'Unable to add this game to Simplified.' : 'Unable to remove this game from Simplified.'))
    } finally {
      setPendingSimplifiedIds(current => {
        if (!current.has(game.id)) return current
        const next = new Set(current)
        next.delete(game.id)
        return next
      })
    }
  }, [refreshSharedGames])
  const seedGames = catalogue?.seedGames ?? EMPTY_GAMES
  const ecoSavantRetired = catalogue?.ecoSavantRetired ?? EMPTY_GAMES
  const promotedSimplifiedIds = shared.simplifiedGameIds ?? EMPTY_IDS
  const allGames = useMemo(() => mergeGamesWithOverrides(seedGames, shared.games, shared.deletedSeedGameIds), [seedGames, shared])
  const savantGames = useMemo(() => mergeSavantGames(allGames, ecoSavantRetired, shared.deletedSeedGameIds), [allGames, ecoSavantRetired, shared.deletedSeedGameIds])
  const categoryMeta = useMemo(() => Object.fromEntries(Object.entries({ ...CATEGORY_META, ...shared.categories })
    .filter(([key]) => !shared.deletedCategoryIds.includes(key) && !CONSOLIDATED_CATEGORY_KEYS.has(key))), [shared])

  // ---------- Sessions and session drafts ----------
  const [sessions, setSessions] = useState<SessionPlan[]>([])
  const [sessionSyncStatus, setSessionSyncStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [sessionSyncError, setSessionSyncError] = useState('')
  const sessionRequestIdRef = useRef(0)
  const lastSessionsRef = useRef<SessionPlan[] | null>(null)
  const sessionFailed = (cause: unknown) => {
    setSessionSyncError(errorMessage(cause, 'Unable to reach the shared session list.'))
    setSessionSyncStatus('error')
  }
  const refreshSharedSessions = useCallback(async () => {
    const requestId = ++sessionRequestIdRef.current
    if (lastSessionsRef.current === null) setSessionSyncStatus('loading')
    setSessionSyncError('')
    try {
      const loaded = await fetchSharedSessions()
      if (requestId !== sessionRequestIdRef.current) return
      if (loaded !== lastSessionsRef.current) {
        lastSessionsRef.current = loaded
        setSessions(sortSessionsByDateDescending(loaded))
      }
      setSessionSyncStatus('ready')
    } catch (cause) {
      if (requestId === sessionRequestIdRef.current) sessionFailed(cause)
    }
  }, [])
  const needsSessions = page === 'home' || page === 'sessions' || page === 'builder' || page === 'library'
  usePolling(refreshSharedSessions, SHARED_SESSIONS_REFRESH_MS, needsSessions)
  const removeSharedSession = async (id: string) => {
    try {
      await deleteSharedSession(id)
      sessionRequestIdRef.current += 1
      setSessions(current => {
        const next = current.filter(session => session.id !== id)
        lastSessionsRef.current = next
        return next
      })
      setSessionSyncError('')
      setSessionSyncStatus('ready')
    } catch (cause) {
      sessionFailed(cause)
    }
  }

  const [liveSessionDrafts, setLiveSessionDrafts] = useState<SessionDraftSummary[]>([])
  const [activeSessionDraft, setActiveSessionDraft] = useState<SessionDraft | null>(null)
  const [sessionDraftError, setSessionDraftError] = useState('')
  const [sessionDraftsLoaded, setSessionDraftsLoaded] = useState(false)
  const draftListRequestIdRef = useRef(0)
  const refreshLiveSessionDrafts = useCallback(async () => {
    const requestId = ++draftListRequestIdRef.current
    try {
      const drafts = await sessionDrafts.list()
      if (requestId !== draftListRequestIdRef.current) return
      setLiveSessionDrafts(drafts)
      setSessionDraftError('')
    } catch (cause) {
      if (requestId === draftListRequestIdRef.current) setSessionDraftError(errorMessage(cause, 'Unable to load drafts.'))
    } finally {
      if (requestId === draftListRequestIdRef.current) setSessionDraftsLoaded(true)
    }
  }, [])
  const needsSessionDrafts = canPlan && (page === 'home' || page === 'builder' || page === 'sessions')
  usePolling(refreshLiveSessionDrafts, SESSION_DRAFT_LIST_REFRESH_MS, needsSessionDrafts)
  useEffect(() => {
    if (canPlan) return
    draftListRequestIdRef.current += 1
    setActiveSessionDraft(null)
    setLiveSessionDrafts([])
    setSessionDraftsLoaded(false)
  }, [canPlan])

  const openSessionDraft = async (load: () => Promise<SessionDraft>, failure: string) => {
    setSessionDraftError('')
    try {
      setActiveSessionDraft(await load())
      setPage('builder')
      await refreshLiveSessionDrafts()
    } catch (cause) {
      setSessionDraftError(errorMessage(cause, failure))
    }
  }
  const startLiveSessionDraft = (source?: SessionPlan, publishMode: SessionDraftPublishMode = 'create') => {
    const id = `session-draft-${crypto.randomUUID()}`
    void openSessionDraft(() => sessionDrafts.create(source ? createSessionDraftFromSession(id, source, publishMode) : createBlankSessionDraft(id)), 'Unable to start a shared session draft.')
  }
  const openLiveSessionDraft = (id: string) => void openSessionDraft(() => sessionDrafts.get(id), 'Unable to open that shared session draft.')
  const finishLiveSessionDraft = async (session?: SessionPlan) => {
    if (session) {
      setSessions(current => {
        const next = sortSessionsByDateDescending([session, ...current.filter(existing => existing.id !== session.id)])
        lastSessionsRef.current = next
        return next
      })
      setPage('sessions', session.id)
    } else await refreshSharedSessions()
    setActiveSessionDraft(null)
    await refreshLiveSessionDrafts()
  }

  // ---------- Navigation ----------
  const navTo = async (next: Page, nextItemId?: string) => {
    const target: AppRoute = nextItemId ? { page: next, itemId: nextItemId } : { page: next }
    if (sameRoute(target, routeRef.current)) return true
    setNavigationPending(true)
    try {
      const saved = await navigation.navigate(() => { setPage(next, nextItemId); setMobileMenuOpen(false); setNavigationError(''); setFailedNavTarget(null) })
      if (!saved) {
        setFailedNavTarget(target)
        setNavigationError('Your latest changes could not be saved. Retry saving or leave without saving.')
      }
      return saved
    } catch (cause) {
      setFailedNavTarget(target)
      setNavigationError(errorMessage(cause, 'Unable to save your draft. Please try again.'))
      return false
    } finally {
      setNavigationPending(false)
    }
  }

  const leaveWithoutSaving = () => {
    if (!failedNavTarget) return
    const target = failedNavTarget
    setFailedNavTarget(null)
    setNavigationError('')
    setActiveSessionDraft(null)
    setMobileMenuOpen(false)
    setPage(target.page, target.itemId)
  }

  const openSeminarBlock = useCallback((seminarId: string, blockId?: string) => {
    setPendingSeminarBlockId(blockId ?? null)
    void navTo('seminars', seminarId)
  }, [])

  const runSessionFromHome = useCallback((session: SessionPlan) => {
    setPendingRunSessionId(session.id)
    void navTo('sessions', session.id)
  }, [])

  const consumePendingRun = useCallback(() => setPendingRunSessionId(null), [])
  const consumePendingSeminarBlock = useCallback(() => setPendingSeminarBlockId(null), [])

  useEffect(() => {
    const onPopState = () => {
      const target = parseRoute(window.location)
      if (sameRoute(target, routeRef.current)) return
      const previous = routeRef.current
      setNavigationPending(true)
      void navigation.navigate(() => {
        setRoute(target)
        setMobileMenuOpen(false)
        setNavigationError('')
      }).then(saved => {
        if (!saved) {
          window.history.pushState(null, '', formatRouteUrl(previous, window.location.search))
          setNavigationError('Your latest changes could not be saved. Retry saving before leaving this editor.')
        }
      }).catch(cause => {
        window.history.pushState(null, '', formatRouteUrl(previous, window.location.search))
        setNavigationError(errorMessage(cause, 'Unable to save your draft. Please try again.'))
      }).finally(() => {
        setNavigationPending(false)
      })
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [navigation])

  const syncSubRoute = useCallback((targetPage: Page, nextItemId: string | null) => {
    if (routeRef.current.page !== targetPage) return
    const nextRoute: AppRoute = nextItemId ? { page: targetPage, itemId: nextItemId } : { page: targetPage }
    if (sameRoute(nextRoute, routeRef.current)) return
    setRoute(nextRoute)
    window.history.pushState(null, '', formatRouteUrl(nextRoute, window.location.search))
  }, [])

  // A library game follows catalogue refreshes; a session game (possibly adjusted) is shown as saved.
  const selectGame = (game: Game, context?: SessionGameContext) => setSelected({ game, context: context ?? null })
  const selectedGame = selected && (selected.context ? selected.game : savantGames.find(game => game.id === selected.game.id) ?? selected.game)
  const closeSelectedGame = () => setSelected(null)
  const pageFallback = <div className="page-loading" role="status">Loading…</div>

  return (
    <div className="app">
      <header className="header">
        <a
          href="/"
          className="header-logo"
          aria-label="ØkoJitsu — Home"
          aria-current={page === 'home' ? 'page' : undefined}
          onClick={event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
            event.preventDefault()
            void navTo('home')
          }}
        >
          <span className="header-logo-icon">Ø</span>
          <span>ØkoJitsu</span>
        </a>
        <nav className={`header-nav ${mobileMenuOpen ? 'open' : ''}`}>
          {NAVIGATION.map(([id, label]) => <button key={id} className={`nav-item ${page === id || (id === 'resources' && (page === 'memes' || page === 'seminars')) ? 'active' : ''}`} onClick={() => navTo(id)}>{label}</button>)}
        </nav>
        <div className="theme-menu" ref={themeMenuRef}>
          <button
            type="button"
            className="theme-menu-trigger"
            aria-haspopup="menu"
            aria-expanded={themeMenuOpen}
            aria-label={`Color theme: ${activeThemeOption.label}`}
            onClick={() => setThemeMenuOpen(open => !open)}
          >
            <span className="theme-menu-dot" style={{ background: activeThemeOption.dot }} aria-hidden="true" />
            <span className="theme-menu-label">{activeThemeOption.label}</span>
            <svg className="theme-menu-caret" width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {themeMenuOpen && (
            <div className="theme-menu-popover" role="menu" aria-label="Choose color theme">
              {THEME_OPTIONS.map(option => (
                <button
                  key={option.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={theme === option.id}
                  className="theme-menu-item"
                  onClick={() => selectTheme(option.id)}
                >
                  <span className="theme-menu-dot" style={{ background: option.dot }} aria-hidden="true" />
                  <span>{option.label}</span>
                  {theme === option.id && (
                    <svg className="theme-menu-check" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                      <path d="M2.5 6.2L4.9 8.6L9.5 3.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
        <button className={`admin-control ${canPlan ? 'admin-active' : ''}`} onClick={() => navTo('account')}>{isAdmin ? 'Admin account' : account?.user ? 'My account' : 'Sign in'}</button>
        <button className={`hamburger ${mobileMenuOpen ? 'open' : ''}`} onClick={() => setMobileMenuOpen(!mobileMenuOpen)} aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}>
          <span />
          <span />
          <span />
        </button>
      </header>
      {mobileMenuOpen && <div className="mobile-overlay" onClick={() => setMobileMenuOpen(false)} />}
      <main className="main" inert={navigationPending} aria-busy={navigationPending}>
        {navigationError && (
          <p className="builder-session-error" role="alert">
            {navigationError}
            {failedNavTarget && <> <button type="button" className="btn btn-secondary" onClick={leaveWithoutSaving}>Leave without saving</button></>}
          </p>
        )}
        {gameSyncError && <p className="builder-session-error" role="status">{gameSyncError} <button type="button" className="btn btn-secondary" onClick={() => void refreshSharedGames()}>Retry library refresh</button></p>}
        <Suspense fallback={pageFallback}>
          {page === 'account' && <AccountPage session={account} error={accountError} onRefresh={refreshAccount} onStartSession={() => navTo('builder')} />}
          {page === 'home' && <HomePage
            sessions={sessions}
            sessionsLoading={sessionSyncStatus === 'loading'}
            drafts={canPlan ? liveSessionDrafts : []}
            canPlan={canPlan}
            setPage={(next, nextItemId) => { void navTo(next, nextItemId) }}
            onRunSession={runSessionFromHome}
            onOpenDraft={openLiveSessionDraft}
          />}
          {page === 'theory' && <TheoryPage initialArticleId={itemId} onSelectArticle={id => syncSubRoute('theory', id)} />}
          {page === 'library' && (catalogue ? <LibraryPage isAdmin={isAdmin} games={allGames} savantGames={savantGames} customGames={shared.games} sessions={sessions} seminarSearchText={seminarSearchText} categoryMeta={categoryMeta} promotedSimplifiedIds={promotedSimplifiedIds} pendingSimplifiedIds={pendingSimplifiedIds} onToggleSimplified={isAdmin ? toggleSimplifiedGame : undefined} refreshSharedGames={refreshSharedGames} onOpenSeminar={openSeminarBlock} registerExitGuard={navigation.register} initialGameId={itemId} onGameRouteChange={id => syncSubRoute('library', id)} /> : pageFallback)}
          {page === 'seminars' && (catalogue ? <SeminarsPage games={allGames} categoryMeta={categoryMeta} canPlan={canPlan} onOpenGame={selectGame} onBuildClass={session => startLiveSessionDraft(session, 'create')} initialSeminarId={itemId} initialBlockId={pendingSeminarBlockId ?? undefined} onBlockConsumed={consumePendingSeminarBlock} onSeminarRouteChange={id => syncSubRoute('seminars', id)} /> : pageFallback)}
          {page === 'builder' && !canPlan && <div className="admin-required"><h2>Create your own sessions</h2><p>Sign in or create a free coach account to build and save your sessions.</p><button className="btn btn-primary" onClick={() => navTo('account')}>Sign in / Create account</button></div>}
          {page === 'builder' && canPlan && (activeSessionDraft ? (
            catalogue ? <BuilderPage
              key={activeSessionDraft.id}
              draft={activeSessionDraft}
              games={allGames}
              savantGames={savantGames}
              sessions={sessions}
              seminarSearchText={seminarSearchText}
              categoryMeta={categoryMeta}
              isAdmin={isAdmin}
              promotedSimplifiedIds={promotedSimplifiedIds}
              pendingSimplifiedIds={pendingSimplifiedIds}
              onToggleSimplified={isAdmin ? toggleSimplifiedGame : undefined}
              onPublished={session => { void finishLiveSessionDraft(session) }}
              onDiscarded={() => { void finishLiveSessionDraft() }}
              onClose={() => setActiveSessionDraft(null)}
              onRefreshGames={refreshSharedGames}
              onRefreshSessions={refreshSharedSessions}
              onSelect={selectGame}
              onOpenClassSetupGuide={() => { void navTo('coaching', 'session-structure') }}
              onOpenSeminar={openSeminarBlock}
              registerExitGuard={navigation.register}
              onDraftSaved={setActiveSessionDraft}
            /> : pageFallback
          ) : <SessionDraftStartPanel drafts={liveSessionDrafts} error={sessionDraftError} loading={!sessionDraftsLoaded} onStart={() => startLiveSessionDraft()} onOpen={openLiveSessionDraft} />)}
          {page === 'sessions' && (catalogue ? <SessionsPage
            isAdmin={isAdmin}
            canPlan={canPlan}
            userId={activeUser?.id}
            sessions={sessions}
            games={allGames}
            savantGames={savantGames}
            syncStatus={sessionSyncStatus}
            syncError={sessionSyncError}
            onRetry={refreshSharedSessions}
            onDeleteSession={removeSharedSession}
            liveSessionDrafts={liveSessionDrafts}
            sessionDraftError={sessionDraftError}
            sessionDraftLoading={!sessionDraftsLoaded}
            onStartLiveSessionDraft={() => startLiveSessionDraft()}
            onOpenLiveSessionDraft={openLiveSessionDraft}
            onEdit={session => startLiveSessionDraft(session, 'replace')}
            onCopyEdit={session => startLiveSessionDraft(session, 'create')}
            onOpenGame={selectGame}
            initialSessionId={itemId}
            autoRunSessionId={pendingRunSessionId}
            onAutoRunConsumed={consumePendingRun}
            onSessionRouteChange={id => syncSubRoute('sessions', id)}
          /> : pageFallback)}
          {page === 'coaching' && <CoachingPage initialArticleId={itemId} onSelectArticle={id => syncSubRoute('coaching', id)} />}
          {page === 'memes' && <MemesPage />}
          {page === 'resources' && <ResourcesPage onOpenSeminars={() => { void navTo('seminars') }} />}
        </Suspense>
      </main>
      {selectedGame && <GameDetailDialog title={selectedGame.title} onClose={closeSelectedGame}>
        <GameDetailInline key={selected?.context?.index ?? selectedGame.id} game={selectedGame} games={allGames} categoryMeta={categoryMeta} onClose={closeSelectedGame} onNavigate={selectGame} onOpenSeminar={openSeminarBlock} sessionContext={selected?.context} />
      </GameDetailDialog>}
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

function formatLaunchpadDate(value: string): string {
  const dateOnly = value.slice(0, 10)
  const parsed = new Date(`${dateOnly}T00:00:00Z`)
  if (!Number.isFinite(parsed.getTime())) return value
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(parsed)
}

function HomePage({
  sessions,
  sessionsLoading,
  drafts,
  canPlan,
  setPage,
  onRunSession,
  onOpenDraft,
}: {
  sessions: SessionPlan[]
  sessionsLoading: boolean
  drafts: SessionDraftSummary[]
  canPlan: boolean
  setPage: (page: Page, itemId?: string) => void
  onRunSession: (session: SessionPlan) => void
  onOpenDraft: (id: string) => void
}) {
  const launchpad = useMemo(() => selectLaunchpadSession(sessions), [sessions])
  const launchpadBlocks = launchpad ? groupSessionGames(launchpad.session.games).length : 0
  const launchpadEyebrow = launchpad?.kind === 'today'
    ? "Today's class"
    : launchpad?.kind === 'upcoming'
      ? 'Next class'
      : 'Latest class'
  const visibleDrafts = drafts.slice(0, 2)

  return (
    <div className="hero">
      <section className="hero-content">
        <h1>ØkoJitsu<br /><span className="hero-title-accent">4Lyfe</span></h1>
        <p className="hero-subtitle">
          Ecological jiu-jitsu: train through live games, not dead repetition.
          Browse CLA games and build classes.
        </p>

        <div className="home-launchpad" aria-label="Coach launchpad">
          {launchpad ? (
            <div className="home-launchpad-session">
              <div className="home-launchpad-meta">
                <span className="home-launchpad-eyebrow">{launchpadEyebrow}</span>
                <span>
                  {formatLaunchpadDate(launchpad.session.date)} · {LEVEL_META[launchpad.session.level]?.label ?? launchpad.session.level} · {launchpad.session.duration} min · {launchpadBlocks} {launchpadBlocks === 1 ? 'block' : 'blocks'}
                </span>
              </div>
              <strong className="home-launchpad-title">{launchpad.session.title}</strong>
              {launchpad.session.focus && <p className="home-launchpad-focus">{launchpad.session.focus}</p>}
              <div className="home-launchpad-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={launchpadBlocks === 0}
                  onClick={() => onRunSession(launchpad.session)}
                >
                  Run class
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setPage('sessions', launchpad.session.id)}
                >
                  Open plan
                </button>
                <button
                  type="button"
                  className="home-launchpad-link"
                  onClick={() => setPage('sessions')}
                >
                  All sessions →
                </button>
              </div>
            </div>
          ) : sessionsLoading ? (
            <p className="home-launchpad-status" role="status">Loading latest class…</p>
          ) : null}

          {canPlan && visibleDrafts.length > 0 && (
            <div className="home-launchpad-drafts">
              <span className="home-launchpad-eyebrow">Active {visibleDrafts.length === 1 ? 'draft' : 'drafts'}</span>
              {visibleDrafts.map(draft => (
                <div key={draft.id} className="home-launchpad-draft-row">
                  <div className="home-launchpad-draft-copy">
                    <strong>{draft.title.trim() || 'Untitled session'}</strong>
                    <span>Updated {formatLaunchpadDate(draft.updatedAt)}</span>
                  </div>
                  <button type="button" className="btn btn-secondary" onClick={() => onOpenDraft(draft.id)}>
                    Resume draft
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="hero-actions">
          <button className="btn btn-primary" onClick={() => setPage('builder')}>Build today&apos;s class</button>
          <button className="btn btn-secondary" onClick={() => setPage('library')}>Browse the library</button>
        </div>

        <div className="hero-rule" />
        <blockquote className="hero-quote">
          “Exposure and opportunity. You want to expose yourself to the problem.
          And whatever game you create needs to give you an opportunity to solve it.”
          <cite>Greg Souders</cite>
        </blockquote>
      </section>
      <div className="hero-visual">
        <img src="/img/frontpage.jpg" alt="ØkoJitsu ecological grappling" className="hero-image" />
      </div>
    </div>
  )
}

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
    <div className="memes-page">
      <h2>Memes</h2>
      <p>From the doc.</p>
      <div className="meme-grid">
        {MEME_IMAGES.map(meme => <img key={meme.src} src={meme.src} alt={meme.title} className="meme-img" loading="lazy" />)}
      </div>
    </div>
  )
}
