import { lazy, Suspense } from 'react'
import type { CategoryMetaMap, Game } from './types'
import type { SessionGameContext } from './GameDetail'
import { LoadErrorBoundary } from './pageLoad'

const LazyDetail = lazy(async () => {
  const [{ default: GameDetailDialog }, { GameDetailInline }] = await Promise.all([
    import('./GameDetailDialog'),
    import('./GameDetail'),
  ])
  return {
    default: function GameDetailModal({
      game,
      games,
      categoryMeta,
      context,
      onClose,
      onNavigate,
      onOpenSeminar,
    }: {
      game: Game
      games: Game[]
      categoryMeta: CategoryMetaMap
      context?: SessionGameContext | null
      onClose: () => void
      onNavigate: (game: Game, context?: SessionGameContext) => void
      onOpenSeminar?: (seminarId: string, blockId?: string) => void
    }) {
      return (
        <GameDetailDialog title={game.title} onClose={onClose}>
          <GameDetailInline
            key={context?.index ?? game.id}
            game={game}
            games={games}
            categoryMeta={categoryMeta}
            onClose={onClose}
            onNavigate={onNavigate}
            onOpenSeminar={onOpenSeminar}
            sessionContext={context}
          />
        </GameDetailDialog>
      )
    },
  }
})

export default function LazyGameDetailModal(props: {
  game: Game
  games: Game[]
  categoryMeta: CategoryMetaMap
  context?: SessionGameContext | null
  onClose: () => void
  onNavigate: (game: Game, context?: SessionGameContext) => void
  onOpenSeminar?: (seminarId: string, blockId?: string) => void
}) {
  return (
    <LoadErrorBoundary message="The game did not load." onClose={props.onClose}>
      <Suspense fallback={null}>
        <LazyDetail {...props} />
      </Suspense>
    </LoadErrorBoundary>
  )
}
