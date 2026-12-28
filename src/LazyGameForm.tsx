import { lazy, Suspense, type ComponentProps } from 'react'
import type GameFormImpl from './GameForm'
import { loadOnce, LoadErrorBoundary } from './pageLoad'

const loadGameForm = loadOnce(() => import('./GameForm'))
const LazyImpl = lazy(loadGameForm)

/** Call when a page opens where games can be edited, so a deploy while the tab is open cannot take the editor away. */
export function preloadGameForm(): void {
  loadGameForm().catch(() => {})
}

export default function GameForm(props: ComponentProps<typeof GameFormImpl>) {
  return (
    <LoadErrorBoundary message="The game editor did not load." onClose={props.onClose}>
      <Suspense fallback={<div className="page-loading" role="status">Loading editor…</div>}>
        <LazyImpl {...props} />
      </Suspense>
    </LoadErrorBoundary>
  )
}
