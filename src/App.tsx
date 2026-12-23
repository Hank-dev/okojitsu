import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Game, SessionPlan } from './types'
import { CATEGORY_META, LEVEL_META } from './types'
import LazyGameDetailModal from './LazyGameDetailModal'
import type { SessionGameContext } from './GameDetail'
import SessionDraftList from './SessionDraftList'
import type { AccountSession } from './accounts'
import {
  api, deleteSharedSession, errorMessage, fetchSharedGames, fetchSharedSessions, prefetchSharedGames, prefetchSharedSessions, readCachedSharedGames, readCachedSharedSessions, sessionDrafts, setSharedGameSimplified, type SharedGames,
} from './api'
import { usePolling } from './usePolling'
import { createDraftNavigation } from './draftNavigation'
import { groupSessionGames, selectLaunchpadSession, sortSessionsByDateDescending } from './sessions'
import { embedArchivedGames } from './sessionGameVariations'
import { CONSOLIDATED_CATEGORY_KEYS } from './gameSubcategories'
import { createBlankSessionDraft, createSessionDraftFromSession, findExistingEditDraft, shouldPromptBeforeLeavingDraft, type SessionDraft, type SessionDraftPublishMode, type SessionDraftSummary } from './sharedSessionDrafts'
import type { BuilderDraftActions } from './BuilderPage'
import { applyTheme, readInitialTheme, THEME_OPTIONS, type ThemeMode } from './theme'
import { formatRouteUrl, pageDocumentTitle, parseRoute, sameRoute, type AppRoute, type Page } from './router'
import { registerUnmodifiedSeedGames } from './seedRegistry'
import { lazyPage, LoadError, LoadErrorBoundary, reloadOnceForMissingFile } from './pageLoad'

const loadLibraryPage = () => import('./LibraryPage')
const loadSeminarsPage = () => import('./SeminarsPage')
const loadBuilderPage = () => import('./BuilderPage')
const loadSessionsPage = () => import('./SessionsPage')
const loadGuidePage = () => import('./GuidePage')
const loadResourcesPage = () => import('./ResourcesPage')
const loadAccountPage = () => import('./AccountPage')
const loadCoreCatalogue = () => import('./gameCatalogueCore')
const loadExtendedCatalogue = () => import('./data/extendedSeedData')

const LibraryPage = lazyPage(loadLibraryPage)
const SeminarsPage = lazyPage(loadSeminarsPage)
const BuilderPage = lazyPage(loadBuilderPage)
const SessionsPage = lazyPage(loadSessionsPage)
const GuidePage = lazyPage(loadGuidePage)
const ResourcesPage = lazyPage(loadResourcesPage)
const AccountPage = lazyPage(loadAccountPage)

const ROUTE_LOADERS: Partial<Record<Page, () => Promise<unknown>>> = {
  library: loadLibraryPage,
  seminars: loadSeminarsPage,
  builder: loadBuilderPage,
  sessions: loadSessionsPage,
  guide: loadGuidePage,
  resources: loadResourcesPage,
  account: loadAccountPage,
}

const PAGES_NEEDING_GAMES = new Set<Page>(['library', 'builder', 'sessions', 'seminars'])
const PAGES_NEEDING_EXTENDED = new Set<Page>(['builder', 'sessions'])

let coreCataloguePromise: Promise<CatalogueBundle> | null = null
let archivedGamesPromise: Promise<Game[]> | null = null
let extendedCataloguePromise: Promise<{ extraSeedGames: Game[]; ecoSavantRetired: Game[] }> | null = null

function getCoreCatalogueBundle(): Promise<CatalogueBundle> {
  if (!coreCataloguePromise) {
    coreCataloguePromise = loadCoreCatalogue().then(mod => ({
      seedGames: mod.CORE_SEED_GAMES,
      ecoSavantRetired: EMPTY_GAMES,
      extendedLoaded: false,
      mergeGamesWithOverrides: mod.mergeGamesWithOverrides,
      mergeSavantGames: mod.mergeSavantGames,
      loadExtended: mod.loadExtendedSeedData,
    }))
  }
  return coreCataloguePromise
}

function getExtendedCatalogueData(): Promise<{ extraSeedGames: Game[]; ecoSavantRetired: Game[] }> {
  if (!extendedCataloguePromise) {
    extendedCataloguePromise = loadExtendedCatalogue().then(mod => ({
      extraSeedGames: registerUnmodifiedSeedGames(mod.EXTENDED_SEED_GAMES),
      ecoSavantRetired: registerUnmodifiedSeedGames(mod.EXTENDED_SAVANT_RETIRED_GAMES),
    }))
  }
  return extendedCataloguePromise
}

/** Games outside the library, needed only by seminars and older sessions. A failed load can be tried again. */
function getArchivedGames(): Promise<Game[]> {
  if (!archivedGamesPromise) {
    archivedGamesPromise = import('./data/archivedSeedData').then(mod => mod.ARCHIVED_SEED_GAMES)
    archivedGamesPromise.catch(() => { archivedGamesPromise = null })
  }
  return archivedGamesPromise
}

function prefetchRoute(target: Page): void {
  const loader = ROUTE_LOADERS[target]
  if (loader) void loader().catch(() => {})
  if (PAGES_NEEDING_GAMES.has(target)) void getCoreCatalogueBundle().catch(() => {})
  if (PAGES_NEEDING_EXTENDED.has(target)) void getExtendedCatalogueData().catch(() => {})
}

// Kick off the initial route's JS/CSS chunks, core catalogue, and initial API requests in parallel before React finishes mounting.
if (typeof window !== 'undefined') {
  const initialRoute = parseRoute(window.location)
  const initialPage = initialRoute.page
  prefetchRoute(initialPage)
  if (initialPage === 'library' && initialRoute.itemId) void getExtendedCatalogueData().catch(() => {})
  if (PAGES_NEEDING_GAMES.has(initialPage)) prefetchSharedGames()
  if (initialPage === 'home' || initialPage === 'sessions' || initialPage === 'builder' || initialPage === 'library') {
    prefetchSharedSessions()
  }
}

const NAVIGATION: [Page, string][] = [
  ['guide', 'Guide'], ['library', 'Game Library'],
  ['sessions', 'Sessions'], ['resources', 'Resources'],
]

const ACCOUNT_REFRESH_MS = 30_000
const SHARED_GAMES_REFRESH_MS = 30_000
const SHARED_SESSIONS_REFRESH_MS = 60_000
const SESSION_DRAFT_LIST_REFRESH_MS = 5_000
const NO_SHARED_GAMES: SharedGames = { games: [], categories: {}, deletedSeedGameIds: [], deletedCategoryIds: [], simplifiedGameIds: [] }
const EMPTY_GAMES: Game[] = []
const EMPTY_IDS: string[] = []

type CatalogueBundle = {
  seedGames: Game[]
  ecoSavantRetired: Game[]
  extendedLoaded: boolean
  mergeGamesWithOverrides: (seedGames: Game[], customGames: Game[], deletedSeedGameIds?: string[]) => Game[]
  mergeSavantGames: (activeGames: readonly Game[], savantRetiredGames: readonly Game[], deletedSeedGameIds?: readonly string[]) => Game[]
  loadExtended: () => Promise<{ extraSeedGames: Game[]; ecoSavantRetired: Game[] }>
}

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
  const [seminarSearchText, setSeminarSearchText] = useState<ReadonlyMap<string, string> | null>(null)
  const seminarSearchLoadingRef = useRef(false)
  const ensureSeminarSearch = useCallback(() => {
    if (seminarSearchText || seminarSearchLoadingRef.current) return
    seminarSearchLoadingRef.current = true
    void import('./seminarAppearances')
      .then(mod => mod.loadSeminarIndex())
      .then(({ searchTextByGameId }) => { setSeminarSearchText(searchTextByGameId) })
      .catch(() => { seminarSearchLoadingRef.current = false })
  }, [seminarSearchText])
  const navigation = useMemo(createDraftNavigation, [])
  const [navigationPending, setNavigationPending] = useState(false)
  const [navigationError, setNavigationError] = useState('')
  const [failedNavTarget, setFailedNavTarget] = useState<AppRoute | null>(null)

  // ---------- Lazy game catalogue (two-stage: lean Core first, Extended on demand) ----------
  const [catalogue, setCatalogue] = useState<CatalogueBundle | null>(null)
  const [catalogueFailed, setCatalogueFailed] = useState(false)
  const [extendedWanted, setExtendedWanted] = useState(false)
  const needsGames = page === 'library' || page === 'builder' || page === 'sessions' || page === 'seminars'
  const ensureFullCatalogue = useCallback(() => {
    setExtendedWanted(true)
    void getExtendedCatalogueData().catch(() => {})
  }, [])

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
  const [shared, setShared] = useState<SharedGames>(() => readCachedSharedGames() ?? NO_SHARED_GAMES)
  const hasPromotedSimplified = (shared.simplifiedGameIds?.length ?? 0) > 0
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
  const needsExtended = extendedWanted || hasPromotedSimplified || page === 'builder' || page === 'sessions' || (page === 'library' && Boolean(itemId))
  useEffect(() => {
    if (!needsGames) return
    let cancelled = false
    const onFailed = () => {
      // Without a catalogue the page is still empty, so reloading loses nothing; otherwise only say so.
      if (!cancelled && (catalogue || !reloadOnceForMissingFile())) setCatalogueFailed(true)
    }
    if (!catalogue) {
      void getCoreCatalogueBundle().then(core => {
        if (cancelled) return
        if (!needsExtended) {
          setCatalogue(core)
          return
        }
        return getExtendedCatalogueData().then(extra => {
          if (cancelled) return
          setCatalogue({
            ...core,
            seedGames: [...core.seedGames, ...extra.extraSeedGames],
            ecoSavantRetired: extra.ecoSavantRetired,
            extendedLoaded: true,
          })
        })
      }).catch(onFailed)
    } else if (needsExtended && !catalogue.extendedLoaded) {
      void getExtendedCatalogueData().then(extra => {
        if (cancelled) return
        setCatalogue(current => !current || current.extendedLoaded ? current : {
          ...current,
          seedGames: [...current.seedGames, ...extra.extraSeedGames],
          ecoSavantRetired: extra.ecoSavantRetired,
          extendedLoaded: true,
        })
      }).catch(onFailed)
    }
    return () => { cancelled = true }
  }, [needsGames, needsExtended, catalogue])
  const allGames = useMemo(
    () => catalogue ? catalogue.mergeGamesWithOverrides(seedGames, shared.games, shared.deletedSeedGameIds) : EMPTY_GAMES,
    [catalogue, seedGames, shared],
  )
  const savantGames = useMemo(
    () => catalogue ? catalogue.mergeSavantGames(allGames, ecoSavantRetired, shared.deletedSeedGameIds) : EMPTY_GAMES,
    [catalogue, allGames, ecoSavantRetired, shared.deletedSeedGameIds],
  )
  const categoryMeta = useMemo(() => Object.fromEntries(Object.entries({ ...CATEGORY_META, ...shared.categories })
    .filter(([key]) => !shared.deletedCategoryIds.includes(key) && !CONSOLIDATED_CATEGORY_KEYS.has(key))), [shared])

  // ---------- Sessions and session drafts ----------
  const initialCachedSessions = useMemo(() => readCachedSharedSessions(), [])
  const [sessions, setSessions] = useState<SessionPlan[]>(() => initialCachedSessions ? sortSessionsByDateDescending(initialCachedSessions) : [])
  const [sessionSyncStatus, setSessionSyncStatus] = useState<'loading' | 'ready' | 'error'>(() => initialCachedSessions ? 'ready' : 'loading')
  const [sessionSyncError, setSessionSyncError] = useState('')
  const sessionRequestIdRef = useRef(0)
  const lastSessionsRef = useRef<SessionPlan[] | null>(initialCachedSessions)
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
  const [busyDraftId, setBusyDraftId] = useState<string | null>(null)
  const [pendingLeaveNav, setPendingLeaveNav] = useState<{ target: AppRoute; draft: SessionDraft; error: string; publishing: boolean } | null>(null)
  const builderActionsRef = useRef<BuilderDraftActions | null>(null)
  const pendingLeaveTargetRef = useRef<AppRoute | null>(null)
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

  // ---------- Games outside the library, for seminars and older sessions ----------
  const [archivedGames, setArchivedGames] = useState<Game[]>(EMPTY_GAMES)
  const libraryIds = useMemo(() => new Set(allGames.map(game => game.id)), [allGames])
  const needsArchive = page === 'seminars' || (page === 'sessions' && Boolean(catalogue?.extendedLoaded) && sessions.some(session =>
    session.games.some(slot => slot.kind !== 'technique' && !slot.variation && !slot.snapshot && !libraryIds.has(slot.gameId))))
  useEffect(() => {
    if (!needsArchive || archivedGames.length) return
    let cancelled = false
    void getArchivedGames().then(games => { if (!cancelled) setArchivedGames(games) }).catch(() => {})
    return () => { cancelled = true }
  }, [needsArchive, archivedGames])
  const viewableGames = useMemo(
    () => archivedGames.length ? [...allGames, ...archivedGames.filter(game => !libraryIds.has(game.id))] : allGames,
    [allGames, archivedGames, libraryIds],
  )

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
  const startLiveSessionDraft = async (source?: SessionPlan, publishMode: SessionDraftPublishMode = 'create') => {
    if (source && publishMode === 'replace') {
      let drafts = liveSessionDrafts
      if (!sessionDraftsLoaded) {
        try { drafts = await sessionDrafts.list() } catch {}
      }
      const existing = findExistingEditDraft(drafts, source.id)
      if (existing) {
        openLiveSessionDraft(existing.id)
        return
      }
    }
    let draftSource = source
    if (source?.games.some(slot => slot.kind !== 'technique' && !slot.variation && !slot.snapshot && !libraryIds.has(slot.gameId))) {
      try {
        const archived = new Map((await getArchivedGames()).map(game => [game.id, game]))
        draftSource = { ...source, games: embedArchivedGames(source.games, libraryIds, archived) }
      } catch (cause) {
        setSessionDraftError(errorMessage(cause, 'Unable to load the games in this session.'))
        return
      }
    }
    const id = `session-draft-${crypto.randomUUID()}`
    void openSessionDraft(() => sessionDrafts.create(draftSource ? createSessionDraftFromSession(id, draftSource, publishMode) : createBlankSessionDraft(id)), 'Unable to start a shared session draft.')
  }
  const openLiveSessionDraft = (id: string) => void openSessionDraft(() => sessionDrafts.get(id), 'Unable to open that shared session draft.')
  const publishLiveSessionDraft = async (draft: SessionDraftSummary) => {
    if (busyDraftId) return
    setBusyDraftId(draft.id)
    setSessionDraftError('')
    try {
      const published = await sessionDrafts.publish(draft.id)
      setSessions(current => {
        const next = sortSessionsByDateDescending([published, ...current.filter(existing => existing.id !== published.id)])
        lastSessionsRef.current = next
        return next
      })
      if (activeSessionDraft?.id === draft.id) setActiveSessionDraft(null)
      await refreshLiveSessionDrafts()
    } catch (cause) {
      setSessionDraftError(errorMessage(cause, 'Unable to publish that session draft.'))
    } finally {
      setBusyDraftId(null)
    }
  }
  const discardLiveSessionDraft = async (draft: SessionDraftSummary) => {
    if (busyDraftId) return
    const label = draft.title.trim() || 'Untitled session'
    if (!window.confirm(`Discard draft “${label}”?`)) return
    setBusyDraftId(draft.id)
    setSessionDraftError('')
    try {
      await sessionDrafts.remove(draft.id)
      if (activeSessionDraft?.id === draft.id) setActiveSessionDraft(null)
      await refreshLiveSessionDrafts()
    } catch (cause) {
      setSessionDraftError(errorMessage(cause, 'Unable to discard that session draft.'))
    } finally {
      setBusyDraftId(null)
    }
  }
  const finishLiveSessionDraft = async (session?: SessionPlan) => {
    const leaveTarget = pendingLeaveTargetRef.current
    pendingLeaveTargetRef.current = null
    if (session) {
      setSessions(current => {
        const next = sortSessionsByDateDescending([session, ...current.filter(existing => existing.id !== session.id)])
        lastSessionsRef.current = next
        return next
      })
      if (leaveTarget) {
        if (leaveTarget.page === 'sessions' && !leaveTarget.itemId) setPage('sessions', session.id)
        else setPage(leaveTarget.page, leaveTarget.itemId)
      } else {
        setPage('sessions', session.id)
      }
    } else await refreshSharedSessions()
    setPendingLeaveNav(null)
    setActiveSessionDraft(null)
    await refreshLiveSessionDrafts()
  }

  // The builder has no tab of its own: closing or discarding a class returns to Sessions.
  const builderWasOpenRef = useRef(false)
  useEffect(() => {
    if (activeSessionDraft) { builderWasOpenRef.current = true; return }
    if (!builderWasOpenRef.current) return
    builderWasOpenRef.current = false
    // Both checks: during browser Back the URL has already moved on while the route has not.
    if (routeRef.current.page === 'builder' && parseRoute(window.location).page === 'builder') setPage('sessions', undefined, 'replace')
  }, [activeSessionDraft, setPage])

  // ---------- Navigation ----------
  const navTo = async (next: Page, nextItemId?: string) => {
    const target: AppRoute = nextItemId ? { page: next, itemId: nextItemId } : { page: next }
    if (sameRoute(target, routeRef.current)) return true
    setNavigationPending(true)
    try {
      let promptDraft: SessionDraft | null = null
      const saved = await navigation.navigate(() => {
        const live = routeRef.current.page === 'builder' && next !== 'builder' ? builderActionsRef.current?.getDraft() ?? null : null
        if (live && shouldPromptBeforeLeavingDraft(live, lastSessionsRef.current ?? [])) {
          promptDraft = live
          return
        }
        setPage(next, nextItemId)
        setMobileMenuOpen(false)
        setNavigationError('')
        setFailedNavTarget(null)
      })
      if (promptDraft) {
        setPendingLeaveNav({ target, draft: promptDraft, error: '', publishing: false })
        return false
      }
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

  const publishAndLeave = async () => {
    if (!pendingLeaveNav || pendingLeaveNav.publishing) return
    const actions = builderActionsRef.current
    if (!actions) return
    setPendingLeaveNav(current => current ? { ...current, publishing: true, error: '' } : null)
    pendingLeaveTargetRef.current = pendingLeaveNav.target
    const result = await actions.publish()
    if (!result.session) {
      pendingLeaveTargetRef.current = null
      setPendingLeaveNav(current => current ? { ...current, publishing: false, error: result.error || 'Unable to publish the session.' } : null)
    }
  }

  const keepDraftAndLeave = () => {
    if (!pendingLeaveNav || pendingLeaveNav.publishing) return
    const { target } = pendingLeaveNav
    setPendingLeaveNav(null)
    setPage(target.page, target.itemId)
    setMobileMenuOpen(false)
    setNavigationError('')
    setFailedNavTarget(null)
  }

  useEffect(() => {
    if (!pendingLeaveNav) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !pendingLeaveNav.publishing) setPendingLeaveNav(null)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [pendingLeaveNav])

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
  const pageFallback = needsGames && !catalogue && catalogueFailed ? null : <div className="page-loading" role="status">Loading…</div>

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
          {NAVIGATION.map(([id, label]) => <button key={id} className={`nav-item ${page === id || (id === 'resources' && (page === 'memes' || page === 'seminars')) || (id === 'sessions' && page === 'builder') ? 'active' : ''}`} onPointerEnter={() => prefetchRoute(id)} onFocus={() => prefetchRoute(id)} onClick={() => navTo(id)}>{label}</button>)}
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
        <button className={`admin-control ${canPlan ? 'admin-active' : ''}`} onPointerEnter={() => prefetchRoute('account')} onFocus={() => prefetchRoute('account')} onClick={() => navTo('account')}>{isAdmin ? 'Admin account' : account?.user ? 'My account' : 'Sign in'}</button>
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
        {needsGames && catalogueFailed && <LoadError>{catalogue ? 'Some games did not load.' : 'The games did not load.'}</LoadError>}
        <LoadErrorBoundary key={page} message="This page did not load.">
        <Suspense fallback={pageFallback}>
          {page === 'account' && <AccountPage session={account} error={accountError} onRefresh={refreshAccount} onStartSession={() => navTo('builder')} />}
          {page === 'home' && <HomePage
            sessions={sessions}
            sessionsLoading={sessionSyncStatus === 'loading'}
            drafts={canPlan ? liveSessionDrafts : []}
            busyDraftId={busyDraftId}
            canPlan={canPlan}
            setPage={(next, nextItemId) => { void navTo(next, nextItemId) }}
            onRunSession={runSessionFromHome}
            onOpenDraft={openLiveSessionDraft}
            onPublishDraft={draft => { void publishLiveSessionDraft(draft) }}
            onDiscardDraft={draft => { void discardLiveSessionDraft(draft) }}
          />}
          {page === 'guide' && <GuidePage initialArticleId={itemId} onSelectArticle={id => syncSubRoute('guide', id)} onNavigatePath={pathname => { const target = parseRoute({ pathname }); void navTo(target.page, target.itemId) }} />}
          {page === 'library' && (catalogue ? <LibraryPage isAdmin={isAdmin} games={allGames} savantGames={savantGames} customGames={shared.games} sessions={sessions} seminarSearchText={seminarSearchText} onEnsureSeminarSearch={ensureSeminarSearch} onEnsureFullCatalogue={ensureFullCatalogue} categoryMeta={categoryMeta} promotedSimplifiedIds={promotedSimplifiedIds} pendingSimplifiedIds={pendingSimplifiedIds} onToggleSimplified={isAdmin ? toggleSimplifiedGame : undefined} refreshSharedGames={refreshSharedGames} onOpenSeminar={openSeminarBlock} registerExitGuard={navigation.register} initialGameId={itemId} onGameRouteChange={id => syncSubRoute('library', id)} /> : pageFallback)}
          {page === 'seminars' && (catalogue ? <SeminarsPage games={viewableGames} categoryMeta={categoryMeta} canPlan={canPlan} onOpenGame={selectGame} onBuildClass={session => startLiveSessionDraft(session, 'create')} initialSeminarId={itemId} initialBlockId={pendingSeminarBlockId ?? undefined} onBlockConsumed={consumePendingSeminarBlock} onSeminarRouteChange={id => syncSubRoute('seminars', id)} /> : pageFallback)}
          {page === 'builder' && !canPlan && <div className="admin-required"><h2>Create your own sessions</h2><p>Sign in or create a free coach account to build and save your sessions.</p><button className="btn btn-primary" onClick={() => navTo('account')}>Sign in / Create account</button></div>}
          {page === 'builder' && canPlan && (activeSessionDraft ? (
            catalogue ? <BuilderPage
              key={activeSessionDraft.id}
              draft={activeSessionDraft}
              games={allGames}
              savantGames={savantGames}
              sessions={sessions}
              seminarSearchText={seminarSearchText}
              onEnsureSeminarSearch={ensureSeminarSearch}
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
              onOpenSeminar={openSeminarBlock}
              registerExitGuard={navigation.register}
              onDraftSaved={setActiveSessionDraft}
              builderActionsRef={builderActionsRef}
            /> : pageFallback
          ) : <SessionDraftStartPanel
            drafts={liveSessionDrafts}
            error={sessionDraftError}
            loading={!sessionDraftsLoaded}
            busyDraftId={busyDraftId}
            onStart={() => { void startLiveSessionDraft() }}
            onOpen={openLiveSessionDraft}
            onPublish={draft => { void publishLiveSessionDraft(draft) }}
            onDiscard={draft => { void discardLiveSessionDraft(draft) }}
          />)}
          {page === 'sessions' && (catalogue ? <SessionsPage
            isAdmin={isAdmin}
            canPlan={canPlan}
            userId={activeUser?.id}
            sessions={sessions}
            games={viewableGames}
            savantGames={viewableGames}
            syncStatus={sessionSyncStatus}
            syncError={sessionSyncError}
            onRetry={refreshSharedSessions}
            onDeleteSession={removeSharedSession}
            liveSessionDrafts={liveSessionDrafts}
            sessionDraftError={sessionDraftError}
            sessionDraftLoading={!sessionDraftsLoaded}
            busyDraftId={busyDraftId}
            onStartLiveSessionDraft={() => { void startLiveSessionDraft() }}
            onOpenLiveSessionDraft={openLiveSessionDraft}
            onPublishLiveSessionDraft={draft => { void publishLiveSessionDraft(draft) }}
            onDiscardLiveSessionDraft={draft => { void discardLiveSessionDraft(draft) }}
            onEdit={session => { void startLiveSessionDraft(session, 'replace') }}
            onCopyEdit={session => { void startLiveSessionDraft(session, 'create') }}
            onOpenGame={selectGame}
            initialSessionId={itemId}
            autoRunSessionId={pendingRunSessionId}
            onAutoRunConsumed={consumePendingRun}
            onSessionRouteChange={id => syncSubRoute('sessions', id)}
          /> : pageFallback)}
          {page === 'memes' && <MemesPage />}
          {page === 'resources' && <ResourcesPage onOpenSeminars={() => { void navTo('seminars') }} />}
        </Suspense>
        </LoadErrorBoundary>
      </main>
      {selectedGame && <LazyGameDetailModal game={selectedGame} games={allGames} categoryMeta={categoryMeta} context={selected?.context} onClose={closeSelectedGame} onNavigate={selectGame} onOpenSeminar={openSeminarBlock} />}
      {pendingLeaveNav && (
        <div className="session-leave-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !pendingLeaveNav.publishing) setPendingLeaveNav(null) }}>
          <section className="session-leave-prompt" role="dialog" aria-modal="true" aria-labelledby="session-leave-prompt-title">
            <button type="button" className="session-leave-close" aria-label="Stay in builder" disabled={pendingLeaveNav.publishing} onClick={() => setPendingLeaveNav(null)}>×</button>
            <h2 id="session-leave-prompt-title">
              {pendingLeaveNav.draft.publishMode === 'replace' ? 'Publish changes before leaving?' : 'Publish session before leaving?'}
            </h2>
            <p className="session-leave-prompt-copy">
              {pendingLeaveNav.draft.publishMode === 'replace'
                ? `“${pendingLeaveNav.draft.session.title.trim() || 'This session'}” has unpublished edits. The live session won’t update until you publish.`
                : `“${pendingLeaveNav.draft.session.title.trim() || 'Untitled session'}” is still a draft and won’t appear in Sessions until you publish.`}
            </p>
            {pendingLeaveNav.error && <p className="builder-session-error" role="alert">{pendingLeaveNav.error}</p>}
            <div className="session-leave-prompt-actions">
              <button type="button" className="btn btn-primary" disabled={pendingLeaveNav.publishing} onClick={() => { void publishAndLeave() }}>
                {pendingLeaveNav.publishing ? 'Publishing…' : pendingLeaveNav.draft.publishMode === 'replace' ? 'Publish changes' : 'Publish session'}
              </button>
              <button type="button" className="btn btn-secondary" disabled={pendingLeaveNav.publishing} onClick={keepDraftAndLeave}>
                Keep as draft
              </button>
              <button type="button" className="btn btn-secondary" disabled={pendingLeaveNav.publishing} onClick={() => setPendingLeaveNav(null)}>
                Stay in builder
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

function SessionDraftStartPanel({ drafts, error, loading, busyDraftId, onStart, onOpen, onPublish, onDiscard }: {
  drafts: SessionDraftSummary[]
  error: string
  loading: boolean
  busyDraftId?: string | null
  onStart: () => void
  onOpen: (id: string) => void
  onPublish?: (draft: SessionDraftSummary) => void
  onDiscard?: (draft: SessionDraftSummary) => void
}) {
  const showDraftsCard = drafts.length > 0 || Boolean(error)

  return (
    <section className="builder-layout builder-start-layout" aria-labelledby="shared-session-drafts-heading">
      <div className="builder-main">
        <div className="card builder-start-card">
          <h1 id="shared-session-drafts-heading">Plan a session</h1>
          <button type="button" className="btn btn-primary" onClick={onStart}>Start a session</button>
        </div>
        {showDraftsCard && (
          <div className="card builder-start-card">
            <div className="builder-start-heading">
              <div><p className="sessions-eyebrow">Live session drafts</p><h2>Continue planning</h2></div>
              {drafts.length > 0 && !error && <span>{drafts.length} {drafts.length === 1 ? 'draft' : 'drafts'}</span>}
            </div>
            <SessionDraftList drafts={drafts} error={error} loading={loading} busyDraftId={busyDraftId} onOpen={onOpen} onPublish={onPublish} onDiscard={onDiscard} />
          </div>
        )}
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
  busyDraftId,
  canPlan,
  setPage,
  onRunSession,
  onOpenDraft,
  onPublishDraft,
  onDiscardDraft,
}: {
  sessions: SessionPlan[]
  sessionsLoading: boolean
  drafts: SessionDraftSummary[]
  busyDraftId?: string | null
  canPlan: boolean
  setPage: (page: Page, itemId?: string) => void
  onRunSession: (session: SessionPlan) => void
  onOpenDraft: (id: string) => void
  onPublishDraft?: (draft: SessionDraftSummary) => void
  onDiscardDraft?: (draft: SessionDraftSummary) => void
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
                  {formatLaunchpadDate(launchpad.session.date)} · {LEVEL_META[launchpad.session.level]?.label ?? launchpad.session.level}
                </span>
              </div>
              <strong className="home-launchpad-title">{launchpad.session.title}</strong>
              {launchpad.session.focus && <p className="home-launchpad-focus">{launchpad.session.focus}</p>}
              <div className="home-launchpad-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={launchpadBlocks === 0}
                  onPointerEnter={() => prefetchRoute('sessions')}
                  onClick={() => onRunSession(launchpad.session)}
                >
                  Run class
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onPointerEnter={() => prefetchRoute('sessions')}
                  onClick={() => setPage('sessions', launchpad.session.id)}
                >
                  Open plan
                </button>
                <button
                  type="button"
                  className="home-launchpad-link"
                  onPointerEnter={() => prefetchRoute('sessions')}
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
              {visibleDrafts.map(draft => {
                const isEdit = draft.publishMode === 'replace'
                const busy = busyDraftId === draft.id
                return (
                  <div key={draft.id} className="home-launchpad-draft-row">
                    <div className="home-launchpad-draft-copy">
                      <span className="session-draft-title-line">
                        <strong>{draft.title.trim() || 'Untitled session'}</strong>
                        {isEdit && <span className="session-draft-badge">Unpublished edit</span>}
                      </span>
                      <span>Updated {formatLaunchpadDate(draft.updatedAt)}</span>
                    </div>
                    <div className="home-launchpad-draft-actions">
                      {onPublishDraft && (
                        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onPublishDraft(draft)}>
                          {busy ? 'Working…' : isEdit ? 'Publish edits' : 'Publish'}
                        </button>
                      )}
                      <button type="button" className="btn btn-secondary" onClick={() => onOpenDraft(draft.id)}>
                        Resume
                      </button>
                      {onDiscardDraft && (
                        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => onDiscardDraft(draft)}>
                          Discard
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="hero-actions">
          <button className="btn btn-primary" onPointerEnter={() => prefetchRoute('builder')} onClick={() => setPage('builder')}>Build today&apos;s class</button>
          <button className="btn btn-secondary" onPointerEnter={() => prefetchRoute('library')} onClick={() => setPage('library')}>Browse the library</button>
        </div>

      </section>
      <div className="hero-visual">
        <picture>
          <source
            type="image/avif"
            srcSet="/img/frontpage-480.avif 480w, /img/frontpage-760.avif 760w"
            sizes="(max-width: 768px) 92vw, 480px"
          />
          <source
            type="image/webp"
            srcSet="/img/frontpage-480.webp 480w, /img/frontpage.webp 760w"
            sizes="(max-width: 768px) 92vw, 480px"
          />
          <img
            src="/img/frontpage.jpg"
            alt="ØkoJitsu ecological grappling"
            className="hero-image"
            width={760}
            height={1140}
            fetchPriority="high"
            decoding="async"
          />
        </picture>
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
        {MEME_IMAGES.map(meme => (
          <picture key={meme.src}>
            <source srcSet={meme.src.replace(/\.jpg$/, '.webp')} type="image/webp" />
            <img src={meme.src} alt={meme.title} className="meme-img" loading="lazy" decoding="async" />
          </picture>
        ))}
      </div>
    </div>
  )
}
