import type { ReactNode } from 'react'
import { placeArea, type FinderPlace } from './finderPlace'
import { getSeriesFamily, PLACE_GROUPS, type FinderFamily } from './finderIndex'
import GameDetailDialog from './GameDetailDialog'
import { getSeriesPlace, getSeriesSteps, type GameSeries, type SeriesPlaces } from './seriesPlaces'
import { getPresentedWinCondition, getTaskFocusLines } from './sourceDocumentPresentation'
import { getWinType, winSentence } from './winType'
import { AshiNamesToggle, usePositionNames } from './AshiNames'
import { withPositionNames } from './positionNames'
import type { Game } from './types'

const placeName = (place: FinderPlace) => `${PLACE_GROUPS.find(group => group.area === placeArea(place))?.label} · ${place.label}`

/** Dialog with all steps of a numbered series. */
export default function SeriesOverview({ series, gameById, seriesPlaces, onOpenGame, renderAction, onClose }: {
  series: GameSeries
  gameById: ReadonlyMap<string, Game>
  seriesPlaces?: SeriesPlaces
  onOpenGame: (game: Game, family: FinderFamily) => void
  renderAction?: (game: Game) => ReactNode
  onClose: () => void
}) {
  const place = getSeriesPlace(series, seriesPlaces)
  const steps = getSeriesSteps(series, gameById, seriesPlaces)
  const names = usePositionNames()

  return (<GameDetailDialog title={series.label} onClose={onClose}>
    <div className="detail-panel">
      <div className="detail-header">
        <div className="detail-header-text">
          <div className="detail-title">{series.label}</div>
          <div className="detail-badges"><span className="detail-subcategory-label">{placeName(place)}</span></div>
        </div>
        <div className="detail-header-actions">
          <button type="button" className="detail-close-btn" onClick={onClose} aria-label="Close series">Close</button>
        </div>
      </div>
      <AshiNamesToggle games={steps} />
      <ol className="series-steps">
        {steps.map(step => withPositionNames(step, names)).map((game, index) => (
          <li key={game.id}>
            <div className="series-step-head">
              <button type="button" className="series-step-open" onClick={() => onOpenGame(steps[index], getSeriesFamily(series, gameById, seriesPlaces))}>
                <span className="finder-step-num" aria-hidden="true">{index + 1}</span>
                <span className="finder-step-title">{game.title}</span>
              </button>
              {renderAction?.(steps[index])}
            </div>
            <dl className="finder-card-rules">
              {game.startingPosition && <div className="finder-rule-start"><dt>Start</dt><dd>{game.startingPosition}</dd></div>}
              {game.players.map((player, at) => {
                const wins = getPresentedWinCondition(game, at)
                const winType = getWinType(game, at)
                const focus = getTaskFocusLines(game, at)
                const primary = wins || (winType === 'continuous' ? 'Keep the task going.' : '')
                const line = primary ? winSentence(winType, primary) : null
                return (
                  <div key={at}>
                    <dt>{player.role}</dt>
                    <dd>
                      {line && <><span className="win-type">{line.label} </span>{line.text}</>}
                      {focus.length > 0 && <span className="series-step-win">Focus: {focus.join(' ')}</span>}
                    </dd>
                  </div>
                )
              })}
            </dl>
          </li>
        ))}
      </ol>
    </div>
  </GameDetailDialog>)
}
