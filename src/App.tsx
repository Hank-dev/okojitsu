import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Game, SessionPlan } from './types'
import { CATEGORY_META } from './types'
import theoryFullData from './data/theory-full.json'
import coachingFullData from './data/coaching-full.json'
import seminarsData from './data/seminars.json'
import candidateGamesData from './data/candidate-games.json'
import { normalizeLegacyGame, SEED_GAMES } from './gameCatalogue'
import GameDetailDialog from './GameDetailDialog'
import { GameDetailInline, type SessionGameContext } from './GameDetail'
import LibraryPage from './LibraryPage'
import SeminarsPage from './SeminarsPage'
import CandidateGamesPage from './CandidateGamesPage'
import BuilderPage from './BuilderPage'
import SessionsPage from './SessionsPage'
import SessionDraftList from './SessionDraftList'
import FieldManualPage from './FieldManualPage'
import ResourcesPage from './ResourcesPage'
import AccountPage from './AccountPage'
import type { ManualArticle } from './fieldManual'
import type { Seminar } from './seminars'
import type { AccountSession } from './accounts'
import {
  api, deleteSharedGame, deleteSharedSession, errorMessage, fetchSharedGames, fetchSharedSessions, sessionDrafts,
  setSharedGameDeletionCandidate, type SharedGames,
} from './api'
import { usePolling } from './usePolling'
import { createDraftNavigation } from './draftNavigation'
import { mergeGamesWithOverrides } from './library'
import { sortSessionsByDateDescending } from './sessions'
import { CONSOLIDATED_CATEGORY_KEYS } from './gameSubcategories'
import { createBlankSessionDraft, createSessionDraftFromSession, type SessionDraft, type SessionDraftPublishMode, type SessionDraftSummary } from './sharedSessionDrafts'
import { applyTheme, readInitialTheme, THEME_OPTIONS, type ThemeMode } from './theme'

type Page = 'home' | 'theory' | 'library' | 'seminars' | 'standard' | 'candidates' | 'builder' | 'sessions' | 'coaching' | 'memes' | 'resources' | 'account'

const NAVIGATION: [Page, string][] = [
  ['home', 'Home'], ['theory', 'Theory'], ['library', 'Game Library'], ['seminars', 'Seminars'], ['standard', 'Standard Sessions'],
  ['candidates', 'Under Review'], ['builder', 'Class Builder'], ['sessions', 'Sessions'], ['coaching', 'Coaching'], ['memes', 'Memes'], ['resources', 'Resources'],
]
/** Pages only admins can see. */
const ADMIN_PAGES: ReadonlySet<Page> = new Set(['candidates'])

// The Standard class archive holds hundreds of session-only games, so it loads only when opened.
const StandardSessionsPage = lazy(() => import('./StandardSessionsPage'))

const ACCOUNT_REFRESH_MS = 30_000
const SHARED_GAMES_REFRESH_MS = 30_000
const SESSION_DRAFT_LIST_REFRESH_MS = 5_000
const NO_SHARED_GAMES: SharedGames = { games: [], categories: {}, deletedSeedGameIds: [], deletedCategoryIds: [] }

const THEORY_FULL = (theoryFullData as ManualArticle[]).filter(article => article.id !== 'hidden-logic')
const COACHING_FULL = coachingFullData as ManualArticle[]
const SEMINARS = seminarsData as Seminar[]
/** Games under review stay out of the library, the Class Builder and the generator. */
const CANDIDATE_GAMES = (candidateGamesData as Game[]).map(normalizeLegacyGame)

export default function App() {
  const [page, setPage] = useState<Page>(() => new URLSearchParams(window.location.search).has('account') ? 'account' : 'home')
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
  const [coachingArticleId, setCoachingArticleId] = useState<string | undefined>()
  const [selected, setSelected] = useState<{ game: Game; context: SessionGameContext | null } | null>(null)
  const navigation = useMemo(createDraftNavigation, [])
  const [navigationPending, setNavigationPending] = useState(false)
  const [navigationError, setNavigationError] = useState('')

  // ---------- Account ----------
  const [account, setAccount] = useState<AccountSession | null>(null)
  const [accountError, setAccountError] = useState('')
  const refreshAccount = useCallback(async () => {
    try { setAccount(await api<AccountSession>('/api/account')); setAccountError('') }
    catch (cause) { setAccountError(errorMessage(cause, 'Unable to load your account.')) }
  }, [])
  usePolling(refreshAccount, ACCOUNT_REFRESH_MS)
  const isAdmin = account?.isAdmin ?? false
  const activeUser = account?.user?.status === 'active' ? account.user : null
  const canPlan = isAdmin || Boolean(activeUser)

  // ---------- Shared games ----------
  const [shared, setShared] = useState<SharedGames>(NO_SHARED_GAMES)
  const [gameSyncError, setGameSyncError] = useState('')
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
  usePolling(refreshSharedGames, SHARED_GAMES_REFRESH_MS)
  const allGames = useMemo(() => mergeGamesWithOverrides(SEED_GAMES, shared.games, shared.deletedSeedGameIds), [shared])
  // Progression links in the game dialog also reach games under review.
  const dialogGames = useMemo(() => [...allGames, ...CANDIDATE_GAMES], [allGames])
  const deletionCandidates = useMemo(() => new Set(shared.deletionCandidateGameIds), [shared])
  const categoryMeta = useMemo(() => Object.fromEntries(Object.entries({ ...CATEGORY_META, ...shared.categories })
    .filter(([key]) => !shared.deletedCategoryIds.includes(key) && !CONSOLIDATED_CATEGORY_KEYS.has(key))), [shared])

  // Local changes win over any refresh that was already in flight.
  const changeSharedGames = (change: (current: SharedGames) => SharedGames) => {
    gameRequestIdRef.current += 1
    setShared(change)
  }
  const changeDeletionCandidate = async (id: string, candidate: boolean) => {
    await setSharedGameDeletionCandidate(id, candidate)
    changeSharedGames(current => ({
      ...current,
      deletionCandidateGameIds: [...(current.deletionCandidateGameIds ?? []).filter(other => other !== id), ...(candidate ? [id] : [])],
    }))
  }
  const removeSharedGame = async (id: string) => {
    await deleteSharedGame(id)
    changeSharedGames(current => ({
      ...current,
      games: current.games.filter(game => game.id !== id),
      deletedSeedGameIds: [...current.deletedSeedGameIds.filter(other => other !== id), id],
      deletionCandidateGameIds: current.deletionCandidateGameIds?.filter(other => other !== id),
    }))
  }

  // ---------- Sessions and session drafts ----------
  const [sessions, setSessions] = useState<SessionPlan[]>([])
  const [sessionSyncStatus, setSessionSyncStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [sessionSyncError, setSessionSyncError] = useState('')
  const sessionRequestIdRef = useRef(0)
  const sessionFailed = (cause: unknown) => {
    setSessionSyncError(errorMessage(cause, 'Unable to reach the shared session list.'))
    setSessionSyncStatus('error')
  }
  const refreshSharedSessions = useCallback(async () => {
    const requestId = ++sessionRequestIdRef.current
    setSessionSyncStatus('loading')
    setSessionSyncError('')
    try {
      const loaded = await fetchSharedSessions()
      if (requestId !== sessionRequestIdRef.current) return
      setSessions(sortSessionsByDateDescending(loaded))
      setSessionSyncStatus('ready')
    } catch (cause) {
      if (requestId === sessionRequestIdRef.current) sessionFailed(cause)
    }
  }, [])
  useEffect(() => { void refreshSharedSessions() }, [refreshSharedSessions])
  const removeSharedSession = async (id: string) => {
    try {
      await deleteSharedSession(id)
      sessionRequestIdRef.current += 1
      setSessions(current => current.filter(session => session.id !== id))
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
  const refreshLiveSessionDrafts = useCallback(async () => {
    try { setLiveSessionDrafts(await sessionDrafts.list()); setSessionDraftError('') }
    catch (cause) { setSessionDraftError(errorMessage(cause, 'Unable to load drafts.')) }
    finally { setSessionDraftsLoaded(true) }
  }, [])
  usePolling(refreshLiveSessionDrafts, SESSION_DRAFT_LIST_REFRESH_MS, canPlan)
  useEffect(() => {
    if (canPlan) return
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
      setSessions(current => sortSessionsByDateDescending([session, ...current.filter(existing => existing.id !== session.id)]))
      setPage('sessions')
    } else await refreshSharedSessions()
    setActiveSessionDraft(null)
    await refreshLiveSessionDrafts()
  }

  // ---------- Navigation ----------
  const navTo = async (next: Page) => {
    if (next === page) return true
    setNavigationPending(true)
    try {
      const saved = await navigation.navigate(() => { setPage(next); setMobileMenuOpen(false); setNavigationError('') })
      if (!saved) setNavigationError('Your latest changes could not be saved. Retry saving before leaving this editor.')
      return saved
    } catch (cause) {
      setNavigationError(errorMessage(cause, 'Unable to save your draft. Please try again.'))
      return false
    } finally {
      setNavigationPending(false)
    }
  }

  // A library game follows catalogue refreshes; a session game (possibly adjusted) is shown as saved.
  const selectGame = (game: Game, context?: SessionGameContext) => setSelected({ game, context: context ?? null })
  const selectedGame = selected && (selected.context ? selected.game : allGames.find(game => game.id === selected.game.id) ?? selected.game)
  const closeSelectedGame = () => setSelected(null)

  return (
    <div className="app">
      <header className="header">
        <div className="header-logo" onClick={() => navTo('home')}>
          <span className="header-logo-icon">Ø</span>
          <span>ØkoJitsu</span>
        </div>
        <nav className={`header-nav ${mobileMenuOpen ? 'open' : ''}`}>
          {NAVIGATION.filter(([id]) => isAdmin || !ADMIN_PAGES.has(id)).map(([id, label]) => <button key={id} className={`nav-item ${page === id ? 'active' : ''}`} onClick={() => navTo(id)}>{label}</button>)}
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
        {navigationError && <p className="builder-session-error" role="alert">{navigationError}</p>}
        {gameSyncError && <p className="builder-session-error" role="status">{gameSyncError} <button type="button" className="btn btn-secondary" onClick={() => void refreshSharedGames()}>Retry library refresh</button></p>}
        {page === 'account' && <AccountPage session={account} error={accountError} onRefresh={refreshAccount} onStartSession={() => navTo('builder')} />}
        {page === 'home' && <HomePage setPage={setPage} />}
        {page === 'theory' && <FieldManualPage articles={THEORY_FULL} mode="theory" />}
        {page === 'library' && <LibraryPage isAdmin={isAdmin} games={allGames} customGames={shared.games} sessions={sessions} categoryMeta={categoryMeta} refreshSharedGames={refreshSharedGames} onDeleteGame={removeSharedGame} deletionCandidates={deletionCandidates} onSetDeletionCandidate={changeDeletionCandidate} onGamePublished={() => { void navTo('sessions') }} registerExitGuard={navigation.register} />}
        {page === 'seminars' && <SeminarsPage seminars={SEMINARS} games={allGames} categoryMeta={categoryMeta} canPlan={canPlan} onOpenGame={selectGame} onBuildClass={session => startLiveSessionDraft(session, 'create')} />}
        {page === 'standard' && <Suspense fallback={<p className="seminars-empty">Loading Standard sessions…</p>}>
          <StandardSessionsPage libraryGames={allGames} candidateGames={CANDIDATE_GAMES} showReviewStatus={isAdmin} categoryMeta={categoryMeta} onOpenGame={selectGame} />
        </Suspense>}
        {page === 'candidates' && !isAdmin && <div className="admin-required"><h2>Admin access required</h2><p>Games under review are only visible to administrators.</p><button className="btn btn-primary" onClick={() => navTo('account')}>Sign in</button></div>}
        {page === 'candidates' && isAdmin && <CandidateGamesPage games={CANDIDATE_GAMES} categoryMeta={categoryMeta} onOpenGame={selectGame} />}
        {page === 'builder' && !canPlan && <div className="admin-required"><h2>Create your own sessions</h2><p>Sign in or create a free coach account to build and save your sessions.</p><button className="btn btn-primary" onClick={() => navTo('account')}>Sign in / Create account</button></div>}
        {page === 'builder' && canPlan && (activeSessionDraft ? (
          <BuilderPage
            key={activeSessionDraft.id}
            draft={activeSessionDraft}
            games={allGames}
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
        ) : <SessionDraftStartPanel drafts={liveSessionDrafts} error={sessionDraftError} loading={!sessionDraftsLoaded} onStart={() => startLiveSessionDraft()} onOpen={openLiveSessionDraft} />)}
        {page === 'sessions' && <SessionsPage
          isAdmin={isAdmin}
          canPlan={canPlan}
          userId={activeUser?.id}
          sessions={sessions}
          games={allGames}
          categoryMeta={categoryMeta}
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
        />}
        {page === 'coaching' && <FieldManualPage articles={COACHING_FULL} mode="coaching" initialArticleId={coachingArticleId} />}
        {page === 'memes' && <MemesPage />}
        {page === 'resources' && <ResourcesPage />}
      </main>
      {selectedGame && <GameDetailDialog title={selectedGame.title} onClose={closeSelectedGame}>
        <GameDetailInline key={selected?.context?.index ?? selectedGame.id} game={selectedGame} games={dialogGames} categoryMeta={categoryMeta} onClose={closeSelectedGame} onNavigate={selectGame} sessionContext={selected?.context} />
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

function HomePage({ setPage }: { setPage: (page: Page) => void }) {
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
          “Exposure and opportunity. You want to expose yourself to the problem.
          And whatever game you create needs to give you an opportunity to solve it.”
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
