import type { SeriesPlaces } from './seriesPlaces'
import { useMemo, useState } from 'react'
import type { CategoryMetaMap, Game, SessionGame } from './types'
import { LEVEL_META } from './types'
import { COMMON_THREADS, FINDER_POSITIONS, getGameScope, getRoundShape, type CommonThreadId, type GameScope, type RoundShape } from './gameFinder'
import {
  generateSession,
  getSwapAlternatives,
  type GeneratedSession,
  type GeneratorPool,
  type SessionPhase,
} from './sessionGenerator'
import { sessionCatalogueGameId } from './sessionGameVariations'
import { getSuggestions, type SuggestionType } from './suggestionEngine'

const PHASES: readonly { id: SessionPhase; label: string }[] = [
  { id: 'standing', label: 'Standing' },
  { id: 'guarded', label: 'Guarded' },
  { id: 'pinning-finishing', label: 'Pinning & Finishing' },
  { id: 'legs', label: 'Legs' },
  { id: 'whole-space', label: 'Whole Space' },
  { id: 'focus', label: '' },
]

const DURATION_OPTIONS = [45, 60, 75, 90, 120] as const

const SHAPE_SHORT: Record<RoundShape, string> = {
  'cont-term': 'Cont/Term',
  terminal: 'Terminal',
  'cont-cont': 'Cont/Cont',
}

const SCOPE_SHORT: Record<GameScope, string> = {
  general: 'General',
  narrow: 'Narrow',
  expanded: 'Expanded',
  'self-scaled': 'Scaled',
}

const SUGGESTION_LABELS: Record<SuggestionType, string> = {
  progression: 'Next step',
  balance: 'Balance',
  skill: 'Shared skill',
  'role-flip': 'Other side',
}

const STANDARD_CATEGORIES = new Set([
  'standing', 'guard', 'guard-passing', 'seated-guard', 'half-guard', 'k-guard-dlr',
  'pinning', 'turtle', 'back-control', 'submissions', 'armbar', 'triangle',
  'kimura', 'front-headlock', 'leg-locks', 'stand-up', 'whole-space',
])

type Generated = GeneratedSession & {
  level: string
  focus: string
  pool: GeneratorPool
  requestedThread: CommonThreadId | 'auto' | 'none'
  includeWholeSpace: boolean
}

/** Builds an ecological 2-2-2 session using the plan replaces the session's games, level and focus. */
export function SessionGenerator({ games, savantGames, promotedSimplifiedIds, seriesPlaces, categoryMeta, categories, sessionLevel, replacesSession, onUse, onPreviewGame }: {
  games: Game[]
  savantGames?: Game[]
  promotedSimplifiedIds?: readonly string[]
  seriesPlaces?: SeriesPlaces
  categoryMeta: CategoryMetaMap
  categories: [string, CategoryMetaMap[string]][]
  sessionLevel: string
  replacesSession: boolean
  onUse: (slots: SessionGame[], level: string, focus: string) => void
  onPreviewGame?: (game: Game) => void
}) {
  const [duration, setDuration] = useState(60)
  const [chosenLevel, setChosenLevel] = useState<string | null>(null)
  const level = chosenLevel ?? sessionLevel
  const [focus, setFocus] = useState('balanced')
  const [thread, setThread] = useState<CommonThreadId | 'auto' | 'none'>('auto')
  const [pool, setPool] = useState<GeneratorPool>('simplified')
  const [includeWholeSpace, setIncludeWholeSpace] = useState(false)
  const [seedCounter, setSeedCounter] = useState(1)
  const [swapCounts, setSwapCounts] = useState<Record<number, number>>({})
  const [result, setResult] = useState<Generated | null>(null)
  const gameById = useMemo(() => new Map((savantGames ?? games).map(game => [game.id, game])), [savantGames, games])

  const customCategories = useMemo(
    () => categories.filter(([key]) => !STANDARD_CATEGORIES.has(key)),
    [categories],
  )

  const run = () => {
    const nextSeed = Date.now() + seedCounter * 9973
    setSeedCounter(count => count + 1)
    setSwapCounts({})
    const generated = generateSession(games, {
      duration,
      level,
      focus,
      thread,
      pool,
      includeWholeSpace,
      promotedSimplifiedIds,
      savantGames,
      seriesPlaces,
      seed: nextSeed,
    })
    setResult({
      ...generated,
      level,
      focus,
      pool,
      requestedThread: thread,
      includeWholeSpace,
    })
  }

  const swap = (index: number) => {
    if (!result) return
    const slot = result.games[index]
    const alternatives = getSwapAlternatives(games, result.games, index, {
      level: result.level,
      focus: result.focus,
      thread: result.requestedThread,
      pool: result.pool,
      promotedSimplifiedIds,
      savantGames,
      seriesPlaces,
    })
    if (!alternatives.length) return
    const cursor = swapCounts[index] ?? 0
    const replacement = alternatives[cursor % alternatives.length]
    const nextShape = getRoundShape(replacement)
    const nextScope = getGameScope(replacement)
    const next = [...result.games]
    next[index] = {
      ...slot,
      gameId: replacement.id,
      roundShape: nextShape,
      scope: nextScope,
      reason: `Swapped · ${SHAPE_SHORT[nextShape]} · ${SCOPE_SHORT[nextScope]} (${LEVEL_META[replacement.level]?.label ?? replacement.level})`,
    }
    setSwapCounts(current => ({ ...current, [index]: cursor + 1 }))
    setResult({ ...result, games: next })
  }

  const use = () => {
    if (!result) return
    onUse(result.games.map(slot => ({ gameId: slot.gameId, duration: slot.duration })), result.level, result.focusLabel || categoryMeta[result.focus]?.label || result.focus)
    setResult(null)
  }

  // Balanced classes this long always end with a Whole Space round (see generateSession).
  const alwaysWholeSpace = focus === 'whole-space' || (duration >= 75 && focus === 'balanced')
  const activeThreadMeta = result?.thread ? COMMON_THREADS.find(item => item.id === result.thread) : undefined

  return (
    <div className="generator-panel">
      <div className="generator-form">
        <div className="gen-field">
          <label htmlFor="gen-duration">Length</label>
          <select id="gen-duration" value={duration} onChange={event => setDuration(Number(event.target.value))}>
            {DURATION_OPTIONS.map(minutes => <option key={minutes} value={minutes}>{minutes} min</option>)}
          </select>
        </div>
        <div className="gen-field">
          <label htmlFor="gen-level">Level</label>
          <select id="gen-level" value={level} onChange={event => setChosenLevel(event.target.value)}>
            {Object.entries(LEVEL_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
          </select>
        </div>
        <div className="gen-field">
          <label htmlFor="gen-focus">Focus</label>
          <select id="gen-focus" value={focus} onChange={event => setFocus(event.target.value)}>
            <option value="balanced">Balanced 2-2-2</option>
            {FINDER_POSITIONS.map(pos => <option key={pos.id} value={pos.id}>{pos.label}</option>)}
            {customCategories.map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
          </select>
        </div>
        <div className="gen-field">
          <label htmlFor="gen-thread">Common thread</label>
          <select id="gen-thread" value={thread} onChange={event => setThread(event.target.value as CommonThreadId | 'auto' | 'none')}>
            <option value="auto">Pick one for me</option>
            <option value="none">None</option>
            {COMMON_THREADS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </div>
        <div className="gen-field">
          <label htmlFor="gen-pool">Games from</label>
          <select id="gen-pool" value={pool} onChange={event => setPool(event.target.value as GeneratorPool)}>
            <option value="simplified">Simplified</option>
            <option value="advanced">Full archive (Econaut)</option>
          </select>
        </div>
      </div>
      <div className="gen-run-row">
        <label className="gen-checkbox">
          <input type="checkbox" checked={includeWholeSpace || alwaysWholeSpace} disabled={alwaysWholeSpace} onChange={event => setIncludeWholeSpace(event.target.checked)} />
          <span>End with Whole Space</span>
        </label>
        <button type="button" className={`btn ${result ? 'btn-secondary' : 'btn-primary'} gen-run`} onClick={run}>{result ? 'Generate again' : 'Generate'}</button>
      </div>

      {result && (
        <div className="gen-result">
          <div className="gen-result-header">
            <div className="gen-result-header-left">
              <span className="gen-result-title">{result.focusLabel}</span>
              <span className="gen-result-time">{result.totalDuration} min of games{result.bufferMinutes > 0 ? `, ${result.bufferMinutes} min for transitions` : ''}</span>
              {activeThreadMeta && <span className="gen-result-thread">{activeThreadMeta.hint}</span>}
            </div>
            <button type="button" className="btn btn-primary" disabled={!result.games.length} onClick={use}>{replacesSession ? 'Replace session with this' : 'Use this class'}</button>
          </div>

          {PHASES.map(phase => {
            const slots = result.games.map((slot, index) => ({ ...slot, index })).filter(slot => slot.phase === phase.id)
            if (!slots.length) return null
            return (
              <div key={phase.id} className="gen-phase">
                <h3 className="gen-phase-label">{phase.label || (categoryMeta[result.focus]?.label ?? result.focus)}</h3>
                {slots.map(slot => {
                  const game = gameById.get(slot.gameId)
                  const shape = slot.roundShape ?? (game ? getRoundShape(game) : undefined)
                  const title = game?.title ?? slot.gameId
                  return (
                    <div key={`${slot.index}-${slot.gameId}`} className="gen-game-row">
                      {game && onPreviewGame
                        ? <button type="button" className="gen-game-title gen-game-title-btn" onClick={() => onPreviewGame(game)}>{title}</button>
                        : <span className="gen-game-title">{title}</span>}
                      {shape && shape !== 'terminal' && <span className="finder-tag finder-tag-shape">{SHAPE_SHORT[shape]}</span>}
                      <span className="gen-game-duration">{slot.duration} min</span>
                      <button type="button" className="gen-swap-btn" aria-label={`Swap ${title}`} onClick={() => swap(slot.index)}>Swap</button>
                    </div>
                  )
                })}
              </div>
            )
          })}

          {result.warnings.length > 0 && (
            <div className="gen-warnings" role="status">
              {result.warnings.map((warning, index) => <div key={index}>{warning}</div>)}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Games that complement the ones already in the session. */
export function GameSuggestions({ slots, games, savantGames, onAdd }: {
  slots: SessionGame[]
  games: Game[]
  savantGames?: Game[]
  onAdd: (game: Game) => void
}) {
  const pool = savantGames ?? games
  const gameById = useMemo(() => new Map(pool.map(game => [game.id, game])), [pool])
  const suggestions = useMemo(() => slots.length ? getSuggestions(slots.map(slot => sessionCatalogueGameId(slot.gameId)), pool) : [], [pool, slots])
  if (!suggestions.length) return null
  return (
    <div className="suggest-panel">
      <h3 className="suggest-header">Goes well with this session</h3>
      {suggestions.map(suggestion => {
        const game = gameById.get(suggestion.gameId)
        if (!game) return null
        return (
          <div key={suggestion.gameId} className="gen-game-row">
            <span className="gen-game-title">{game.title}</span>
            <span className="suggest-reason">{SUGGESTION_LABELS[suggestion.type]}</span>
            <button type="button" className="builder-add-btn" aria-label={`Add ${game.title}`} onClick={() => onAdd(game)}>+ Add</button>
          </div>
        )
      })}
    </div>
  )
}
