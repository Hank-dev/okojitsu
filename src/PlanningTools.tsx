import React, { useMemo, useState } from 'react'
import type { CategoryMetaMap, Game, SessionGame } from './types'
import { LEVEL_META } from './types'
import { generateSession, type GeneratedSession } from './sessionGenerator'
import { sessionCatalogueGameId } from './sessionGameVariations'
import { getSuggestions, type SuggestionType } from './suggestionEngine'

const PHASES = [
  { id: 'warmup', label: '🔵 Warm-up', color: '#3b82f6' },
  { id: 'standing', label: '🟡 Standing', color: '#f59e0b' },
  { id: 'guard-passing', label: '🟢 Guard Passing', color: 'var(--accent)' },
  { id: 'pinning', label: '🟣 Pinning', color: '#a855f7' },
  { id: 'focus', label: '', color: 'var(--accent)' },
] as const

const SUGGESTION_BADGES: Record<SuggestionType, { label: string; color: string }> = {
  progression: { label: '🔗', color: 'var(--accent)' },
  balance: { label: '⚖️', color: '#3b82f6' },
  skill: { label: '🎯', color: '#a855f7' },
  'role-flip': { label: '🔄', color: '#f59e0b' },
}

type Generated = GeneratedSession & { level: string; focus: string }

/** Builds a whole session automatically; "Use this" replaces the session's games, level and focus. */
export function SessionGenerator({ games, categoryMeta, categories, onUse }: {
  games: Game[]; categoryMeta: CategoryMetaMap; categories: [string, CategoryMetaMap[string]][]
  onUse: (slots: SessionGame[], level: string, focus: string) => void
}) {
  const [duration, setDuration] = useState(60)
  const [level, setLevel] = useState('beginner')
  const [focus, setFocus] = useState('guard-passing')
  const [result, setResult] = useState<Generated | null>(null)
  const gameById = useMemo(() => new Map(games.map(game => [game.id, game])), [games])

  const run = () => setResult({ ...generateSession(games, { duration, level, focus, seed: Date.now() }), level, focus })

  const swap = (index: number) => {
    if (!result) return
    const slot = result.games[index]
    const category = gameById.get(slot.gameId)?.category
    const used = new Set(result.games.filter((_, other) => other !== index).map(other => other.gameId))
    // A random pick among the first few alternatives from the same category.
    const alternatives = games.filter(game => game.category === category && !used.has(game.id) && game.id !== slot.gameId).sort((a, b) => a.id.localeCompare(b.id))
    if (!alternatives.length) return
    const replacement = alternatives[Math.floor(Math.random() * Math.min(alternatives.length, 5))]
    const next = [...result.games]
    next[index] = { ...slot, gameId: replacement.id, reason: `Swapped: ${replacement.title} (${replacement.level})` }
    setResult({ ...result, games: next })
  }

  const use = () => {
    if (!result) return
    onUse(result.games.map(slot => ({ gameId: slot.gameId, duration: slot.duration })), result.level, categoryMeta[result.focus]?.label || result.focus)
    setResult(null)
  }

  return <div className="generator-panel" id="builder-session-generator">
    <div className="generator-header">
      <span className="generator-header-icon">✨</span>
      <span className="generator-header-title">Smart Session Generator</span>
    </div>
    <div className="generator-form">
      <div className="gen-field">
        <label>Duration (min)</label>
        <input type="number" value={duration} onChange={event => setDuration(parseInt(event.target.value) || 60)} min={30} max={120} step={5} />
      </div>
      <div className="gen-field">
        <label>Level</label>
        <select value={level} onChange={event => setLevel(event.target.value)}>
          {Object.entries(LEVEL_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
        </select>
      </div>
      <div className="gen-field">
        <label>Focus</label>
        <select value={focus} onChange={event => setFocus(event.target.value)}>
          <option value="balanced">⚖️ Balanced (standing + guard + pinning)</option>
          {categories.map(([key, meta]) => <option key={key} value={key}>{meta.emoji} {meta.label}</option>)}
        </select>
      </div>
    </div>
    <button className="btn btn-primary gen-run" onClick={run}>Generate Session</button>
    {result ? (
      <div className="gen-result">
        <div className="gen-result-header">
          <div className="gen-result-header-left">
            <span className="gen-result-title">Generated Session</span>
            <span className="gen-result-time">{result.totalDuration} min · {result.games.length} games</span>
          </div>
          <div className="gen-result-actions">
            <button className="btn btn-secondary" onClick={run}>↻ Regenerate</button>
            <button className="btn btn-primary" onClick={use}>Use This →</button>
          </div>
        </div>
        {PHASES.map(phase => {
          const slots = result.games.map((slot, index) => ({ ...slot, index })).filter(slot => slot.phase === phase.id)
          if (!slots.length) return null
          return (
            <div key={phase.id} className="gen-phase" style={{ '--phase-color': phase.color } as React.CSSProperties}>
              <div className="gen-phase-label">{phase.label || (categoryMeta[result.focus]?.label ?? result.focus)}</div>
              {slots.map(slot => {
                const game = gameById.get(slot.gameId)
                return (
                  <div key={slot.index}>
                    <div className="gen-game-row">
                      <span className="gen-game-duration">{slot.duration}m</span>
                      {game && <span>{categoryMeta[game.category]?.emoji}</span>}
                      <span className="gen-game-title">{game?.title || slot.gameId}</span>
                      <button className="gen-swap-btn" onClick={() => swap(slot.index)}>↔ Swap</button>
                    </div>
                    <div className="gen-game-reason">{slot.reason}</div>
                  </div>
                )
              })}
            </div>
          )
        })}
        {result.warnings.length > 0 && <div className="gen-warnings">{result.warnings.map((warning, index) => <div key={index}>⚠️ {warning}</div>)}</div>}
      </div>
    ) : (
      <div className="gen-empty planning-placeholder"><h3>No generated plan yet</h3><p>Choose a duration, level and focus, then select Generate Session. Review the suggested games before adding them to your session.</p></div>
    )}
  </div>
}

/** Games that complement the ones already in the session. */
export function GameSuggestions({ slots, games, categoryMeta, onAdd }: { slots: SessionGame[]; games: Game[]; categoryMeta: CategoryMetaMap; onAdd: (game: Game) => void }) {
  const gameById = useMemo(() => new Map(games.map(game => [game.id, game])), [games])
  const suggestions = useMemo(() => slots.length ? getSuggestions(slots.map(slot => sessionCatalogueGameId(slot.gameId)), games) : [], [games, slots])
  if (!suggestions.length) return null
  return (
    <div className="suggest-panel" id="builder-game-suggestions">
      <div className="suggest-header"><span>💡</span><span>Suggested Games</span></div>
      <div className="suggest-list">
        {suggestions.map(suggestion => {
          const game = gameById.get(suggestion.gameId)
          if (!game) return null
          const badge = SUGGESTION_BADGES[suggestion.type]
          return (
            <div key={suggestion.gameId} className="suggest-card">
              <span className="suggest-type-badge" style={{ '--badge-color': badge.color } as React.CSSProperties}>{badge.label}</span>
              <div className="suggest-info">
                <div className="suggest-title">{(categoryMeta[game.category] || categoryMeta.submissions).emoji} {game.title}</div>
                <div className="suggest-reason">{suggestion.reason}</div>
              </div>
              <button className="suggest-add-btn" onClick={() => onAdd(game)}>+ Add</button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
