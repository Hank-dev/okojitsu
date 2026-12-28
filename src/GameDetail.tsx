import { useEffect, useState } from 'react'
import type { CategoryMetaMap, Game } from './types'
import { BEGINNER_FRIENDLY_LABEL, isBeginnerFriendly } from './beginnerFriendly'
import { SEMINAR_RECORDINGS } from './data/seminar-recordings'
import { categoryForPlace, gameDetailSubcategories, type FinderPlace } from './finderPlace'
import { DetailLines, GameRules, MoreDetails } from './GameRules'
import { getSourceDocumentRationale } from './sourceDocumentPresentation'
import { getCachedSeminarAppearances, loadSeminarIndex } from './seminarAppearances'
import type { SeminarGameAppearance } from './seminars'
import { getSeriesStep } from './seriesSteps'
import { usePositionNames } from './AshiNames'
import { withPositionNames } from './positionNames'

/** The games of the session or seminar a game was opened from, for previous/next navigation. */
export type SessionGameContext = { games: (Game | undefined)[]; index: number; label?: string }

export function GameDetailInline({ game: storedGame, games, categoryMeta, onClose, editLabel = 'Edit', onEdit, onNavigate, onOpenSeminar, seminarAppearances, sessionContext, seriesPlace, hideSeries, distinct }: { game: Game; games: Game[]; categoryMeta: CategoryMetaMap; onClose: () => void; editLabel?: string; onEdit?: () => void; onNavigate?: (g: Game, context?: SessionGameContext) => void; onOpenSeminar?: (seminarId: string, blockId?: string) => void; seminarAppearances?: readonly SeminarGameAppearance[]; sessionContext?: SessionGameContext | null; seriesPlace?: FinderPlace; /** The dialog already shows the steps above the game. */ hideSeries?: boolean; /** What sets the game apart from similar ones. */ distinct?: string }) {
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
  const seminarRecording = appearances.length === 0 ? SEMINAR_RECORDINGS.get(game.id) : undefined
  const series = sessionContext || hideSeries ? null : getSeriesStep(game, games)
  const place = [cat?.label, ...subcategories, isBeginnerFriendly(game) && BEGINNER_FRIENDLY_LABEL, game.tags.includes('source-review') && 'Source needs review'].filter(Boolean)
  const hasMore = Boolean(distinct || sourceRationale || appearances.length || series || game.source || game.sourceUrl || seminarRecording)
  return (
    <div className="detail-panel">
      <div className="detail-header">
        <div className="detail-header-text">
          <div className="detail-title">{game.title}</div>
          {place.length > 0 && <div className="detail-place">{place.join(' · ')}</div>}
        </div>
        <div className="detail-header-actions">
          {onEdit && <button className="detail-edit-btn" onClick={onEdit}>{editLabel}</button>}
          <button className="detail-close-btn" onClick={onClose} aria-label="Close details">Close</button>
        </div>
      </div>
      <GameRules game={game} storedGame={storedGame} />
      {sessionContext && (
        <dl className="detail-rules detail-extra">
          <div>
            <dt>{sessionContext.label ?? 'Session'}</dt>
            <dd>
              Game {sessionContext.index + 1} of {sessionContext.games.length}
              <div className="detail-links" role="group" aria-label="Session game navigation">
                {([-1, 1] as const).map(direction => {
                  const index = sessionContext.index + direction
                  const adjacent = sessionContext.games[index]
                  return adjacent ? <button key={direction} type="button" onClick={() => onNavigate?.(adjacent, { ...sessionContext, index })}>
                    {direction === -1 ? `← Previous game: ${adjacent.title}` : `Next game: ${adjacent.title} →`}
                  </button> : null
                })}
              </div>
            </dd>
          </div>
        </dl>
      )}
      {hasMore && (
        <MoreDetails>
          {distinct && <div><dt>Distinct constraint</dt><dd>{distinct}</dd></div>}
          {sourceRationale && <div><dt>Rationale</dt><dd>{sourceRationale}</dd></div>}
          {appearances.length > 0 && (
            <div>
              <dt>Seminar</dt>
              <dd>
                {appearances.map(appearance => (
                  <div key={`${appearance.seminarId}-${appearance.blockId}`} className="detail-seminar-entry">
                    <p className="detail-seminar-title">{appearance.coach} — {appearance.seminarTitle}</p>
                    <p>Game {appearance.gameNumber}{appearance.label ? ` · ${appearance.label}` : ''}</p>
                    {appearance.setupNote && <p>{appearance.setupNote}</p>}
                    {appearance.coachCues.length > 0 && <DetailLines lines={appearance.coachCues} />}
                    <div className="detail-links">
                      <a href={appearance.videoUrl} target="_blank" rel="noopener noreferrer">
                        {appearance.timestampLabel ? `Watch ${appearance.timestampLabel}` : 'Watch seminar'} ↗
                      </a>
                      {onOpenSeminar && (
                        <button
                          type="button"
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
                ))}
              </dd>
            </div>
          )}
          {series && (
            <div>
              <dt>Series</dt>
              <dd>
                {series.label} · step {series.step} of {series.total}
                <div className="detail-links">
                  {series.previous && <button type="button" onClick={() => onNavigate?.(series.previous!)}>← {series.previous.title}</button>}
                  {series.next && <button type="button" onClick={() => onNavigate?.(series.next!)}>{series.next.title} →</button>}
                </div>
              </dd>
            </div>
          )}
          {(game.source || game.sourceUrl || seminarRecording) && (
            <div>
              <dt>Source</dt>
              <dd>
                {game.sourceUrl
                  ? <a href={game.sourceUrl} target="_blank" rel="noopener noreferrer">{game.source || 'Watch'} ↗</a>
                  : game.source}
                {seminarRecording && (
                  <div>
                    <a href={seminarRecording.url} target="_blank" rel="noopener noreferrer">{seminarRecording.title} ↗</a>
                    {seminarRecording.variant && <div>{seminarRecording.variant}</div>}
                  </div>
                )}
              </dd>
            </div>
          )}
        </MoreDetails>
      )}
    </div>
  )
}
