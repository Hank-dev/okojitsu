import { useEffect, useState } from 'react'
import type { CategoryMetaMap, Game } from './types'
import { REVIEW_LABEL } from './types'
import { BEGINNER_FRIENDLY_LABEL, isBeginnerFriendly } from './beginnerFriendly'
import { SEMINAR_RECORDINGS } from './data/seminar-recordings'
import { categoryForPlace, gameDetailSubcategories, type FinderPlace } from './finderPlace'
import { getWinType, winLabel } from './winType'
import { getPresentedGameTaskFocus, getPresentedSharedConstraints, getPresentedWinCondition, getSourceDocumentRationale, getTaskFocusLines } from './sourceDocumentPresentation'
import { getCachedSeminarAppearances, loadSeminarIndex } from './seminarAppearances'
import type { SeminarGameAppearance } from './seminars'
import { getSeriesStep } from './seriesSteps'
import OriginalGameText from './OriginalGameText'
import { AshiNamesToggle, usePositionNames } from './AshiNames'
import { withPositionNames } from './positionNames'

/** The games of the session or seminar a game was opened from, for previous/next navigation. */
export type SessionGameContext = { games: (Game | undefined)[]; index: number; label?: string }

/** `review`: from Eirik's collection, shown in Simplified until an admin keeps or removes it. */
export type SimplifiedStatus = 'none' | 'promoted' | 'review' | 'built-in'

export function GameDetailInline({ game: storedGame, games, categoryMeta, onClose, onEdit, onNavigate, onOpenSeminar, seminarAppearances, sessionContext, seriesPlace, inReview, simplifiedStatus, simplifiedPending, onToggleSimplified }: { game: Game; games: Game[]; categoryMeta: CategoryMetaMap; onClose: () => void; onEdit?: () => void; onNavigate?: (g: Game, context?: SessionGameContext) => void; onOpenSeminar?: (seminarId: string, blockId?: string) => void; seminarAppearances?: readonly SeminarGameAppearance[]; sessionContext?: SessionGameContext | null; seriesPlace?: FinderPlace; inReview?: boolean; simplifiedStatus?: SimplifiedStatus; simplifiedPending?: boolean; onToggleSimplified?: (included: boolean) => void }) {
  const game = withPositionNames(storedGame, usePositionNames())
  const [loadedAppearances, setLoadedAppearances] = useState<readonly SeminarGameAppearance[] | null>(() => {
    if (seminarAppearances !== undefined) return seminarAppearances
    return getCachedSeminarAppearances()?.get(game.id) ?? null
  })
  useEffect(() => {
    if (seminarAppearances !== undefined) {
      setLoadedAppearances(seminarAppearances)
      return
    }
    const cached = getCachedSeminarAppearances()
    if (cached) {
      setLoadedAppearances(cached.get(game.id) ?? [])
      return
    }
    let cancelled = false
    void loadSeminarIndex().then(({ appearances }) => {
      if (!cancelled) setLoadedAppearances(appearances.get(game.id) ?? [])
    }).catch(() => {})
    return () => { cancelled = true }
  }, [game.id, seminarAppearances])

  const appearances = loadedAppearances ?? []
  const category = seriesPlace ? categoryForPlace(game.category, seriesPlace, undefined) : game.category
  const cat = category ? categoryMeta[category] || categoryMeta['submissions'] : null
  const subcategories = gameDetailSubcategories(storedGame, seriesPlace)
  const sourceRationale = getSourceDocumentRationale(game)
  const sharedConstraints = getPresentedSharedConstraints(game)
  const gameTaskFocus = getPresentedGameTaskFocus(game)
  const seminarRecording = appearances.length === 0 ? SEMINAR_RECORDINGS.get(game.id) : undefined
  const series = sessionContext ? null : getSeriesStep(game, games)
  return (
    <div className="detail-panel">
      <div className="detail-header">
        <div className="detail-header-text">
          <div className="detail-title">{game.title}</div>
          <div className="detail-badges">
            {inReview && (
              <div className="detail-review">
                <span><span className="review-tag" aria-hidden="true">E</span> {REVIEW_LABEL}</span>
                {simplifiedStatus === 'review' && onToggleSimplified && <>
                  <button type="button" className="detail-simplify-btn is-promoted" disabled={simplifiedPending} aria-label={`Keep ${game.title} in Simplified`} onClick={() => onToggleSimplified(true)}>{simplifiedPending ? 'Saving…' : 'Keep'}</button>
                  <button type="button" className="detail-simplify-btn" disabled={simplifiedPending} aria-label={`Remove ${game.title} from Simplified`} onClick={() => onToggleSimplified(false)}>Remove</button>
                </>}
              </div>
            )}
            {cat && <span className="detail-cat-label">{cat.label}</span>}
            {isBeginnerFriendly(game) && <span className="badge badge-level-beginner">{BEGINNER_FRIENDLY_LABEL}</span>}
            {game.tags.includes('source-review') && <span className="badge badge-level-intermediate">Source needs review</span>}
            {subcategories.map(value => <span key={value} className="detail-subcategory-label">{value}</span>)}
          </div>
        </div>
        <div className="detail-header-actions">
          {(simplifiedStatus === 'none' || simplifiedStatus === 'promoted') && onToggleSimplified && (
            <button
              type="button"
              className={simplifiedStatus === 'promoted' ? 'detail-simplify-btn is-promoted' : 'detail-simplify-btn'}
              disabled={simplifiedPending}
              aria-label={simplifiedStatus === 'promoted' ? `Remove ${game.title} from Simplified` : `Add ${game.title} to Simplified`}
              title={simplifiedStatus === 'promoted' ? 'Click to remove from Simplified' : 'Add to Simplified playbook'}
              onClick={() => onToggleSimplified(simplifiedStatus !== 'promoted')}
            >
              {simplifiedPending ? 'Saving…' : simplifiedStatus === 'promoted' ? <>In Simplified <span aria-hidden="true">×</span></> : '+ Simplified'}
            </button>
          )}
          {onEdit && <button className="detail-edit-btn" onClick={onEdit}>Edit</button>}
          <button className="detail-close-btn" onClick={onClose} aria-label="Close details">Close</button>
        </div>
      </div>
      <div className="detail-body">
        <div className="detail-section detail-starting-position">
          <div className="detail-label">Starting Position</div>
          <div className="detail-text">{game.startingPosition || 'Not provided.'}</div>
          <AshiNamesToggle games={[storedGame]} />
        </div>
        <div className="detail-section">
          <div className="detail-label">Players</div>
          <div className="detail-players">
            {game.players.map((p, i) => {
              const taskFocus = getTaskFocusLines(game, i)
              const winCondition = getPresentedWinCondition(game, i)
              const winType = getWinType(game, i)
              return (
                <div key={i} className={`detail-player ${i === 0 ? 'detail-attacker' : 'detail-defender'}`}>
                  <div className="detail-player-role">{p.role}</div>
                  {(winCondition || winType === 'continuous') && (
                    <div className="detail-objective detail-win-condition">
                      <span className="detail-field-key">{winLabel(winType)}</span>
                      <span className="detail-field-val">{winCondition || 'Keep the task going.'}</span>
                    </div>
                  )}
                  {taskFocus.length > 0 && (
                    <div className="detail-objective">
                      <span className="detail-field-key">Focus</span>
                      {taskFocus.length === 1
                        ? <span className="detail-field-val">{taskFocus[0]}</span>
                        : <ul>{taskFocus.map((focus, focusIndex) => <li key={focusIndex}>{focus}</li>)}</ul>}
                    </div>
                  )}
                  {p.constraints.length > 0 && (
                    <div className="detail-player-constraints">
                      <span className="detail-field-key">Constraints</span>
                      <ul className="detail-constraints">{p.constraints.map((constraint, constraintIndex) => <li key={constraintIndex}>{constraint}</li>)}</ul>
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
            <div className="detail-label">Focus</div>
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
        <OriginalGameText key={game.id} gameId={game.id} />
        {appearances.length > 0 && (
          <div className="detail-section detail-seminar-section">
            <div className="detail-label">
              {appearances.length === 1 ? 'Seminar notes & coach cues' : `Seminar notes & coach cues (${appearances.length})`}
            </div>
            <div className="detail-seminar-list">
              {appearances.map(appearance => (
                <div key={`${appearance.seminarId}-${appearance.blockId}`} className="detail-seminar-entry">
                  <div className="detail-seminar-head">
                    <div className="detail-seminar-meta">
                      <strong>{appearance.coach} — {appearance.seminarTitle}</strong>
                      <span>
                        Game {appearance.gameNumber}
                        {appearance.label ? ` · ${appearance.label}` : ''}
                      </span>
                    </div>
                    <div className="detail-seminar-links">
                      <a href={appearance.videoUrl} target="_blank" rel="noopener noreferrer" className="source-link">
                        ▶ {appearance.timestampLabel ? `Watch ${appearance.timestampLabel}` : 'Watch seminar'} ↗
                      </a>
                      {onOpenSeminar && (
                        <button
                          type="button"
                          className="detail-seminar-jump"
                          onClick={() => {
                            onClose()
                            onOpenSeminar(appearance.seminarId, appearance.blockId)
                          }}
                        >
                          Open in seminar →
                        </button>
                      )}
                    </div>
                  </div>
                  {appearance.setupNote && <p className="detail-seminar-setup">{appearance.setupNote}</p>}
                  {appearance.coachCues.length > 0 && (
                    <ul className="detail-seminar-cues">
                      {appearance.coachCues.map((cue, index) => <li key={index}>{cue}</li>)}
                    </ul>
                  )}
                </div>
              ))}
            </div>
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
        ) : series && (
          <div className="detail-section">
            <div className="detail-label">{series.label} — Step {series.step} of {series.total}</div>
            <div className="detail-progression">
              <div className="prog-dots">
                {Array.from({ length: series.total }, (_, i) => (
                  <span key={i} className={`prog-dot ${i + 1 === series.step ? 'current' : i + 1 < series.step ? 'done' : ''}`} />
                ))}
              </div>
              <div className="prog-nav">
                {series.previous && <button className="prog-link prog-link-btn" onClick={() => onNavigate?.(series.previous!)}>← {series.previous.title}</button>}
                {series.next && <button className="prog-link prog-link-btn prog-link-next" onClick={() => onNavigate?.(series.next!)}>{series.next.title} →</button>}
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
