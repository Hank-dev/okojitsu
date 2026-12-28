import type { ReactNode } from 'react'
import type { Game } from './types'
import { AshiNamesToggle } from './AshiNames'
import { getPresentedGameTaskFocus, getPresentedSharedConstraints, getPresentedWinCondition, getTaskFocusLines } from './sourceDocumentPresentation'
import { getWinType, winSentence } from './winType'

export function DetailLines({ lines }: { lines: readonly string[] }) {
  return lines.length === 1 ? <p>{lines[0]}</p> : <ul>{lines.map((line, index) => <li key={index}>{line}</li>)}</ul>
}

/** What a player gets besides the primary line: "Focus: …", or a list under the label when there are several. */
function DetailNote({ label, lines }: { label: string; lines: readonly string[] }) {
  if (!lines.length) return null
  if (lines.length === 1) return <p className="detail-note">{label}: {lines[0]}</p>
  return <div className="detail-note">{label}:<DetailLines lines={lines} /></div>
}

/** What a coach needs to run a game: a label on the left, plain sentences on the right. Used by the opened game, Run class and Seminars. */
export function GameRules({ game, storedGame }: {
  game: Game
  /** The same game before its positions were named for display. */
  storedGame: Game
}) {
  const sharedConstraints = getPresentedSharedConstraints(game)
  const gameTaskFocus = getPresentedGameTaskFocus(game)
  return (
    <dl className="detail-rules">
      <div className="detail-start">
        <dt>Start</dt>
        <dd>
          {game.startingPosition || 'Not provided.'}
          <AshiNamesToggle games={[storedGame]} />
        </dd>
      </div>
      {game.players.map((player, i) => {
        const winType = getWinType(game, i)
        const primary = getPresentedWinCondition(game, i) || (winType === 'continuous' ? 'Keep the task going.' : '')
        const line = primary ? winSentence(winType, primary) : null
        return (
          <div key={i}>
            <dt>{player.role.trim() || `Player ${i + 1}`}</dt>
            <dd>
              {line && <p><span className="win-type">{line.label} </span>{line.text}</p>}
              <DetailNote label="Focus" lines={getTaskFocusLines(game, i)} />
              <DetailNote label={player.constraints.length === 1 ? 'Constraint' : 'Constraints'} lines={player.constraints} />
            </dd>
          </div>
        )
      })}
      {sharedConstraints.length > 0 && <div><dt>{sharedConstraints.length === 1 ? 'Constraint' : 'Constraints'}</dt><dd><DetailLines lines={sharedConstraints} /></dd></div>}
      {gameTaskFocus.length > 0 && <div><dt>Focus</dt><dd><DetailLines lines={gameTaskFocus} /></dd></div>}
      {game.roundOutcome && <div><dt>Win &amp; reset</dt><dd>{game.roundOutcome}</dd></div>}
      {/* Not under More: on some archive games these notes hold a rule. Library games have none. */}
      {game.progressionNotes && <div><dt>Notes</dt><dd>{game.progressionNotes}</dd></div>}
    </dl>
  )
}

/** The fold for what is good to know but not needed to run the game. Closed at first; rules never go in here. */
export function MoreDetails({ children }: { children: ReactNode }) {
  return (
    <details className="detail-more">
      <summary>
        More
        <svg width="14" height="14" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
      </summary>
      <dl className="detail-rules detail-extra">{children}</dl>
    </details>
  )
}
