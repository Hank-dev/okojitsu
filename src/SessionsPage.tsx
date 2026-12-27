import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type TouchEvent } from 'react'
import type { Game, PlayerRole, SessionGame, SessionPlan } from './types'
import { LEVEL_META } from './types'
import { BEGINNER_FRIENDLY_LABEL, isBeginnerFriendly } from './beginnerFriendly'
import { getPrimaryPositionLabel } from './primaryPosition'
import type { FinderPlace } from './finderPlace'
import type { SeriesPlaces } from './seriesPlaces'
import { normalizeLegacyGame } from './legacyCategories'
import { getWinType, winLabel } from './winType'
import { AshiNamesToggle, usePositionNames } from './AshiNames'
import { withPositionNames } from './positionNames'
import { getPresentedGameTaskFocus, getPresentedSharedConstraints, getPresentedWinCondition, getSourceDocumentRationale, getTaskFocusLines } from './sourceDocumentPresentation'
import type { SessionDraftSummary } from './sharedSessionDrafts'
import SessionDraftList from './SessionDraftList'
import { buildSessionTimeline, filterSessions, resolveActiveSession, type SessionTimelineItem } from './sessions'
import { resolveSessionGame, sessionCatalogueGameId } from './sessionGameVariations'
import type { SeriesStep } from './seriesSteps'
import {
  addMinute,
  createTimerState,
  deserializeTimerStates,
  formatRemainingTime,
  getNextDeadlineMs,
  hasRunningTimer,
  markCompletionSignaled,
  pauseTimer,
  resetTimer,
  sampleTimer,
  serializeTimerStates,
  shouldTriggerWarning,
  startTimer,
  type TimerState,
} from './sessionTimer'
import {
  createTimerAlertEngine,
  detectTimerAlertCapabilities,
  loadTimerAlertPreferences,
  saveTimerAlertPreferences,
  type TimerAlertCapabilities,
  type TimerAlertEngine,
  type TimerAlertPreferences,
} from './timerAlerts'
import './sessions.css'
import { canManageSession } from './accounts'

type Props = {
  isAdmin: boolean
  canPlan: boolean
  userId?: string
  sessions: SessionPlan[]
  games: Game[]
  savantGames?: Game[]
  seriesPlaces?: SeriesPlaces
  syncStatus: 'loading' | 'ready' | 'error'
  syncError: string
  onRetry: () => void
  onDeleteSession: (id: string) => Promise<void>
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

const RUN_TIMER_STORAGE_PREFIX = 'okojitsu:run-timers:'

type RingingAlarmState = {
  stationKey: string
  blockIndex: number
  title: string
}

function getRunKey(sessionId: string, item: SessionTimelineItem): string {
  return JSON.stringify([sessionId, item.index, item.gameId, item.duration, item.parallelGame?.gameId, item.parallelGame?.duration])
}

function getStationKey(runKey: string, entry: SessionGame, block: SessionTimelineItem, index: number): string {
  return index > 0 && entry.gameId === block.gameId ? `${runKey}:${entry.gameId}:${index}` : `${runKey}:${entry.gameId}`
}

function readPersistedSessionTimers(sessionId: string): Map<string, TimerState> {
  try {
    return deserializeTimerStates(window.sessionStorage.getItem(`${RUN_TIMER_STORAGE_PREFIX}${sessionId}`), Date.now())
  } catch {
    return new Map()
  }
}

function writePersistedSessionTimers(sessionId: string, timers: ReadonlyMap<string, TimerState>) {
  try {
    const key = `${RUN_TIMER_STORAGE_PREFIX}${sessionId}`
    if (timers.size === 0) {
      window.sessionStorage.removeItem(key)
      return
    }
    window.sessionStorage.setItem(key, serializeTimerStates(timers, Date.now()))
  } catch {}
}

function clearPersistedSessionTimers(sessionId: string) {
  try {
    window.sessionStorage.removeItem(`${RUN_TIMER_STORAGE_PREFIX}${sessionId}`)
  } catch {}
}

function formatDurationMinutes(minutes: number): string {
  const rounded = Math.round(minutes * 100) / 100
  return Number.isFinite(rounded) ? String(rounded) : '0'
}

function formatSessionDate(value: string) {
  const dateOnly = value.slice(0, 10)
  const parsed = new Date(`${dateOnly}T00:00:00Z`)
  if (!Number.isFinite(parsed.getTime())) return value
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(parsed)
}

function PlayerTask({ game, player, index }: { game: Game; player: PlayerRole; index: number }) {
  const taskFocus = getTaskFocusLines(game, index)
  const winCondition = getPresentedWinCondition(game, index)
  const winType = getWinType(game, index)
  const roleLabel = player.role.trim() || `Player ${index + 1}`
  return (
    <section className={`session-player session-player-${index + 1}`}>
      <div className="session-player-heading">
        <h4>{roleLabel}</h4>
      </div>
      {(winCondition || winType === 'continuous') && <div className="session-task-block session-win-block"><span className="session-detail-label">{winLabel(winType)}</span><p>{winCondition || 'Keep the task going.'}</p></div>}
      {taskFocus.length > 0 && <div className="session-task-block session-objective-block">
        <span className="session-detail-label">Focus</span>
        {taskFocus.length === 1 ? <p>{taskFocus[0]}</p> : <ul className="session-focus-list">{taskFocus.map((focus, focusIndex) => <li key={focusIndex}>{focus}</li>)}</ul>}
      </div>}
      {player.constraints.length > 0 && <div className="session-task-block session-constraints-block">
        <span className="session-detail-label">Constraints</span>
        <ul className="session-constraint-list">{player.constraints.map((constraint, constraintIndex) => <li key={`${constraint}-${constraintIndex}`}>{constraint}</li>)}</ul>
      </div>}
    </section>
  )
}

function GameSeriesDetails({ game, gameById }: { game: Game; gameById: ReadonlyMap<string, Game> }) {
  const [series, setSeries] = useState<SeriesStep | null>(null)
  // Loaded on demand: the list of series comes with the whole library setup, which this page does not need.
  useEffect(() => {
    let cancelled = false
    void import('./seriesSteps').then(({ getSeriesStep }) => {
      if (!cancelled) setSeries(getSeriesStep(game, gameById.values()))
    }).catch(() => {})
    return () => { cancelled = true }
  }, [game, gameById])
  if (!series) return null
  const { label, step, total, previous, next } = series
  return <section className="session-game-series" aria-label={`Game series: ${label}`}>
    <span className="session-detail-label">Game series</span>
    <div className="session-game-series-heading"><strong>{label}</strong><span>Game {step} of {total}</span></div>
    {(previous || next) && <div className="session-game-series-neighbours">
      {previous && <span><small>Previous</small>{previous.title}</span>}
      {next && <span><small>Next</small>{next.title}</span>}
    </div>}
  </section>
}

function GameSupportingDetails({ game, gameById }: { game: Game; gameById: ReadonlyMap<string, Game> }) {
  const sourceRationale = getSourceDocumentRationale(game)
  const gameTaskFocus = getPresentedGameTaskFocus(game)
  return <>
    <GameSeriesDetails game={game} gameById={gameById} />
    {gameTaskFocus.length > 0 && <div className="session-game-focus"><span className="session-detail-label">Focus</span><p>{gameTaskFocus.join(' · ')}</p></div>}
    {sourceRationale && <div className="session-game-rationale"><span className="session-detail-label">Game rationale</span><p>{sourceRationale}</p></div>}
  </>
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
  if (syncStatus === 'ready') return null
  return (
    <section className={`shared-sessions-notice is-${syncStatus}`} aria-live="polite">
      {syncStatus === 'loading' && <p>Loading the shared session list…</p>}
      {syncStatus === 'error' && <div><strong>Shared sessions are unavailable.</strong><p>{syncError || 'Check your connection and try again.'}</p><button type="button" className="btn btn-secondary" onClick={onRetry}>Try again</button></div>}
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

function RunStation({
  entry,
  block,
  blockCount,
  endMinute,
  stationNumber,
  isMobileHidden = false,
  isTimerSheetOpen,
  onCloseTimerSheet,
  nextBlockLabel,
  isLastBlock,
  onAdvanceBlock,
  onTouchStart,
  onTouchEnd,
  timer,
  isRinging,
  wakeLockActive,
  alertPrefs,
  capabilities,
  testFeedback,
  classNotes,
  gameById,
  onStart,
  onPause,
  onAddMinute,
  onReset,
  onTogglePref,
  onTestAlerts,
  children,
}: {
  entry: SessionGame; block: SessionTimelineItem; blockCount: number; endMinute: number; stationNumber?: number
  isMobileHidden?: boolean; isTimerSheetOpen: boolean; onCloseTimerSheet: () => void
  nextBlockLabel?: string; isLastBlock: boolean; onAdvanceBlock: () => void
  onTouchStart?: (event: TouchEvent<HTMLDivElement>) => void
  onTouchEnd?: (event: TouchEvent<HTMLDivElement>) => void
  timer: TimerState; isRinging: boolean; wakeLockActive: boolean
  alertPrefs: TimerAlertPreferences; capabilities: TimerAlertCapabilities; testFeedback: string
  classNotes: string; gameById: ReadonlyMap<string, Game>
  onStart: () => TimerState; onPause: () => TimerState; onAddMinute: () => TimerState; onReset: () => TimerState
  onTogglePref: (key: keyof TimerAlertPreferences) => void; onTestAlerts: () => void
  children?: ReactNode
}) {
  const [timerAnnouncement, setTimerAnnouncement] = useState('')
  const prevStatusRef = useRef(timer.status)
  const names = usePositionNames()
  const storedGame = resolveSessionGame(entry, gameById)
  const runGame = storedGame && withPositionNames(storedGame, names)
  const runSharedConstraints = runGame ? getPresentedSharedConstraints(runGame) : []

  useEffect(() => {
    if (prevStatusRef.current !== 'finished' && timer.status === 'finished' && timer.hasStarted) {
      setTimerAnnouncement('Finished.')
    }
    prevStatusRef.current = timer.status
  }, [timer.hasStarted, timer.status])

  const effectiveVibrateOn = alertPrefs.vibrate && capabilities.vibrationSupported
  const timerNote = testFeedback
    || (!alertPrefs.sound && !effectiveVibrateOn ? 'Sound and vibration are off — visual alert only.' : '')
    || (!capabilities.vibrationSupported && capabilities.isLikelyIOS ? 'iOS blocks web vibration — Sound + screen flash active.' : '')
    || (!capabilities.vibrationSupported ? 'Browser vibration unavailable — Sound + screen flash active.' : '')
    || (timer.status === 'running' && !wakeLockActive && !alertPrefs.keepAlive ? 'Screen may auto-lock. Enable Pocket mode to keep alerts firing.' : '')

  return <div className={`session-run-station${isMobileHidden ? ' is-mobile-hidden' : ''}`} role={stationNumber ? 'group' : undefined} aria-label={stationNumber ? `Game ${stationNumber}` : undefined}>
    <div className="session-run-content" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="session-run-meta-row">
        <p className="session-run-game-number">{entry.kind === 'technique' ? 'Technique' : `Game${stationNumber ? ` ${stationNumber}` : ''}`}<span className="session-run-block-of-desktop"> · Block {block.index + 1} of {blockCount}</span> · {formatDurationMinutes(entry.duration)} min</p>
        {entry.kind !== 'technique' && runGame && (
          <div className="session-run-badges">
            {isBeginnerFriendly(runGame) && <span className="badge badge-level-beginner">{BEGINNER_FRIENDLY_LABEL}</span>}
            {runGame.tags.includes('source-review') && <span className="badge badge-level-intermediate">Source needs review</span>}
          </div>
        )}
      </div>
      <h2>{entry.kind === 'technique' ? entry.title || 'Technique' : runGame?.title ?? entry.gameId}</h2>
      {entry.kind !== 'technique' && entry.notes && (
        <div className="session-run-coach-cue">
          <span className="session-detail-label">Coach cue</span>
          <p className="session-run-coach-note">{entry.notes}</p>
        </div>
      )}
      {entry.kind === 'technique' ? <p className="technique-text">{entry.text || 'No instructions added.'}</p> : runGame ? <>
        <div className="session-run-start"><span className="session-detail-label">Starting position</span><p>{runGame.startingPosition || 'Not provided.'}</p><AshiNamesToggle games={[storedGame!]} /></div>
        <div className="session-player-grid session-run-players">{runGame.players.map((player, i) => <PlayerTask key={i} game={runGame} player={player} index={i} />)}</div>
        {runGame.roundOutcome && <div className="session-shared-constraints"><span className="session-detail-label">Win &amp; reset</span><p>{runGame.roundOutcome}</p></div>}
        {runSharedConstraints.length > 0 && <div className="session-shared-constraints"><span className="session-detail-label">Shared constraints</span><ul className="session-constraint-list">{runSharedConstraints.map((constraint, index) => <li key={index}>{constraint}</li>)}</ul></div>}
        {runGame.progressionNotes && <div className="session-shared-constraints"><span className="session-detail-label">Source rules &amp; progression notes</span><p>{runGame.progressionNotes}</p></div>}
        <details className="session-run-supporting"><summary>Coaching details</summary><GameSupportingDetails game={runGame} gameById={gameById} />{classNotes && <div className="session-run-class-notes"><span className="session-detail-label">Class notes</span><p>{classNotes}</p></div>}</details>
      </> : <p className="session-run-missing" role="status">This game is no longer in the library. You can still use its timer or move to the next game.</p>}
      <div className="session-run-time"><span>{formatDurationMinutes(block.startMinute)}–{formatDurationMinutes(block.startMinute + entry.duration)} min in the plan</span><span>{formatDurationMinutes(Math.max(0, endMinute - block.endMinute))} min planned after this block</span></div>
      <button type="button" className="session-run-inline-next" onClick={onAdvanceBlock}>
        <span>
          <small>{isLastBlock ? 'End of session' : 'Up next'}</small>
          <strong>{isLastBlock ? 'Finish class' : nextBlockLabel}</strong>
        </span>
        <span className="session-run-inline-next-arrow" aria-hidden="true">{isLastBlock ? '✓' : '→'}</span>
      </button>
    </div>
    <aside className={`session-run-console${isTimerSheetOpen ? ' is-sheet-open' : ''}`}>
      <div className="session-run-sheet-head">
        <div className="session-run-sheet-title">
          <strong>Timer &amp; alerts</strong>
          {wakeLockActive && <span className="session-run-timer-badge">Screen awake</span>}
        </div>
        <button type="button" className="session-run-sheet-close" aria-label="Close timer controls" onClick={onCloseTimerSheet}>Done</button>
      </div>
      <section className={`session-run-timer${isRinging ? ' is-ringing' : ''}`} aria-label="Game timer">
        <div className="session-run-timer-display">
          <span className="session-run-timer-digits">{formatRemainingTime(timer.remainingSeconds)}</span>
          <div className="session-run-timer-meta">
            <span className={`session-run-timer-status is-${timer.status}${isRinging ? ' is-ringing' : ''}`} role="status" aria-live="polite">
              {isRinging ? 'Ringing' : timer.status === 'running' ? 'Running' : timer.status === 'finished' ? 'Time’s up' : timer.hasStarted ? 'Paused' : 'Ready'}
            </span>
            {wakeLockActive && <span className="session-run-timer-badge session-run-timer-badge-desktop">Screen awake</span>}
          </div>
          <span
            className="session-run-timer-announcement"
            aria-live="polite"
            aria-atomic="true"
          >{timerAnnouncement}</span>
        </div>
        <div className="session-run-timer-controls">
          <button type="button" className="btn btn-primary session-run-timer-toggle" aria-label={timer.status === 'running' ? 'Pause timer' : 'Start timer'} title={timer.status === 'running' ? 'Pause timer' : 'Start timer'} disabled={timer.status === 'finished' || timer.remainingSeconds === 0} onClick={() => {
            if (timer.status === 'running') {
              const nextTimer = onPause()
              if (nextTimer !== timer) setTimerAnnouncement(`Paused. ${formatRemainingTime(nextTimer.remainingSeconds)} remaining.`)
              return
            }
            const nextTimer = onStart()
            if (nextTimer !== timer) setTimerAnnouncement(`Started. ${formatRemainingTime(nextTimer.remainingSeconds)} remaining.`)
          }}>{timer.status === 'running' ? 'Pause timer' : timer.hasStarted ? 'Resume timer' : 'Start timer'}</button>
          <button type="button" className="btn btn-secondary session-run-timer-add" aria-label="Add one minute" title="Add one minute" onClick={() => {
            const nextTimer = onAddMinute()
            setTimerAnnouncement(`Added one minute. ${formatRemainingTime(nextTimer.remainingSeconds)} remaining.`)
          }}>+1 min</button>
          <button type="button" className="btn btn-secondary session-run-timer-reset" aria-label="Reset timer" title="Reset timer" onClick={() => {
            const nextTimer = onReset()
            setTimerAnnouncement(`Reset. ${formatRemainingTime(nextTimer.remainingSeconds)} remaining.`)
          }}>Reset</button>
        </div>
        <div className="session-run-timer-alerts" role="group" aria-label="Timer alerts">
          <button type="button" className="session-run-alert-chip" aria-pressed={alertPrefs.sound} onClick={() => onTogglePref('sound')}>
            Sound
          </button>
          <button
            type="button"
            className="session-run-alert-chip"
            aria-pressed={effectiveVibrateOn}
            disabled={!capabilities.vibrationSupported}
            title={capabilities.vibrationSupported ? 'Vibrate when timer finishes' : 'Vibration is not supported by this browser'}
            onClick={() => onTogglePref('vibrate')}
          >
            {capabilities.vibrationSupported ? 'Vibrate' : 'No vibrate'}
          </button>
          <button
            type="button"
            className="session-run-alert-chip"
            aria-pressed={alertPrefs.keepAlive}
            title="Pocket mode: keeps timer ringing if the screen locks (pauses phone music while running)"
            onClick={() => onTogglePref('keepAlive')}
          >
            Pocket
          </button>
          <button type="button" className="session-run-alert-chip is-test" onClick={onTestAlerts}>
            Test
          </button>
        </div>
        {timerNote && <p className="session-run-timer-note" role="status">{timerNote}</p>}
        {!stationNumber && timer.status === 'finished' && !isRinging && <p className="session-run-finished">Ready to move on? Choose {block.index === blockCount - 1 ? 'Finish class' : 'Next block'}, or add a minute.</p>}
      </section>
      {children}
    </aside>
  </div>
}

function blockTitle(block: SessionTimelineItem, gameById: ReadonlyMap<string, Game>) {
  if (block.kind === 'technique') return block.title || 'Technique'
  return (block.parallelGame ? [block, block.parallelGame] : [block])
    .map(slot => resolveSessionGame(slot, gameById)?.title ?? 'Unavailable game').join(' + ')
}

function sessionGameCategory(slot: SessionGame, savedGame: Game | undefined, games: ReadonlyMap<string, Game>, seriesPlaceOf: (game: Game) => FinderPlace | undefined): string {
  const id = sessionCatalogueGameId(slot.gameId)
  const game = games.get(id) ?? (savedGame && normalizeLegacyGame({ ...savedGame, id }))
  return (game && getPrimaryPositionLabel(game, seriesPlaceOf(game))) ?? 'Game'
}

export default function SessionsPage({ isAdmin, canPlan, userId, sessions, games, savantGames, seriesPlaces, syncStatus, syncError, onRetry, onDeleteSession, liveSessionDrafts, sessionDraftError, sessionDraftLoading = false, busyDraftId = null, onStartLiveSessionDraft, onOpenLiveSessionDraft, onPublishLiveSessionDraft, onDiscardLiveSessionDraft, onEdit, onCopyEdit, onOpenGame, initialSessionId, autoRunSessionId, onAutoRunConsumed, onSessionRouteChange }: Props) {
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
  const [runGameIndex, setRunGameIndex] = useState<number | null>(null)
  const [timerSheetOpen, setTimerSheetOpen] = useState(false)
  const [blocksSheetOpen, setBlocksSheetOpen] = useState(false)
  const [activeParallelIndex, setActiveParallelIndex] = useState<0 | 1>(0)
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null)
  const runDialogRef = useRef<HTMLDialogElement>(null)
  const runTriggerRef = useRef<HTMLButtonElement>(null)

  const alertEngineRef = useRef<TimerAlertEngine | null>(null)
  const getAlertEngine = useCallback(() => {
    if (!alertEngineRef.current) alertEngineRef.current = createTimerAlertEngine()
    return alertEngineRef.current
  }, [])
  const capabilities = useMemo(() => detectTimerAlertCapabilities(), [])
  const [alertPrefs, setAlertPrefs] = useState<TimerAlertPreferences>(() => loadTimerAlertPreferences())
  const alertPrefsRef = useRef(alertPrefs)
  alertPrefsRef.current = alertPrefs
  const [stationTimers, setStationTimers] = useState<Map<string, TimerState>>(() => new Map())
  const stationTimersRef = useRef(stationTimers)
  stationTimersRef.current = stationTimers
  const [ringingAlarm, setRingingAlarm] = useState<RingingAlarmState | null>(null)
  const [wakeLockActive, setWakeLockActive] = useState(false)
  const [testFeedback, setTestFeedback] = useState('')
  const testFeedbackTimerRef = useRef<number | null>(null)
  const wakeLockRef = useRef<WakeLockSentinel | null>(null)
  const wakeLockPendingRef = useRef(false)

  useEffect(() => () => {
    if (testFeedbackTimerRef.current !== null) window.clearTimeout(testFeedbackTimerRef.current)
    alertEngineRef.current?.dispose()
    alertEngineRef.current = null
  }, [])

  const lookupGames = savantGames ?? games
  const visibleSessions = useMemo(() => filterSessions(scope === 'mine' && userId ? sessions.filter(session => session.ownerId === userId) : sessions, lookupGames, query), [sessions, lookupGames, query, scope, userId])
  const active = resolveActiveSession(sessions, activeId)
  const gameById = useMemo(() => new Map(lookupGames.map(game => [game.id, game])), [lookupGames])
  const timeline = useMemo(() => active ? buildSessionTimeline(active) : [], [active])
  const runItem = runGameIndex === null ? null : timeline[runGameIndex] ?? null
  const runKey = runItem && active ? getRunKey(active.id, runItem) : null
  const runOverlayOpen = runItem !== null

  const stationMetaByKey = useMemo(() => {
    const map = new Map<string, { stationKey: string; blockIndex: number; title: string; duration: number }>()
    if (!active) return map
    for (const block of timeline) {
      const key = getRunKey(active.id, block)
      const entries = block.parallelGame ? [block, block.parallelGame] : [block]
      entries.forEach((entry, index) => {
        const stationKey = getStationKey(key, entry, block, index)
        const game = resolveSessionGame(entry, gameById)
        const title = entry.kind === 'technique' ? entry.title || 'Technique' : game?.title ?? entry.gameId
        map.set(stationKey, { stationKey, blockIndex: block.index, title, duration: entry.duration })
      })
    }
    return map
  }, [active, gameById, timeline])

  const commitStationTimers = useCallback((updater: (prev: Map<string, TimerState>) => Map<string, TimerState>) => {
    const next = updater(stationTimersRef.current)
    if (next === stationTimersRef.current) return next
    stationTimersRef.current = next
    setStationTimers(next)
    if (active) writePersistedSessionTimers(active.id, next)
    return next
  }, [active])

  const dismissAlarm = useCallback((stationKey?: string) => {
    alertEngineRef.current?.stopAlarm(stationKey)
    setRingingAlarm(current => (!current || !stationKey || current.stationKey === stationKey) ? null : current)
  }, [])

  const requestWakeLock = useCallback(async () => {
    if (!runOverlayOpen || !navigator.wakeLock || wakeLockPendingRef.current || document.visibilityState !== 'visible') return
    if (wakeLockRef.current && !wakeLockRef.current.released) {
      setWakeLockActive(true)
      return
    }
    wakeLockPendingRef.current = true
    try {
      const acquired = await navigator.wakeLock.request('screen')
      wakeLockRef.current = acquired
      setWakeLockActive(true)
      acquired.addEventListener('release', () => {
        if (wakeLockRef.current === acquired) wakeLockRef.current = null
        setWakeLockActive(false)
      }, { once: true })
    } catch {
      setWakeLockActive(false)
    } finally {
      wakeLockPendingRef.current = false
    }
  }, [runOverlayOpen])

  const triggerStationAlarm = useCallback((stationKey: string) => {
    const meta = stationMetaByKey.get(stationKey)
    const blockIndex = meta?.blockIndex ?? runGameIndex ?? 0
    const title = meta?.title ?? 'Game'
    setRingingAlarm({ stationKey, blockIndex, title })
    getAlertEngine().startAlarm(
      stationKey,
      () => ({
        sound: alertPrefsRef.current.sound,
        vibrate: alertPrefsRef.current.vibrate && capabilities.vibrationSupported,
      }),
      () => {
        setRingingAlarm(current => current?.stationKey === stationKey ? null : current)
      },
    )
  }, [capabilities.vibrationSupported, getAlertEngine, runGameIndex, stationMetaByKey])

  const sampleAllTimers = useCallback(() => {
    const currentMap = stationTimersRef.current
    if (currentMap.size === 0) return
    const nowMs = Date.now()
    let changed = false
    const nextMap = new Map(currentMap)
    const newlyFinished: string[] = []
    let warningTriggered = false

    for (const [stationKey, state] of currentMap.entries()) {
      if (state.status !== 'running') continue
      const sampled = sampleTimer(state, nowMs)
      const meta = stationMetaByKey.get(stationKey)
      if (meta && shouldTriggerWarning(state, sampled, meta.duration)) {
        warningTriggered = true
      }
      if (sampled.status === 'finished' && sampled.hasStarted && !sampled.completionSignaled) {
        nextMap.set(stationKey, markCompletionSignaled(sampled))
        newlyFinished.push(stationKey)
        changed = true
      } else if (sampled.remainingSeconds !== state.remainingSeconds || sampled.status !== state.status) {
        nextMap.set(stationKey, sampled)
        changed = true
      }
    }

    if (changed) {
      stationTimersRef.current = nextMap
      setStationTimers(nextMap)
      if (active) writePersistedSessionTimers(active.id, nextMap)
    }
    if (newlyFinished.length > 0) {
      triggerStationAlarm(newlyFinished[newlyFinished.length - 1])
    } else if (warningTriggered) {
      getAlertEngine().playWarning({
        sound: alertPrefsRef.current.sound,
        vibrate: alertPrefsRef.current.vibrate && capabilities.vibrationSupported,
      })
    }
  }, [active, capabilities.vibrationSupported, getAlertEngine, stationMetaByKey, triggerStationAlarm])

  const handleStartStation = useCallback((stationKey: string, duration: number): TimerState => {
    const prefs = alertPrefsRef.current
    getAlertEngine().prepare({
      keepAlive: prefs.keepAlive,
      playStartCue: prefs.sound,
      vibrateStart: prefs.vibrate && capabilities.vibrationSupported,
    })
    void requestWakeLock()
    const current = stationTimersRef.current.get(stationKey) ?? createTimerState(duration)
    const next = startTimer(current, Date.now())
    if (next !== current) {
      commitStationTimers(prev => new Map(prev).set(stationKey, next))
    }
    return next
  }, [capabilities.vibrationSupported, commitStationTimers, getAlertEngine, requestWakeLock])

  const handlePauseStation = useCallback((stationKey: string, duration: number): TimerState => {
    const current = stationTimersRef.current.get(stationKey) ?? createTimerState(duration)
    const next = pauseTimer(current, Date.now())
    if (next !== current) {
      commitStationTimers(prev => new Map(prev).set(stationKey, next))
    }
    return next
  }, [commitStationTimers])

  const handleAddMinuteStation = useCallback((stationKey: string, duration: number): TimerState => {
    const current = stationTimersRef.current.get(stationKey) ?? createTimerState(duration)
    if (current.status === 'finished' || ringingAlarm?.stationKey === stationKey) {
      dismissAlarm(stationKey)
    }
    const next = addMinute(current, Date.now())
    commitStationTimers(prev => new Map(prev).set(stationKey, next))
    return next
  }, [commitStationTimers, dismissAlarm, ringingAlarm?.stationKey])

  const handleResetStation = useCallback((stationKey: string, duration: number): TimerState => {
    dismissAlarm(stationKey)
    const next = resetTimer(duration)
    commitStationTimers(prev => new Map(prev).set(stationKey, next))
    return next
  }, [commitStationTimers, dismissAlarm])

  const handleToggleAlertPref = useCallback((key: keyof TimerAlertPreferences) => {
    const next: TimerAlertPreferences = { ...alertPrefsRef.current, [key]: !alertPrefsRef.current[key] }
    alertPrefsRef.current = next
    setAlertPrefs(next)
    saveTimerAlertPreferences(next)
    if (key === 'sound' && next.sound) {
      getAlertEngine().prepare({ keepAlive: next.keepAlive && hasRunningTimer(stationTimersRef.current.values(), Date.now()) })
    }
    if (key === 'keepAlive') {
      const shouldRun = next.keepAlive && (hasRunningTimer(stationTimersRef.current.values(), Date.now()) || ringingAlarm !== null)
      getAlertEngine().setKeepAliveActive(shouldRun)
    }
  }, [getAlertEngine, ringingAlarm])

  const handleTestAlerts = useCallback(() => {
    const prefs = alertPrefsRef.current
    const wantVibrate = prefs.vibrate && capabilities.vibrationSupported
    if (!prefs.sound && !wantVibrate) {
      setTestFeedback('Turn on Sound or Vibrate to test alerts.')
      if (testFeedbackTimerRef.current !== null) window.clearTimeout(testFeedbackTimerRef.current)
      testFeedbackTimerRef.current = window.setTimeout(() => setTestFeedback(''), 4500)
      return
    }
    void getAlertEngine().playTest({ sound: prefs.sound, vibrate: wantVibrate }).then(({ soundPlayed, vibrated }) => {
      let message = ''
      if (soundPlayed && vibrated) message = 'Alert check OK — sound and vibration active.'
      else if (soundPlayed && !capabilities.vibrationSupported) message = 'Sound OK. This browser blocks web vibration.'
      else if (soundPlayed && wantVibrate && !vibrated) message = 'Sound OK. Vibration was blocked by device settings.'
      else if (soundPlayed) message = 'Sound check OK.'
      else if (vibrated && !prefs.sound) message = 'Vibration check OK.'
      else if (prefs.sound && !soundPlayed) message = 'Sound was blocked — check phone volume and tap Test again.'
      else message = 'Vibration was blocked by device settings.'
      setTestFeedback(message)
      if (testFeedbackTimerRef.current !== null) window.clearTimeout(testFeedbackTimerRef.current)
      testFeedbackTimerRef.current = window.setTimeout(() => setTestFeedback(''), 5000)
    })
  }, [capabilities.vibrationSupported, getAlertEngine])

  useEffect(() => {
    if (active && active.id !== activeId) setActiveId(active.id)
  }, [active, activeId])

  useEffect(() => {
    if (runGameIndex !== null && !runItem) setRunGameIndex(null)
  }, [runGameIndex, runItem])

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
    dismissAlarm()
    const restored = active ? readPersistedSessionTimers(active.id) : new Map<string, TimerState>()
    stationTimersRef.current = restored
    setStationTimers(restored)
  }, [active?.id, dismissAlarm])

  const anyTimerRunning = useMemo(
    () => [...stationTimers.values()].some(state => state.status === 'running'),
    [stationTimers],
  )
  const nextDeadlineMs = useMemo(() => getNextDeadlineMs(stationTimers.values()), [stationTimers])

  useEffect(() => {
    if (!runOverlayOpen) {
      alertEngineRef.current?.setKeepAliveActive(false)
      return
    }
    getAlertEngine().preload()
    const currentMap = stationTimersRef.current
    const unsignaled: string[] = []
    let nextMap: Map<string, TimerState> | null = null
    for (const [stationKey, state] of currentMap.entries()) {
      if (state.status === 'finished' && state.hasStarted && !state.completionSignaled) {
        if (!nextMap) nextMap = new Map(currentMap)
        nextMap.set(stationKey, markCompletionSignaled(state))
        unsignaled.push(stationKey)
      }
    }
    if (nextMap) {
      stationTimersRef.current = nextMap
      setStationTimers(nextMap)
      if (active) writePersistedSessionTimers(active.id, nextMap)
      triggerStationAlarm(unsignaled[unsignaled.length - 1])
    }
  }, [active, getAlertEngine, runOverlayOpen, triggerStationAlarm])

  useEffect(() => {
    if (!runOverlayOpen || !anyTimerRunning) return
    const onWake = () => {
      alertEngineRef.current?.resumeContextIfNeeded()
      sampleAllTimers()
    }
    let worker: Worker | null = null
    try {
      if (typeof Worker === 'function') {
        worker = new Worker(new URL('./timerWorker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = () => sampleAllTimers()
        worker.postMessage({ type: 'start', intervalMs: 250 })
      }
    } catch {
      worker = null
    }
    const interval = window.setInterval(sampleAllTimers, 250)
    const deadlineTimeout = nextDeadlineMs !== null
      ? window.setTimeout(sampleAllTimers, Math.max(15, nextDeadlineMs - Date.now() + 20))
      : null
    document.addEventListener('visibilitychange', onWake)
    window.addEventListener('focus', onWake)
    window.addEventListener('pageshow', onWake)
    return () => {
      if (worker) {
        try {
          worker.postMessage({ type: 'stop' })
          worker.terminate()
        } catch {}
      }
      window.clearInterval(interval)
      if (deadlineTimeout !== null) window.clearTimeout(deadlineTimeout)
      document.removeEventListener('visibilitychange', onWake)
      window.removeEventListener('focus', onWake)
      window.removeEventListener('pageshow', onWake)
    }
  }, [anyTimerRunning, nextDeadlineMs, runOverlayOpen, sampleAllTimers])

  const earliestRunningStation = useMemo(() => {
    let best: { stationKey: string; blockIndex: number; title: string; timer: TimerState } | null = null
    for (const [stationKey, state] of stationTimers.entries()) {
      if (state.status !== 'running') continue
      const meta = stationMetaByKey.get(stationKey)
      if (!meta) continue
      if (!best || (state.endAtMs ?? Infinity) < (best.timer.endAtMs ?? Infinity)) {
        best = { stationKey, blockIndex: meta.blockIndex, title: meta.title, timer: state }
      }
    }
    return best
  }, [stationMetaByKey, stationTimers])

  useEffect(() => {
    if (!runOverlayOpen || !active) return
    const engine = alertEngineRef.current
    if (!engine) return
    if (ringingAlarm) {
      if (alertPrefs.keepAlive) {
        engine.setKeepAliveActive(true, {
          title: ringingAlarm.title,
          remainingText: '00:00',
          sessionTitle: active.title,
          isRinging: true,
          onStopAlarm: () => dismissAlarm(ringingAlarm.stationKey),
        })
      } else {
        engine.updateMediaSession({
          title: ringingAlarm.title,
          remainingText: '00:00',
          sessionTitle: active.title,
          isRinging: true,
          onStopAlarm: () => dismissAlarm(ringingAlarm.stationKey),
        })
      }
      return
    }
    if (earliestRunningStation && alertPrefs.keepAlive) {
      engine.setKeepAliveActive(true, {
        title: earliestRunningStation.title,
        remainingText: formatRemainingTime(earliestRunningStation.timer.remainingSeconds),
        sessionTitle: active.title,
      })
      return
    }
    engine.setKeepAliveActive(false)
  }, [active, alertPrefs.keepAlive, dismissAlarm, earliestRunningStation, ringingAlarm, runOverlayOpen])

  useEffect(() => {
    if (!runOverlayOpen || !anyTimerRunning) return
    const preventAccidentalUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', preventAccidentalUnload)
    return () => window.removeEventListener('beforeunload', preventAccidentalUnload)
  }, [anyTimerRunning, runOverlayOpen])

  const closeRun = useCallback(() => {
    const nowMs = Date.now()
    if (hasRunningTimer(stationTimersRef.current.values(), nowMs) && !window.confirm('A game timer is still running. Exit class?')) return
    dismissAlarm()
    alertEngineRef.current?.setKeepAliveActive(false)
    stationTimersRef.current = new Map()
    setStationTimers(new Map())
    if (active) clearPersistedSessionTimers(active.id)
    setTimerSheetOpen(false)
    setBlocksSheetOpen(false)
    setActiveParallelIndex(0)
    setRunGameIndex(null)
    window.setTimeout(() => runTriggerRef.current?.focus(), 0)
  }, [active, dismissAlarm])

  const changeRunGame = useCallback((nextIndex: number) => {
    if (runGameIndex === null || runGameIndex === nextIndex) return
    if (ringingAlarm && ringingAlarm.blockIndex === runGameIndex) {
      dismissAlarm(ringingAlarm.stationKey)
    }
    setTimerSheetOpen(false)
    setBlocksSheetOpen(false)
    setActiveParallelIndex(0)
    setRunGameIndex(nextIndex)
  }, [dismissAlarm, ringingAlarm, runGameIndex])

  const handleRunTouchStart = useCallback((event: TouchEvent<HTMLDivElement>) => {
    if (timerSheetOpen || blocksSheetOpen || event.touches.length !== 1) {
      touchStartRef.current = null
      return
    }
    const target = event.target instanceof HTMLElement ? event.target : null
    if (target?.closest('button, a, input, textarea, select, summary')) {
      touchStartRef.current = null
      return
    }
    const touch = event.touches[0]
    if (touch.clientX < 28 || touch.clientX > window.innerWidth - 28) {
      touchStartRef.current = null
      return
    }
    touchStartRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now() }
  }, [blocksSheetOpen, timerSheetOpen])

  const handleRunTouchEnd = useCallback((event: TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current
    touchStartRef.current = null
    if (!start || runGameIndex === null || event.changedTouches.length !== 1) return
    if (Date.now() - start.time > 550) return
    const touch = event.changedTouches[0]
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    if (Math.abs(dx) < 72 || Math.abs(dx) < Math.abs(dy) * 1.9) return
    if (dx < 0 && runGameIndex < timeline.length - 1) {
      changeRunGame(runGameIndex + 1)
    } else if (dx > 0 && runGameIndex > 0) {
      changeRunGame(runGameIndex - 1)
    }
  }, [changeRunGame, runGameIndex, timeline.length])

  useEffect(() => {
    const dialog = runDialogRef.current
    if (runOverlayOpen && dialog && !dialog.open) {
      dialog.showModal()
      dialog.focus()
    }
  }, [runOverlayOpen])

  useEffect(() => {
    if (!autoRunSessionId || !active || active.id !== autoRunSessionId) return
    if (timeline.length > 0) setRunGameIndex(0)
    onAutoRunConsumed?.()
  }, [autoRunSessionId, active, timeline.length, onAutoRunConsumed])

  useEffect(() => {
    if (!runOverlayOpen || !navigator.wakeLock) {
      setWakeLockActive(false)
      return
    }
    void requestWakeLock()
    const onVisible = () => { if (document.visibilityState === 'visible') void requestWakeLock() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    window.addEventListener('pageshow', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
      window.removeEventListener('pageshow', onVisible)
      const lock = wakeLockRef.current
      wakeLockRef.current = null
      setWakeLockActive(false)
      void lock?.release().catch(() => {})
    }
  }, [requestWakeLock, runOverlayOpen])

  useEffect(() => {
    if (runGameIndex === null) return
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || (event.target instanceof HTMLElement && event.target.matches('input, textarea, select, [contenteditable="true"]'))) return
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault()
        changeRunGame(event.key === 'ArrowRight' ? Math.min(runGameIndex + 1, timeline.length - 1) : Math.max(runGameIndex - 1, 0))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', onKey)
    }
  }, [changeRunGame, closeRun, runGameIndex, timeline.length])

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
      <div className="empty-state"><div className="empty-state-icon" aria-hidden="true">📋</div><h2>{syncStatus === 'loading' ? 'Loading sessions' : syncStatus === 'error' ? 'Could not load sessions' : 'No sessions yet'}</h2><p>{syncStatus === 'loading' ? 'Getting the shared class list.' : syncStatus === 'error' ? 'Try again to reconnect to the shared class list.' : 'Build a class to create the first shared session.'}</p></div>
    </div>
  )

  const otherRunningStation = runItem && earliestRunningStation && earliestRunningStation.blockIndex !== runItem.index
    ? earliestRunningStation
    : null

  const runAgenda = runItem && <nav className="session-run-agenda" aria-label="Class blocks">
    <h3>Class flow</h3>
    {timeline.map(item => {
      const itemRunKey = getRunKey(active.id, item)
      const itemEntries = item.parallelGame ? [item, item.parallelGame] : [item]
      const itemTimers = itemEntries.map((entry, idx) => stationTimers.get(getStationKey(itemRunKey, entry, item, idx)))
      const runningTimer = itemTimers.find(t => t?.status === 'running')
      const finishedTimer = !runningTimer && itemTimers.find(t => t?.status === 'finished' && t.hasStarted)
      const badge = runningTimer
        ? formatRemainingTime(runningTimer.remainingSeconds)
        : finishedTimer
          ? 'Done'
          : `${formatDurationMinutes(item.endMinute - item.startMinute)} min`
      return <button key={`${item.gameId}-${item.index}`} type="button" className={runningTimer ? 'has-running-timer' : undefined} aria-current={item.index === runItem.index ? 'step' : undefined} onClick={() => changeRunGame(item.index)}>
        <span>{String(item.index + 1).padStart(2, '0')}</span><strong>{blockTitle(item, gameById)}</strong><small>{badge}</small>
      </button>
    })}
  </nav>
  const sessionGames = active.games.map(slot => resolveSessionGame(slot, gameById))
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
              <button ref={runTriggerRef} type="button" className="btn btn-primary session-run-btn" disabled={!timeline.length} onClick={() => {
                const engine = getAlertEngine()
                if (hasRunningTimer(stationTimersRef.current.values(), Date.now())) {
                  engine.prepare({ keepAlive: alertPrefsRef.current.keepAlive })
                } else {
                  engine.preload()
                }
                setRunGameIndex(earliestRunningStation?.blockIndex ?? 0)
              }}>Run class</button>
              {canPlan && !canManageSession(isAdmin, userId, active.ownerId) && <button type="button" className="btn btn-secondary session-copy-btn" onClick={() => onCopyEdit(active)}>Copy &amp; edit</button>}
              {canManageSession(isAdmin, userId, active.ownerId) && <><button type="button" className="btn btn-secondary session-copy-btn" onClick={() => setEditChoiceOpen(true)}>Edit session</button>
                <div className="session-menu-wrap">
                  <button type="button" className="session-menu-btn" aria-label="Session actions" aria-expanded={menuOpen} onClick={e => { e.stopPropagation(); setMenuOpen(v => !v) }}>•••</button>
                  {menuOpen && <div className="session-menu-dropdown" onClick={e => e.stopPropagation()}><button type="button" className="danger" onClick={() => {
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
                          <span className="session-category">{sessionGameCategory(slot, parallelGame, gameById, seriesPlaceOf)}{slot.variation && <span className="session-variation-badge">Adjusted</span>}</span>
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
                    <span className="session-timeline-copy"><span className="session-category">{sessionGameCategory(item, game, gameById, seriesPlaceOf)}{item.variation && <span className="session-variation-badge">Adjusted</span>}</span><strong>{game?.title ?? item.gameId}</strong>{item.notes && <small>{item.notes}</small>}</span>
                  </button>
                </article>
              )
            })}</div> : <div className="session-no-games">This session has no games yet.</div>}
          </section>
          {active.notes && <aside className="session-notes"><span className="session-detail-label">Coach notes</span><p>{active.notes}</p></aside>}
        </main>
      </div>

      {runItem && runKey && (() => {
        const runEntries = runItem.parallelGame ? [runItem, runItem.parallelGame] : [runItem]
        const mobileStationIdx = runItem.parallelGame ? activeParallelIndex : 0
        const activeEntry = runEntries[mobileStationIdx] ?? runEntries[0]
        const activeStationKey = getStationKey(runKey, activeEntry, runItem, mobileStationIdx)
        const activeTimer = stationTimers.get(activeStationKey) ?? createTimerState(activeEntry.duration)
        const activeIsRinging = ringingAlarm?.stationKey === activeStationKey
        const isLastBlock = runItem.index === timeline.length - 1
        const nextBlockLabel = isLastBlock ? active.title : blockTitle(timeline[runItem.index + 1], gameById)
        const effectiveDockVibrate = alertPrefs.vibrate && capabilities.vibrationSupported
        const alertsMuted = !alertPrefs.sound && !effectiveDockVibrate
        const showQuickPlusOne = !activeIsRinging && (activeTimer.status === 'running' || activeTimer.hasStarted)
        const dockPrimaryMode = activeIsRinging
          ? 'stop'
          : activeTimer.status === 'running'
            ? 'pause'
            : activeTimer.status === 'paused' && activeTimer.hasStarted
              ? 'resume'
              : activeTimer.status === 'finished' && activeTimer.hasStarted
                ? 'reset'
                : activeTimer.status === 'finished'
                  ? 'add'
                  : 'start'

        return <div className="session-run-overlay" role="presentation">
          <dialog
            ref={runDialogRef}
            className={`session-run-dialog${ringingAlarm ? ' has-alarm' : ''}${runItem.parallelGame ? ' has-parallel' : ''}`}
            aria-label={`Run class: ${active.title}`}
            tabIndex={-1}
            onCancel={event => {
              event.preventDefault()
              if (timerSheetOpen) { setTimerSheetOpen(false); return }
              if (blocksSheetOpen) { setBlocksSheetOpen(false); return }
              closeRun()
            }}
          >
            <header className="session-run-header">
              <div className="session-run-header-lead">
                <button
                  type="button"
                  className="session-run-block-pill"
                  aria-expanded={blocksSheetOpen}
                  aria-controls="session-run-blocks-sheet"
                  aria-label={`Class blocks, block ${runItem.index + 1} of ${timeline.length}`}
                  onClick={() => {
                    setTimerSheetOpen(false)
                    setBlocksSheetOpen(open => !open)
                  }}
                >
                  <span>{runItem.index + 1} / {timeline.length}</span>
                  <svg className="session-run-pill-caret" width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
                </button>
                <div className="session-run-header-copy">
                  <p className="sessions-eyebrow">Run class</p>
                  <div className="session-run-class-title">{active.title}</div>
                </div>
              </div>
              <div className="session-run-header-actions">
                {otherRunningStation && (
                  <button type="button" className="session-run-active-pill" onClick={() => changeRunGame(otherRunningStation.blockIndex)}>
                    <span className="session-run-active-pill-prefix">Block </span>
                    <span className="session-run-active-pill-short">#</span>
                    {otherRunningStation.blockIndex + 1} · {formatRemainingTime(otherRunningStation.timer.remainingSeconds)}
                  </button>
                )}
                <button type="button" className="btn btn-secondary session-run-exit" aria-label="Exit class" onClick={closeRun}>
                  Exit<span className="session-run-exit-desktop"> class</span>
                </button>
              </div>
            </header>
            <div className="session-run-progressbar" role="progressbar" aria-label="Class game progress" aria-valuemin={1} aria-valuemax={timeline.length} aria-valuenow={runItem.index + 1}><span style={{ width: `${((runItem.index + 1) / timeline.length) * 100}%` }} /></div>
            {ringingAlarm && (
              <div className="session-run-alarm-banner" role="alert">
                <div className="session-run-alarm-copy">
                  <strong>Time’s up</strong>
                  <span>{ringingAlarm.title}</span>
                </div>
                <div className="session-run-alarm-actions">
                  <button type="button" className="btn btn-primary" onClick={() => dismissAlarm(ringingAlarm.stationKey)}>Stop alarm</button>
                  <button type="button" className="btn btn-secondary" onClick={() => {
                    const meta = stationMetaByKey.get(ringingAlarm.stationKey)
                    handleAddMinuteStation(ringingAlarm.stationKey, meta?.duration ?? 1)
                  }}>+1 min</button>
                  {ringingAlarm.blockIndex !== runItem.index ? (
                    <button type="button" className="btn btn-secondary" onClick={() => changeRunGame(ringingAlarm.blockIndex)}>
                      Block {ringingAlarm.blockIndex + 1}
                    </button>
                  ) : !isLastBlock ? (
                    <button type="button" className="btn btn-secondary" onClick={() => changeRunGame(runItem.index + 1)}>
                      Next block
                    </button>
                  ) : null}
                </div>
              </div>
            )}
            {runItem.parallelGame && (
              <div className="session-run-parallel-tabs" role="tablist" aria-label="Parallel games">
                {runEntries.map((entry, idx) => {
                  const sKey = getStationKey(runKey, entry, runItem, idx)
                  const sTimer = stationTimers.get(sKey) ?? createTimerState(entry.duration)
                  const sRinging = ringingAlarm?.stationKey === sKey
                  const sTitle = entry.kind === 'technique' ? entry.title || 'Technique' : resolveSessionGame(entry, gameById)?.title ?? `Game ${idx + 1}`
                  return (
                    <button
                      key={sKey}
                      type="button"
                      role="tab"
                      aria-selected={activeParallelIndex === idx}
                      className={`session-run-parallel-tab${sTimer.status === 'running' ? ' is-running' : ''}${sRinging ? ' is-ringing' : ''}`}
                      onClick={() => setActiveParallelIndex(idx as 0 | 1)}
                    >
                      <span className="session-run-parallel-tab-title">{idx + 1}. {sTitle}</span>
                      <span className="session-run-parallel-tab-time">{formatRemainingTime(sTimer.remainingSeconds)}</span>
                    </button>
                  )
                })}
              </div>
            )}
            {(timerSheetOpen || blocksSheetOpen) && (
              <div
                className="session-run-sheet-backdrop"
                aria-hidden="true"
                onClick={() => {
                  setTimerSheetOpen(false)
                  setBlocksSheetOpen(false)
                }}
              />
            )}
            {blocksSheetOpen && (
              <section id="session-run-blocks-sheet" className="session-run-blocks-sheet" aria-label="Class flow">
                <div className="session-run-sheet-head">
                  <div className="session-run-sheet-title">
                    <strong>Class flow</strong>
                    <span className="session-run-timer-badge">{runItem.index + 1} of {timeline.length} · {active.duration} min</span>
                  </div>
                  <button type="button" className="session-run-sheet-close" aria-label="Close class flow" onClick={() => setBlocksSheetOpen(false)}>Done</button>
                </div>
                <div className="session-run-blocks-list">
                  {timeline.map(item => {
                    const itemRunKey = getRunKey(active.id, item)
                    const itemEntries = item.parallelGame ? [item, item.parallelGame] : [item]
                    const itemTimers = itemEntries.map((entry, idx) => stationTimers.get(getStationKey(itemRunKey, entry, item, idx)))
                    const runningTimer = itemTimers.find(t => t?.status === 'running')
                    const finishedTimer = !runningTimer && itemTimers.find(t => t?.status === 'finished' && t.hasStarted)
                    const badge = runningTimer
                      ? formatRemainingTime(runningTimer.remainingSeconds)
                      : finishedTimer
                        ? 'Done'
                        : `${formatDurationMinutes(item.endMinute - item.startMinute)} min`
                    return (
                      <button
                        key={`sheet-${item.gameId}-${item.index}`}
                        type="button"
                        className={runningTimer ? 'has-running-timer' : undefined}
                        aria-current={item.index === runItem.index ? 'step' : undefined}
                        onClick={() => {
                          if (item.index === runItem.index) setBlocksSheetOpen(false)
                          else changeRunGame(item.index)
                        }}
                      >
                        <span>{String(item.index + 1).padStart(2, '0')}</span>
                        <strong>{blockTitle(item, gameById)}</strong>
                        <small>{badge}</small>
                      </button>
                    )
                  })}
                </div>
                {active.notes && (
                  <div className="session-run-blocks-notes">
                    <span className="session-detail-label">Class notes</span>
                    <p>{active.notes}</p>
                  </div>
                )}
              </section>
            )}
            <div className={`session-run-body${runItem.parallelGame ? ' is-parallel' : ''}`}>
              {runEntries.map((entry, index) => {
                const stationKey = getStationKey(runKey, entry, runItem, index)
                const timer = stationTimers.get(stationKey) ?? createTimerState(entry.duration)
                const isActiveMobileStation = !runItem.parallelGame || index === activeParallelIndex
                return <RunStation key={`${runKey}:${entry.gameId}`} entry={entry} block={runItem} blockCount={timeline.length}
                  endMinute={timeline.at(-1)?.endMinute ?? 0} stationNumber={runItem.parallelGame ? index + 1 : undefined}
                  isMobileHidden={!isActiveMobileStation}
                  isTimerSheetOpen={timerSheetOpen && isActiveMobileStation}
                  onCloseTimerSheet={() => setTimerSheetOpen(false)}
                  nextBlockLabel={nextBlockLabel}
                  isLastBlock={isLastBlock}
                  onAdvanceBlock={() => isLastBlock ? closeRun() : changeRunGame(runItem.index + 1)}
                  onTouchStart={handleRunTouchStart}
                  onTouchEnd={handleRunTouchEnd}
                  timer={timer} isRinging={ringingAlarm?.stationKey === stationKey} wakeLockActive={wakeLockActive}
                  alertPrefs={alertPrefs} capabilities={capabilities} testFeedback={testFeedback}
                  classNotes={active.notes} gameById={gameById}
                  onStart={() => handleStartStation(stationKey, entry.duration)}
                  onPause={() => handlePauseStation(stationKey, entry.duration)}
                  onAddMinute={() => handleAddMinuteStation(stationKey, entry.duration)}
                  onReset={() => handleResetStation(stationKey, entry.duration)}
                  onTogglePref={handleToggleAlertPref}
                  onTestAlerts={handleTestAlerts}>
                  {!runItem.parallelGame && runAgenda}
                </RunStation>
              })}
              {runItem.parallelGame && <aside className="session-run-parallel-agenda">{runAgenda}</aside>}
            </div>
            <footer className={`session-run-controls${activeTimer.status === 'running' ? ' is-timer-running' : ''}${activeIsRinging ? ' is-timer-ringing' : ''}`}>
              <button
                type="button"
                className="btn btn-secondary session-run-nav-btn session-run-nav-prev"
                aria-label="Previous block"
                disabled={runItem.index === 0}
                onClick={() => changeRunGame(Math.max(runItem.index - 1, 0))}
              >
                <span className="session-run-nav-arrow" aria-hidden="true">‹</span>
                <span className="session-run-nav-label">Previous block</span>
              </button>

              <div className="session-run-next">
                <span>{isLastBlock ? 'Last block' : 'Up next'}</span>
                <strong>{nextBlockLabel}</strong>
              </div>

              <div className="session-run-dock-timer">
                <button
                  type="button"
                  className={`session-run-dock-clock${activeTimer.status === 'running' ? ' is-running' : ''}${activeIsRinging ? ' is-ringing' : ''}${timerSheetOpen ? ' is-open' : ''}`}
                  aria-expanded={timerSheetOpen}
                  aria-label={`Timer ${formatRemainingTime(activeTimer.remainingSeconds)}, ${activeIsRinging ? 'ringing' : activeTimer.status}. Open timer controls`}
                  onClick={() => {
                    setBlocksSheetOpen(false)
                    setTimerSheetOpen(open => !open)
                  }}
                >
                  <span className={`session-run-dock-dot${activeIsRinging ? ' is-ringing' : activeTimer.status === 'running' ? ' is-running' : alertsMuted ? ' is-muted' : ''}`} aria-hidden="true" />
                  <span className="session-run-dock-digits">{formatRemainingTime(activeTimer.remainingSeconds)}</span>
                  <svg className="session-run-dock-chevron" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 7.5 6 4l3.5 3.5" /></svg>
                </button>

                <button
                  type="button"
                  className={`btn ${dockPrimaryMode === 'pause' ? 'btn-secondary' : 'btn-primary'} session-run-dock-action${dockPrimaryMode === 'stop' ? ' is-stop-alarm' : ''}`}
                  aria-label={
                    dockPrimaryMode === 'stop' ? 'Stop alarm'
                      : dockPrimaryMode === 'pause' ? 'Pause timer'
                        : dockPrimaryMode === 'resume' ? 'Resume timer'
                          : dockPrimaryMode === 'reset' ? 'Reset timer'
                            : dockPrimaryMode === 'add' ? 'Add one minute'
                              : 'Start timer'
                  }
                  onClick={() => {
                    if (dockPrimaryMode === 'stop') { dismissAlarm(activeStationKey); return }
                    if (dockPrimaryMode === 'pause') { handlePauseStation(activeStationKey, activeEntry.duration); return }
                    if (dockPrimaryMode === 'reset') { handleResetStation(activeStationKey, activeEntry.duration); return }
                    if (dockPrimaryMode === 'add') { handleAddMinuteStation(activeStationKey, activeEntry.duration); return }
                    handleStartStation(activeStationKey, activeEntry.duration)
                  }}
                >
                  {dockPrimaryMode === 'stop' ? (
                    <svg width="11" height="11" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><rect x="2" y="2" width="8" height="8" rx="1" /></svg>
                  ) : dockPrimaryMode === 'pause' ? (
                    <svg width="11" height="11" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><rect x="2" y="1.5" width="3" height="9" rx="0.6" /><rect x="7" y="1.5" width="3" height="9" rx="0.6" /></svg>
                  ) : dockPrimaryMode === 'reset' ? (
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8a5 5 0 1 0 1.4-3.5L3 6" /><path d="M3 2.8V6h3.2" /></svg>
                  ) : dockPrimaryMode === 'add' ? null : (
                    <svg width="11" height="11" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d="M2.5 1.5v9l8-4.5-8-4.5Z" /></svg>
                  )}
                  <span>
                    {dockPrimaryMode === 'stop' ? 'Stop'
                      : dockPrimaryMode === 'pause' ? 'Pause'
                        : dockPrimaryMode === 'resume' ? 'Resume'
                          : dockPrimaryMode === 'reset' ? 'Reset'
                            : dockPrimaryMode === 'add' ? '+1m'
                              : 'Start'}
                  </span>
                </button>

                {showQuickPlusOne && (
                  <button
                    type="button"
                    className="btn btn-secondary session-run-dock-plus"
                    aria-label="Add one minute"
                    onClick={() => handleAddMinuteStation(activeStationKey, activeEntry.duration)}
                  >
                    +1m
                  </button>
                )}
              </div>

              <button
                type="button"
                className="btn btn-primary session-run-nav-btn session-run-nav-next"
                aria-label={isLastBlock ? 'Finish class' : 'Next block'}
                onClick={() => isLastBlock ? closeRun() : changeRunGame(runItem.index + 1)}
              >
                <span className="session-run-nav-label">{isLastBlock ? 'Finish class' : 'Next block'}</span>
                <span className="session-run-nav-arrow" aria-hidden="true">{isLastBlock ? '✓' : '›'}</span>
              </button>
            </footer>
          </dialog>
        </div>
      })()}
      {editChoiceOpen && canManageSession(isAdmin, userId, active.ownerId) && <div className="session-edit-choice-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setEditChoiceOpen(false) }}>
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
