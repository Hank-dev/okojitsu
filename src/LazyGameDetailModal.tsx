import { lazy, Suspense } from 'react'
import type { CategoryMetaMap, Game } from './types'
import type { SessionGameContext } from './GameDetail'
import { LoadErrorBoundary } from './pageLoad'

type Props = {
  game: Game
  games: Game[]
  categoryMeta: CategoryMetaMap
  context?: SessionGameContext | null
  onClose: () => void
  onNavigate: (game: Game, context?: SessionGameContext) => void
  onOpenSeminar?: (seminarId: string, blockId?: string) => void
}

const LazyDetail = lazy(async () => {
  const [{ default: GameDetailDialog }, { GameDetailInline }] = await Promise.all([
    import('./GameDetailDialog'),
    import('./GameDetail'),
  ])
  return {
    default: ({ context, ...props }: Props) => (
      <GameDetailDialog title={props.game.title} onClose={props.onClose}>
        <GameDetailInline key={context?.index ?? props.game.id} {...props} sessionContext={context} />
      </GameDetailDialog>
    ),
  }
})

export default function LazyGameDetailModal(props: Props) {
  return (
    <LoadErrorBoundary message="The game did not load." onClose={props.onClose}>
      <Suspense fallback={null}>
        <LazyDetail {...props} />
      </Suspense>
    </LoadErrorBoundary>
  )
}
