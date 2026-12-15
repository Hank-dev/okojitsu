import React, { useMemo, useState } from 'react'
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

const PHASES: readonly { id: SessionPhase; label: string; color: string }[] = [
  { id: 'standing', label: 'Standing', color: '#f59e0b' },
  { id: 'guarded', label: 'Guarded', color: 'var(--accent)' },
  { id: 'pinning-finishing', label: 'Pinning & Finishing', color: '#a855f7' },
  { id: 'whole-space', label: 'Whole Space & Legs', color: '#3b82f6' },
  { id: 'focus', label: '', color: 'var(--accent)' },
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

const SUGGESTION_BADGES: Record<SuggestionType, { label: string; color: string }> = {
  progression: { label: 'Next step', color: 'var(--accent)' },
  balance: { label: 'Balance', color: '#3b82f6' },
  skill: { label: 'Shared skill', color: '#a855f7' },
  'role-flip': { label: 'Other side', color: '#f59e0b' },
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

/** Builds an ecological 2-2-2 session automatically; "Use this" replaces the session's games, level and focus. */
export function SessionGenerator({ games, savantGames, promotedSimplifiedIds, categoryMeta, categories, onUse, onPreviewGame }: {
  games: Game[]
  savantGames?: Game[]
  promotedSimplifiedIds?: readonly string[]
  categoryMeta: CategoryMetaMap
  categories: [string, CategoryMetaMap[string]][]
  onUse: (slots: SessionGame[], level: string, focus: string) => void
  onPreviewGame?: (game: Game) => void
}) {
  const [duration, setDuration] = useState(60)
  const [level, setLevel] = useState('all-levels')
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

  const activeThreadMeta = result?.thread ? COMMON_THREADS.find(item => item.id === result.thread) : undefined

  return (
    <div className="generator-panel" id="builder-session-generator">
      <div className="generator-header">
        <div>
          <span className="generator-header-title">Ecological Session Generator</span>
          <p className="generator-subtitle">2 Standing · 2 Guarded · 2 Pinning &amp; Finishing — scaled simple → complex around a common thread.</p>
        </div>
      </div>

      <div className="generator-form generator-form-eco">
        <div className="gen-field">
          <label htmlFor="gen-duration">Duration</label>
          <select id="gen-duration" value={duration} onChange={event => setDuration(parseInt(event.target.value, 10) || 60)}>
            {DURATION_OPTIONS.map(minutes => <option key={minutes} value={minutes}>{minutes} min</option>)}
          </select>
        </div>
        <div className="gen-field">
          <label htmlFor="gen-level">Room level</label>
          <select id="gen-level" value={level} onChange={event => setLevel(event.target.value)}>
            {Object.entries(LEVEL_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
          </select>
        </div>
        <div className="gen-field">
          <label htmlFor="gen-focus">Template &amp; focus</label>
          <select id="gen-focus" value={focus} onChange={event => setFocus(event.target.value)}>
            <option value="balanced">2-2-2 Balanced (Standing · Guarded · Pinning/Sub)</option>
            {FINDER_POSITIONS.map(pos => (
              <option key={pos.id} value={pos.id}>2-2-2 · {pos.label} focus</option>
            ))}
            {customCategories.map(([key, meta]) => (
              <option key={key} value={key}>2-2-2 + {meta.label}</option>
            ))}
          </select>
        </div>
        <div className="gen-field">
          <label htmlFor="gen-thread">Common thread</label>
          <select id="gen-thread" value={thread} onChange={event => setThread(event.target.value as CommonThreadId | 'auto' | 'none')}>
            <option value="auto">Auto-weave invariant</option>
            <option value="none">No fixed thread</option>
            {COMMON_THREADS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </div>
        <div className="gen-field">
          <label htmlFor="gen-pool">Game pool</label>
          <select id="gen-pool" value={pool} onChange={event => setPool(event.target.value as GeneratorPool)}>
            <option value="simplified">Simplified (Core playbook)</option>
            <option value="advanced">Advanced (Full library)</option>
          </select>
        </div>
        <div className="gen-field gen-field-check">
          <label className="gen-checkbox">
            <input
              type="checkbox"
              checked={includeWholeSpace || focus === 'whole-space' || (duration >= 75 && focus === 'balanced')}
              disabled={focus === 'whole-space'}
              onChange={event => setIncludeWholeSpace(event.target.checked)}
            />
            <span>Add Whole Space closer</span>
          </label>
        </div>
      </div>

      <button type="button" className="btn btn-primary gen-run" onClick={run}>Generate ecological class</button>

      {result ? (
        <div className="gen-result">
          <div className="gen-result-header">
            <div className="gen-result-header-left">
              <span className="gen-result-title">{result.focusLabel}</span>
              <span className="gen-result-time">
                {result.totalDuration} min live{result.bufferMinutes > 0 ? ` + ${result.bufferMinutes} min transitions/debrief` : ''} · {result.games.length} {result.games.length === 1 ? 'game' : 'games'}
              </span>
              {activeThreadMeta && (
                <span className="gen-result-thread">
                  Invariant: <strong>{activeThreadMeta.label}</strong> — {activeThreadMeta.hint}
                </span>
              )}
            </div>
            <div className="gen-result-actions">
              <button type="button" className="btn btn-secondary" onClick={run}>Regenerate</button>
              <button type="button" className="btn btn-primary" onClick={use}>Use this plan →</button>
            </div>
          </div>

          {PHASES.map(phase => {
            const slots = result.games.map((slot, index) => ({ ...slot, index })).filter(slot => slot.phase === phase.id)
            if (!slots.length) return null
            return (
              <div key={phase.id} className="gen-phase" style={{ '--phase-color': phase.color } as React.CSSProperties}>
                <div className="gen-phase-label">
                  <span>{phase.label || (categoryMeta[result.focus]?.label ?? result.focus)}</span>
                  <small>{slots.length} {slots.length === 1 ? 'game' : 'games'} · {slots.reduce((sum, s) => sum + s.duration, 0)} min</small>
                </div>
                {slots.map(slot => {
                  const game = gameById.get(slot.gameId)
                  const shape = slot.roundShape ?? (game ? getRoundShape(game) : undefined)
                  const scope = slot.scope ?? (game ? getGameScope(game) : undefined)
                  return (
                    <div key={`${slot.index}-${slot.gameId}`} className="gen-slot-block">
                      <div className="gen-game-row">
                        <span className="gen-game-duration">{slot.duration}m</span>
                        {game && onPreviewGame ? (
                          <button type="button" className="gen-game-title gen-game-title-btn" onClick={() => onPreviewGame(game)}>
                            {game.title}
                          </button>
                        ) : (
                          <span className="gen-game-title">{game?.title || slot.gameId}</span>
                        )}
                        <span className="gen-game-tags">
                          {shape && <span className={`finder-tag${shape !== 'terminal' ? ' finder-tag-shape' : ''}`}>{SHAPE_SHORT[shape]}</span>}
                          {scope && <span className="finder-tag">{SCOPE_SHORT[scope]}</span>}
                        </span>
                        <button type="button" className="gen-swap-btn" onClick={() => swap(slot.index)}>Swap</button>
                      </div>
                      <div className="gen-game-reason">{slot.reason}</div>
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
      ) : (
        <div className="gen-empty planning-placeholder">
          <h3>No generated plan yet</h3>
          <p>Pick a duration, room level, focus, and optional common thread to generate a scaled 2-2-2 class plan. Review or swap any slot before adding it to your session.</p>
        </div>
      )}
    </div>
  )
}

/** Games that complement the ones already in the session. */
export function GameSuggestions({ slots, games, savantGames, categoryMeta: _categoryMeta, onAdd }: {
  slots: SessionGame[]
  games: Game[]
  savantGames?: Game[]
  categoryMeta?: CategoryMetaMap
  onAdd: (game: Game) => void
}) {
  const pool = savantGames ?? games
  const gameById = useMemo(() => new Map(pool.map(game => [game.id, game])), [pool])
  const suggestions = useMemo(() => slots.length ? getSuggestions(slots.map(slot => sessionCatalogueGameId(slot.gameId)), pool) : [], [pool, slots])
  if (!suggestions.length) return null
  return (
    <div className="suggest-panel" id="builder-game-suggestions">
      <div className="suggest-header"><span>Suggested Games</span></div>
      <div className="suggest-list">
        {suggestions.map(suggestion => {
          const game = gameById.get(suggestion.gameId)
          if (!game) return null
          const badge = SUGGESTION_BADGES[suggestion.type]
          return (
            <div key={suggestion.gameId} className="suggest-card">
              <span className={`suggest-type-badge ${suggestion.type}`} style={{ '--badge-color': badge.color } as React.CSSProperties}>{badge.label}</span>
              <div className="suggest-info">
                <div className="suggest-title">{game.title}</div>
                <div className="suggest-reason">{suggestion.reason}</div>
              </div>
              <button type="button" className="suggest-add-btn" onClick={() => onAdd(game)}>+ Add</button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
