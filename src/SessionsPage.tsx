import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Game, PlayerRole, SessionGame, SessionPlan } from './types'
import { LEVEL_META } from './types'
import { getPrimaryFinderPosition } from './gameFinder'
import { normalizeGameTaxonomy } from './gameSubcategories'
import { getPresentedGameTaskFocus, getPresentedSharedConstraints, getPresentedTaskFocus, getPresentedTaskObjective, getSourceDocumentRationale } from './sourceDocumentPresentation'
import type { SessionDraftSummary } from './sharedSessionDrafts'
import SessionDraftList from './SessionDraftList'
import { buildSessionTimeline, filterSessions, groupSessionGames, resolveActiveSession, type SessionTimelineItem } from './sessions'
import { resolveSessionGame, sessionCatalogueGameId } from './sessionGameVariations'
import { addMinute, createTimerState, formatRemainingTime, markCompletionSignaled, pauseTimer, resetTimer, sampleTimer, startTimer, type TimerState } from './sessionTimer'
import './sessions.css'
import { canManageSession } from './accounts'

type Props = {
  isAdmin: boolean
  canPlan: boolean
  userId?: string
  sessions: SessionPlan[]
  games: Game[]
  savantGames?: Game[]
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

const ALARM_PEAK_GAIN = 0.42
const ALARM_DURATION_SECONDS = 2.4
const ALARM_BEEP_DURATION_SECONDS = 0.28
const ALARM_BEEP_STARTS = [0, 0.45, 0.9, 1.35, 1.8]
const ALARM_VIBRATION_PATTERN = [300, 120, 300, 120, 600, 150, 600]

function formatSessionDate(value: string) {
  const dateOnly = value.slice(0, 10)
  const parsed = new Date(`${dateOnly}T00:00:00Z`)
  if (!Number.isFinite(parsed.getTime())) return value
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(parsed)
}

function PlayerTask({ game, player, index, partner }: { game: Game; player: PlayerRole; index: number; partner?: string }) {
  const taskFocus = getPresentedTaskFocus(game, index)
  return (
    <section className={`session-player session-player-${index + 1}`}>
      <div className="session-player-heading">
        <span className="session-player-number">{partner ?? `Player ${index + 1}`}</span>
      </div>
      {player.role.trim() !== `Player ${index + 1}` && <h4>{player.role}</h4>}
      <div className="session-task-block session-objective-block"><span className="session-detail-label">Task objective</span><p>{getPresentedTaskObjective(game, index) || 'Not provided.'}</p></div>
      {player.constraints.length > 0 && <div className="session-task-block session-constraints-block">
        <span className="session-detail-label">Constraints</span>
        <ul className="session-constraint-list">{player.constraints.map((constraint, constraintIndex) => <li key={`${constraint}-${constraintIndex}`}>{constraint}</li>)}</ul>
      </div>}
      {taskFocus.length > 0 && <div className="session-task-block session-focus-block">
        <span className="session-detail-label">Task focus</span>
        {taskFocus.length === 1 ? <p>{taskFocus[0]}</p> : <ul className="session-focus-list">{taskFocus.map((focus, focusIndex) => <li key={focusIndex}>{focus}</li>)}</ul>}
      </div>}
    </section>
  )
}

function GameSeriesDetails({ game, gameById }: { game: Game; gameById: ReadonlyMap<string, Game> }) {
  if (!game.progression) return null
  const previous = game.progression.prevId ? gameById.get(game.progression.prevId) : undefined
  const next = game.progression.nextId ? gameById.get(game.progression.nextId) : undefined
  return <section className="session-game-series" aria-label={`Game series: ${game.progression.chainLabel}`}>
    <span className="session-detail-label">Game series</span>
    <div className="session-game-series-heading"><strong>{game.progression.chainLabel}</strong><span>Game {game.progression.step} of {game.progression.totalSteps}</span></div>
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
    <div className="session-game-focus"><span className="session-detail-label">Difficulty</span><p>{LEVEL_META[game.level]?.label ?? game.level}</p></div>
    {gameTaskFocus.length > 0 && <div className="session-game-focus"><span className="session-detail-label">Task focus</span><p>{gameTaskFocus.join(' · ')}</p></div>}
    {sourceRationale && <div className="session-game-rationale"><span className="session-detail-label">Game rationale</span><p>{sourceRationale}</p></div>}
  </>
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

function LiveSessionDrafts({ drafts, error, loading, busyDraftId, onStart, onOpen, onPublish, onDiscard }: {
  drafts: SessionDraftSummary[]
  error: string
  loading: boolean
  busyDraftId?: string | null
  onStart: () => void
  onOpen: (id: string) => void
  onPublish?: (draft: SessionDraftSummary) => void
  onDiscard?: (draft: SessionDraftSummary) => void
}) {
  return (
    <section className="shared-sessions-notice is-ready" aria-labelledby="live-session-drafts-heading">
      <div className="legacy-sessions-import">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
          <div><strong id="live-session-drafts-heading">Live session drafts</strong></div>
          <button type="button" className="btn btn-primary" onClick={onStart}>Start a session</button>
        </div>
        <p>Drafts save automatically and stay here until published or discarded.</p>
        <SessionDraftList drafts={drafts} error={error} loading={loading} busyDraftId={busyDraftId} onOpen={onOpen} onPublish={onPublish} onDiscard={onDiscard} />
      </div>
    </section>
  )
}

function RunStation({ entry, block, blockCount, endMinute, stationNumber, stationKey, initialTimer, onTimerChange, classNotes, gameById, prepareAlarm, playCompletionSignal, clearAlarm, children }: {
  entry: SessionGame; block: SessionTimelineItem; blockCount: number; endMinute: number; stationNumber?: number
  stationKey: string; initialTimer?: TimerState; onTimerChange: (key: string, next: TimerState) => void
  classNotes: string; gameById: ReadonlyMap<string, Game>; prepareAlarm: () => void
  playCompletionSignal: (id: string) => void; clearAlarm: (id: string) => void; children?: ReactNode
}) {
  const [rolesSwapped, setRolesSwapped] = useState(false)
  const [timer, setTimer] = useState(() => initialTimer ? sampleTimer(initialTimer, Date.now()) : createTimerState(entry.duration))
  const [timerAnnouncement, setTimerAnnouncement] = useState('')
  const runGame = resolveSessionGame(entry, gameById)
  const runSharedConstraints = runGame ? getPresentedSharedConstraints(runGame) : []

  useEffect(() => {
    onTimerChange(stationKey, timer)
  }, [onTimerChange, stationKey, timer])
  useEffect(() => () => clearAlarm(entry.gameId), [clearAlarm, entry.gameId])
  useEffect(() => {
    if (timer.status !== 'running') return
    const interval = window.setInterval(() => setTimer(current => sampleTimer(current, Date.now())), 250)
    return () => window.clearInterval(interval)
  }, [timer.status])

  useEffect(() => {
    if (timer.status !== 'finished' || !timer.hasStarted || timer.completionSignaled) return
    playCompletionSignal(entry.gameId)
    setTimerAnnouncement('Finished.')
    setTimer(markCompletionSignaled)
  }, [entry.gameId, playCompletionSignal, timer.completionSignaled, timer.hasStarted, timer.status])

  return <div className="session-run-station" role={stationNumber ? 'group' : undefined} aria-label={stationNumber ? `Game ${stationNumber}` : undefined}>
    <div className="session-run-content">
      <p className="session-run-game-number">{entry.kind === 'technique' ? 'Technique' : `Game${stationNumber ? ` ${stationNumber}` : ''}`} · Block {block.index + 1} of {blockCount} · {entry.duration} min</p>
      <h2>{entry.kind === 'technique' ? entry.title || 'Technique' : runGame?.title ?? entry.gameId}</h2>
      {entry.kind !== 'technique' && entry.notes && <p className="session-run-coach-note">Coach cue: {entry.notes}</p>}
      {entry.kind === 'technique' ? <p className="technique-text">{entry.text || 'No instructions added.'}</p> : runGame ? <>
        <div className="session-run-start"><span className="session-detail-label">Starting position</span><p>{runGame.startingPosition || 'Not provided.'}</p></div>
        <span className={`badge badge-level-${runGame.level}`}>{LEVEL_META[runGame.level]?.label ?? runGame.level}</span>
        {runGame.tags.includes('source-review') && <span className="badge badge-level-intermediate">Source needs review</span>}
        <div className="session-player-grid session-run-players">{runGame.players.map((player, i) => <PlayerTask key={i} game={runGame} player={player} index={i} partner={runGame.players.length === 2 ? `Partner ${((i === 0) !== rolesSwapped) ? 'A' : 'B'}` : undefined} />)}</div>
        {runGame.roundOutcome && <div className="session-shared-constraints"><span className="session-detail-label">Win &amp; reset</span><p>{runGame.roundOutcome}</p></div>}
        {runSharedConstraints.length > 0 && <div className="session-shared-constraints"><span className="session-detail-label">Shared constraints</span><ul className="session-constraint-list">{runSharedConstraints.map((constraint, index) => <li key={index}>{constraint}</li>)}</ul></div>}
        {runGame.progressionNotes && <div className="session-shared-constraints"><span className="session-detail-label">Source rules &amp; progression notes</span><p>{runGame.progressionNotes}</p></div>}
        <details className="session-run-supporting"><summary>Coaching details</summary><GameSupportingDetails game={runGame} gameById={gameById} />{classNotes && <div className="session-run-class-notes"><span className="session-detail-label">Class notes</span><p>{classNotes}</p></div>}</details>
      </> : <p className="session-run-missing" role="status">This game is no longer in the library. You can still use its timer or move to the next game.</p>}
      <div className="session-run-time"><span>{block.startMinute}–{block.startMinute + entry.duration} min in the plan</span><span>{Math.max(0, endMinute - block.endMinute)} min planned after this block</span></div>
    </div>
    <aside className="session-run-console">
        <section className="session-run-timer" aria-label="Game timer">
          <div className="session-run-timer-display">
            <span className="session-run-timer-digits">{formatRemainingTime(timer.remainingSeconds)}</span>
            <span className={`session-run-timer-status is-${timer.status}`} role="status" aria-live="polite">
              {timer.status === 'running' ? 'Running' : timer.status === 'finished' ? 'Time’s up' : timer.hasStarted ? 'Paused' : 'Ready'}
            </span>
            <span
              className="session-run-timer-announcement"
              aria-live="polite"
              aria-atomic="true"
            >{timerAnnouncement}</span>
          </div>
          <div className="session-run-timer-controls">
            <button type="button" className="btn btn-primary session-run-timer-toggle" aria-label={timer.status === 'running' ? 'Pause timer' : 'Start timer'} title={timer.status === 'running' ? 'Pause timer' : 'Start timer'} disabled={timer.status === 'finished' || timer.remainingSeconds === 0} onClick={() => {
              if (timer.status === 'running') {
                const nextTimer = pauseTimer(timer, Date.now())
                setTimer(nextTimer)
                if (nextTimer !== timer) setTimerAnnouncement(`Paused. ${formatRemainingTime(nextTimer.remainingSeconds)} remaining.`)
                return
              }
              prepareAlarm()
              const nextTimer = startTimer(timer, Date.now())
              setTimer(nextTimer)
              if (nextTimer !== timer) setTimerAnnouncement(`Started. ${formatRemainingTime(nextTimer.remainingSeconds)} remaining.`)
            }}>{timer.status === 'running' ? 'Pause timer' : timer.hasStarted ? 'Resume timer' : 'Start timer'}</button>
            <button type="button" className="btn btn-secondary session-run-timer-add" aria-label="Add one minute" title="Add one minute" onClick={() => {
              if (timer.status === 'finished') clearAlarm(entry.gameId)
              const nextTimer = addMinute(timer, Date.now())
              setTimer(nextTimer)
              setTimerAnnouncement(`Added one minute. ${formatRemainingTime(nextTimer.remainingSeconds)} remaining.`)
            }}>+1 min</button>
            <button type="button" className="btn btn-secondary session-run-timer-reset" aria-label="Reset timer" title="Reset timer" onClick={() => {
              clearAlarm(entry.gameId)
              const nextTimer = resetTimer(entry.duration)
              setTimer(nextTimer)
              setTimerAnnouncement(`Reset. ${formatRemainingTime(nextTimer.remainingSeconds)} remaining.`)
            }}>Reset</button>
          </div>
          {runGame?.players.length === 2 && <div className="session-run-role-switch"><button type="button" className="btn btn-secondary" onClick={() => {
            const nextSwapped = !rolesSwapped
            setRolesSwapped(nextSwapped)
            setTimerAnnouncement(`Switch roles. Partner A: ${runGame.players[nextSwapped ? 1 : 0].role}. Partner B: ${runGame.players[nextSwapped ? 0 : 1].role}.`)
          }}>Switch roles</button><span role="status">{rolesSwapped ? 'Partner A takes the second task.' : 'Partner A takes the first task.'}</span></div>}
          {!stationNumber && timer.status === 'finished' && <p className="session-run-finished">Ready to move on? Choose {block.index === blockCount - 1 ? 'Finish class' : 'Next block'}, or add a minute.</p>}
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

function sessionGameCategory(slot: SessionGame, savedGame: Game | undefined, games: ReadonlyMap<string, Game>): string {
  const id = sessionCatalogueGameId(slot.gameId)
  const game = games.get(id) ?? (savedGame && normalizeGameTaxonomy({ ...savedGame, id }))
  return (game && getPrimaryFinderPosition(game)?.label) ?? 'Game'
}

export default function SessionsPage({ isAdmin, canPlan, userId, sessions, games, savantGames, syncStatus, syncError, onRetry, onDeleteSession, liveSessionDrafts, sessionDraftError, sessionDraftLoading = false, busyDraftId = null, onStartLiveSessionDraft, onOpenLiveSessionDraft, onPublishLiveSessionDraft, onDiscardLiveSessionDraft, onEdit, onCopyEdit, onOpenGame, initialSessionId, autoRunSessionId, onAutoRunConsumed, onSessionRouteChange }: Props) {
  const [scope, setScope] = useState<'all' | 'mine'>('all')
  const [activeId, setActiveId] = useState(initialSessionId || (sessions[0]?.id ?? ''))
  useEffect(() => {
    if (initialSessionId) setActiveId(current => current === initialSessionId ? current : initialSessionId)
  }, [initialSessionId])
  const [query, setQuery] = useState('')
  const [browserOpen, setBrowserOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [editChoiceOpen, setEditChoiceOpen] = useState(false)
  const [runGameIndex, setRunGameIndex] = useState<number | null>(null)
  const runDialogRef = useRef<HTMLDialogElement>(null)
  const runTriggerRef = useRef<HTMLButtonElement>(null)

  const alarmRef = useRef<{ id: string; cleanup: () => void } | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const stationTimersRef = useRef<Map<string, TimerState>>(new Map())
  const saveStationTimer = useCallback((key: string, next: TimerState) => {
    stationTimersRef.current.set(key, next)
  }, [])

  const prepareAlarm = useCallback(() => {
    try {
      const context = audioContextRef.current ?? new window.AudioContext()
      audioContextRef.current = context
      void context.resume().catch(() => {})
      // Unlock mobile/iOS Safari AudioContext inside the user's Start tap with a 1-sample silent buffer.
      if (typeof context.createBuffer === 'function' && typeof context.createBufferSource === 'function') {
        const silent = context.createBuffer(1, 1, 22050)
        const source = context.createBufferSource()
        source.buffer = silent
        source.connect(context.destination)
        source.start(0)
      }
    } catch {}
  }, [])

  const clearAlarm = useCallback((id?: string) => {
    const alarm = alarmRef.current
    if (!alarm || (id && alarm.id !== id)) return
    alarm.cleanup()
    alarmRef.current = null
  }, [])

  useEffect(() => () => {
    clearAlarm()
    void audioContextRef.current?.close().catch(() => {})
  }, [clearAlarm])

  const lookupGames = savantGames ?? games
  const visibleSessions = useMemo(() => filterSessions(scope === 'mine' && userId ? sessions.filter(session => session.ownerId === userId) : sessions, lookupGames, query), [sessions, lookupGames, query, scope, userId])
  const active = resolveActiveSession(sessions, activeId)
  const gameById = useMemo(() => new Map(lookupGames.map(game => [game.id, game])), [lookupGames])
  const timeline = useMemo(() => active ? buildSessionTimeline(active) : [], [active])
  const runItem = runGameIndex === null ? null : timeline[runGameIndex] ?? null
  const runKey = runItem && JSON.stringify([active?.id, runItem.index, runItem.gameId, runItem.duration, runItem.parallelGame?.gameId, runItem.parallelGame?.duration])
  const runOverlayOpen = runItem !== null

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
    stationTimersRef.current.clear()
  }, [active?.id])

  const playCompletionSignal = useCallback((id: string) => {
    clearAlarm()
    const audioContext = audioContextRef.current
    let cancelled = false
    let oscillator: OscillatorNode | null = null
    let gain: GainNode | null = null

    const cleanup = () => {
      cancelled = true
      try { oscillator?.stop() } catch {}
      try { oscillator?.disconnect() } catch {}
      try { gain?.disconnect() } catch {}
      try { navigator.vibrate?.(0) } catch {}
    }

    const scheduleTone = () => {
      if (cancelled || !audioContext) return
      try {
        oscillator = audioContext.createOscillator()
        gain = audioContext.createGain()
        const now = audioContext.currentTime
        oscillator.type = 'sine'
        oscillator.frequency.setValueAtTime(880, now)
        for (const offset of ALARM_BEEP_STARTS) {
          const pulseStart = now + offset
          gain.gain.setValueAtTime(0.0001, pulseStart)
          gain.gain.exponentialRampToValueAtTime(ALARM_PEAK_GAIN, pulseStart + 0.04)
          gain.gain.exponentialRampToValueAtTime(0.0001, pulseStart + ALARM_BEEP_DURATION_SECONDS)
        }
        oscillator.connect(gain)
        gain.connect(audioContext.destination)
        oscillator.start(now)
        oscillator.stop(now + ALARM_DURATION_SECONDS)
      } catch {}
    }

    try {
      if (audioContext) {
        if (audioContext.state === 'suspended') {
          void audioContext.resume().then(scheduleTone, scheduleTone)
        } else {
          scheduleTone()
        }
      }
    } catch {}

    try { navigator.vibrate?.(ALARM_VIBRATION_PATTERN) } catch {}
    alarmRef.current = { id, cleanup }
  }, [clearAlarm])

  const closeRun = useCallback(() => {
    const nowMs = Date.now()
    const hasRunningTimer = [...stationTimersRef.current.values()].some(state => sampleTimer(state, nowMs).status === 'running')
    if (hasRunningTimer && !window.confirm('A game timer is still running. Exit class?')) return
    clearAlarm()
    stationTimersRef.current.clear()
    void audioContextRef.current?.suspend().catch(() => {})
    setRunGameIndex(null)
    window.setTimeout(() => runTriggerRef.current?.focus(), 0)
  }, [clearAlarm])

  const changeRunGame = useCallback((nextIndex: number) => {
    if (runGameIndex === null || runGameIndex === nextIndex) return
    clearAlarm()
    setRunGameIndex(nextIndex)
  }, [clearAlarm, runGameIndex])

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
    if (!runOverlayOpen || !navigator.wakeLock) return
    let disposed = false
    let pending = false
    let lock: WakeLockSentinel | null = null
    const keepAwake = async () => {
      if (disposed || pending || document.visibilityState !== 'visible' || (lock && !lock.released)) return
      pending = true
      try {
        const acquired = await navigator.wakeLock.request('screen')
        if (disposed) await acquired.release()
        else lock = acquired
      } catch {} finally { pending = false }
    }
    void keepAwake()
    document.addEventListener('visibilitychange', keepAwake)
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', keepAwake)
      void lock?.release().catch(() => {})
    }
  }, [runOverlayOpen])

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

  const selectSession = (session: SessionPlan) => {
    setActiveId(session.id)
    setBrowserOpen(false)
    onSessionRouteChange?.(session.id)
  }

  if (!active) return (
    <div className="sessions-empty-page">
      <h1>My Sessions</h1>
      <SharedSessionNotice syncStatus={syncStatus} syncError={syncError} onRetry={onRetry} />
      {canPlan && <LiveSessionDrafts drafts={liveSessionDrafts} error={sessionDraftError} loading={sessionDraftLoading} busyDraftId={busyDraftId} onStart={onStartLiveSessionDraft} onOpen={onOpenLiveSessionDraft} onPublish={onPublishLiveSessionDraft} onDiscard={onDiscardLiveSessionDraft} />}
      <div className="empty-state"><div className="empty-state-icon" aria-hidden="true">📋</div><h2>{syncStatus === 'loading' ? 'Loading sessions' : syncStatus === 'error' ? 'Could not load sessions' : 'No sessions yet'}</h2><p>{syncStatus === 'loading' ? 'Getting the shared class list.' : syncStatus === 'error' ? 'Try again to reconnect to the shared class list.' : 'Build a class to create the first shared session.'}</p></div>
    </div>
  )

  const runAgenda = runItem && <nav className="session-run-agenda" aria-label="Class blocks">
    <h3>Class flow</h3>
    {timeline.map(item => <button key={`${item.gameId}-${item.index}`} type="button" aria-current={item.index === runItem.index ? 'step' : undefined} onClick={() => changeRunGame(item.index)}>
      <span>{String(item.index + 1).padStart(2, '0')}</span><strong>{blockTitle(item, gameById)}</strong><small>{item.endMinute - item.startMinute} min</small>
    </button>)}
  </nav>
  const sessionGames = active.games.map(slot => resolveSessionGame(slot, gameById))
  const activeEditDraft = canPlan ? liveSessionDrafts.find(draft => draft.publishMode === 'replace' && draft.sourceSessionId === active.id) : undefined

  return (
    <div className="sessions-page">
      <SharedSessionNotice syncStatus={syncStatus} syncError={syncError} onRetry={onRetry} />
      {canPlan && <LiveSessionDrafts drafts={liveSessionDrafts} error={sessionDraftError} loading={sessionDraftLoading} busyDraftId={busyDraftId} onStart={onStartLiveSessionDraft} onOpen={onOpenLiveSessionDraft} onPublish={onPublishLiveSessionDraft} onDiscard={onDiscardLiveSessionDraft} />}
      <button type="button" className="sessions-browser-toggle" aria-expanded={browserOpen} aria-controls="sessions-browser-panel" onClick={() => setBrowserOpen(v => !v)}>
        <span><small>{visibleSessions.length} saved {visibleSessions.length === 1 ? 'session' : 'sessions'} · tap to browse</small><strong>{active.title}</strong></span><span className="sessions-browser-toggle-icon" aria-hidden="true">{browserOpen ? '▲' : '▼'}</span>
      </button>
      <div className="sessions-workspace">
        <aside id="sessions-browser-panel" className={`sessions-browser ${browserOpen ? 'is-open' : ''}`}>
          <div className="sessions-browser-heading"><h2>Sessions</h2></div>
          {userId && <div className="session-scope" aria-label="Session filter"><button className="btn btn-secondary" aria-pressed={scope === 'all'} onClick={() => setScope('all')}>All sessions</button><button className="btn btn-secondary" aria-pressed={scope === 'mine'} onClick={() => setScope('mine')}>My sessions</button></div>}
          <label className="sessions-search-label" htmlFor="sessions-search">Search saved sessions</label>
          <div className="sessions-search-wrap"><span aria-hidden="true">⌕</span><input id="sessions-search" type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Title, focus, game…" /></div>
          <div className="sessions-result-count" aria-live="polite">{visibleSessions.length} {visibleSessions.length === 1 ? 'session' : 'sessions'}</div>
          {visibleSessions.length ? (
            <div className="sessions-browser-list">{visibleSessions.map(session => (
              <button type="button" key={session.id} className="sessions-browser-item" aria-pressed={active.id === session.id} onClick={() => selectSession(session)}>
                <strong>{session.title}</strong><span>{formatSessionDate(session.date)} · {LEVEL_META[session.level]?.label ?? session.level} · {session.duration} min · {groupSessionGames(session.games).length} blocks</span>
                {session.focus && <span className="sessions-browser-focus">{session.focus}</span>}
              </button>
            ))}</div>
          ) : (
            <div className="sessions-search-empty"><strong>No sessions match</strong><p>Try a title, focus, level, note, or game name.</p><button type="button" onClick={() => setQuery('')}>Clear search</button></div>
          )}
        </aside>

        <main className="session-workspace-main">
          <header className="session-workspace-header">
            <div className="session-title-group">
              <h1>{active.title}</h1>
              <div className="session-meta"><span>{formatSessionDate(active.date)}</span><span>{LEVEL_META[active.level]?.label ?? active.level}</span><span>{active.duration} min</span><span>{timeline.length} {timeline.length === 1 ? 'block' : 'blocks'}</span></div>
              <p className="session-workspace-focus">{active.ownerName || 'Shared collection'}</p>
              {active.focus && <p className="session-workspace-focus">{active.focus}</p>}
            </div>
            <div className="session-header-actions">
              <button ref={runTriggerRef} type="button" className="btn btn-primary session-run-btn" disabled={!timeline.length} onClick={() => setRunGameIndex(0)}>Run class</button>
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
                <span className="session-sequence">{String(item.index + 1).padStart(2, '0')}</span><span className="session-time-range">{item.startMinute}–{item.endMinute} min</span><div className="session-timeline-copy"><span className="session-category">Technique / instruction</span><strong>{item.title || 'Technique'}</strong>{item.text && <p className="technique-text">{item.text}</p>}</div>
              </article>
              if (item.parallelGame) return (
                <article className="session-timeline-item technique-timeline parallel-timeline" key={item.gameId}>
                  <span className="session-sequence">{String(item.index + 1).padStart(2, '0')}</span>
                  <span className="session-time-range">{item.startMinute}–{item.endMinute} min</span>
                  <div className="session-timeline-copy">
                    <span className="session-category">Parallel games</span>
                    <div className="parallel-timeline-games">
                      {[item, item.parallelGame].map((slot, index) => {
                        const parallelGame = resolveSessionGame(slot, gameById)
                        return <button key={slot.gameId} className="parallel-timeline-game" type="button" disabled={!parallelGame} onClick={() => { if (parallelGame) onOpenGame(parallelGame, { games: sessionGames, index: item.gameIndex + index }) }}>
                          <span className="session-category">{sessionGameCategory(slot, parallelGame, gameById)} · {slot.duration} min {slot.variation && <span className="session-variation-badge">Adjusted</span>}</span>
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
                    <span className="session-sequence">{String(item.index + 1).padStart(2, '0')}</span>
                    <span className="session-time-range">{item.startMinute}–{item.endMinute} min</span>
                    <span className="session-timeline-copy"><span className="session-category">{sessionGameCategory(item, game, gameById)}{item.variation && <span className="session-variation-badge">Adjusted</span>}</span><strong>{game?.title ?? item.gameId}</strong>{item.notes && <small>{item.notes}</small>}</span>
                    <span className="session-expand-icon" aria-hidden="true">→</span>
                  </button>
                </article>
              )
            })}</div> : <div className="session-no-games">This session has no games yet.</div>}
          </section>
          {active.notes && <aside className="session-notes"><span className="session-detail-label">Coach notes</span><p>{active.notes}</p></aside>}
        </main>
      </div>

      {runItem && <div className="session-run-overlay" role="presentation">
        <dialog ref={runDialogRef} className="session-run-dialog" aria-label={`Run class: ${active.title}`} tabIndex={-1} onCancel={event => { event.preventDefault(); closeRun() }}>
          <header className="session-run-header"><div><p className="sessions-eyebrow">Run class</p><div className="session-run-class-title">{active.title}</div></div><button type="button" className="btn btn-secondary session-run-exit" onClick={closeRun}>Exit class</button></header>
          <div className="session-run-progressbar" role="progressbar" aria-label="Class game progress" aria-valuemin={1} aria-valuemax={timeline.length} aria-valuenow={runItem.index + 1}><span style={{ width: `${((runItem.index + 1) / timeline.length) * 100}%` }} /></div>
          <div className={`session-run-body${runItem.parallelGame ? ' is-parallel' : ''}`}>
            {(runItem.parallelGame ? [runItem, runItem.parallelGame] : [runItem]).map((entry, index) => {
              const stationKey = `${runKey}:${entry.gameId}`
              return <RunStation key={`${runKey}:${entry.gameId}`} entry={entry} block={runItem} blockCount={timeline.length}
                endMinute={timeline.at(-1)?.endMinute ?? 0} stationNumber={runItem.parallelGame ? index + 1 : undefined}
                stationKey={stationKey} initialTimer={stationTimersRef.current.get(stationKey)} onTimerChange={saveStationTimer}
                classNotes={active.notes} gameById={gameById} prepareAlarm={prepareAlarm}
                playCompletionSignal={playCompletionSignal} clearAlarm={clearAlarm}>
                {!runItem.parallelGame && runAgenda}
              </RunStation>
            })}
            {runItem.parallelGame && <aside className="session-run-parallel-agenda">{runAgenda}</aside>}
          </div>
          <footer className="session-run-controls">
            <button type="button" className="btn btn-secondary" disabled={runItem.index === 0} onClick={() => changeRunGame(Math.max(runItem.index - 1, 0))}>Previous block</button>
            <div className="session-run-next"><span>{runItem.index === timeline.length - 1 ? 'Last block' : 'Up next'}</span><strong>{runItem.index === timeline.length - 1 ? active.title : blockTitle(timeline[runItem.index + 1], gameById)}</strong></div>
            <button type="button" className="btn btn-primary" onClick={() => runItem.index === timeline.length - 1 ? closeRun() : changeRunGame(runItem.index + 1)}>{runItem.index === timeline.length - 1 ? 'Finish class' : 'Next block'}</button>
          </footer>
        </dialog>
      </div>}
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
