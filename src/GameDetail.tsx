import { useState } from 'react'
import type React from 'react'
import type { CategoryMetaMap, Game } from './types'
import { LEVEL_META } from './types'
import { SEMINAR_RECORDINGS } from './data/seminar-recordings'
import { getBrowseObjectives, wrestlingRuleSummary } from './browseFilters'
import { getPresentedGameTaskFocus, getPresentedSharedConstraints, getPresentedTaskFocus, getPresentedTaskObjective, getSourceDocumentRationale } from './sourceDocumentPresentation'

/** The games of the session or seminar a game was opened from, for previous/next navigation. */
export type SessionGameContext = { games: (Game | undefined)[]; index: number; label?: string }

function DeletionCandidateBadge() {
  return <span className="badge game-deletion-candidate-badge">Candidate for deletion</span>
}

export function AtlasGameCard({ game, custom, categoryMeta, onOpen, browseBy, compact = false, deletionCandidate }: { game: Game; custom: boolean; categoryMeta: CategoryMetaMap; onOpen: (event: React.MouseEvent<HTMLButtonElement>) => void; browseBy: 'subcategories' | 'series'; compact?: boolean; deletionCandidate: boolean }) {
  const category = categoryMeta[game.category] ?? categoryMeta.submissions
  if (compact) return (
    <button type="button" className="wrestling-game" onClick={onOpen} data-game-id={game.id}>
      <strong>{game.title}</strong>
      <span className={`badge badge-level-${game.level}`}>{LEVEL_META[game.level]?.label ?? game.level}</span>
      {deletionCandidate && <DeletionCandidateBadge />}
      {game.startingPosition && <small>{game.startingPosition}</small>}
      <small>{wrestlingRuleSummary(game)}</small>
    </button>
  )
  const subcategories = getBrowseObjectives(game, game.category === 'pinning' ? 'pinning' : 'all')
  const sourceRationale = getSourceDocumentRationale(game)
  const sharedConstraints = getPresentedSharedConstraints(game)
  const gameTaskFocus = getPresentedGameTaskFocus(game)
  return (
    <button
      type="button"
      className="atlas-card"
      style={{ '--atlas-accent': category.color } as React.CSSProperties}
      onClick={onOpen}
      data-game-id={game.id}
    >
      <span className="atlas-card-kicker">{browseBy === 'series' && game.progression
        ? `${game.progression.chainLabel} · Step ${game.progression.step} of ${game.progression.totalSteps}`
        : [category.label, ...subcategories, ...(custom ? ['Custom'] : [])].join(' · ')}</span>
      <span className={`badge badge-level-${game.level}`}>{LEVEL_META[game.level]?.label ?? game.level}</span>
      {game.tags.includes('source-review') && <span className="badge badge-level-intermediate">Source needs review</span>}
      {deletionCandidate && <DeletionCandidateBadge />}
      <strong className="atlas-card-title">{game.title}</strong>
      <span className="atlas-card-start">
        <small>Starting position</small>
        <b>{game.startingPosition || 'Not provided.'}</b>
      </span>
      <span className="atlas-card-duel">
        {game.players.map((player, index) => {
          const taskFocus = getPresentedTaskFocus(game, index)
          return (
            <span key={index} className="atlas-card-player">
              <small className="atlas-card-role">{player.role || `Player ${index + 1}`}</small>
              <span className="atlas-card-objective"><i>Task objective</i><b>{getPresentedTaskObjective(game, index) || 'Not provided.'}</b></span>
              {player.constraints.length > 0 && (
                <span className="atlas-card-constraints"><i>Constraints</i><em>{player.constraints.join(' · ')}</em></span>
              )}
              {taskFocus.length > 0 && (
                <span className="atlas-card-focus"><i>Task focus</i><em>{taskFocus.join(' · ')}</em></span>
              )}
            </span>
          )
        })}
      </span>
      {sharedConstraints.length > 0 && <span className="atlas-card-shared"><i>Shared constraints</i><em>{sharedConstraints.join(' · ')}</em></span>}
      {game.roundOutcome && <span className="atlas-card-shared"><i>Win &amp; reset</i><em>{game.roundOutcome}</em></span>}
      {gameTaskFocus.length > 0 && <span className="atlas-card-focus atlas-card-game-focus"><i>Task focus</i><em>{gameTaskFocus.join(' · ')}</em></span>}
      {sourceRationale && <span className="atlas-card-rationale"><i>Game rationale</i>{sourceRationale}</span>}
      <span className="atlas-card-open">Open game <b aria-hidden="true">→</b></span>
    </button>
  )
}

export function GameDetailInline({ game, games, categoryMeta, onClose, onEdit, onDelete, onNavigate, sessionContext, deletionCandidate = false, onToggleDeletionCandidate }: { game: Game; games: Game[]; categoryMeta: CategoryMetaMap; onClose: () => void; onEdit?: () => void; onDelete?: () => void; onNavigate?: (g: Game, context?: SessionGameContext) => void; sessionContext?: SessionGameContext | null; deletionCandidate?: boolean; onToggleDeletionCandidate?: () => Promise<void> }) {
  const [savingCandidate, setSavingCandidate] = useState(false)
  const [candidateError, setCandidateError] = useState('')
  const toggleDeletionCandidate = async () => {
    if (!onToggleDeletionCandidate) return
    setSavingCandidate(true)
    setCandidateError('')
    try {
      await onToggleDeletionCandidate()
    } catch (error) {
      setCandidateError(error instanceof Error ? error.message : 'Unable to save the deletion candidate tag.')
    } finally {
      setSavingCandidate(false)
    }
  }
  const cat = categoryMeta[game.category] || categoryMeta['submissions']
  const subcategories = getBrowseObjectives(game, 'all')
  const sourceRationale = getSourceDocumentRationale(game)
  const sharedConstraints = getPresentedSharedConstraints(game)
  const gameTaskFocus = getPresentedGameTaskFocus(game)
  const seminarRecording = SEMINAR_RECORDINGS.get(game.id)
  const step = (id?: string | null) => id ? games.find(other => other.id === id) : undefined
  const previousStep = step(game.progression?.prevId)
  const nextStep = step(game.progression?.nextId)
  return (
    <div className="detail-panel">
      <div className="detail-header" style={{ borderLeftColor: cat.color }}>
        <div className="detail-header-text">
          <div className="detail-title">{game.title}</div>
          <div className="detail-badges">
            <span className="detail-cat-label" style={{ color: cat.color }}>{cat.label}</span>
            <span className={`badge badge-level-${game.level}`}>{LEVEL_META[game.level]?.label ?? game.level}</span>
            {game.tags.includes('source-review') && <span className="badge badge-level-intermediate">Source needs review</span>}
            {deletionCandidate && <DeletionCandidateBadge />}
            {subcategories.map(value => <span key={value} className="detail-subcategory-label">{value}</span>)}
          </div>
        </div>
        <div className="detail-header-actions">
          {onEdit && <button className="detail-edit-btn" onClick={onEdit}>Edit</button>}
          {onDelete && <button className="detail-delete-btn" onClick={onDelete}>Delete</button>}
          <button className="detail-close-btn" onClick={onClose} aria-label="Close details">Close</button>
        </div>
      </div>
      <div className="detail-body">
        {onToggleDeletionCandidate && (
          <div className="detail-section">
            <button type="button" className="btn btn-secondary detail-candidate-btn" disabled={savingCandidate} onClick={() => void toggleDeletionCandidate()}>
              {deletionCandidate ? 'Remove deletion candidate tag' : 'Mark as deletion candidate'}
            </button>
            {candidateError && <p className="detail-candidate-error" role="alert">{candidateError}</p>}
          </div>
        )}
        <div className="detail-section detail-starting-position">
          <div className="detail-label">Starting Position</div>
          <div className="detail-text">{game.startingPosition || 'Not provided.'}</div>
        </div>
        <div className="detail-section">
          <div className="detail-label">Players</div>
          <div className="detail-players">
            {game.players.map((p, i) => {
              const taskFocus = getPresentedTaskFocus(game, i)
              return (
                <div key={i} className={`detail-player ${i === 0 ? 'detail-attacker' : 'detail-defender'}`}>
                  <div className="detail-player-role">{p.role}</div>
                  <div className="detail-objective">
                    <span className="detail-field-key">Task objective</span>
                    <span className="detail-field-val">{getPresentedTaskObjective(game, i) || 'Not provided.'}</span>
                  </div>
                  {p.constraints.length > 0 && (
                    <div className="detail-player-constraints">
                      <span className="detail-field-key">Constraints</span>
                      <ul className="detail-constraints">{p.constraints.map((constraint, constraintIndex) => <li key={constraintIndex}>{constraint}</li>)}</ul>
                    </div>
                  )}
                  {taskFocus.length > 0 && (
                    <div className="detail-task-focus">
                      <span className="detail-field-key">Task focus</span>
                      {taskFocus.length === 1
                        ? <span className="detail-field-val">{taskFocus[0]}</span>
                        : <ul>{taskFocus.map((focus, focusIndex) => <li key={focusIndex}>{focus}</li>)}</ul>}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
        {sharedConstraints.length > 0 && (
          <div className="detail-section">
            <div className="detail-label">Shared constraints</div>
            <ul className="detail-constraints detail-global-constraints">
              {sharedConstraints.map((constraint, index) => <li key={index}>{constraint}</li>)}
            </ul>
          </div>
        )}
        {gameTaskFocus.length > 0 && (
          <div className="detail-section detail-game-task-focus">
            <div className="detail-label">Task focus</div>
            {gameTaskFocus.length === 1 ? <div className="detail-rationale">{gameTaskFocus[0]}</div> : <ul className="detail-constraints">{gameTaskFocus.map((focus, index) => <li key={index}>{focus}</li>)}</ul>}
          </div>
        )}
        {game.roundOutcome && <div className="detail-section"><div className="detail-label">Win &amp; reset</div><div className="detail-text">{game.roundOutcome}</div></div>}
        {game.progressionNotes && <div className="detail-section"><div className="detail-label">Source rules &amp; progression notes</div><div className="detail-text">{game.progressionNotes}</div></div>}
        {sourceRationale && (
          <div className="detail-section detail-rationale-section">
            <div className="detail-label">Game rationale</div>
            <div className="detail-rationale">{sourceRationale}</div>
          </div>
        )}
        {sessionContext ? (
          <div className="detail-section">
            <div className="detail-label">{sessionContext.label ?? 'Session'} — Game {sessionContext.index + 1} of {sessionContext.games.length}</div>
            <div className="prog-nav" aria-label="Session game navigation">
              {([-1, 1] as const).map(direction => {
                const index = sessionContext.index + direction
                const adjacent = sessionContext.games[index]
                return adjacent ? <button key={direction} type="button" className={`prog-link prog-link-btn${direction === 1 ? ' prog-link-next' : ''}`} onClick={() => onNavigate?.(adjacent, { ...sessionContext, index })}>
                  {direction === -1 ? `← Previous game: ${adjacent.title}` : `Next game: ${adjacent.title} →`}
                </button> : null
              })}
            </div>
          </div>
        ) : game.progression && (
          <div className="detail-section">
            <div className="detail-label">{game.progression.chainLabel} — Step {game.progression.step} of {game.progression.totalSteps}</div>
            <div className="detail-progression">
              <div className="prog-dots">
                {Array.from({ length: game.progression.totalSteps }, (_, i) => (
                  <span key={i} className={`prog-dot ${i + 1 === game.progression!.step ? 'current' : i + 1 < game.progression!.step ? 'done' : ''}`} />
                ))}
              </div>
              <div className="prog-nav">
                {previousStep && <button className="prog-link prog-link-btn" onClick={() => onNavigate?.(previousStep)}>← {previousStep.title}</button>}
                {nextStep && <button className="prog-link prog-link-btn prog-link-next" onClick={() => onNavigate?.(nextStep)}>{nextStep.title} →</button>}
              </div>
            </div>
          </div>
        )}
        <div className="detail-source">
          {game.sourceUrl
            ? <a href={game.sourceUrl} target="_blank" rel="noopener noreferrer" className="source-link">▶ {game.source} ↗</a>
            : game.source}
          {seminarRecording && (
            <div>
              <a href={seminarRecording.url} target="_blank" rel="noopener noreferrer" className="source-link">▶ {seminarRecording.title} ↗</a>
              {seminarRecording.variant && <div>{seminarRecording.variant}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
