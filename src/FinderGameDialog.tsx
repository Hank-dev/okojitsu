import type { ReactNode } from 'react'
import { DISTINCT_CONSTRAINTS } from './finderCuration'
import { familyNeighbours, getFamilySeriesId, hasDefaultGame, type FinderFamily } from './finderIndex'
import type { FinderPlace } from './finderPlace'
import { GameDetailInline } from './GameDetail'
import GameDetailDialog from './GameDetailDialog'
import type { CategoryMetaMap, Game } from './types'

/** A game opened from the finder: its place among its versions or in its series, what sets it apart, and its details. */
export default function FinderGameDialog({ game, family, games, categoryMeta, seriesPlace, action, onOpen, onOpenSeries, onOpenSeminar, editLabel, onEdit, onClose }: {
  game: Game
  /** The versions or series it was opened from. */
  family: FinderFamily | null
  games: Game[]
  categoryMeta: CategoryMetaMap
  seriesPlace?: FinderPlace
  /** The Class Builder's button to add the game. */
  action?: ReactNode
  onOpen: (gameId: string, family: FinderFamily | null) => void
  onOpenSeries: (seriesId: string) => void
  onOpenSeminar?: (seminarId: string, blockId?: string) => void
  editLabel?: string
  onEdit?: () => void
  onClose: () => void
}) {
  const neighbours = family && familyNeighbours(family, game.id)
  const ladder = neighbours && neighbours.total > 1 ? neighbours : null
  const seriesId = ladder && getFamilySeriesId(ladder.family)
  const distinct = DISTINCT_CONSTRAINTS[game.id]
  return (
    <GameDetailDialog title={game.title} onClose={onClose}>
      {(ladder || action) && (
        <nav className="finder-dialog-ladder" aria-label={!ladder ? 'Add game to session' : seriesId ? 'Steps in this progression' : 'Versions of this game'}>
          {ladder ? <>
            <span>
              {seriesId ? <button type="button" className="finder-ladder-series" title="Show the whole series" onClick={() => onOpenSeries(seriesId)}>{ladder.family.title}</button> : <strong>{ladder.family.title}</strong>}
              {' · '}
              {seriesId ? 'step' : hasDefaultGame(ladder.family) ? 'version' : 'game'} {ladder.index + 1} of {ladder.total}
            </span>
            <button type="button" disabled={!ladder.simpler} onClick={() => onOpen(ladder.simpler!.id, family)}>← Previous</button>
            <button type="button" disabled={!ladder.harder} onClick={() => onOpen(ladder.harder!.id, family)}>Next →</button>
          </> : <span>Add this game to your session plan</span>}
          {action}
        </nav>
      )}
      {distinct && (
        <div className="finder-savant-banner">
          <strong>Distinct constraint</strong>
          <span className="finder-savant-banner-copy">{distinct}</span>
        </div>
      )}
      <GameDetailInline
        key={game.id}
        game={game}
        games={games}
        categoryMeta={categoryMeta}
        seriesPlace={seriesPlace}
        hideSeries={Boolean(seriesId)}
        onClose={onClose}
        editLabel={editLabel}
        onEdit={onEdit}
        onNavigate={next => onOpen(next.id, null)}
        onOpenSeminar={onOpenSeminar}
      />
    </GameDetailDialog>
  )
}
