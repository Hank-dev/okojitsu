import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode, type TouchEvent } from 'react'
import type { Game, PlayerRole, SessionGame, SessionPlan } from './types'
import { BEGINNER_FRIENDLY_LABEL, isBeginnerFriendly } from './beginnerFriendly'
import { getWinType, winLabel } from './winType'
import { AshiNamesToggle, usePositionNames } from './AshiNames'
import { withPositionNames } from './positionNames'
import { getPresentedGameTaskFocus, getPresentedSharedConstraints, getPresentedWinCondition, getSourceDocumentRationale, getTaskFocusLines } from './sourceDocumentPresentation'
import type { SessionTimelineItem } from './sessions'
import { resolveSessionGame } from './sessionGameVariations'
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
  type TimerTestResult,
} from './timerAlerts'

type GameLookup = ReadonlyMap<string, Game>
type Timers = ReadonlyMap<string, TimerState>

/** One game or technique in a block, with its own timer. A block with parallel games has two. */
type Station = { key: string; entry: SessionGame; game: Game | undefined; title: string; blockIndex: number }
type Block = { item: SessionTimelineItem; title: string; stations: Station[] }

function buildBlocks(timeline: readonly SessionTimelineItem[], gameById: GameLookup): Block[] {
  return timeline.map(item => {
    const stations = (item.parallelGame ? [item, item.parallelGame] : [item]).map((entry, index) => {
      const game = resolveSessionGame(entry, gameById)
      const title = entry.kind === 'technique' ? entry.title || 'Technique' : game?.title ?? 'Unavailable game'
      return { key: `${item.index}:${index}:${entry.gameId}`, entry, game, title, blockIndex: item.index }
    })
    return { item, stations, title: stations.map(station => station.title).join(' + ') }
  })
}

// Timers survive a reload in the middle of a class.
const timersStorageKey = (sessionId: string) => `okojitsu:run-timers:${sessionId}`

function readTimers(sessionId: string): Timers {
  try {
    return deserializeTimerStates(window.sessionStorage.getItem(timersStorageKey(sessionId)), Date.now())
  } catch {
    return new Map()
  }
}

function storeTimers(sessionId: string, timers: Timers) {
  try {
    if (timers.size > 0) window.sessionStorage.setItem(timersStorageKey(sessionId), serializeTimerStates(timers, Date.now()))
    else window.sessionStorage.removeItem(timersStorageKey(sessionId))
  } catch {}
}

/** Phones only allow sound that a tap has unlocked, so call this in the tap that opens the class. */
export function openTimerAlerts(sessionId: string): TimerAlertEngine {
  const alerts = createTimerAlertEngine()
  if (hasRunningTimer(readTimers(sessionId).values(), Date.now())) alerts.prepare({ keepAlive: loadTimerAlertPreferences().keepAlive })
  else alerts.preload()
  return alerts
}

function formatMinutes(minutes: number): string {
  const rounded = Math.round(minutes * 100) / 100
  return Number.isFinite(rounded) ? String(rounded) : '0'
}

/** Keeps the screen on. The browser drops the lock when the page is hidden, so it is asked for again. */
function useWakeLock() {
  const [active, setActive] = useState(false)
  const lockRef = useRef<WakeLockSentinel | null>(null)
  const pendingRef = useRef(false)

  const request = useCallback(async () => {
    if (!navigator.wakeLock || lockRef.current || pendingRef.current || document.visibilityState !== 'visible') return
    pendingRef.current = true
    try {
      const lock = await navigator.wakeLock.request('screen')
      lockRef.current = lock
      setActive(true)
      lock.addEventListener('release', () => {
        if (lockRef.current === lock) lockRef.current = null
        setActive(false)
      }, { once: true })
    } catch {
      setActive(false)
    } finally {
      pendingRef.current = false
    }
  }, [])

  useEffect(() => {
    void request()
    document.addEventListener('visibilitychange', request)
    window.addEventListener('focus', request)
    window.addEventListener('pageshow', request)
    return () => {
      document.removeEventListener('visibilitychange', request)
      window.removeEventListener('focus', request)
      window.removeEventListener('pageshow', request)
      void lockRef.current?.release().catch(() => {})
      lockRef.current = null
    }
  }, [request])

  return { active, request }
}

function testResultMessage({ soundPlayed, vibrated }: TimerTestResult, wanted: { sound: boolean; vibrate: boolean }, vibrationSupported: boolean): string {
  if (soundPlayed) {
    if (vibrated) return 'Alert check OK — sound and vibration active.'
    if (!vibrationSupported) return 'Sound OK. This browser blocks web vibration.'
    return wanted.vibrate ? 'Sound OK. Vibration was blocked by device settings.' : 'Sound check OK.'
  }
  if (wanted.sound) return 'Sound was blocked — check phone volume and tap Test again.'
  return vibrated ? 'Vibration check OK.' : 'Vibration was blocked by device settings.'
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

function GameSeriesDetails({ game, gameById }: { game: Game; gameById: GameLookup }) {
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

function GameInstructions({ game: storedGame, gameById, classNotes }: { game: Game; gameById: GameLookup; classNotes: string }) {
  const game = withPositionNames(storedGame, usePositionNames())
  const sharedConstraints = getPresentedSharedConstraints(game)
  const gameTaskFocus = getPresentedGameTaskFocus(game)
  const sourceRationale = getSourceDocumentRationale(game)
  return <>
    <div className="session-run-start"><span className="session-detail-label">Starting position</span><p>{game.startingPosition || 'Not provided.'}</p><AshiNamesToggle games={[storedGame]} /></div>
    <div className="session-player-grid session-run-players">{game.players.map((player, i) => <PlayerTask key={i} game={game} player={player} index={i} />)}</div>
    {game.roundOutcome && <div className="session-shared-constraints"><span className="session-detail-label">Win &amp; reset</span><p>{game.roundOutcome}</p></div>}
    {sharedConstraints.length > 0 && <div className="session-shared-constraints"><span className="session-detail-label">Shared constraints</span><ul className="session-constraint-list">{sharedConstraints.map((constraint, index) => <li key={index}>{constraint}</li>)}</ul></div>}
    {game.progressionNotes && <div className="session-shared-constraints"><span className="session-detail-label">Source rules &amp; progression notes</span><p>{game.progressionNotes}</p></div>}
    <details className="session-run-supporting"><summary>Coaching details</summary>
      <GameSeriesDetails game={storedGame} gameById={gameById} />
      {gameTaskFocus.length > 0 && <div className="session-game-focus"><span className="session-detail-label">Focus</span><p>{gameTaskFocus.join(' · ')}</p></div>}
      {sourceRationale && <div className="session-game-rationale"><span className="session-detail-label">Game rationale</span><p>{sourceRationale}</p></div>}
      {classNotes && <div className="session-run-class-notes"><span className="session-detail-label">Class notes</span><p>{classNotes}</p></div>}
    </details>
  </>
}

function StationText({ station, item, stationNumber, blockCount, endMinute, nextTitle, classNotes, gameById, onNext, onTouchStart, onTouchEnd }: {
  station: Station; item: SessionTimelineItem; stationNumber?: number; blockCount: number; endMinute: number
  /** Missing on the last block. */
  nextTitle?: string
  classNotes: string; gameById: GameLookup
  onNext: () => void
  onTouchStart: (event: TouchEvent<HTMLDivElement>) => void
  onTouchEnd: (event: TouchEvent<HTMLDivElement>) => void
}) {
  const { entry, game, title } = station
  const isTechnique = entry.kind === 'technique'
  return <div className="session-run-content" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
    <div className="session-run-meta-row">
      <p className="session-run-game-number">{isTechnique ? 'Technique' : `Game${stationNumber ? ` ${stationNumber}` : ''}`}<span className="session-run-block-of-desktop"> · Block {item.index + 1} of {blockCount}</span> · {formatMinutes(entry.duration)} min</p>
      {game && (
        <div className="session-run-badges">
          {isBeginnerFriendly(game) && <span className="badge badge-level-beginner">{BEGINNER_FRIENDLY_LABEL}</span>}
          {game.tags.includes('source-review') && <span className="badge badge-level-intermediate">Source needs review</span>}
        </div>
      )}
    </div>
    <h2>{title}</h2>
    {!isTechnique && entry.notes && (
      <div className="session-run-coach-cue">
        <span className="session-detail-label">Coach cue</span>
        <p className="session-run-coach-note">{entry.notes}</p>
      </div>
    )}
    {isTechnique ? <p className="technique-text">{entry.text || 'No instructions added.'}</p>
      : game ? <GameInstructions game={game} gameById={gameById} classNotes={classNotes} />
        : <p className="session-run-missing" role="status">This game is no longer in the library. You can still use its timer or move to the next game.</p>}
    <div className="session-run-time"><span>{formatMinutes(item.startMinute)}–{formatMinutes(item.startMinute + entry.duration)} min in the plan</span><span>{formatMinutes(Math.max(0, endMinute - item.endMinute))} min planned after this block</span></div>
    <button type="button" className="session-run-inline-next" onClick={onNext}>
      <span>
        <small>{nextTitle ? 'Up next' : 'End of session'}</small>
        <strong>{nextTitle ?? 'Finish class'}</strong>
      </span>
      <span className="session-run-inline-next-arrow" aria-hidden="true">{nextTitle ? '→' : '✓'}</span>
    </button>
  </div>
}

function timerNote(timer: TimerState, prefs: TimerAlertPreferences, { vibrationSupported, isLikelyIOS }: TimerAlertCapabilities, screenAwake: boolean): string {
  if (!prefs.sound && !(prefs.vibrate && vibrationSupported)) return 'Sound and vibration are off — visual alert only.'
  if (!vibrationSupported) return isLikelyIOS ? 'iOS blocks web vibration — Sound + screen flash active.' : 'Browser vibration unavailable — Sound + screen flash active.'
  if (timer.status === 'running' && !screenAwake && !prefs.keepAlive) return 'Screen may auto-lock. Enable Pocket mode to keep alerts firing.'
  return ''
}

/** Start, pause and the others return the timer as it is after the tap, so it can be read out. */
type TimerActions = Record<'start' | 'pause' | 'addMinute' | 'reset', (station: Station) => TimerState>

function StationTimer({ station, timer, actions, isRinging, isSheetOpen, onCloseSheet, screenAwake, alertPrefs, capabilities, testFeedback, onTogglePref, onTestAlerts, finishedHint, children }: {
  station: Station; timer: TimerState; actions: TimerActions; isRinging: boolean
  isSheetOpen: boolean; onCloseSheet: () => void
  screenAwake: boolean; alertPrefs: TimerAlertPreferences; capabilities: TimerAlertCapabilities; testFeedback: string
  onTogglePref: (key: keyof TimerAlertPreferences) => void; onTestAlerts: () => void
  finishedHint?: string
  children?: ReactNode
}) {
  const [timerAnnouncement, setTimerAnnouncement] = useState('')
  const isRunning = timer.status === 'running'
  const timeIsUp = timer.status === 'finished' && timer.hasStarted
  useEffect(() => {
    if (timeIsUp) setTimerAnnouncement('Finished.')
  }, [timeIsUp])

  const run = (action: keyof TimerActions, words: string) => {
    const next = actions[action](station)
    if (next !== timer) setTimerAnnouncement(`${words} ${formatRemainingTime(next.remainingSeconds)} remaining.`)
  }
  const toggleLabel = isRunning ? 'Pause timer' : 'Start timer'
  const { vibrationSupported } = capabilities
  const note = testFeedback || timerNote(timer, alertPrefs, capabilities, screenAwake)

  return <aside className={`session-run-console${isSheetOpen ? ' is-sheet-open' : ''}`}>
    <div className="session-run-sheet-head">
      <div className="session-run-sheet-title">
        <strong>Timer &amp; alerts</strong>
        {screenAwake && <span className="session-run-timer-badge">Screen awake</span>}
      </div>
      <button type="button" className="session-run-sheet-close" aria-label="Close timer controls" onClick={onCloseSheet}>Done</button>
    </div>
    <section className={`session-run-timer${isRinging ? ' is-ringing' : ''}`} aria-label="Game timer">
      <div className="session-run-timer-display">
        <span className="session-run-timer-digits">{formatRemainingTime(timer.remainingSeconds)}</span>
        <div className="session-run-timer-meta">
          <span className={`session-run-timer-status is-${timer.status}${isRinging ? ' is-ringing' : ''}`} role="status" aria-live="polite">
            {isRinging ? 'Ringing' : isRunning ? 'Running' : timer.status === 'finished' ? 'Time’s up' : timer.hasStarted ? 'Paused' : 'Ready'}
          </span>
          {screenAwake && <span className="session-run-timer-badge session-run-timer-badge-desktop">Screen awake</span>}
        </div>
        <span className="session-run-timer-announcement" aria-live="polite" aria-atomic="true">{timerAnnouncement}</span>
      </div>
      <div className="session-run-timer-controls">
        <button type="button" className="btn btn-primary session-run-timer-toggle" aria-label={toggleLabel} title={toggleLabel} disabled={timer.status === 'finished' || timer.remainingSeconds === 0} onClick={() => isRunning ? run('pause', 'Paused.') : run('start', 'Started.')}>{isRunning ? 'Pause timer' : timer.hasStarted ? 'Resume timer' : 'Start timer'}</button>
        <button type="button" className="btn btn-secondary session-run-timer-add" aria-label="Add one minute" title="Add one minute" onClick={() => run('addMinute', 'Added one minute.')}>+1 min</button>
        <button type="button" className="btn btn-secondary session-run-timer-reset" aria-label="Reset timer" title="Reset timer" onClick={() => run('reset', 'Reset.')}>Reset</button>
      </div>
      <div className="session-run-timer-alerts" role="group" aria-label="Timer alerts">
        <button type="button" className="session-run-alert-chip" aria-pressed={alertPrefs.sound} onClick={() => onTogglePref('sound')}>Sound</button>
        <button
          type="button"
          className="session-run-alert-chip"
          aria-pressed={alertPrefs.vibrate && vibrationSupported}
          disabled={!vibrationSupported}
          title={vibrationSupported ? 'Vibrate when timer finishes' : 'Vibration is not supported by this browser'}
          onClick={() => onTogglePref('vibrate')}
        >{vibrationSupported ? 'Vibrate' : 'No vibrate'}</button>
        <button
          type="button"
          className="session-run-alert-chip"
          aria-pressed={alertPrefs.keepAlive}
          title="Pocket mode: keeps timer ringing if the screen locks (pauses phone music while running)"
          onClick={() => onTogglePref('keepAlive')}
        >Pocket</button>
        <button type="button" className="session-run-alert-chip is-test" onClick={onTestAlerts}>Test</button>
      </div>
      {note && <p className="session-run-timer-note" role="status">{note}</p>}
      {finishedHint && timer.status === 'finished' && !isRinging && <p className="session-run-finished">{finishedHint}</p>}
    </section>
    {children}
  </aside>
}

/** The blocks of the class with their running timers: beside the game on a computer, in a sheet on a phone. */
function BlockList({ blocks, current, timers, onSelect }: { blocks: readonly Block[]; current: number; timers: Timers; onSelect: (index: number) => void }) {
  return blocks.map(({ item, title, stations }, index) => {
    const states = stations.map(station => timers.get(station.key))
    const running = states.find(timer => timer?.status === 'running')
    const isDone = states.some(timer => timer?.status === 'finished' && timer.hasStarted)
    return <button key={index} type="button" className={running && 'has-running-timer'} aria-current={index === current ? 'step' : undefined} onClick={() => onSelect(index)}>
      <span>{String(index + 1).padStart(2, '0')}</span>
      <strong>{title}</strong>
      <small>{running ? formatRemainingTime(running.remainingSeconds) : isDone ? 'Done' : `${formatMinutes(item.endMinute - item.startMinute)} min`}</small>
    </button>
  })
}

const PLAY_ICON = <svg width="11" height="11" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d="M2.5 1.5v9l8-4.5-8-4.5Z" /></svg>

/** The one button beside the clock on a phone. */
const DOCK_BUTTONS = {
  start: { label: 'Start timer', text: 'Start', icon: PLAY_ICON },
  resume: { label: 'Resume timer', text: 'Resume', icon: PLAY_ICON },
  pause: { label: 'Pause timer', text: 'Pause', icon: <svg width="11" height="11" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><rect x="2" y="1.5" width="3" height="9" rx="0.6" /><rect x="7" y="1.5" width="3" height="9" rx="0.6" /></svg> },
  stop: { label: 'Stop alarm', text: 'Stop', icon: <svg width="11" height="11" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><rect x="2" y="2" width="8" height="8" rx="1" /></svg> },
  reset: { label: 'Reset timer', text: 'Reset', icon: <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8a5 5 0 1 0 1.4-3.5L3 6" /><path d="M3 2.8V6h3.2" /></svg> },
  addMinute: { label: 'Add one minute', text: '+1m', icon: null },
}

function dockButtonFor(timer: TimerState, isRinging: boolean): keyof typeof DOCK_BUTTONS {
  if (isRinging) return 'stop'
  if (timer.status === 'running') return 'pause'
  if (timer.status === 'finished') return timer.hasStarted ? 'reset' : 'addMinute'
  return timer.hasStarted ? 'resume' : 'start'
}

type Props = {
  session: SessionPlan
  timeline: readonly SessionTimelineItem[]
  gameById: GameLookup
  /** From `openTimerAlerts`. The caller disposes it. */
  alerts: TimerAlertEngine
  onClose: () => void
}

/** Runs a class block by block, with a timer for each game. Give it the session id as key. */
export default function RunClass({ session, timeline, gameById, alerts, onClose }: Props) {
  const blocks = useMemo(() => buildBlocks(timeline, gameById), [timeline, gameById])
  const stationByKey = useMemo(() => new Map(blocks.flatMap(block => block.stations).map(station => [station.key, station])), [blocks])

  const [timers, setTimers] = useState(() => readTimers(session.id))
  const timersRef = useRef(timers) // always the newest, also between two renders
  const [index, setIndex] = useState(() => findNextToFinish(timers, stationByKey)?.station.blockIndex ?? 0)
  const [stationIndex, setStationIndex] = useState(0) // which parallel game a phone shows
  const [sheet, setSheet] = useState<'timer' | 'blocks' | null>(null)
  const [ringing, setRinging] = useState<Station | null>(null)
  const [testFeedback, setTestFeedback] = useState('')
  const [capabilities] = useState(detectTimerAlertCapabilities)
  const [alertPrefs, setAlertPrefs] = useState(loadTimerAlertPreferences)
  const alertPrefsRef = useRef(alertPrefs) // a ringing alarm reads it before every ring
  const wakeLock = useWakeLock()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const touchRef = useRef<{ x: number; y: number; time: number } | null>(null)

  const soundAndVibration = () => ({
    sound: alertPrefsRef.current.sound,
    vibrate: alertPrefsRef.current.vibrate && capabilities.vibrationSupported,
  })
  const timerOf = (station: Station) => timers.get(station.key) ?? createTimerState(station.entry.duration)

  const saveTimers = (next: Timers) => {
    timersRef.current = next
    setTimers(next)
    storeTimers(session.id, next)
  }
  const changeTimer = (station: Station, change: (timer: TimerState) => TimerState): TimerState => {
    const current = timersRef.current.get(station.key) ?? createTimerState(station.entry.duration)
    const next = change(current)
    if (next !== current) saveTimers(new Map(timersRef.current).set(station.key, next))
    return next
  }

  const stopRinging = (key: string) => setRinging(current => current?.key === key ? null : current)
  const dismissAlarm = (key: string) => {
    alerts.stopAlarm(key)
    stopRinging(key)
  }
  const startAlarm = (station: Station) => {
    setRinging(station)
    alerts.startAlarm(station.key, soundAndVibration, () => stopRinging(station.key))
  }

  const actions: TimerActions = {
    start(station) {
      const { sound, vibrate } = soundAndVibration()
      alerts.prepare({ keepAlive: alertPrefs.keepAlive, playStartCue: sound, vibrateStart: vibrate })
      void wakeLock.request()
      return changeTimer(station, timer => startTimer(timer, Date.now()))
    },
    pause: station => changeTimer(station, timer => pauseTimer(timer, Date.now())),
    addMinute(station) {
      dismissAlarm(station.key)
      return changeTimer(station, timer => addMinute(timer, Date.now()))
    },
    reset(station) {
      dismissAlarm(station.key)
      return changeTimer(station, () => createTimerState(station.entry.duration))
    },
  }

  const tick = useEffectEvent(() => {
    const now = Date.now()
    const next = new Map(timersRef.current)
    let changed = false
    let warn = false
    let finished: Station | undefined
    for (const [key, timer] of timersRef.current) {
      const station = stationByKey.get(key)
      const sampled = sampleTimer(timer, now)
      if (station && shouldTriggerWarning(timer, sampled, station.entry.duration)) warn = true
      if (sampled.status === 'finished' && sampled.hasStarted && !sampled.completionSignaled) {
        next.set(key, markCompletionSignaled(sampled))
        // The game may have been taken out of the class while its timer ran.
        finished = station ?? { ...blocks[index].stations[0], key, title: 'Game' }
      } else if (sampled.remainingSeconds !== timer.remainingSeconds) {
        next.set(key, sampled)
      } else continue
      changed = true
    }
    if (changed) saveTimers(next)
    if (finished) startAlarm(finished)
    else if (warn) alerts.playWarning(soundAndVibration())
  })

  // Shows a timer that ran out during a reload.
  useEffect(() => { tick() }, [])

  const nextDeadline = getNextDeadlineMs(timers.values())
  const isAnyRunning = nextDeadline !== null
  useEffect(() => {
    if (nextDeadline === null) return
    const onTick = () => tick()
    const onWake = () => {
      alerts.resumeContextIfNeeded()
      tick()
    }
    let worker: Worker | null = null
    try {
      worker = new Worker(new URL('./timerWorker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = onTick
    } catch {}
    const interval = window.setInterval(onTick, 250)
    const deadline = window.setTimeout(onTick, Math.max(15, nextDeadline - Date.now() + 20))
    document.addEventListener('visibilitychange', onWake)
    window.addEventListener('focus', onWake)
    window.addEventListener('pageshow', onWake)
    return () => {
      worker?.terminate()
      window.clearInterval(interval)
      window.clearTimeout(deadline)
      document.removeEventListener('visibilitychange', onWake)
      window.removeEventListener('focus', onWake)
      window.removeEventListener('pageshow', onWake)
    }
  }, [alerts, nextDeadline])

  useEffect(() => {
    if (!isAnyRunning) return
    const askBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', askBeforeLeaving)
    return () => window.removeEventListener('beforeunload', askBeforeLeaving)
  }, [isAnyRunning])

  // The lock screen shows the timer, and can stop a ringing alarm.
  const nextToFinish = findNextToFinish(timers, stationByKey)
  const lockScreenTitle = ringing?.title ?? nextToFinish?.station.title
  const lockScreenTime = ringing ? '00:00' : nextToFinish && formatRemainingTime(nextToFinish.timer.remainingSeconds)
  const stopAlarmFromLockScreen = useEffectEvent(() => { if (ringing) dismissAlarm(ringing.key) })
  useEffect(() => {
    const info = lockScreenTitle && lockScreenTime
      ? { title: lockScreenTitle, remainingText: lockScreenTime, sessionTitle: session.title, ...(ringing && { isRinging: true, onStopAlarm: () => stopAlarmFromLockScreen() }) }
      : null
    if (info && alertPrefs.keepAlive) alerts.setKeepAliveActive(true, info)
    else if (ringing) alerts.updateMediaSession(info)
    else alerts.setKeepAliveActive(false)
  }, [alerts, alertPrefs.keepAlive, lockScreenTime, lockScreenTitle, ringing, session.title])

  useEffect(() => () => {
    alerts.stopAlarm()
    alerts.setKeepAliveActive(false)
  }, [alerts])

  useEffect(() => {
    if (!testFeedback) return
    const timeout = window.setTimeout(() => setTestFeedback(''), 5000)
    return () => window.clearTimeout(timeout)
  }, [testFeedback])

  const goTo = (next: number) => {
    setSheet(null)
    if (next === index || !blocks[next]) return
    if (ringing?.blockIndex === index) dismissAlarm(ringing.key)
    setStationIndex(0)
    setIndex(next)
  }
  const close = () => {
    if (hasRunningTimer(timersRef.current.values(), Date.now()) && !window.confirm('A game timer is still running. Exit class?')) return
    storeTimers(session.id, new Map())
    onClose()
  }

  const onArrowKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || (event.target instanceof HTMLElement && event.target.matches('input, textarea, select, [contenteditable="true"]'))) return
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    event.preventDefault()
    goTo(index + (event.key === 'ArrowRight' ? 1 : -1))
  })
  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) {
      dialog.showModal()
      dialog.focus()
    }
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => onArrowKey(event)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const block = blocks[index]
  const isGone = !block // the class was made shorter somewhere else
  useEffect(() => { if (isGone) onClose() }, [isGone, onClose])
  if (isGone) return null

  const togglePref = (key: keyof TimerAlertPreferences) => {
    const next = { ...alertPrefs, [key]: !alertPrefs[key] }
    alertPrefsRef.current = next
    setAlertPrefs(next)
    saveTimerAlertPreferences(next)
    const running = hasRunningTimer(timersRef.current.values(), Date.now())
    if (key === 'sound' && next.sound) alerts.prepare({ keepAlive: next.keepAlive && running })
    if (key === 'keepAlive') alerts.setKeepAliveActive(next.keepAlive && (running || ringing !== null))
  }
  const testAlerts = async () => {
    const wanted = soundAndVibration()
    setTestFeedback(wanted.sound || wanted.vibrate
      ? testResultMessage(await alerts.playTest(wanted), wanted, capabilities.vibrationSupported)
      : 'Turn on Sound or Vibrate to test alerts.')
  }

  // Swipe sideways to change block. The edges are left for the phone's own back gesture.
  const onTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0]
    const onControl = event.target instanceof HTMLElement && event.target.closest('button, a, input, textarea, select, summary')
    const canSwipe = !sheet && event.touches.length === 1 && !onControl && touch.clientX >= 28 && touch.clientX <= window.innerWidth - 28
    touchRef.current = canSwipe ? { x: touch.clientX, y: touch.clientY, time: Date.now() } : null
  }
  const onTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = touchRef.current
    touchRef.current = null
    if (!start || event.changedTouches.length !== 1 || Date.now() - start.time > 550) return
    const dx = event.changedTouches[0].clientX - start.x
    const dy = event.changedTouches[0].clientY - start.y
    if (Math.abs(dx) >= 72 && Math.abs(dx) >= Math.abs(dy) * 1.9) goTo(index + (dx < 0 ? 1 : -1))
  }

  const { item, stations } = block
  const isParallel = stations.length > 1
  const nextTitle = blocks[index + 1]?.title
  const isLastBlock = nextTitle === undefined
  const goNext = () => isLastBlock ? close() : goTo(index + 1)

  const shown = stations[isParallel ? stationIndex : 0]
  const shownTimer = timerOf(shown)
  const isShownRinging = ringing?.key === shown.key
  const shownState = isShownRinging ? 'ringing' : shownTimer.status
  const isShownLive = shownState === 'ringing' || shownState === 'running'
  const alertsMuted = !alertPrefs.sound && !(alertPrefs.vibrate && capabilities.vibrationSupported)
  const dockButton = dockButtonFor(shownTimer, isShownRinging)
  const pressDockButton = () => {
    if (dockButton === 'stop') dismissAlarm(shown.key)
    else actions[dockButton === 'resume' ? 'start' : dockButton](shown)
  }

  const blockList = <BlockList blocks={blocks} current={index} timers={timers} onSelect={goTo} />
  const agenda = <nav className="session-run-agenda" aria-label="Class blocks"><h3>Class flow</h3>{blockList}</nav>

  return <div className="session-run-overlay" role="presentation">
    <dialog
      ref={dialogRef}
      className={`session-run-dialog${ringing ? ' has-alarm' : ''}${isParallel ? ' has-parallel' : ''}`}
      aria-label={`Run class: ${session.title}`}
      tabIndex={-1}
      onCancel={event => {
        event.preventDefault()
        if (sheet) setSheet(null)
        else close()
      }}
    >
      <header className="session-run-header">
        <div className="session-run-header-lead">
          <button
            type="button"
            className="session-run-block-pill"
            aria-expanded={sheet === 'blocks'}
            aria-controls="session-run-blocks-sheet"
            aria-label={`Class blocks, block ${index + 1} of ${blocks.length}`}
            onClick={() => setSheet(sheet === 'blocks' ? null : 'blocks')}
          >
            <span>{index + 1} / {blocks.length}</span>
            <svg className="session-run-pill-caret" width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
          </button>
          <div className="session-run-header-copy">
            <p className="sessions-eyebrow">Run class</p>
            <div className="session-run-class-title">{session.title}</div>
          </div>
        </div>
        <div className="session-run-header-actions">
          {nextToFinish && nextToFinish.station.blockIndex !== index && (
            <button type="button" className="session-run-active-pill" onClick={() => goTo(nextToFinish.station.blockIndex)}>
              <span className="session-run-active-pill-prefix">Block </span>
              <span className="session-run-active-pill-short">#</span>
              {nextToFinish.station.blockIndex + 1} · {formatRemainingTime(nextToFinish.timer.remainingSeconds)}
            </button>
          )}
          <button type="button" className="btn btn-secondary session-run-exit" aria-label="Exit class" onClick={close}>
            Exit<span className="session-run-exit-desktop"> class</span>
          </button>
        </div>
      </header>
      <div className="session-run-progressbar" role="progressbar" aria-label="Class game progress" aria-valuemin={1} aria-valuemax={blocks.length} aria-valuenow={index + 1}><span style={{ width: `${((index + 1) / blocks.length) * 100}%` }} /></div>
      {ringing && (
        <div className="session-run-alarm-banner" role="alert">
          <div className="session-run-alarm-copy">
            <strong>Time’s up</strong>
            <span>{ringing.title}</span>
          </div>
          <div className="session-run-alarm-actions">
            <button type="button" className="btn btn-primary" onClick={() => dismissAlarm(ringing.key)}>Stop alarm</button>
            <button type="button" className="btn btn-secondary" onClick={() => actions.addMinute(ringing)}>+1 min</button>
            {ringing.blockIndex !== index
              ? <button type="button" className="btn btn-secondary" onClick={() => goTo(ringing.blockIndex)}>Block {ringing.blockIndex + 1}</button>
              : !isLastBlock && <button type="button" className="btn btn-secondary" onClick={goNext}>Next block</button>}
          </div>
        </div>
      )}
      {isParallel && (
        <div className="session-run-parallel-tabs" role="tablist" aria-label="Parallel games">
          {stations.map((station, i) => {
            const timer = timerOf(station)
            return (
              <button
                key={station.key}
                type="button"
                role="tab"
                aria-selected={stationIndex === i}
                className={`session-run-parallel-tab${timer.status === 'running' ? ' is-running' : ''}${ringing?.key === station.key ? ' is-ringing' : ''}`}
                onClick={() => setStationIndex(i)}
              >
                <span className="session-run-parallel-tab-title">{i + 1}. {station.title}</span>
                <span className="session-run-parallel-tab-time">{formatRemainingTime(timer.remainingSeconds)}</span>
              </button>
            )
          })}
        </div>
      )}
      {sheet && <div className="session-run-sheet-backdrop" aria-hidden="true" onClick={() => setSheet(null)} />}
      {sheet === 'blocks' && (
        <section id="session-run-blocks-sheet" className="session-run-blocks-sheet" aria-label="Class flow">
          <div className="session-run-sheet-head">
            <div className="session-run-sheet-title">
              <strong>Class flow</strong>
              <span className="session-run-timer-badge">{index + 1} of {blocks.length} · {session.duration} min</span>
            </div>
            <button type="button" className="session-run-sheet-close" aria-label="Close class flow" onClick={() => setSheet(null)}>Done</button>
          </div>
          <div className="session-run-blocks-list">{blockList}</div>
          {session.notes && (
            <div className="session-run-blocks-notes">
              <span className="session-detail-label">Class notes</span>
              <p>{session.notes}</p>
            </div>
          )}
        </section>
      )}
      <div className={`session-run-body${isParallel ? ' is-parallel' : ''}`}>
        {stations.map((station, i) => {
          const number = isParallel ? i + 1 : undefined
          return <div key={station.key} className={`session-run-station${station === shown ? '' : ' is-mobile-hidden'}`} role={number ? 'group' : undefined} aria-label={number ? `Game ${number}` : undefined}>
            <StationText
              station={station} item={item} stationNumber={number} blockCount={blocks.length} endMinute={blocks[blocks.length - 1].item.endMinute}
              nextTitle={nextTitle} classNotes={session.notes} gameById={gameById}
              onNext={goNext} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}
            />
            <StationTimer
              station={station} timer={timerOf(station)} actions={actions} isRinging={ringing?.key === station.key}
              isSheetOpen={sheet === 'timer' && station === shown} onCloseSheet={() => setSheet(null)}
              screenAwake={wakeLock.active} alertPrefs={alertPrefs} capabilities={capabilities} testFeedback={testFeedback}
              onTogglePref={togglePref} onTestAlerts={() => { void testAlerts() }}
              finishedHint={isParallel ? undefined : `Ready to move on? Choose ${isLastBlock ? 'Finish class' : 'Next block'}, or add a minute.`}
            >{!isParallel && agenda}</StationTimer>
          </div>
        })}
        {isParallel && <aside className="session-run-parallel-agenda">{agenda}</aside>}
      </div>
      <footer className={`session-run-controls${isShownLive ? ` is-timer-${shownState}` : ''}`}>
        <button type="button" className="btn btn-secondary session-run-nav-btn session-run-nav-prev" aria-label="Previous block" disabled={index === 0} onClick={() => goTo(index - 1)}>
          <span className="session-run-nav-arrow" aria-hidden="true">‹</span>
          <span className="session-run-nav-label">Previous block</span>
        </button>
        <div className="session-run-next">
          <span>{isLastBlock ? 'Last block' : 'Up next'}</span>
          <strong>{nextTitle ?? session.title}</strong>
        </div>
        <div className="session-run-dock-timer">
          <button
            type="button"
            className={`session-run-dock-clock${isShownLive ? ` is-${shownState}` : ''}${sheet === 'timer' ? ' is-open' : ''}`}
            aria-expanded={sheet === 'timer'}
            aria-label={`Timer ${formatRemainingTime(shownTimer.remainingSeconds)}, ${shownState}. Open timer controls`}
            onClick={() => setSheet(sheet === 'timer' ? null : 'timer')}
          >
            <span className={`session-run-dock-dot${isShownLive ? ` is-${shownState}` : alertsMuted ? ' is-muted' : ''}`} aria-hidden="true" />
            <span className="session-run-dock-digits">{formatRemainingTime(shownTimer.remainingSeconds)}</span>
            <svg className="session-run-dock-chevron" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 7.5 6 4l3.5 3.5" /></svg>
          </button>
          <button
            type="button"
            className={`btn ${dockButton === 'pause' ? 'btn-secondary' : 'btn-primary'} session-run-dock-action${dockButton === 'stop' ? ' is-stop-alarm' : ''}`}
            aria-label={DOCK_BUTTONS[dockButton].label}
            onClick={pressDockButton}
          >
            {DOCK_BUTTONS[dockButton].icon}
            <span>{DOCK_BUTTONS[dockButton].text}</span>
          </button>
          {!isShownRinging && shownTimer.hasStarted && (
            <button type="button" className="btn btn-secondary session-run-dock-plus" aria-label="Add one minute" onClick={() => actions.addMinute(shown)}>+1m</button>
          )}
        </div>
        <button type="button" className="btn btn-primary session-run-nav-btn session-run-nav-next" aria-label={isLastBlock ? 'Finish class' : 'Next block'} onClick={goNext}>
          <span className="session-run-nav-label">{isLastBlock ? 'Finish class' : 'Next block'}</span>
          <span className="session-run-nav-arrow" aria-hidden="true">{isLastBlock ? '✓' : '›'}</span>
        </button>
      </footer>
    </dialog>
  </div>
}

/** The running timer with the least time left. One that ran out while the class was closed, and has not rung yet, comes first. */
function findNextToFinish(timers: Timers, stationByKey: ReadonlyMap<string, Station>) {
  let next: { station: Station; timer: TimerState } | null = null
  for (const [key, timer] of timers) {
    const station = stationByKey.get(key)
    if (!station || !timer.hasStarted || timer.status === 'paused' || timer.completionSignaled) continue
    if (!next || (timer.endAtMs ?? 0) < (next.timer.endAtMs ?? 0)) next = { station, timer }
  }
  return next
}
