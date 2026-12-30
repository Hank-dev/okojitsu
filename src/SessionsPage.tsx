import { useEffect, useMemo, useRef, useState } from 'react'
import type { Game, SessionGame, SessionPlan } from './types'
import { LEVEL_META } from './types'
import { getPrimaryPositionLabel } from './primaryPosition'
import type { FinderPlace } from './finderPlace'
import type { SeriesPlaces } from './seriesPlaces'
import { normalizeLegacyGame } from './legacyCategories'
import type { SessionDraftSummary } from './sharedSessionDrafts'
import SessionDraftList from './SessionDraftList'
import { filterSessions } from './library'
import { buildSessionTimeline, resolveActiveSession } from './sessions'
import { resolveSessionGame } from './sessionGameVariations'
import RunClass, { openTimerAlerts } from './RunClass'
import type { TimerAlertEngine } from './timerAlerts'
import './sessions.css'
import { canManageSession } from './accounts'
import ClassReviewForm from './ClassReviewForm'
import { VERDICT_LABELS, type ClassReview, type ClassReviewText } from './classReviews'

type Props = {
  isAdmin: boolean
  canPlan: boolean
  userId?: string
  sessions: SessionPlan[]
  games: Game[]
  seriesPlaces?: SeriesPlaces
  syncStatus: 'loading' | 'ready' | 'error'
  syncError: string
  onRetry: () => void
  onDeleteSession: (id: string) => Promise<void>
  classReviews: ReadonlyMap<string, ClassReview>
  onSaveReview: (sessionId: string, text: ClassReviewText, replaces: string | null) => Promise<void>
  liveSessionDrafts: SessionDraftSummary[]
  sessionDraftError: string
  sessionDraftLoading?: boolean
  busyDraftId?: string | null
  onStartLiveSessionDraft: () => void
  onOpenLiveSessionDraft: (id: string) => void
  onPublishLiveSessionDraft?: (draft: SessionDraftSummary) => void
  onDiscardLiveSessionDraft?: (draft: SessionDraftSummary) => void
  onEdit: (session: SessionPlan) => void
  onCopyEdit: (session: SessionPlan) => void
  onOpenGame: (game: Game, context: { games: (Game | undefined)[]; index: number }) => void
  initialSessionId?: string
  autoRunSessionId?: string | null
  onAutoRunConsumed?: () => void
  onSessionRouteChange?: (sessionId: string) => void
}

function formatSessionDate(value: string) {
  const dateOnly = value.slice(0, 10)
  const parsed = new Date(`${dateOnly}T00:00:00Z`)
  if (!Number.isFinite(parsed.getTime())) return value
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(parsed)
}

function NewSessionButton({ className, onClick }: { className: string; onClick: () => void }) {
  return (
    <button type="button" className={`sessions-icon-btn ${className}`} aria-label="Create new session" title="Create new session" onClick={onClick}>
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M8 2.5v11M2.5 8h11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </button>
  )
}

function SearchIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10.75 10.75L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function SharedSessionNotice({ syncStatus, syncError, onRetry }: Pick<Props, 'syncStatus' | 'syncError' | 'onRetry'>) {
  if (syncStatus !== 'error') return null
  return (
    <section className="shared-sessions-notice is-error" aria-live="polite">
      <div><strong>Shared sessions are unavailable.</strong><p>{syncError || 'Check your connection and try again.'}</p><button type="button" className="btn btn-secondary" onClick={onRetry}>Try again</button></div>
    </section>
  )
}

function LiveSessionDrafts({ drafts, error, loading, busyDraftId, onOpen, onPublish, onDiscard }: {
  drafts: SessionDraftSummary[]
  error: string
  loading: boolean
  busyDraftId?: string | null
  onOpen: (id: string) => void
  onPublish?: (draft: SessionDraftSummary) => void
  onDiscard?: (draft: SessionDraftSummary) => void
}) {
  const [open, setOpen] = useState(false)
  const hasDrafts = drafts.length > 0
  const hasExpandable = hasDrafts || Boolean(error)

  useEffect(() => {
    if (!hasExpandable && open) setOpen(false)
  }, [hasExpandable, open])

  if (!hasExpandable) return null

  return (
    <section className="session-drafts-bar" aria-label="Session drafts">
      <button
        type="button"
        className="session-drafts-toggle"
        aria-expanded={open}
        aria-controls="live-session-drafts-panel"
        onClick={() => setOpen(v => !v)}
      >
        <span className="session-drafts-toggle-label">{hasDrafts ? `Drafts (${drafts.length})` : 'Drafts unavailable'}</span>
        <span className="session-drafts-toggle-action">
          <span>{open ? 'Hide' : 'Show'}</span>
          <span className="session-drafts-toggle-icon" aria-hidden="true">{open ? '▲' : '▼'}</span>
        </span>
      </button>
      {open && (
        <div id="live-session-drafts-panel" className="session-drafts-panel">
          <SessionDraftList drafts={drafts} error={error} loading={loading} busyDraftId={busyDraftId} onOpen={onOpen} onPublish={onPublish} onDiscard={onDiscard} />
        </div>
      )}
    </section>
  )
}

function sessionGameCategory(slot: SessionGame, savedGame: Game | undefined, games: ReadonlyMap<string, Game>, seriesPlaceOf: (game: Game) => FinderPlace | undefined): string {
  const game = games.get(slot.gameId) ?? (savedGame && normalizeLegacyGame({ ...savedGame, id: slot.gameId }))
  return (game && getPrimaryPositionLabel(game, seriesPlaceOf(game))) ?? 'Game'
}

export default function SessionsPage({ isAdmin, canPlan, userId, sessions, games, seriesPlaces, syncStatus, syncError, onRetry, onDeleteSession, classReviews, onSaveReview, liveSessionDrafts, sessionDraftError, sessionDraftLoading = false, busyDraftId = null, onStartLiveSessionDraft, onOpenLiveSessionDraft, onPublishLiveSessionDraft, onDiscardLiveSessionDraft, onEdit, onCopyEdit, onOpenGame, initialSessionId, autoRunSessionId, onAutoRunConsumed, onSessionRouteChange }: Props) {
  const [scope, setScope] = useState<'all' | 'mine'>('all')
  // The list of series is large, so it is only loaded when a series has been moved.
  const [seriesPlaceOf, setSeriesPlaceOf] = useState<(game: Game) => FinderPlace | undefined>(() => () => undefined)
  useEffect(() => {
    if (!seriesPlaces || !Object.keys(seriesPlaces).length) return
    let cancelled = false
    void import('./seriesPlaces').then(({ getMovedSeries, getPlaceFromSeries }) => {
      const moved = getMovedSeries(seriesPlaces)
      if (!cancelled) setSeriesPlaceOf(() => (game: Game) => getPlaceFromSeries(game, moved))
    }).catch(() => {}) // the labels then show where the games were before
    return () => { cancelled = true }
  }, [seriesPlaces])
  const [activeId, setActiveId] = useState(initialSessionId || (sessions[0]?.id ?? ''))
  useEffect(() => {
    if (initialSessionId) setActiveId(current => current === initialSessionId ? current : initialSessionId)
  }, [initialSessionId])
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const searchTriggerRef = useRef<HTMLButtonElement>(null)
  const [browserOpen, setBrowserOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [editChoiceOpen, setEditChoiceOpen] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [runAlerts, setRunAlerts] = useState<TimerAlertEngine | null>(null) // set while a class is running
  useEffect(() => () => runAlerts?.dispose(), [runAlerts])
  const runTriggerRef = useRef<HTMLButtonElement>(null)

  const visibleSessions = useMemo(() => filterSessions(scope === 'mine' && userId ? sessions.filter(session => session.ownerId === userId) : sessions, games, query), [sessions, games, query, scope, userId])
  const active = resolveActiveSession(sessions, activeId)
  const gameById = useMemo(() => new Map(games.map(game => [game.id, game])), [games])
  const timeline = useMemo(() => active ? buildSessionTimeline(active) : [], [active])

  useEffect(() => {
    if (active && active.id !== activeId) setActiveId(active.id)
  }, [active, activeId])

  useEffect(() => {
    if (!menuOpen) return
    const close = () => setMenuOpen(false)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [menuOpen])

  useEffect(() => {
    if (!editChoiceOpen) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setEditChoiceOpen(false) }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [editChoiceOpen])

  useEffect(() => {
    if (!autoRunSessionId || active?.id !== autoRunSessionId) return
    if (timeline.length > 0) setRunAlerts(openTimerAlerts(active.id))
    onAutoRunConsumed?.()
  }, [autoRunSessionId, active, timeline.length, onAutoRunConsumed])

  const closeRun = () => {
    setRunAlerts(null)
    window.setTimeout(() => runTriggerRef.current?.focus(), 0)
  }

  const openSearch = () => {
    setSearchOpen(true)
    window.requestAnimationFrame(() => searchInputRef.current?.focus())
  }

  const closeSearch = () => {
    setQuery('')
    setSearchOpen(false)
    window.requestAnimationFrame(() => searchTriggerRef.current?.focus())
  }

  const selectSession = (session: SessionPlan) => {
    setActiveId(session.id)
    setBrowserOpen(false)
    onSessionRouteChange?.(session.id)
  }

  if (syncStatus === 'loading') return <div className="page-loading" role="status">Loading…</div>
  if (!active) return (
    <div className="sessions-empty-page">
      <div className="sessions-empty-header">
        <h1>My Sessions</h1>
        {canPlan && (
          <NewSessionButton className="sessions-new-btn" onClick={onStartLiveSessionDraft} />
        )}
      </div>
      <SharedSessionNotice syncStatus={syncStatus} syncError={syncError} onRetry={onRetry} />
      {canPlan && <LiveSessionDrafts drafts={liveSessionDrafts} error={sessionDraftError} loading={sessionDraftLoading} busyDraftId={busyDraftId} onOpen={onOpenLiveSessionDraft} onPublish={onPublishLiveSessionDraft} onDiscard={onDiscardLiveSessionDraft} />}
      <div className="empty-state"><div className="empty-state-icon" aria-hidden="true">📋</div><h2>{syncStatus === 'error' ? 'Could not load sessions' : 'No sessions yet'}</h2><p>{syncStatus === 'error' ? 'Try again to reconnect to the shared class list.' : 'Build a class to create the first shared session.'}</p></div>
    </div>
  )

  const sessionGames = active.games.map(slot => resolveSessionGame(slot, gameById))
  const canManage = canManageSession(isAdmin, userId, active.ownerId)
  const review = classReviews.get(active.id)
  const saveReview = (text: ClassReviewText, replaces: string | null) => onSaveReview(active.id, text, replaces)
  const reviewGames = active.games.filter(slot => slot.kind !== 'technique')
    .map(slot => ({ id: slot.gameId, title: resolveSessionGame(slot, gameById)?.title ?? 'Unavailable game' }))
  const verdict = (gameId: string) => review?.games[gameId] && <span className="session-verdict">{VERDICT_LABELS[review.games[gameId]]}</span>
  const activeEditDraft = canPlan ? liveSessionDrafts.find(draft => draft.publishMode === 'replace' && draft.sourceSessionId === active.id) : undefined

  return (
    <div className="sessions-page">
      <SharedSessionNotice syncStatus={syncStatus} syncError={syncError} onRetry={onRetry} />
      {canPlan && <LiveSessionDrafts drafts={liveSessionDrafts} error={sessionDraftError} loading={sessionDraftLoading} busyDraftId={busyDraftId} onOpen={onOpenLiveSessionDraft} onPublish={onPublishLiveSessionDraft} onDiscard={onDiscardLiveSessionDraft} />}
      <div className="sessions-mobile-bar">
        <button type="button" className="sessions-browser-toggle" aria-expanded={browserOpen} aria-controls="sessions-browser-panel" onClick={() => setBrowserOpen(v => !v)}>
          <span><small>{visibleSessions.length} saved {visibleSessions.length === 1 ? 'session' : 'sessions'} · tap to browse</small><strong>{active.title}</strong></span><span className="sessions-browser-toggle-icon" aria-hidden="true">{browserOpen ? '▲' : '▼'}</span>
        </button>
        {canPlan && (
          <NewSessionButton className="sessions-mobile-new-btn" onClick={onStartLiveSessionDraft} />
        )}
      </div>
      <div className="sessions-workspace">
        <aside id="sessions-browser-panel" className={`sessions-browser ${browserOpen ? 'is-open' : ''}`}>
          <div className="sessions-browser-heading">
            {searchOpen ? (
              <div className="sessions-search-wrap">
                <SearchIcon />
                <input
                  ref={searchInputRef}
                  aria-label="Search saved sessions"
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                  onBlur={() => { if (query === '') setSearchOpen(false) }}
                  onKeyDown={event => {
                    if (event.key !== 'Escape') return
                    event.preventDefault()
                    closeSearch()
                  }}
                />
                <button type="button" className="sessions-search-close" aria-label="Close search" onMouseDown={event => event.preventDefault()} onClick={closeSearch}>×</button>
              </div>
            ) : <>
              <h2>Sessions</h2>
              <button ref={searchTriggerRef} type="button" className="sessions-icon-btn" aria-label="Search saved sessions" aria-expanded={false} title="Search saved sessions" onClick={openSearch}><SearchIcon /></button>
              {canPlan && <NewSessionButton className="sessions-new-btn" onClick={onStartLiveSessionDraft} />}
            </>}
          </div>
          {userId && <div className="session-scope" aria-label="Session filter"><button className="btn btn-secondary" aria-pressed={scope === 'all'} onClick={() => setScope('all')}>All sessions</button><button className="btn btn-secondary" aria-pressed={scope === 'mine'} onClick={() => setScope('mine')}>My sessions</button></div>}
          <div className="sessions-result-count" aria-live="polite">{query.trim() !== '' && `${visibleSessions.length} ${visibleSessions.length === 1 ? 'session' : 'sessions'}`}</div>
          {visibleSessions.length ? (
            <div className="sessions-browser-list">{visibleSessions.map(session => (
              <button type="button" key={session.id} className="sessions-browser-item" aria-pressed={active.id === session.id} onClick={() => selectSession(session)}>
                <strong>{session.title}</strong><span>{formatSessionDate(session.date)} · {LEVEL_META[session.level]?.label ?? session.level}</span>
                {session.focus && <span className="sessions-browser-focus">{session.focus}</span>}
              </button>
            ))}</div>
          ) : (
            <div className="sessions-search-empty"><strong>No sessions match</strong><p>Try a title, focus, level, note, or game name.</p><button type="button" onClick={closeSearch}>Clear search</button></div>
          )}
        </aside>

        <main className="session-workspace-main">
          <header className="session-workspace-header">
            <div className="session-title-group">
              <h1>{active.title}</h1>
              <div className="session-meta"><span>{formatSessionDate(active.date)}</span><span>{LEVEL_META[active.level]?.label ?? active.level}</span></div>
              <p className="session-workspace-focus">{active.ownerName || 'Shared collection'}</p>
              {active.focus && <p className="session-workspace-focus">{active.focus}</p>}
            </div>
            <div className="session-header-actions">
              <button ref={runTriggerRef} type="button" className="btn btn-primary session-run-btn" disabled={!timeline.length} onClick={() => setRunAlerts(openTimerAlerts(active.id))}>Run class</button>
              {canPlan && !canManage && <button type="button" className="btn btn-secondary session-copy-btn" onClick={() => onCopyEdit(active)}>Copy &amp; edit</button>}
              {canManage && <><button type="button" className="btn btn-secondary session-copy-btn" onClick={() => setEditChoiceOpen(true)}>Edit session</button>
                <div className="session-menu-wrap">
                  <button type="button" className="session-menu-btn" aria-label="Session actions" aria-expanded={menuOpen} onClick={e => { e.stopPropagation(); setMenuOpen(v => !v) }}>•••</button>
                  {menuOpen && <div className="session-menu-dropdown" onClick={e => e.stopPropagation()}><button type="button" onClick={() => { setMenuOpen(false); setReviewOpen(true) }}>How did it go?</button><button type="button" className="danger" onClick={() => {
                    if (window.confirm(`Delete “${active.title}”? This cannot be undone.`)) void onDeleteSession(active.id)
                    setMenuOpen(false)
                  }}>Delete session</button></div>}
                </div></>}
            </div>
          </header>

          {activeEditDraft && (
            <div className="session-unpublished-banner" role="status">
              <span>This session has unpublished edits waiting in a draft.</span>
              <div className="session-unpublished-actions">
                {onPublishLiveSessionDraft && (
                  <button type="button" className="btn btn-primary" disabled={busyDraftId === activeEditDraft.id} onClick={() => onPublishLiveSessionDraft(activeEditDraft)}>
                    {busyDraftId === activeEditDraft.id ? 'Publishing…' : 'Publish edits'}
                  </button>
                )}
                <button type="button" className="btn btn-secondary" onClick={() => onOpenLiveSessionDraft(activeEditDraft.id)}>Review draft</button>
                {onDiscardLiveSessionDraft && (
                  <button type="button" className="btn btn-secondary" disabled={busyDraftId === activeEditDraft.id} onClick={() => onDiscardLiveSessionDraft(activeEditDraft)}>Discard</button>
                )}
              </div>
            </div>
          )}

          {review?.note && <p className="session-review-note"><strong>How it went</strong> {review.note}</p>}
          <section className="session-timeline-section" aria-label="Session timeline">
            {timeline.length ? <div className="session-timeline">{timeline.map(item => {
              const game = resolveSessionGame(item, gameById)
              if (item.kind === 'technique') return <article className="session-timeline-item technique-timeline" key={item.gameId}>
                <div className="session-timeline-copy"><span className="session-category">Technique / instruction</span><strong>{item.title || 'Technique'}</strong>{item.text && <p className="technique-text">{item.text}</p>}</div>
              </article>
              if (item.parallelGame) return (
                <article className="session-timeline-item technique-timeline parallel-timeline" key={item.gameId}>
                  <div className="session-timeline-copy">
                    <span className="session-category">Parallel games</span>
                    <div className="parallel-timeline-games">
                      {[item, item.parallelGame].map((slot, index) => {
                        const parallelGame = resolveSessionGame(slot, gameById)
                        return <button key={slot.gameId} className="parallel-timeline-game" type="button" disabled={!parallelGame} onClick={() => { if (parallelGame) onOpenGame(parallelGame, { games: sessionGames, index: item.gameIndex + index }) }}>
                          <span className="session-category">{sessionGameCategory(slot, parallelGame, gameById, seriesPlaceOf)}{slot.variation && <span className="session-variation-badge">Adjusted</span>}{verdict(slot.gameId)}</span>
                          <strong>{parallelGame?.title ?? 'Unavailable game'}</strong>
                          {slot.notes && <small>{slot.notes}</small>}
                        </button>
                      })}
                    </div>
                  </div>
                </article>
              )
              return (
                <article className="session-timeline-item" key={`${item.gameId}-${item.index}`}>
                  <button type="button" className="session-timeline-trigger" onClick={() => { if (game) onOpenGame(game, { games: sessionGames, index: item.gameIndex }) }} disabled={!game}>
                    <span className="session-timeline-copy"><span className="session-category">{sessionGameCategory(item, game, gameById, seriesPlaceOf)}{item.variation && <span className="session-variation-badge">Adjusted</span>}{verdict(item.gameId)}</span><strong>{game?.title ?? item.gameId}</strong>{item.notes && <small>{item.notes}</small>}</span>
                  </button>
                </article>
              )
            })}</div> : <div className="session-no-games">This session has no games yet.</div>}
          </section>
          {active.notes && <aside className="session-notes"><span className="session-detail-label">Coach notes</span><p>{active.notes}</p></aside>}
        </main>
      </div>

      {runAlerts && <RunClass key={active.id} session={active} timeline={timeline} gameById={gameById} alerts={runAlerts} review={canManage ? { games: reviewGames, saved: review, onSave: saveReview } : undefined} onClose={closeRun} />}
      {reviewOpen && canManage && <div className="session-edit-choice-overlay" role="presentation">
        <div className="session-edit-choice" role="dialog" aria-modal="true" aria-labelledby="class-review-title">
          <ClassReviewForm key={active.id} games={reviewGames} saved={review} skipLabel="Cancel" onSkip={() => setReviewOpen(false)} onSave={saveReview} onSaved={() => setReviewOpen(false)} />
        </div>
      </div>}
      {editChoiceOpen && canManage && <div className="session-edit-choice-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setEditChoiceOpen(false) }}>
        <section className="session-edit-choice" role="dialog" aria-modal="true" aria-labelledby="session-edit-choice-title">
          <button type="button" className="session-edit-choice-close" aria-label="Close edit choices" onClick={() => setEditChoiceOpen(false)}>×</button>
          <p className="sessions-eyebrow">Edit session</p>
          <h2 id="session-edit-choice-title">How would you like to edit “{active.title}”?</h2>
          <div className="session-edit-choice-actions">
            <button type="button" onClick={() => { setEditChoiceOpen(false); onEdit(active) }}><strong>Edit this session</strong><span>Save changes to the existing session.</span></button>
            <button type="button" onClick={() => { setEditChoiceOpen(false); onCopyEdit(active) }}><strong>Copy &amp; edit</strong><span>Create a new session and leave this one unchanged.</span></button>
          </div>
        </section>
      </div>}
    </div>
  )
}
