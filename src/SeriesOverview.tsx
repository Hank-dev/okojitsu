import { useState, type ReactNode } from 'react'
import { placeArea, placeOptionLabel, getPlace, type FinderPlace } from './finderPlace'
import { getSeriesFamily, PLACE_GROUPS, type FinderFamily } from './finderIndex'
import GameDetailDialog from './GameDetailDialog'
import { errorMessage } from './api'
import { getSeriesPlace, getSeriesSteps, type GameSeries, type SeriesPlaces } from './seriesPlaces'
import { getPresentedWinCondition, getTaskFocusLines } from './sourceDocumentPresentation'
import { getWinType, winSentence } from './winType'
import { AshiNamesToggle, usePositionNames } from './AshiNames'
import { withPositionNames } from './positionNames'
import type { Game } from './types'

const placeName = (place: FinderPlace) => `${PLACE_GROUPS.find(group => group.area === placeArea(place))?.label} · ${place.label}`

/** Dialog with all steps of a numbered series. Admins can move the series to another subcategory here. */
export default function SeriesOverview({ series, gameById, seriesPlaces, onOpenGame, renderAction, onMove, onClose }: {
  series: GameSeries
  gameById: ReadonlyMap<string, Game>
  seriesPlaces?: SeriesPlaces
  onOpenGame: (game: Game, family: FinderFamily) => void
  renderAction?: (game: Game) => ReactNode
  /** Admins only. null moves the series back to where it was from the start. */
  onMove?: (placeId: string | null) => Promise<void>
  onClose: () => void
}) {
  const place = getSeriesPlace(series, seriesPlaces)
  const steps = getSeriesSteps(series, gameById, seriesPlaces)
  const names = usePositionNames()
  const [choice, setChoice] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const chosen = getPlace(choice ?? undefined) ?? place
  const group = PLACE_GROUPS.find(item => item.area === placeArea(chosen))!

  const chooseArea = (area: string) => {
    const known = [place, series.home].find(item => placeArea(item) === area)
    setChoice((known ?? PLACE_GROUPS.find(item => item.area === area)!.places[0]).id)
  }
  const move = async (next: FinderPlace) => {
    if (!onMove || saving) return
    setSaving(true)
    setError('')
    try {
      await onMove(next === series.home ? null : next.id)
      setChoice(null)
    } catch (cause) {
      setError(errorMessage(cause, 'Unable to move this series. Try again.'))
    } finally {
      setSaving(false)
    }
  }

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
      {onMove && (
        <form className="series-place" onSubmit={event => { event.preventDefault(); void move(chosen) }}>
          <div className="gf-field">
            <label htmlFor="series-category">Category</label>
            <select id="series-category" value={group.area} disabled={saving} onChange={event => chooseArea(event.target.value)}>
              {PLACE_GROUPS.map(item => <option key={item.area} value={item.area}>{item.label}</option>)}
            </select>
          </div>
          <div className="gf-field">
            <label htmlFor="series-subcategory">Subcategory</label>
            <select id="series-subcategory" value={chosen.id} disabled={saving} onChange={event => setChoice(event.target.value)}>
              {group.places.map(item => <option key={item.id} value={item.id}>{placeOptionLabel(item)}</option>)}
            </select>
          </div>
          {chosen !== place
            ? <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Moving…' : 'Move series'}</button>
            : place !== series.home && <button type="button" className="series-place-back" disabled={saving} onClick={() => void move(series.home)}>Move back to {placeName(series.home)}</button>}
          {error && <p className="gf-error" role="alert">{error}</p>}
        </form>
      )}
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
